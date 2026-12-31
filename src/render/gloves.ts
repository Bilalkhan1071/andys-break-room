import * as THREE from "three";
import { noise3 } from "../core/rng";

type P = readonly [number, number, number];

const capsule = (x: number, y: number, z: number, a: P, b: P, ra: number, rb = ra): number => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const px = x - a[0], py = y - a[1], pz = z - a[2];
  const t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t);
};
const blend = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

/**
 * A right-hand work glove gripping a handle. +Z runs along the tool to its tip, -Y points down the forearm,
 * +X is the back of the hand.
 */
function gloveDistance(x: number, y: number, z: number): number {
  let hand = 1;
  // Back of the hand: a padded slab from wrist to knuckles.
  const qx = Math.abs(x - 0.034) - 0.007, qy = Math.abs(y + 0.028) - 0.036, qz = Math.abs(z) - 0.028;
  hand = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - 0.0125;
  for (let i = 0; i < 4; i++) {
    const f = 0.034 - i * 0.0228, r = i === 3 ? 0.0104 : 0.0117, l = i === 3 ? 0.9 : 1;
    let finger = capsule(x, y, z, [0.034, 0.012, f], [0.02, 0.034 * l, f], r * 1.12, r * 1.08);
    finger = blend(finger, capsule(x, y, z, [0.02, 0.034 * l, f], [-0.012, 0.031 * l, f], r * 1.08, r), 0.004);
    finger = blend(finger, capsule(x, y, z, [-0.012, 0.031 * l, f], [-0.027, 0.004, f - 0.001], r), 0.004);
    finger = blend(finger, capsule(x, y, z, [-0.027, 0.004, f - 0.001], [-0.016, -0.017, f - 0.002], r, r * 0.92), 0.004);
    hand = blend(hand, finger, 0.0075);
  }
  let thumb = capsule(x, y, z, [0.03, -0.05, 0.022], [0.008, -0.036, 0.04], 0.0155, 0.0135);
  thumb = blend(thumb, capsule(x, y, z, [0.008, -0.036, 0.04], [-0.022, -0.02, 0.043], 0.0132, 0.0112), 0.005);
  hand = blend(hand, thumb, 0.011);
  const wrist = capsule(x, y, z, [0.032, -0.06, 0], [0.028, -0.076, 0], 0.03, 0.03);
  hand = blend(hand, wrist, 0.014);
  // Heavy finger seams and a little lumpiness, so it reads as worn leather.
  return hand + 0.0008 * noise3(x * 60, y * 60, z * 60, 5) + 0.0005 * noise3(x * 210, y * 210, z * 210, 6);
}

