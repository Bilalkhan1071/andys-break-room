import * as THREE from "three";
import type { Audio } from "../audio/audio";
import type { SoundId } from "../audio/synth";
import { tune } from "../core/tuning";
import { applyImpact, dentDepth, impactEnergy, pieceCount, shardBreakEnergy, type DamageResult } from "../damage/damage";
import { ITEMS, type ItemDef, type PartDef } from "../data/items";
import { LOOKS, type LookId } from "../data/looks";
import { MATERIALS, type MaterialDef } from "../data/materials";
import type { FractureClient } from "../fracture/client";
import type { FractureResult, Shape } from "../fracture/protocol";
import type { MeshSource, PieceMesh, V3 } from "../fracture/shell";
import { GROUPS, PHYSICS_STEP, RAPIER } from "../physics/physics";
import type { Decals } from "../render/decals";
import type { Chips, Dust } from "../render/particles";
import { ROOM } from "../render/room";
import type { ShardRenderer, Slot } from "../render/shards";
import { groupsOf } from "./bonds";

const rnd = (a: number, b: number) => a + (b - a) * Math.random();
const seed = () => 1 + Math.floor(Math.random() * 1e9);
const POOL = 2;
const REBREAK_DEPTH = 2;

interface Bond { a: Part; b: Part; hold: number; worn: number }
export interface Part {
  uid: number; thing: Thing; piece: PieceMesh; ownPiece: boolean; source: string | number; mat: MaterialDef; look: LookId; front: LookId | undefined; def: PartDef | null;
  slot: Slot; pos: THREE.Vector3; quat: THREE.Quaternion; colliders: RAPIER.Collider[]; mass: number; damage: number; strength: number;
  /** Joules to break, for loose shards. Whole parts use their material. */
  tough: number;
  pattern: FractureResult | null; asked: number; locked: boolean; spots: { at: THREE.Vector3; radius: number }[]; cracks: THREE.Mesh | null; depth: number;
}
export interface Thing {
  uid: number; /** The whole item this came from. */ root: number; body: RAPIER.RigidBody; parts: Part[]; bonds: Bond[]; def: ItemDef | null; id: string; opened: boolean; hung: boolean; frozen: boolean; held: boolean; still: boolean; mass: number;
  p0: THREE.Vector3; q0: THREE.Quaternion; p1: THREE.Vector3; q1: THREE.Quaternion; before: THREE.Vector3; spin: THREE.Vector3; age: number; lastSound: number;
  /** Seconds spent barely moving. */
  calm: number;
  /** What a retired piece was lying on, and where that was, so it can fall if that goes. */
  rest: { on: Thing; p: THREE.Vector3; q: THREE.Quaternion } | null;
  /** Largest reach from the origin, for quick checks. */
  size: number;
}
export interface Hit { point: THREE.Vector3; dir: THREE.Vector3; speed: number; mass: number; area: number }
export interface BreakEvent { root: number; name: string; price: number; def: ItemDef | null; at: THREE.Vector3; severity: number; mat: MaterialDef }

export class RoomFull extends Error {}

