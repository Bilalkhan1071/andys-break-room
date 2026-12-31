import * as THREE from "three";
import { LOOK_IDS, LOOKS, type LookId } from "../data/looks";
import type { PieceMesh } from "../fracture/shell";

export interface Slot { batch: number; instance: number; geometry: number; freeAt: number }
interface Batch { glass: boolean; verts: number; index: number; slots: number }

/**
 * One batch per size of piece. Writing a new shard makes the graphics driver copy the whole buffer it lives in, so the
 * small pieces, which arrive by the dozen, must live in small buffers.
 */
const BATCHES: Batch[] = [
  { glass: false, verts: 72, index: 132, slots: 900 }, { glass: false, verts: 420, index: 1100, slots: 520 }, { glass: false, verts: 1700, index: 8800, slots: 200 }, { glass: false, verts: 4200, index: 16500, slots: 50 }, { glass: false, verts: 7000, index: 30000, slots: 12 },
  { glass: true, verts: 72, index: 132, slots: 460 }, { glass: true, verts: 420, index: 1100, slots: 240 }, { glass: true, verts: 1700, index: 8800, slots: 50 }, { glass: true, verts: 3000, index: 16500, slots: 40 },
];

export function pieceGeometry(piece: PieceMesh, look: LookId, front: LookId | undefined): THREE.BufferGeometry {
  const n = piece.position.length / 3, surf = new Float32Array(n * 3), a = LOOK_IDS.indexOf(look), b = front ? LOOK_IDS.indexOf(front) : a;
  for (let i = 0; i < n; i++) { surf[i * 3] = piece.surf[i * 2]; surf[i * 3 + 1] = piece.surf[i * 2 + 1]; surf[i * 3 + 2] = piece.surf[i * 2] < 0.5 && piece.surf[i * 2 + 1] > 1.5 ? b : a; }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(piece.position, 3)); g.setAttribute("normal", new THREE.BufferAttribute(piece.normal, 3));
  g.setAttribute("tuv", new THREE.BufferAttribute(piece.uv, 2)); g.setAttribute("surf", new THREE.BufferAttribute(surf, 3)); g.setIndex(new THREE.BufferAttribute(piece.index, 1));
  return g;
}

/**
 * Every breakable thing, whole or broken, lives in a handful of batched meshes: thousands of pieces, a few draw calls.
 * Slots are reused, so breaking things all day never grows memory.
 */
export class ShardRenderer {
  readonly meshes: THREE.BatchedMesh[];
  /** position xyz, quaternion xyzw, visible: per instance. This is also what the replay records. */
  readonly poses: Float32Array[];
  /** Freed slots keep their shape this long (seconds), so a replay can still show them. */
  retain = 10.5;
  now = 0;
  private readonly free: Slot[][] = [];
  private retired: Slot[] = [];