/** Naive surface nets: a smooth mesh from a distance function, with no lookup tables. */
function surfaceNet(f: (x: number, y: number, z: number) => number, lo: P, hi: P, h: number): THREE.BufferGeometry {
  const n = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k]) / h) + 1);
  const at = (i: number, j: number, k: number) => i + n[0] * (j + n[1] * k);
  const d = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) d[at(i, j, k)] = f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  const ids = new Int32Array(d.length).fill(-1);
  const pos: number[] = [], idx: number[] = [];
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    let count = 0, sx = 0, sy = 0, sz = 0;
    for (let e = 0; e < 12; e++) {
      const axis = e >> 2, u = e & 1, v = (e >> 1) & 1;
      const o = axis === 0 ? [0, u, v] : axis === 1 ? [u, 0, v] : [u, v, 0];
      const p = [...o]; p[axis] = 1;
      const a = d[at(i + o[0], j + o[1], k + o[2])], b = d[at(i + p[0], j + p[1], k + p[2])];
      if (a < 0 === b < 0) continue;
      const t = a / (a - b);
      sx += o[0] + (p[0] - o[0]) * t; sy += o[1] + (p[1] - o[1]) * t; sz += o[2] + (p[2] - o[2]) * t; count++;
    }
    if (!count) continue;
    ids[at(i, j, k)] = pos.length / 3;
    pos.push(lo[0] + (i + sx / count) * h, lo[1] + (j + sy / count) * h, lo[2] + (k + sz / count) * h);
  }
  const quad = (a: number, b: number, c: number, e: number, flip: boolean) => {
    if (Math.min(a, b, c, e) < 0) return;
    if (flip) idx.push(a, c, b, b, c, e); else idx.push(a, b, c, b, e, c);
  };
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const s = d[at(i, j, k)] < 0;
    if (s !== d[at(i + 1, j, k)] < 0) quad(ids[at(i, j - 1, k - 1)], ids[at(i, j, k - 1)], ids[at(i, j - 1, k)], ids[at(i, j, k)], !s);
    if (s !== d[at(i, j + 1, k)] < 0) quad(ids[at(i - 1, j, k - 1)], ids[at(i, j, k - 1)], ids[at(i - 1, j, k)], ids[at(i, j, k)], s);
    if (s !== d[at(i, j, k + 1)] < 0) quad(ids[at(i - 1, j - 1, k)], ids[at(i, j - 1, k)], ids[at(i - 1, j, k)], ids[at(i, j, k)], !s);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function paintGlove(g: THREE.BufferGeometry): void {
  const p = g.getAttribute("position"), n = g.getAttribute("normal"), col = new Float32Array(p.count * 3), uv = new Float32Array(p.count * 2);
  const leather = new THREE.Color("#8f7455"), worn = new THREE.Color("#5b4936"), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const grime = 0.5 + 0.5 * noise3(x * 45, y * 45, z * 45, 9) + 0.3 * noise3(x * 230, y * 230, z * 230, 3);
    // Creases are dark: compare the open space just off the surface with what a flat surface would have.
    const reach = 0.009, open = Math.min(1, Math.max(0, gloveDistance(x + n.getX(i) * reach, y + n.getY(i) * reach, z + n.getZ(i) * reach) / reach));
    c.copy(leather).lerp(worn, Math.min(1, Math.max(0, grime * 0.8))).multiplyScalar(0.22 + 0.78 * open ** 1.6);
    col.set([c.r, c.g, c.b], i * 3);
    uv.set([(x + z) * 9, (y + z * 0.3) * 9], i * 2);
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

function mirrorX(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const m = g.clone();
  m.scale(-1, 1, 1);
  const i = m.getIndex()!;
  for (let t = 0; t < i.count; t += 3) { const a = i.getX(t); i.setX(t, i.getX(t + 1)); i.setX(t + 1, a); }
  m.computeVertexNormals();
  return m;
}

function sleeveGeometry(): THREE.BufferGeometry {
  // Down the outside, over a turned hem, and a short way back inside.
  const line: [number, number][] = [[0.0445, 0.07], [0.0465, 0.012], [0.049, 0], [0.0525, 0.001], [0.0535, 0.012], [0.053, 0.05], [0.0505, 0.058]];
  for (let i = 1; i <= 46; i++) line.push([0.0508 + 0.017 * (i / 46), 0.058 + (0.942 * i) / 46]);
  const g = new THREE.LatheGeometry(line.map(([r, y]) => new THREE.Vector2(r, y)), 44), p = g.getAttribute("position"), uv = g.getAttribute("uv");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), soft = Math.min(1, Math.max(0, (y - 0.05) / 0.1));
    const fold = 1 + soft * (0.09 * noise3(x * 30, y * 13, z * 30, 2) + 0.075 * Math.sin(y * 52 + 5 * noise3(x * 16, y * 6, z * 16, 4)) * (0.55 + 0.45 * Math.sin(Math.atan2(z, x) + 1)));
    p.setXYZ(i, x * fold, y, z * fold);
    uv.setXY(i, uv.getX(i) * 3, y * 4.4);
  }
  g.computeVertexNormals();
  return g;
}