/** Everything loose in the room: whole items, the parts they are made of, and every shard. */
export class Things {
  readonly all = new Set<Thing>();
  /** The ones physics is still working on. Everything else is scenery. */
  readonly live = new Set<Thing>();
  readonly byCollider = new Map<number, Part>();
  readonly crackGroup = new THREE.Group();
  readonly events = new RAPIER.EventQueue(true);
  onBreak: ((e: BreakEvent) => void) | null = null;
  onEffect: ((kind: "confetti" | "water" | "sparks" | "papers", at: THREE.Vector3, power: number) => void) | null = null;
  /** Most moving things allowed. The game lowers this when the machine is struggling. */
  maxBodies = 240;
  /** What the walls and floor of this room shed when they are hit. */
  crumbs: { crumbs: string[]; dust: string; woodFloor?: boolean } = { crumbs: ["#8a877f", "#a9a498"], dust: "#b9b3a7" };
  /** Fewer, bigger pieces when saving battery. */
  pieceScale = 1;
  private landings = 0;
  lastFractureMs = 0;
  /** Breaks in the last moment, for deciding when slow motion is deserved. */
  flurry = 0;
  private readonly shapes = new Map<string, PieceMesh>();
  private readonly loading = new Map<string, Promise<void>>();
  private readonly pool = new Map<string, FractureResult[]>();
  private readonly pooling = new Map<string, number>();
  private readonly models = new Map<string, MeshSource>();
  private readonly crackMat = new THREE.MeshBasicMaterial({ color: "#1d1812", transparent: true, opacity: 0.82, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  private epoch = 0;
  /** Cuts made by a hot blade, each waiting for its pieces and for the blade to come out of the other side. */
  private readonly cuts = new Map<Part, { result: FractureResult | null; n: THREE.Vector3; dir: THREE.Vector3; wait: number }>();
  /** Told about freshly cut parts, so one swing does not cut them again. */
  onCut: ((parts: Part[]) => void) | null = null;
  /** Broken, but the pieces are still being worked out. They fly the moment they are ready. */
  private readonly due = new Map<Part, { hit: Hit; severity: number }>();
  private uid = 1;

  constructor(private readonly world: RAPIER.World, private readonly fracture: FractureClient, private readonly render: ShardRenderer, private readonly chips: Chips, private readonly dust: Dust, private readonly decals: Decals, private readonly audio: Audio) {}

  /** A crack-coloured speck, for warming up. */
  sampleCrack(): THREE.Mesh { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0.01, 0, 0, 0, 0.01, 0], 3)); return new THREE.Mesh(g, this.crackMat); }

  // --- Loading ---

  static key(shape: Shape): string { return JSON.stringify(shape); }

  async load(ids: Iterable<string>, urgent = true): Promise<void> {
    const jobs: Promise<void>[] = [], seen = new Set<string>();
    const visit = (id: string) => {
      if (seen.has(id)) return; seen.add(id);
      const def = ITEMS[id]; if (!def) throw new Error(`Unknown item ${id}`);
      for (const p of def.parts) {
        const key = Things.key(p.shape);
        if (!this.loading.has(key)) this.loading.set(key, this.define(key, p.shape, urgent));
        jobs.push(this.loading.get(key)!);
      }
      for (const c of def.contains ?? []) visit(c.item);
    };
    for (const id of ids) visit(id);
    await Promise.all(jobs);
  }

  private async define(key: string, shape: Shape, urgent: boolean): Promise<void> {
    let mesh: MeshSource | undefined;
    if (shape.kind === "mesh") {
      mesh = this.models.get(shape.model);
      if (!mesh) this.models.set(shape.model, (mesh = await loadModel(shape.model)));
      mesh = { position: mesh.position.slice(), normal: mesh.normal.slice(), uv: mesh.uv.slice(), index: mesh.index.slice() };
    }
    this.shapes.set(key, await this.fracture.define(key, shape, mesh, urgent));
  }

  /** Separate meshes for previews and for the tool in your hands. */
  preview(id: string, material: THREE.Material, glass: THREE.Material, geometry: (p: PieceMesh, l: LookId, f?: LookId) => THREE.BufferGeometry): THREE.Group {
    const g = new THREE.Group();
    for (const d of ITEMS[id].parts) {
      const piece = this.shapes.get(Things.key(d.shape)); if (!piece) throw new Error(`${id} is not loaded`);
      const m = new THREE.Mesh(geometry(piece, d.look, d.front), LOOKS[d.look].glass ? glass : material);
      const { pos, quat } = partPose(d, piece); m.position.copy(pos); m.quaternion.copy(quat); m.castShadow = true; g.add(m);
    }
    return g;
  }

  ready(id: string): boolean { return ITEMS[id].parts.every((p) => this.shapes.has(Things.key(p.shape))); }
  /** Takes one part away without breaking it, like water leaving a tank. */
  vanish(p: Part): void { const t = p.thing; if (!t.parts.includes(p)) return; this.uncollide(p); t.parts.splice(t.parts.indexOf(p), 1); this.freeWorker(p); this.render.remove(p.slot); this.settleBonds(t); }

  // --- Making things ---

  spawn(id: string, at: THREE.Vector3, quat = new THREE.Quaternion(), velocity?: THREE.Vector3): Thing {
    const def = ITEMS[id];
    const body = this.world.createRigidBody((def.hangs ? RAPIER.RigidBodyDesc.fixed() : RAPIER.RigidBodyDesc.dynamic()).setTranslation(at.x, at.y, at.z).setRotation(quat).setAngularDamping(0.3).setLinearDamping(0.04));
    const t = this.blank(body, at, quat, def, id);
    t.hung = !!def.hangs; if (t.hung) t.age = 1; // never still settling
    this.all.add(t); this.live.add(t);
    try { for (const d of def.parts) {
      const key = Things.key(d.shape), piece = this.shapes.get(key);
      if (!piece) throw new Error(`${id} is not loaded`);
      const mat = MATERIALS[d.mat], { pos, quat: q } = partPose(d, piece), solid = Math.max(piece.volume, 1e-7) * mat.density;
      const p = this.addPart(t, { piece, source: key, mat, look: d.look, front: d.front, def: d, pos, quat: q, mass: d.mass ?? Math.max(0.002, solid), strength: d.strength ?? 1, tough: mat.breakEnergy, depth: 0 });
      if (mat.breakEnergy < Infinity) this.stock(key, p);
    } } catch (e) { this.remove(t, false); throw e; }
    def.parts.forEach((d, i) => { const to = d.to ?? 0; if (i && to >= 0 && to !== i) t.bonds.push({ a: t.parts[i], b: t.parts[to], hold: d.hold ?? 40, worn: 0 }); });
    if (id === "brickWall") bondNeighbours(t);
    if (velocity) { body.setLinvel(velocity, true); if (velocity.lengthSq() > 9) body.enableCcd(true); }
    this.place(t, 1);
    return t;
  }

  /** Like spawn, but a full room is an answer and not a crash. */
  trySpawn(...a: Parameters<Things["spawn"]>): Thing | null { try { return this.spawn(...a); } catch (e) { if (e instanceof RoomFull) return null; throw e; } }

  private blank(body: RAPIER.RigidBody, p: THREE.Vector3, q: THREE.Quaternion, def: ItemDef | null, id: string): Thing {
    const uid = this.uid++; return { uid, root: uid, body, parts: [], bonds: [], def, id, opened: false, hung: false, frozen: false, held: false, still: false, mass: 0, p0: p.clone(), q0: q.clone(), p1: p.clone(), q1: q.clone(), before: new THREE.Vector3(), spin: new THREE.Vector3(), age: 0, lastSound: -1, calm: 0, rest: null, size: 0 };
  }

  private addPart(t: Thing, o: Pick<Part, "piece" | "source" | "mat" | "look" | "front" | "def" | "pos" | "quat" | "mass" | "strength" | "tough" | "depth">, slot = this.slotFor(o.piece, o.look, o.front)): Part {
    const p: Part = { ...o, uid: this.uid++, thing: t, ownPiece: false, slot, colliders: [], damage: 0, pattern: null, asked: 0, locked: false, spots: [], cracks: null };
    t.parts.push(p); this.collide(p);
    return p;
  }

  private collide(p: Part): void {
    const t = p.thing, group = p.def || t.parts.length > 1 ? GROUPS.item : p.piece.radius > 0.17 ? GROUPS.chunk : GROUPS.debris;
    const round = p.def?.shape.kind === "lathe" && p.def.shape.solid && (p.mat === MATERIALS.solid || p.mat === MATERIALS.rubber) && ["tennisBall", "bowlingBall", "wreckingBall", "billiard1", "billiard2", "billiard3", "billiard8", "candy"].includes(t.id);
    let descs = round ? [RAPIER.ColliderDesc.ball(p.piece.radius)] : p.piece.hulls.map((h) => RAPIER.ColliderDesc.convexHull(h)).filter((d) => d !== null);
    if (!descs.length) descs = [RAPIER.ColliderDesc.ball(Math.max(0.004, p.piece.radius * 0.4))];
    // Only things that can break, or can break others, need to report how hard they were touched.
    const loud = !!p.def || (p.tough < Infinity && p.piece.radius > 0.045);
    const add = (d: RAPIER.ColliderDesc, share: number) => {
      const c = this.world.createCollider(d.setMass(p.mass * share).setTranslation(p.pos.x, p.pos.y, p.pos.z).setRotation(p.quat).setFriction(p.mat.friction).setRestitution(p.mat.restitution).setCollisionGroups(group)
        .setActiveEvents(loud ? RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS : RAPIER.ActiveEvents.NONE).setContactForceEventThreshold(Math.max(14, p.mass * 45)) /* above just resting */, t.body);
      p.colliders.push(c); this.byCollider.set(c.handle, p);
    };
    // The engine refuses slivers with no thickness. They still need to land somewhere.
    for (const d of descs) { try { add(d, 1 / descs.length); } catch { /* skip this hull */ } }
    if (!p.colliders.length) add(RAPIER.ColliderDesc.ball(Math.max(0.004, Math.min(0.03, p.piece.radius * 0.35))), 1);
    t.mass += p.mass; t.size = Math.max(t.size, p.pos.length() + p.piece.radius);
  }

  private slotFor(piece: PieceMesh, look: LookId, front?: LookId): Slot {
    for (;;) {
      const slot = this.render.add(piece, look, front);
      if (slot) return slot;
      const oldest = this.oldest(); if (!oldest) throw new RoomFull("No room left for new pieces");
      this.remove(oldest);
    }
  }
  private oldest(): Thing | null {
    let best: Thing | null = null;
    for (const t of this.all) if (!t.def && (!best || (t.frozen && !best.frozen) || (t.frozen === best.frozen && t.age > best.age))) best = t;
    return best;
  }

  // --- Preparing breaks ahead of time ---

  private patternFor(p: Part, impact: V3 | null, severity: number) {
    const f = p.mat.fracture, shape = p.def?.shape, size = shape?.kind === "box" ? shape.size : null;
    let grain: V3 | undefined;
    if (f.grain) { const s = size ?? [1, 4, 1]; const long = s.indexOf(Math.max(...s)); grain = [1, 1, 1]; grain[long] = f.grain; }
    const small = Math.min(1, Math.sqrt(p.piece.area) / 0.3), count = Math.max(3, Math.round(pieceCount(severity, p.mat) * tune("pieces") * this.pieceScale * (0.35 + 0.65 * small)));
    return { impact, count, concentration: f.concentration * (0.6 + 0.6 * severity), roughness: f.roughness * Math.min(1, small * 1.4), seed: seed(), ...(grain && { grain }), ...(f.radial && { radial: true }) };
  }
  private randomSpot(p: Part): V3 { const h = p.piece.position, i = Math.floor(rnd(0, h.length / 3)) * 3, c = p.piece.centroid; return [h[i] + c[0], h[i + 1] + c[1], h[i + 2] + c[2]]; }

  /** Keeps spare breaks on the shelf for every shape in the room, for hits nobody saw coming. */
  private stock(key: string, p: Part): void {
    const have = (this.pool.get(key)?.length ?? 0) + (this.pooling.get(key) ?? 0);
    if (have >= POOL) return;
    this.pooling.set(key, (this.pooling.get(key) ?? 0) + 1);
    void this.fracture.fracture(key, this.patternFor(p, this.randomSpot(p), 0.45), [...this.due.keys()].some((d) => d.source === key)).then((r) => { const l = this.pool.get(key) ?? []; l.push(r); this.pool.set(key, l); this.deliver(key); }, trouble).finally(() => this.pooling.set(key, (this.pooling.get(key) ?? 1) - 1));
  }

  /** Asks for a break centred exactly where a swing is about to land. */
  prepare(p: Part, impact: V3, severity: number): void {
    if (p.locked || typeof p.source !== "string" || p.mat.breakEnergy === Infinity) return;
    const ask = ++p.asked, epoch = this.epoch;
    void this.fracture.fracture(p.source, this.patternFor(p, impact, severity)).then((r) => {
      this.lastFractureMs = r.ms;
      if (epoch !== this.epoch || !this.all.has(p.thing) || !p.thing.parts.includes(p) || p.locked || ask !== p.asked) { this.drop(r); return; }
      if (p.pattern) this.drop(p.pattern);
      p.pattern = r; if (this.due.has(p)) this.deliver(p.source as string);
    }, trouble);
  }
  private deliver(key: string | number): void {
    for (const [p, { hit, severity }] of [...this.due]) {
      if (p.source !== key) continue; const t = p.thing; if (t.frozen || !this.all.has(t) || !t.parts.includes(p)) { this.due.delete(p); continue; }
      const pattern = this.takePattern(p); if (!pattern) return; this.due.delete(p);
      // The object may have moved a little while it waited.
      const c = this.centre(p); if (hit.point.distanceTo(c) > p.piece.radius) hit.point.sub(c).setLength(p.piece.radius * 0.9).add(c);
      this.shatter(p, pattern, hit, severity); this.settleBonds(t);
    }
  }
  private drop(r: FractureResult): void { this.fracture.release(r.pieces.map((p) => p.id)); }

  private takePattern(p: Part): FractureResult | null {
    const r = p.pattern ?? (typeof p.source === "string" ? this.pool.get(p.source)?.pop() ?? null : null);
    p.pattern = null;
    if (typeof p.source === "string") this.stock(p.source, p);
    return r;
  }

  // --- Where things are ---

  worldOf(p: Part, out = new THREE.Matrix4()): THREE.Matrix4 { return out.compose(p.pos, p.quat, ONE).premultiply(M2.compose(p.thing.p1, p.thing.q1, ONE)); }
  /** World point to the shape's own modelling space. */
  toLocal(p: Part, w: THREE.Vector3): V3 { const v = w.clone().applyMatrix4(this.worldOf(p).invert()); return [v.x + p.piece.centroid[0], v.y + p.piece.centroid[1], v.z + p.piece.centroid[2]]; }
  centre(p: Part): THREE.Vector3 { return p.pos.clone().applyQuaternion(p.thing.q1).add(p.thing.p1); }
  private velocityAt(t: Thing, w: THREE.Vector3): THREE.Vector3 { const c = t.body.worldCom(); return vec(t.body.linvel()).add(vec(t.body.angvel()).cross(w.clone().sub(c as THREE.Vector3))); }
  private anchor(p: Part) { return { matrixAt: (out: THREE.Matrix4) => { if (!this.all.has(p.thing) || !p.thing.parts.includes(p)) return false; out.compose(p.pos, p.quat, ONE).premultiply(M2.compose(p.thing.p1, p.thing.q1, ONE)); return true; } }; }

  // --- Getting hit ---

  estimate(p: Part, hit: Pick<Hit, "speed" | "mass" | "area">, local: V3): DamageResult {
    return applyImpact(p.damage, { speed: hit.speed, hitterMass: hit.mass, targetMass: Math.max(0.15, this.weightBehind(p)), contactArea: hit.area, weakness: this.weakness(p, local) }, p.mat, p.strength);
  }
  /** A part fixed to something heavy cannot just get out of the way. */
  private weightBehind(p: Part): number { return p.thing.hung ? 60 : p.mass + (p.thing.mass - p.mass) * 0.6; }
  private weakness(p: Part, local: V3): number {
    if (!p.def?.weakness || p.def.shape.kind !== "lathe") return 1;
    const top = p.def.shape.profile[p.def.shape.profile.length - 1][1]; return p.def.weakness(Math.max(0, Math.min(1, local[1] / top)));
  }

  strike(p: Part, hit: Hit): DamageResult {
    const t = p.thing, energy = impactEnergy({ speed: hit.speed, hitterMass: hit.mass, targetMass: Math.max(0.15, this.weightBehind(p)), contactArea: hit.area, weakness: 1 });
    if (t.frozen || this.due.has(p)) return NOTHING;
    if (t.hung && energy > 3) this.unhook(t);
    if (!p.def && t.parts.length === 1) return this.strikeShard(p, hit, energy);
    const local = this.toLocal(p, hit.point), r = this.estimate(p, hit, local);
    p.damage = r.damage;
    const loosened = this.loosen(p, energy);
    const push = Number.isFinite(hit.mass) ? (hit.mass * hit.speed) / (hit.mass + t.mass) : 0;
    if (r.state === "broken") {
      const pattern = this.takePattern(p);
      if (pattern) { this.shatter(p, pattern, hit, r.severity); this.settleBonds(t); return r; }
      if (!this.due.has(p)) this.due.set(p, { hit: { ...hit, point: hit.point.clone(), dir: hit.dir.clone() }, severity: r.severity }); if (typeof p.source === "number") this.prepareCut(p); return r;
    }
    if (r.state === "cracked" && r.added > 0) this.crack(p, hit.point, r.damage);
    const depth = dentDepth(energy / p.strength, p.mat);
    if (depth > 0.002) { this.dent(p, hit.point, hit.dir, depth, hit.area); r.added = Math.max(r.added, depth * 9); }
    if (p.mat.mark && energy > p.mat.fatigueFloor * 0.8 && hit.speed > 2.2) { this.mark(p, hit, energy); this.spray(p.mat, hit.point, hit.dir.clone().negate().setY(1), 5 + Math.round(14 * Math.min(1, energy / 90)), 1.5); }
    if (r.added > 0) this.spray(p.mat, hit.point, hit.dir.clone().negate(), 3 + Math.round(16 * Math.min(1, r.added)), 1.3);
    if (p.mat.sparks && energy > 45) this.onEffect?.("sparks", hit.point, Math.min(1, energy / 260));
    if (!t.hung && push) t.body.applyImpulseAtPoint(hit.dir.clone().multiplyScalar(push * t.mass * (hit.speed < 4 ? 0.22 : 0.62)), hit.point, true);
    if (loosened) this.settleBonds(t);
    return r;
  }

  // --- Burning through ---

  /** Gets the next break ready for a part that has already been cut once. */
  private prepareCut(p: Part): void {
    const epoch = this.epoch;
    void this.fracture.fracture(p.source, this.patternFor(p, null, 0.4)).then((r) => { if (epoch !== this.epoch || !this.all.has(p.thing) || !p.thing.parts.includes(p) || p.thing.frozen) { this.drop(r); return; } if (p.pattern) this.drop(p.pattern); p.pattern = r; if (this.due.has(p)) this.deliver(p.source); }, trouble);
  }

  /** A blade passes through: `blade` is where it points, `dir` where it is going. Both together are the cut. */
  burn(p: Part, point: THREE.Vector3, blade: THREE.Vector3, dir: THREE.Vector3, speed: number, now: number): "cut" | "burst" | "gone" | "none" {
    const t = p.thing; if (t.frozen || this.cuts.has(p) || this.due.has(p)) return "none";
    if (p.look === "water") return "none";
    if (p.mat === MATERIALS.tempered) { this.strike(p, { point, dir, speed: 22, mass: 3, area: 0.001 }); return "burst"; } // stressed glass lets go all at once
    if (p.piece.radius < 0.026 && t.parts.length === 1) { this.remove(t); return "gone"; }
    const n = blade.clone().cross(dir); if (n.lengthSq() < 0.02) n.set(0, 1, 0).cross(blade); n.normalize();
    const world = this.worldOf(p), inv = world.clone().invert(), local = n.clone().transformDirection(inv), at = this.toLocal(p, point), d = local.x * at[0] + local.y * at[1] + local.z * at[2];
    const cut: { result: FractureResult | null; n: THREE.Vector3; dir: THREE.Vector3; wait: number } = { result: null, n, dir: dir.clone(), wait: Math.min(0.4, (p.piece.radius * 1.3) / Math.max(1, speed)) };
    this.cuts.set(p, cut); const epoch = this.epoch;
    void this.fracture.slice(p.source, [local.x, local.y, local.z], d, now).then((r) => { if (epoch !== this.epoch || this.cuts.get(p) !== cut) this.drop(r); else cut.result = r; }, (e: unknown) => { this.cuts.delete(p); trouble(e); });
    return "cut";
  }

  private finishCuts(): void {
    for (const [p, c] of [...this.cuts]) {
      c.wait -= PHYSICS_STEP; const t = p.thing;
      if (t.frozen || !this.all.has(t) || !t.parts.includes(p)) { this.cuts.delete(p); if (c.result) this.drop(c.result); continue; }
      if (!c.result || c.wait > 0) continue;
      this.cuts.delete(p); const { pieces } = c.result; if (pieces.length < 2) { this.drop(c.result); continue; }
      const mid = new THREE.Vector3(...p.piece.centroid), total = pieces.reduce((s, x) => s + Math.max(x.volume, x.area * 1e-5), 0), held = t.bonds.filter((b) => b.a === p || b.b === p), made: Part[] = [], origin = this.centre(p);
      this.uncollide(p); t.parts.splice(t.parts.indexOf(p), 1); this.dropCracks(p); if (p.pattern) { this.drop(p.pattern); p.pattern = null; } if (typeof p.source === "number") this.fracture.release([p.source]); this.render.remove(p.slot);
      for (const f of pieces) {
        const pos = new THREE.Vector3(...f.centroid).sub(mid).applyQuaternion(p.quat).add(p.pos), share = Math.max(f.volume, f.area * 1e-5) / total;
        if (f.radius < 0.012) { this.fracture.release([f.id]); continue; }
        const q = this.addPart(t, { piece: f, source: f.id, mat: p.mat, look: p.look, front: p.front, def: null, pos, quat: p.quat.clone(), mass: Math.max(0.002, p.mass * share), strength: p.strength, tough: shardBreakEnergy(f.area, p.mat), depth: p.depth }); q.damage = p.damage * 0.5; made.push(q);
      }
      // Whatever was fixed to it stays fixed to the half it is touching: a sliced table keeps two legs each side.
      for (const b of held) {
        const other = b.a === p ? b.b : b.a, w = this.centre(other); let best: Part | null = null, near = Infinity;
        for (const q of made) { const m = this.worldOf(q); for (const h of q.piece.hulls) for (let i = 0; i < h.length; i += 3) { const s = PP.set(h[i], h[i + 1], h[i + 2]).applyMatrix4(m).distanceToSquared(w); if (s < near) { near = s; best = q; } } }
        if (best) t.bonds.push({ a: best, b: other, hold: b.hold, worn: b.worn });
      }
      this.open(t); this.onCut?.(made); this.flurry += 0.2; const multi = t.parts.length > made.length; this.settleBonds(t);
      for (const q of made) {
        const side = Math.sign(this.centre(q).sub(origin).dot(c.n)) || 1, k = Math.max(0.3, 0.6 / (1 + q.thing.mass * 0.25)), v = vec(q.thing.body.linvel()).addScaledVector(c.n, side * k).addScaledVector(c.dir, k * 0.7); q.thing.body.setLinvel(v, true);
        if (q.thing.parts.length > 1) q.thing.body.setAngvel(c.n.clone().multiplyScalar(side).cross(UP).multiplyScalar(1.5), true); // the cut side drops first
        if (q.mat.breakEnergy < Infinity) { if (q.thing.parts.length > 1) this.prepareCut(q); else this.prepareShard(q); }
      }
      this.onBreak?.({ root: t.root, name: t.def?.name ?? "Something", price: t.def && !multi ? t.def.price : t.def ? Math.max(1, Math.round(t.def.price * 0.2)) : 0, def: t.def, at: origin, severity: 0.2, mat: p.mat });
    }
  }
  /** Settled wreckage near a point becomes real again, so it can be cut. */
  stir(at: THREE.Vector3, reach: number, most: number): void { for (const t of [...this.all]) if (most > 0 && t.frozen && t.size > 0.06 && t.p1.distanceToSquared(at) < reach * reach) { this.thaw(t); most--; } }

  private strikeShard(p: Part, hit: Hit, energy: number): DamageResult {
    const v = hit.dir.clone().multiplyScalar(hit.speed * Math.min(1.05, hit.mass / (hit.mass + p.mass * 0.5)) * rnd(0.75, 1.05)).add(jitter(hit.speed * 0.12));
    if (energy > p.tough && p.pattern) { this.rebreak(p, v, hit.point); return { damage: 1, state: "broken", severity: 0.15, added: 1 }; }
    p.thing.body.setLinvel(v, true); p.thing.body.setAngvel(jitter(Math.min(25, 3 / p.piece.radius)), true);
    return NOTHING;
  }

  private unhook(t: Thing): void { t.hung = false; t.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true); }

  /** Shock travels into the joints: the ones on the part that was hit take most of it. */
  private loosen(p: Part, energy: number): boolean {
    let gone = false;
    for (const b of p.thing.bonds) {
      const share = b.a === p || b.b === p ? 0.62 : 0.1;
      if (energy * share < b.hold * 0.12) continue;
      b.worn += energy * share * rnd(0.75, 1.25); if (b.worn >= b.hold) gone = true;
    }
    return gone;
  }

  /** Splits a thing into whatever still hangs together. */
  private settleBonds(t: Thing): void {
    if (!this.all.has(t)) return;
    t.bonds = t.bonds.filter((b) => b.worn < b.hold && t.parts.includes(b.a) && t.parts.includes(b.b));
    if (!t.parts.length) { this.remove(t); return; }
    const at = new Map(t.parts.map((p) => [p.uid, p])), groups = groupsOf(t.parts.map((p) => p.uid), t.bonds.map((b) => [b.a.uid, b.b.uid] as const));
    if (groups.length < 2) return;
    if (t.hung) this.unhook(t);
    for (const g of groups.slice(1)) {
      const parts = g.map((u) => at.get(u)!), centre = parts.reduce((s, p) => s.add(this.centre(p).multiplyScalar(p.mass)), new THREE.Vector3()).divideScalar(parts.reduce((s, p) => s + p.mass, 0));
      const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(t.p1.x, t.p1.y, t.p1.z).setRotation(t.q1).setAngularDamping(0.3).setLinearDamping(0.04));
      const n = this.blank(body, t.p1, t.q1, t.def, t.id); n.opened = true; n.root = t.root;
      const v = this.velocityAt(t, centre), w = vec(t.body.angvel());
      for (const p of parts) { this.uncollide(p); t.parts.splice(t.parts.indexOf(p), 1); p.thing = n; n.parts.push(p); this.collide(p); }
      n.bonds = t.bonds.filter((b) => parts.includes(b.a)); t.bonds = t.bonds.filter((b) => !parts.includes(b.a));
      body.setLinvel(v.add(jitter(0.25)), true); body.setAngvel(w.add(jitter(1.4)), true);
      this.all.add(n); this.live.add(n);
    }
    this.open(t); t.body.wakeUp();
  }

  private uncollide(p: Part): void {
    for (const c of p.colliders) { this.byCollider.delete(c.handle); this.world.removeCollider(c, true); }
    p.colliders = []; p.thing.mass -= p.mass;
  }

  /** The first real damage lets out whatever was inside. */
  private open(t: Thing): void {
    if (t.opened || !t.def) return; t.opened = true;
    const { def } = t, at = t.p1.clone().add(new THREE.Vector3(0, Math.min(0.9, t.size * 0.5), 0).applyQuaternion(t.q1));
    if (def.bursts === "coins") this.onEffect?.("sparks", at, 0.6); else if (def.bursts) this.onEffect?.(def.bursts, at, 1);
    if (def.cry) this.audio.play(def.cry, { gain: 0.8, at });
    for (const c of def.contains ?? []) for (let i = 0; i < c.count; i++) {
      const s = this.trySpawn(c.item, at.clone().add(new THREE.Vector3(rnd(-0.2, 0.2) * Math.min(1, t.size), rnd(-0.35, 0.3) * Math.min(1, t.size), rnd(0, 0.25)).applyQuaternion(t.q1)), new THREE.Quaternion().random(), jitter(1.4).add(new THREE.Vector3(0, 1, 1.6).applyQuaternion(t.q1)));
      if (s) s.age = -0.1;
    }
  }

  private mark(p: Part, hit: Hit, energy: number): void {
    const c = this.centre(p), q = p.thing.q1.clone().multiply(p.quat), local = hit.point.clone().sub(c).applyQuaternion(q.clone().invert());
    if (p.def?.shape.kind !== "box") return;
    const half = p.def.shape.size.map((x) => x / 2), v = [local.x, local.y, local.z], n = [0, 0, 0];
    let axis = 0, best = -Infinity; v.forEach((x, k) => { const d = Math.abs(x) - half[k]; if (d > best) { best = d; axis = k; } });
    n[axis] = Math.sign(v[axis]) || 1; v[axis] = n[axis] * half[axis];
    const other = [0, 1, 2].filter((k) => k !== axis), room = Math.min(...other.map((k) => half[k] * 2)), size = Math.min(room * 0.95, 0.13 + 0.17 * Math.min(1, energy / 120));
    for (const k of other) { const lim = Math.max(0, half[k] - size * 0.5); v[k] = Math.max(-lim, Math.min(lim, v[k])); }
    const long = p.def.shape.size.indexOf(Math.max(...p.def.shape.size)), grain = new THREE.Vector3().setComponent(long, 1).applyQuaternion(q);
    this.decals.add(p.mat.mark!, new THREE.Vector3(...v).applyQuaternion(q).add(c), new THREE.Vector3(...n).applyQuaternion(q), size, this.anchor(p), grain);
  }

  private dent(p: Part, point: THREE.Vector3, dir: THREE.Vector3, depth: number, area: number): void {
    const inv = this.worldOf(p).invert(), at = point.clone().applyMatrix4(inv), d = dir.clone().transformDirection(inv), old = p.piece;
    const pos = old.position.slice(), nor = old.normal.slice(), R = 0.05 + Math.sqrt(area) * 0.9 + depth * 1.7;
    const v = new THREE.Vector3(); let moved = false;
    for (let i = 0; i < pos.length; i += 3) {
      const r = v.fromArray(pos, i).distanceTo(at) / R; if (r >= 1) continue;
      const k = depth * (1 - r * r) ** 2 * (1 + 0.25 * Math.sin(i * 1.7)); moved = true;
      pos[i] += d.x * k; pos[i + 1] += d.y * k; pos[i + 2] += d.z * k;
    }
    if (!moved) return;
    // Fresh normals, welded by position so flat panels stay flat and creases catch the light.
    const sums = new Map<string, THREE.Vector3>(), key = (i: number) => `${Math.round(old.position[i * 3] * 4e3)},${Math.round(old.position[i * 3 + 1] * 4e3)},${Math.round(old.position[i * 3 + 2] * 4e3)},${Math.round(old.normal[i * 3])}${Math.round(old.normal[i * 3 + 1])}${Math.round(old.normal[i * 3 + 2])}`;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let t = 0; t < old.index.length; t += 3) {
      const [i, j, k] = [old.index[t], old.index[t + 1], old.index[t + 2]]; a.fromArray(pos, i * 3); b.fromArray(pos, j * 3).sub(a); c.fromArray(pos, k * 3).sub(a); b.cross(c);
      for (const x of [i, j, k]) { const s = key(x), n = sums.get(s); if (n) n.add(b); else sums.set(s, b.clone()); }
    }
    for (let i = 0; i < pos.length / 3; i++) if (v.fromArray(pos, i * 3).distanceTo(at) < R * 1.4) { const n = sums.get(key(i))?.clone().normalize(); if (n && n.lengthSq() > 0.5) n.toArray(nor, i * 3); }
    p.piece = { ...old, position: pos, normal: nor }; p.ownPiece = true;
    this.render.reshape(p.slot, p.piece, p.look, p.front);
  }

  private crack(p: Part, point: THREE.Vector3, damage: number): void {
    p.pattern ??= this.takePattern(p);
    if (!p.pattern) return;
    p.locked = true; // the cracks you see are the edges it will break along
    const c = p.piece.centroid, reach = Math.min(1, Math.sqrt(p.piece.area) / 0.35);
    p.spots.push({ at: new THREE.Vector3(...this.toLocal(p, point)), radius: 0 });
    for (const s of p.spots) s.radius = Math.max(s.radius, (0.035 + 0.14 * Math.min(1, damage)) * reach);
    const seg = p.pattern.cracks, pos: number[] = [], a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), side = new THREE.Vector3(), mid = new THREE.Vector3(...c);
    const near = (v: THREE.Vector3) => Math.max(...p.spots.map((s) => 1 - s.at.distanceTo(v) / s.radius));
    for (let i = 0; i < seg.length; i += 9) {
      a.fromArray(seg, i); b.fromArray(seg, i + 3); n.fromArray(seg, i + 6);
      const wa = near(a), wb = near(b); if (wa <= 0 && wb <= 0) continue;
      side.copy(b).sub(a).cross(n).normalize();
      const quad = [a, b].flatMap((v, k) => { const w = 0.00022 + 0.00065 * Math.max(0, k ? wb : wa); return [w, -w].map((o) => v.clone().addScaledVector(side, o).addScaledVector(n, 0.00035).sub(mid)); });
      for (const k of [0, 1, 2, 2, 1, 3]) pos.push(quad[k].x, quad[k].y, quad[k].z);
    }
    this.dropCracks(p);
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    p.cracks = new THREE.Mesh(g, this.crackMat); p.cracks.renderOrder = 2; this.crackGroup.add(p.cracks); this.place(p.thing, 1);
  }
  private dropCracks(p: Part): void { if (!p.cracks) return; p.cracks.geometry.dispose(); this.crackGroup.remove(p.cracks); p.cracks = null; }

  // --- Breaking ---

  private shatter(p: Part, pattern: FractureResult, hit: Hit, severity: number): void {
    const t = p.thing, world = this.worldOf(p), q = t.q1.clone().multiply(p.quat), centre = new THREE.Vector3().setFromMatrixPosition(world), mat = p.mat, scale = Math.min(1.6, p.piece.radius / 0.2);
    const share = Number.isFinite(hit.mass) ? hit.mass / (hit.mass + p.mass * 0.45) : 0, drive = Math.min(26, hit.speed) * share * tune("push") * (0.35 + 0.65 * mat.burst), falloff = (0.05 + 0.085 * severity) * Math.max(0.6, scale), burst = (0.5 + 3.4 * severity) * tune("spread") * mat.burst;
    this.flurry += 0.4 + severity * Math.min(1.5, scale);
    this.open(t);
    const attached = t.parts.length > 1 ? this.velocityAt(t, centre) : null, lin = attached ?? vec(t.body.linvel()), ang = vec(t.body.angvel());
    this.uncollide(p); t.parts.splice(t.parts.indexOf(p), 1); this.dropCracks(p); this.render.remove(p.slot);
    const made: Part[] = [], mid = new THREE.Vector3(...p.piece.centroid);
    // Only so many new bodies at a time. The biggest pieces get them; the rest fly off as crumbs.
    let allowed = Math.max(4, Math.floor(this.maxBodies * 1.35 - this.live.size));
    for (const f of [...pattern.pieces].sort((a, b) => b.radius - a.radius)) {
      const offset = new THREE.Vector3(...f.centroid).sub(mid).applyQuaternion(q), at = centre.clone().add(offset), away = at.clone().sub(hit.point), d = away.length(), near = Math.exp(-Math.max(0, d - 0.015) / falloff);
      // Inherit the object's own motion, then the blow, then a burst away from the impact and out from the middle.
      const v = lin.clone().add(ang.clone().cross(offset)).addScaledVector(hit.dir, drive * near * rnd(0.72, 1.08)).addScaledVector(away.normalize(), burst * (0.25 + near) * rnd(0.5, 1.3));
      const out = offset.clone().setY(0); if (out.lengthSq() > 1e-6) v.addScaledVector(out.normalize(), burst * 0.42 * rnd(0.3, 1.2));
      v.y += burst * near * rnd(0, 0.55); v.add(jitter(0.12 + 0.5 * severity * near));
      const s = this.addShard(f, p, at, q, v, jitter((3 + 26 * near * mat.burst + 8 * severity) * tune("spin") * Math.min(1, 0.06 / f.radius)).add(ang), 0, allowed > 0);
      if (s) { made.push(s); allowed--; }
    }
    made.sort((a, b) => b.piece.area - a.piece.area).slice(0, 12).forEach((s) => this.prepareShard(s)); // the biggest will break again when they land
    this.spray(mat, hit.point, hit.dir.clone().multiplyScalar(0.3 + drive * 0.12), Math.round((36 + 150 * severity) * mat.chips.amount * Math.min(1, 0.4 + scale * 0.6)), 1.6 + 3 * severity, 0.03 * Math.max(1, scale * 1.5));
    const puffs = Math.min(46, Math.round((9 + 20 * severity) * tune("dust") * mat.dust));
    DUST.set(mat.dustColor);
    for (let i = 0; i < puffs; i++) this.dust.spawn(hit.point.clone().add(jitter(0.06 * Math.max(1, scale))), hit.dir.clone().multiplyScalar(rnd(0.1, 1) * (0.6 + drive * 0.2)).add(jitter(0.7)), rnd(0.09, 0.26) * (mat.dust > 1.5 ? 1.5 : 1), rnd(0.05, 0.15), rnd(0.8, 2.4), DUST);
    if (mat === MATERIALS.melon && t.id === "watermelon") for (let i = 0; i < 4; i++) this.decals.add("pulp", new THREE.Vector3(centre.x + rnd(-0.7, 0.7), 0, centre.z + rnd(-0.7, 0.7)), UP, rnd(0.12, 0.34));
    if (!t.parts.length) this.remove(t);
    this.onBreak?.({ root: t.root, name: t.def?.name ?? "Something", price: t.def ? Math.max(1, Math.round((t.def.price * Math.max(0.15, p.mass / Math.max(p.mass, t.mass + p.mass))))) : 0, def: t.def, at: centre, severity, mat });
  }

  private addShard(f: { id: number } & PieceMesh, from: Part, at: THREE.Vector3, q: THREE.Quaternion, v: THREE.Vector3, w: THREE.Vector3, depth: number, solid = this.live.size < this.maxBodies * 1.35): Part | null {
    const mass = Math.max(f.volume, f.area * 0.0004) * from.mat.density;
    const crowded = !solid;
    if (crowded || f.radius < 0.0075 || (mass < 0.0006 && f.radius < 0.02)) { this.chips.spawn(at, v, Math.min(crowded ? 0.018 : 0.007, Math.max(0.0015, f.radius * 0.6)), CHIP.set(from.mat.chips.colors[0])); this.fracture.release([f.id]); return null; }
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(at.x, at.y, at.z).setRotation(q).setAngularDamping(0.25).setLinearDamping(0.04));
    const t = this.blank(body, at, q, null, "");
    const p = this.addPart(t, { piece: f, source: f.id, mat: from.mat, look: from.look, front: from.front, def: null, pos: new THREE.Vector3(), quat: new THREE.Quaternion(), mass, strength: 1, tough: depth >= REBREAK_DEPTH ? Infinity : shardBreakEnergy(f.area, from.mat), depth });
    body.setLinvel(v, true); body.setAngvel(w, true); body.setSoftCcdPrediction(0.05);
    this.all.add(t); this.live.add(t); this.place(t, 1);
    return p;
  }

  private prepareShard(p: Part): void {
    if (p.asked || p.tough === Infinity) return; p.asked = 1; const epoch = this.epoch;
    void this.fracture.fracture(p.source, { ...this.patternFor(p, null, 0), concentration: 1, radial: false, count: Math.min(7, Math.round(rnd(2, 3.4) + p.piece.area / 0.012)) }).then((r) => { if (epoch === this.epoch && this.all.has(p.thing) && !p.thing.frozen) p.pattern = r; else this.drop(r); }, trouble);
  }

  private rebreak(p: Part, vel: THREE.Vector3, point: THREE.Vector3): void {
    const kids = p.pattern!, t = p.thing, ang = vec(t.body.angvel()), centre = t.p1.clone(), q = t.q1.clone(); p.pattern = null;
    this.remove(t);
    for (const f of kids.pieces) {
      const off = new THREE.Vector3(...f.centroid).sub(new THREE.Vector3(...p.piece.centroid)).applyQuaternion(q), at = centre.clone().add(off);
      const s = this.addShard(f, p, at, q, vel.clone().add(ang.clone().cross(off).multiplyScalar(0.6)).addScaledVector(at.clone().sub(point).normalize(), rnd(0.2, 1.1) * tune("spread") * p.mat.burst), ang.clone().multiplyScalar(0.6).add(jitter(7)), p.depth + 1);
      if (s) this.prepareShard(s);
    }
    this.spray(p.mat, point, UP, 9, 1); if (p.mat.dust > 0.2) this.dust.spawn(point, jitter(0.25), rnd(0.07, 0.14), 0.07, rnd(0.6, 1.4), DUST.set(p.mat.dustColor));
  }

  spray(mat: MaterialDef, at: THREE.Vector3, dir: THREE.Vector3, n: number, speed: number, spread = 0.01): void {
    const { colors, long } = mat.chips;
    for (let i = 0; i < n * tune("chips"); i++) this.chips.spawn(at.clone().add(jitter(spread)), dir.clone().multiplyScalar(rnd(-0.2, 1) * speed).add(jitter(0.75 * speed)), (long ? 0.003 : 0.0014) + (long ? 0.011 : 0.0052) * Math.random() ** 3, CHIP.set(colors[Math.floor(Math.random() * colors.length)]), long);
  }

  // --- Tidying ---

  /** Bits of things: shards, and small parts that have come off. Whole items are never touched. */
  private loose(t: Thing): boolean { return !t.held && !t.hung && !((this.due.size || this.cuts.size) && t.parts.some((p) => this.due.has(p) || this.cuts.has(p))) && (!t.def || (t.opened && t.parts.length <= 3 && t.mass < 12)); }

  /**
   * Keeps the physics small. Pieces that have stopped become scenery at once; if there are still too many, the oldest
   * and smallest go next, and tiny ones still in the air carry on as crumbs. Nothing visibly disappears.
   * Only call this between physics steps: it may retire anything, including something half way through breaking.
   */
  tidy(dt: number): void {
    const spare: { t: Thing; v: number; score: number }[] = [];
    for (const t of [...this.live]) {
      if (!this.loose(t)) continue;
      const v = t.still ? 0 : Math.sqrt(sq(t.body.linvel())), w = t.still ? 0 : Math.sqrt(sq(t.body.angvel()));
      t.calm = v < 0.14 && w < 1.6 ? t.calm + dt : 0;
      if (t.age > 0.8 && (t.calm > 0.3 || (t.still && t.age > 1))) { this.freeze(t); continue; }
      spare.push({ t, v, score: t.age - t.size * 6 - v });
    }
    let over = this.live.size - this.maxBodies; if (over <= 0) return;
    spare.sort((a, b) => b.score - a.score);
    for (const { t, v } of spare) {
      if (over <= 0) break;
      if (v < 0.7 && t.age > 0.5) this.freeze(t);
      else if (!t.def && t.size < 0.03) { this.chips.spawn(t.p1, vec(t.body.linvel()), Math.min(0.012, t.size * 0.55), CHIP.set(t.parts[0].mat.chips.colors[0])); this.remove(t); }
      else continue;
      over--;
    }
  }

  private freeze(t: Thing): void {
    this.place(t, 1); t.rest = null;
    if (t.p1.y > 0.07) {
      const hit = this.world.castRay(new RAPIER.Ray(t.p1, DOWN), t.size + 0.08, true, undefined, GROUPS.aim, undefined, t.body), on = hit && this.byCollider.get(hit.collider.handle)?.thing;
      if (on) t.rest = { on, p: on.p1.clone(), q: on.q1.clone() };
    }
    for (const p of t.parts) { for (const c of p.colliders) this.byCollider.delete(c.handle); p.colliders = []; if (p.piece.radius < 0.06) this.freeWorker(p); }
    this.world.removeRigidBody(t.body); t.frozen = true; this.live.delete(t);
  }

  /** Scenery becomes real again: picked up, trodden on, or its support has gone. */
  thaw(t: Thing): void {
    if (!t.frozen) return;
    t.body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(t.p1.x, t.p1.y, t.p1.z).setRotation(t.q1).setAngularDamping(0.3).setLinearDamping(0.04));
    t.frozen = t.still = false; t.calm = 0; t.rest = null; t.mass = t.size = 0; t.p0.copy(t.p1); t.q0.copy(t.q1); t.age = Math.min(t.age, 0.4); this.live.add(t);
    for (const p of t.parts) this.collide(p);
  }
  /** Pieces lying on something that has since moved or broken fall down: small ones as crumbs, the rest a few at a time. */
  dropUnsupported(): void {
    let room = Math.max(8, Math.floor((this.maxBodies - this.live.size) / 2));
    for (const t of [...this.all]) {
      const r = t.rest; if (!t.frozen || !r) continue;
      if (this.all.has(r.on) && r.on.p1.distanceToSquared(r.p) < 2e-4 && Math.abs(r.on.q1.dot(r.q)) > 0.9998) continue;
      if (!t.def && t.size < 0.04) { this.chips.spawn(t.p1, jitter(0.2), Math.min(0.014, t.size * 0.55), CHIP.set(t.parts[0].mat.chips.colors[0])); this.remove(t); }
      else if (room-- > 0) this.thaw(t);
    }
  }
  /** The nearest piece of scenery along a line of sight, so even settled shards can be picked up. */
  findScenery(from: THREE.Vector3, dir: THREE.Vector3, far: number): Thing | null {
    let best: Thing | null = null, near = far;
    for (const t of this.all) { if (!t.frozen) continue; PP.copy(t.p1).sub(from); const along = PP.dot(dir); if (along < 0.2 || along > near) continue; if (PP.addScaledVector(dir, -along).length() < Math.max(0.05, t.size * 0.7)) { best = t; near = along; } }
    return best;
  }
  wakeScenery(most: number): void { let n = 0; for (const t of [...this.all].reverse()) if (t.frozen && n++ < most) this.thaw(t); }

  private freeWorker(p: Part): void { if (typeof p.source === "number") this.fracture.release([p.source]); if (p.pattern) { this.drop(p.pattern); p.pattern = null; } }

  remove(t: Thing, keep = true): void {
    if (!this.all.delete(t)) return; this.live.delete(t);
    for (const p of t.parts) { for (const c of p.colliders) this.byCollider.delete(c.handle); this.dropCracks(p); this.freeWorker(p); this.render.remove(p.slot, keep); }
    if (!t.frozen) this.world.removeRigidBody(t.body);
  }
  /** Shards and loose bits only. Whole things stay. */
  sweepDebris(): void { for (const t of [...this.all]) if (!t.def || t.opened) this.remove(t); this.chips.clear(); }
  clear(): void { this.epoch++; this.due.clear(); this.cuts.clear(); for (const t of [...this.all]) this.remove(t, false); this.render.forget(); this.chips.clear(); this.dust.clear(); this.decals.clear(); }

  /** Pieces near your feet, for crunching. */
  underfoot(at: THREE.Vector3): { count: number; mat: MaterialDef | null } {
    let count = 0, mat: MaterialDef | null = null;
    for (const t of this.all) { if (t.def || Math.abs(t.p1.y) > 0.12) continue; const dx = t.p1.x - at.x, dz = t.p1.z - at.z; if (dx * dx + dz * dz > 0.09) continue; count++; mat = t.parts[0].mat; if (t.frozen && count < 7 && this.live.size < this.maxBodies) this.thaw(t); if (!t.frozen) t.body.applyImpulse({ x: dx * t.mass * 4, y: t.mass * 0.7, z: dz * t.mass * 4 }, true); }
    return { count, mat };
  }
  /** Heavy hits make nearby delicate things tremble. */
  rattle(at: THREE.Vector3, power: number): void {
    for (const t of this.all) {
      if (!t.def || t.frozen || t.hung || t.mass > 6) continue; const d = t.p1.distanceTo(at); if (d > 2.4 || d < 0.01) continue;
      const k = (power * (1 - d / 2.4)) / (1 + t.mass * 0.4); t.body.applyTorqueImpulse(jitter(0.012 * k * t.mass), true);
      const m = t.parts[0].mat; if (k > 0.25 && (m === MATERIALS.glass || m === MATERIALS.ceramic)) this.audio.play(m.sounds.hit, { gain: 0.09 * k, at: t.p1, bus: "debris", rate: 1.25, delay: rnd(0.02, 0.12) });
    }
  }

  /** Lets a freshly filled room find its feet before anyone sees it, then puts everything to rest. */
  settle(steps = 90): void {
    for (let i = 0; i < steps; i++) this.world.step();
    for (const t of this.all) {
      if (t.frozen) continue; t.p1.copy(t.body.translation() as THREE.Vector3); t.q1.copy(t.body.rotation() as THREE.Quaternion); t.p0.copy(t.p1); t.q0.copy(t.q1); t.age = Math.max(t.age, 1);
      if (t.hung) continue; t.body.setLinvel({ x: 0, y: 0, z: 0 }, false); t.body.setAngvel({ x: 0, y: 0, z: 0 }, false); t.body.sleep(); t.still = true;
    }
  }

  // --- Every physics step ---

  beforeStep(): void {
    this.landings = 0;
    for (const t of this.live) {
      t.still = t.body.isSleeping() || t.hung; if (t.still) continue;
      t.before.copy(t.body.linvel() as THREE.Vector3); t.spin.copy(t.body.angvel() as THREE.Vector3); t.p0.copy(t.p1); t.q0.copy(t.q1);
    }
  }

  afterStep(now: number, gravity: number): void {
    this.flurry *= 0.985;
    for (const t of this.live) {
      if (t.still) continue;
      t.age += PHYSICS_STEP; t.p1.copy(t.body.translation() as THREE.Vector3); t.q1.copy(t.body.rotation() as THREE.Quaternion);
      if (t.p1.y < -0.4 || t.p1.y > ROOM.h + 0.4 || Math.abs(t.p1.x) > ROOM.w / 2 + 0.2 || Math.abs(t.p1.z) > ROOM.d / 2 + 0.2) { // too fast for the walls: back inside, where it hit
        const inside = (v: number, half: number) => Math.max(-half, Math.min(half, v)); t.p1.set(inside(t.p1.x, ROOM.w / 2 - 0.15), Math.max(0.1, Math.min(ROOM.h - 0.2, t.p1.y)), inside(t.p1.z, ROOM.d / 2 - 0.15)); t.body.setTranslation(t.p1, true); t.body.setLinvel({ x: 0, y: 0, z: 0 }, true); continue;
      }
      DV.copy(t.body.linvel() as THREE.Vector3).sub(t.before); DV.y += gravity * PHYSICS_STEP;
      const dv = DV.length(); if (dv > 0.5 && t.age > 0.035 && now - t.lastSound > 0.06 && this.landings < 4) { this.landings++; t.lastSound = now; this.landSound(t, dv); }
    }
    this.collisions(); if (this.cuts.size) this.finishCuts();
  }

  /** Contacts report both parts and the force, so an anvil on a vase and a vase on the floor are the same sum. */
  private collisions(): void {
    const found: { a: Part | undefined; b: Part | undefined; speed: number; dir: THREE.Vector3; point: THREE.Vector3 }[] = [];
    this.events.drainContactForceEvents((e) => {
      const c1 = e.collider1(), c2 = e.collider2(), a = this.byCollider.get(c1), b = this.byCollider.get(c2);
      if (!a && !b) return; if (found.length > 24) return;
      // Cheap first: things that were barely moving cannot have hit anything.
      const fast = (p: Part | undefined) => (p && !p.thing.still ? p.thing.before.lengthSq() + p.thing.spin.lengthSq() * p.thing.size * p.thing.size : 0); if (fast(a) + fast(b) < 0.5) return;
      if ((a?.thing.age ?? 1) < 0.05 || (b?.thing.age ?? 1) < 0.05 || a?.thing.held || b?.thing.held) return;
      const mid = a && b ? this.centre(a.piece.radius < b.piece.radius ? a : b) : this.centre((a ?? b)!), vel = (p: Part | undefined) => p && !p.thing.still ? p.thing.before.clone().add(p.thing.spin.clone().cross(mid.clone().sub(p.thing.body.worldCom() as THREE.Vector3))) : new THREE.Vector3();
      const dir = vec(e.maxForceDirection()).normalize(), rel = vel(a).sub(vel(b)), speed = Math.abs(rel.dot(dir));
      if (speed < 0.9) return;
      let point = mid; const ca = this.world.getCollider(c1), cb = this.world.getCollider(c2);
      if (speed > 1.6 && ca && cb) this.world.contactPair(ca, cb, (m) => { const c = m.numSolverContacts() > 0 ? m.solverContactPoint(0) : null; if (c) point = vec(c); });
      found.push({ a, b, speed, dir: rel.dot(dir) > 0 ? dir : dir.negate(), point });
    });
    for (const f of found) {
      let broke = 0;
      for (const [p, other, sign] of [[f.a, f.b, -1], [f.b, f.a, 1]] as const) {
        if (!p || p.thing.frozen || !this.all.has(p.thing) || !p.thing.parts.includes(p) || p.mat.breakEnergy === Infinity && !p.mat.dent) continue;
        // `dir` is how `a` was moving relative to `b`; each side feels the other coming towards it.
        const dir = f.dir.clone().multiplyScalar(sign), mass = other ? Math.max(other.mass, other.thing.mass * 0.7) : Infinity, own = p.thing.mass;
        const e = 0.5 * (mass === Infinity ? own : (mass * own) / (mass + own)) * f.speed * f.speed;
        if (!p.def && p.thing.parts.length === 1) { if (e > p.tough && p.pattern) { this.rebreak(p, vec(p.thing.body.linvel()), f.point); this.sound(p.mat, "hit", f.point, 0.3, rnd(1.1, 1.4)); } continue; }
        if (e < p.mat.fatigueFloor * p.strength * 0.9) continue;
        // Being crushed against the floor is as bad as being thrown at it.
        const r = this.strike(p, { point: f.point, dir, speed: f.speed, mass: other ? mass * 1.6 : Infinity, area: other ? 0.002 : 0.0016 });
        if (r.state === "broken") { broke = Math.max(broke, 1); this.sound(p.mat, "break", f.point, 0.55 + 0.45 * r.severity); if (this.world.bodies.len() && other && !other.thing.frozen && this.all.has(other.thing) && !other.thing.hung) other.thing.body.setLinvel(other.thing.before.clone().multiplyScalar(0.86), true); }
        else if (r.added > 0.03) this.sound(p.mat, "hit", f.point, 0.25 + 0.5 * Math.min(1, r.added));
      }
      // Heavy things scar the room itself.
      const solo = f.a && f.b ? null : f.a ?? f.b; const solid = solo?.def && solo.mat === MATERIALS.solid;
      if (solid && !broke && 0.5 * solo.thing.mass * f.speed ** 2 > 28) { const n = f.dir.clone().negate().multiplyScalar(f.a ? 1 : -1); this.scar(f.point, snap(n), Math.min(1, (solo.thing.mass * f.speed ** 2) / 1500)); }
    }
  }

  /** A crater in the concrete, with crumbs and dust. */
  scar(point: THREE.Vector3, normal: THREE.Vector3, power: number): void {
    const n = normal.clone(), flat = point.clone(); if (n.y > 0.5) flat.y = 0;
    const { crumbs, dust, woodFloor } = this.crumbs; this.decals.add(woodFloor && n.y > 0.5 ? "wood" : "stone", flat, n, 0.07 + 0.36 * power);
    const mat = MATERIALS.plaster; DUST.set(dust);
    for (let i = 0; i < 5 + 26 * power; i++) this.chips.spawn(flat, n.clone().multiplyScalar(rnd(0.6, 1 + 3 * power)).add(jitter(0.9 + power)), 0.0015 + 0.009 * power * Math.random() ** 2, CHIP.set(crumbs[i % crumbs.length]));
    for (let i = 0; i < 4 + 14 * power * mat.dust * 0.5; i++) this.dust.spawn(flat, n.clone().multiplyScalar(rnd(0.2, 1)).add(jitter(0.5)), 0.08 + 0.16 * power, 0.1, rnd(0.7, 1.9), DUST);
  }

  sound(mat: MaterialDef, kind: "break" | "hit", at: THREE.Vector3, gain: number, rate = 1): void {
    const id: SoundId = mat.sounds[kind]; this.audio.play(id, { gain: gain * (kind === "break" ? tune("soundCrack") : 1), at, rate: rate * (mat.sounds.pitch ?? 1), bright: 0.5 + 0.5 * Math.min(1, gain) });
  }
  private landSound(t: Thing, dv: number): void {
    const big = t.parts.reduce((a, b) => (a.mass > b.mass ? a : b), t.parts[0]), size = t.parts.length > 1 ? t.size * 0.6 : big.piece.radius, force = Math.min(1, dv / 5.5), s = big.mat.sounds;
    this.audio.play(s.land[size < 0.025 ? 0 : size < 0.07 ? 1 : 2], { gain: (0.05 + 0.5 * force ** 1.3) * (0.4 + Math.min(1, size * 9)) * tune("soundTail"), at: t.p1, bus: t.def ? "impacts" : "debris", rate: (s.pitch ?? 1) * (1.2 - Math.min(0.55, size * 2.2)), bright: 0.45 + 0.55 * force });
    if (t.mass > 14 && force > 0.3) this.audio.play("thump", { gain: Math.min(1, 0.3 + (t.mass / 120) * force), at: t.p1 });
    if (t.id === "duck" && dv > 1.4) this.audio.play("squeak", { gain: 0.4 * force + 0.1, at: t.p1 });
  }

  private place(t: Thing, alpha: number): void {
    P.lerpVectors(t.p0, t.p1, alpha); Q.slerpQuaternions(t.q0, t.q1, alpha);
    for (const p of t.parts) { PP.copy(p.pos).applyQuaternion(Q).add(P); QQ.copy(Q).multiply(p.quat); this.render.place(p.slot, PP, QQ); if (p.cracks) { p.cracks.position.copy(PP); p.cracks.quaternion.copy(QQ); } }
  }
  sync(alpha: number): void { for (const t of this.live) if (!t.still || t.age < 0.2) this.place(t, alpha); }
  placeAll(): void { for (const t of this.all) this.place(t, 1); }

  /** Flat tops that crumbs can rest on. */
  surfaces(): { x: number; z: number; w: number; d: number; y: number }[] {
    const out = []; for (const t of this.all) { if (t.frozen || !t.def || Math.abs(t.q1.x) + Math.abs(t.q1.z) > 0.03) continue; for (const p of t.parts) { const s = p.def?.shape; if (s?.kind !== "box" || p.def?.rot || s.size[0] * s.size[2] < 0.1) continue; const c = this.centre(p), turned = Math.abs(t.q1.y) > 0.38 && Math.abs(t.q1.y) < 0.92; out.push({ x: c.x, z: c.z, w: s.size[turned ? 2 : 0] / 2, d: s.size[turned ? 0 : 2] / 2, y: c.y + s.size[1] / 2 }); } }
    return out;
  }
  stats(): Record<"things" | "shards" | "bodies" | "awake" | "parts", number> {
    let things = 0, shards = 0, bodies = 0, awake = 0, parts = 0; for (const t of this.all) { if (t.def) things++; else shards++; if (!t.frozen) { bodies++; if (!t.still) awake++; } parts += t.parts.length; }
    return { things, shards, bodies, awake, parts };
  }
}