  constructor(materials: [THREE.Material, THREE.Material], scale = 1) {
    const blank = new THREE.BufferGeometry();
    blank.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9), 3)); blank.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(9), 3));
    blank.setAttribute("tuv", new THREE.BufferAttribute(new Float32Array(6), 2)); blank.setAttribute("surf", new THREE.BufferAttribute(new Float32Array(9), 3)); blank.setIndex(new THREE.BufferAttribute(new Uint16Array([0, 1, 2]), 1));
    this.meshes = BATCHES.map((b, batch) => {
      const slots = Math.ceil(b.slots * scale), mesh = new THREE.BatchedMesh(slots, slots * b.verts, slots * b.index, materials[b.glass ? 1 : 0]);
      mesh.castShadow = !b.glass; mesh.receiveShadow = true; mesh.frustumCulled = mesh.perObjectFrustumCulled = false; mesh.sortObjects = b.glass;
      this.free.push(Array.from({ length: slots }, () => { const geometry = mesh.addGeometry(blank, b.verts, b.index), instance = mesh.addInstance(geometry); mesh.setVisibleAt(instance, false); return { batch, instance, geometry, freeAt: 0 }; }));
      return mesh;
    });
    this.poses = this.meshes.map((m) => new Float32Array(m.maxInstanceCount * 8));
  }

  /** Returns null when full; the caller should retire old debris and try again. */
  add(piece: PieceMesh, look: LookId, front?: LookId): Slot | null {
    const glass = !!LOOKS[look].glass, verts = piece.position.length / 3, fits = BATCHES.flatMap((b, i) => (b.glass === glass && verts <= b.verts && piece.index.length <= b.index ? [i] : []));
    if (!fits.length) throw new Error(`Piece too detailed: ${verts} vertices, ${piece.index.length} indices`);
    let slot: Slot | undefined;
    for (const i of fits) if ((slot = this.free[i].pop())) break;
    if (!slot) { // give up replay history before giving up new pieces
      const i = this.retired.findIndex((s) => fits.includes(s.batch)); if (i < 0) return null;
      slot = this.retired.splice(i, 1)[0];
    }
    this.reshape(slot, piece, look, front);
    this.meshes[slot.batch].setVisibleAt(slot.instance, true); this.poses[slot.batch][slot.instance * 8 + 7] = 1;
    return slot;
  }

  reshape(slot: Slot, piece: PieceMesh, look: LookId, front?: LookId): void { this.meshes[slot.batch].setGeometryAt(slot.geometry, pieceGeometry(piece, look, front)); }

  place(slot: Slot, p: THREE.Vector3, q: THREE.Quaternion): void {
    this.poses[slot.batch].set([p.x, p.y, p.z, q.x, q.y, q.z, q.w], slot.instance * 8);
    this.meshes[slot.batch].setMatrixAt(slot.instance, MAT.compose(p, q, ONE));
  }

  remove(slot: Slot, keep = true): void {
    this.meshes[slot.batch].setVisibleAt(slot.instance, false); this.poses[slot.batch][slot.instance * 8 + 7] = 0;
    if (keep) { slot.freeAt = this.now + this.retain; this.retired.push(slot); } else this.free[slot.batch].push(slot);
  }

  tick(now: number): void {
    this.now = now;
    while (this.retired.length && this.retired[0].freeAt <= now) { const s = this.retired.shift()!; this.free[s.batch].push(s); }
  }
  /** Call once the first picture is drawn. It sent everything, so nothing from building the room is still owed. */
  settled(): void { for (const m of this.meshes) { for (const a of Object.values(m.geometry.attributes)) (a as THREE.BufferAttribute).clearUpdateRanges(); m.geometry.index?.clearUpdateRanges(); } }
  /** After a full reset there is nothing left worth replaying. */
  forget(): void { for (const s of this.retired) this.free[s.batch].push(s); this.retired = []; }

  snapshot(): Float32Array[] { return this.poses.map((p) => p.slice()); }
  /** Shows a recorded moment, blended between two snapshots. */
  show(a: readonly Float32Array[], b: readonly Float32Array[], t: number): void {
    for (const [k, mesh] of this.meshes.entries()) {
      const x = a[k], y = b[k];
      for (let i = 0, o = 0; o < x.length; i++, o += 8) {
        const on = x[o + 7] > 0.5;
        if (mesh.getVisibleAt(i) !== on) mesh.setVisibleAt(i, on);
        if (!on) continue;
        P.fromArray(x, o); Q.fromArray(x, o + 3);
        if (y[o + 7] > 0.5) { P.lerp(P2.fromArray(y, o), t); Q.slerp(Q2.fromArray(y, o + 3), t); }
        mesh.setMatrixAt(i, MAT.compose(P, Q, ONE));
      }
    }
  }
  get freeSlots(): number { return this.free.reduce((s, f) => s + f.length, 0) + this.retired.length; }
}
const MAT = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3(), Q = new THREE.Quaternion(), P2 = new THREE.Vector3(), Q2 = new THREE.Quaternion();