/** Brushed flannel check. */
function flannel(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const x = c.getContext("2d")!;
  x.fillStyle = "#6b2722"; x.fillRect(0, 0, 256, 256);
  x.fillStyle = "rgba(16,17,21,.62)"; x.fillRect(0, 0, 118, 256); x.fillRect(0, 0, 256, 118);
  x.fillStyle = "rgba(205,190,160,.4)"; x.fillRect(184, 0, 7, 256); x.fillRect(0, 184, 256, 7);
  for (let i = 0; i < 5200; i++) { x.fillStyle = i % 2 ? "rgba(255,240,220,.05)" : "rgba(0,0,0,.09)"; x.fillRect((i * 97) % 256, (i * 61.7) % 256, 1 + (i % 4), 1); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

function weave(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const x = c.getContext("2d")!;
  x.fillStyle = "#8080ff"; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 128; i += 4) for (let j = 0; j < 128; j += 4) {
    const up = ((i + j) / 4) % 2;
    x.fillStyle = up ? "#9c7af4" : "#648af4"; x.fillRect(i, j, 2, 4);
    x.fillStyle = up ? "#7a9cf4" : "#8a64f4"; x.fillRect(i + 2, j, 2, 2);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; return t;
}

/** Rubber-soled work boot and jeans, for kicking. +Y points out along the kick. */
function bootDistance(x: number, y: number, z: number): number {
  let d = capsule(x, y, z, [0, -0.02, 0], [0, -0.03, 0.17], 0.042, 0.039);
  d = blend(d, capsule(x, y, z, [0, -0.02, -0.015], [0, -0.2, -0.01], 0.044, 0.05), 0.03);
  const sole = Math.max(Math.hypot(Math.max(0, Math.abs(x) - 0.024), Math.max(0, Math.abs(z - 0.075) - 0.105)) - 0.021, Math.abs(y - 0.022) - 0.012);
  return Math.min(d, sole) + 0.0007 * noise3(x * 90, y * 90, z * 90, 4);
}

const ELBOWS = { right: new THREE.Vector3(0.44, -0.62, 0.12), left: new THREE.Vector3(-0.32, -0.66, 0.1) };
type Side = "right" | "left";
interface Hand { hand: THREE.Mesh; sleeve: THREE.Mesh; side: 1 | -1 }

/** Two gloved hands and forearms that follow whatever they are doing, and a boot. */
export class Arms {
  readonly group = new THREE.Group();
  readonly boot = new THREE.Group();
  private readonly hands: Record<Side, Hand>;

  constructor() {
    const right = surfaceNet(gloveDistance, [-0.052, -0.162, -0.066], [0.088, 0.062, 0.076], 0.0031);
    paintGlove(right);
    const leather = new THREE.MeshStandardMaterial({ vertexColors: true, color: "#8f8a84", roughness: 0.82, normalMap: weave(), normalScale: new THREE.Vector2(0.18, 0.18) });
    const cloth = new THREE.MeshStandardMaterial({ map: flannel(), color: "#77736f", roughness: 1, side: THREE.DoubleSide }), sleeve = sleeveGeometry();
    this.hands = { right: { hand: new THREE.Mesh(right, leather), sleeve: new THREE.Mesh(sleeve, cloth), side: 1 }, left: { hand: new THREE.Mesh(mirrorX(right), leather), sleeve: new THREE.Mesh(sleeve, cloth), side: -1 } };
    for (const h of Object.values(this.hands)) { h.hand.castShadow = h.sleeve.castShadow = true; h.hand.frustumCulled = h.sleeve.frustumCulled = false; this.group.add(h.hand, h.sleeve); }
    const shoe = new THREE.Mesh(surfaceNet(bootDistance, [-0.07, -0.26, -0.08], [0.07, 0.05, 0.24], 0.005), new THREE.MeshStandardMaterial({ color: "#5a3f28", roughness: 0.7 }));
    const leg = new THREE.Mesh(sleeve, new THREE.MeshStandardMaterial({ color: "#2f4058", roughness: 1, side: THREE.DoubleSide })); leg.scale.set(1.35, 1, 1.35); leg.position.set(0, -0.13, -0.01); leg.rotation.x = Math.PI;
    shoe.castShadow = leg.castShadow = true; this.boot.add(shoe, leg); this.boot.visible = false; this.group.add(this.boot);
  }

  private set(side: Side, at: THREE.Vector3, x: THREE.Vector3, y: THREE.Vector3, z: THREE.Vector3): void {
    const h = this.hands[side]; h.hand.visible = h.sleeve.visible = true;
    h.hand.position.copy(at); h.hand.quaternion.setFromRotationMatrix(M.makeBasis(x, y, z));
    A.set(0.028 * h.side, -0.076, 0).applyQuaternion(h.hand.quaternion).add(at);
    h.sleeve.position.copy(A); Y.copy(ELBOWS[side]).sub(A);
    h.sleeve.scale.set(1, Math.max(0.2, Y.length() + 0.12), 1); h.sleeve.quaternion.setFromUnitVectors(UP, Y.normalize());
  }
  glove(): THREE.Object3D { const g = new THREE.Mesh(this.hands.right.hand.geometry, this.hands.right.hand.material); g.rotation.set(0.3, -0.7, 0.4); return g; }
  hide(side?: Side): void { for (const s of side ? [side] : (["left", "right"] as const)) this.hands[s].hand.visible = this.hands[s].sleeve.visible = false; }

  /** Closed round a handle that points along `dir`. All in camera space. */
  grip(side: Side, at: THREE.Vector3, dir: THREE.Vector3): void {
    Y.copy(at).sub(ELBOWS[side]); Y.addScaledVector(dir, -Y.dot(dir));
    if (Y.lengthSq() < 1e-5) Y.set(0, 0, -1).addScaledVector(dir, dir.z);
    Y.normalize(); X.crossVectors(Y, dir).normalize(); this.set(side, at, X.clone(), Y.clone(), dir);
  }
  /** Knuckles first along `dir`; roll 0 is palm down, 1 is thumb up. */
  fist(side: Side, at: THREE.Vector3, dir: THREE.Vector3, roll = 0): void {
    const s = this.hands[side].side; Y.copy(dir).normalize(); X.set(s * roll, s * (1 - roll), 0); X.addScaledVector(Y, -X.dot(Y)).normalize();
    const z = new THREE.Vector3().crossVectors(X, Y); this.set(side, at, X.clone(), Y.clone(), z);
  }
}
const A = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), M = new THREE.Matrix4();