/** Mortar holds bricks to every neighbour, not just the one below. */
function bondNeighbours(t: Thing): void {
  t.bonds = [];
  t.parts.forEach((a, i) => t.parts.slice(i + 1).forEach((b) => { const d = a.pos.clone().sub(b.pos); if (Math.abs(d.y) < 0.08 && Math.abs(d.x) < (Math.abs(d.y) > 0.03 ? 0.16 : 0.22)) t.bonds.push({ a, b, hold: 16, worn: 0 }); }));
}
function partPose(d: PartDef, piece: PieceMesh): { pos: THREE.Vector3; quat: THREE.Quaternion } {
  const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(d.rot ?? [0, 0, 0]))); return { quat, pos: new THREE.Vector3(...piece.centroid).applyQuaternion(quat).add(new THREE.Vector3(...d.at)) };
}
export async function loadModel(name: string): Promise<MeshSource> {
  const r = await fetch(`./assets/baked/${name}.bin`); if (!r.ok) throw new Error(`Missing model ${name}`);
  const b = await r.arrayBuffer(), [n, m] = new Uint32Array(b, 0, 2); let o = 8; const f = (k: number) => { const a = new Float32Array(b.slice(o, o + n * k * 4)); o += n * k * 4; return a; };
  return { position: f(3), normal: f(3), uv: f(2), index: new Uint32Array(b.slice(o, o + m * 4)) };
}
/** A shard can be swept away while its next break is being worked out. That is fine; anything else is not. */
const trouble = (e: unknown) => { if (!String(e).includes("Unknown fracture source")) console.error("Fracture failed", e); };
const DOWN = { x: 0, y: -1, z: 0 };
const sq = (v: { x: number; y: number; z: number }) => v.x * v.x + v.y * v.y + v.z * v.z;
const NOTHING: DamageResult = { damage: 0, state: "intact", severity: 0, added: 0 };
const DV = new THREE.Vector3(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), PP = new THREE.Vector3(), QQ = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1), M2 = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0), CHIP = new THREE.Color(), DUST = new THREE.Color();
const vec = (v: { x: number; y: number; z: number }) => new THREE.Vector3(v.x, v.y, v.z);
const snap = (n: THREE.Vector3) => { const a = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)], k = a.indexOf(Math.max(...a)); return new THREE.Vector3().setComponent(k, Math.sign(n.getComponent(k)) || 1); };
/** Random vector with a bell-shaped length. */
export function jitter(s: number): THREE.Vector3 { const r = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.15 * s; return new THREE.Vector3(r(), r(), r()); }
