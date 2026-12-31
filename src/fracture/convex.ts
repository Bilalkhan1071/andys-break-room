/**
 * Convex fracture: exact breaking of solid blocks and flat panes by cutting with planes.
 * Every piece stays convex, so its collision shape is perfect. Pure code, shared by the worker and tests.
 */
import { makeRng, range, type Rng } from "../core/rng";
import { supportPoints, type PieceMesh, type SeedPattern, type V3 } from "./shell";

/** x, y, z, u, v, and for rounded things a smooth normal */
type Vert = number[];
interface Face {
  v: Vert[];
  /** 0 finished surface, 1 broken, 2 printed front. */
  kind: 0 | 1 | 2;
  /** When a hot blade made this face, in seconds of game time. */
  hot?: number;
  /** Per edge v[i] -> v[i+1]: made by a crack? */
  cut: boolean[];
  n: V3;
}
export interface Solid { faces: Face[]; /** Turned on a lathe: cut faces show rings from skin to core. */ round?: boolean }
export interface BoxShape { size: V3; /** Print one picture across the +z face. */ front?: boolean }

export function boxSolid({ size, front }: BoxShape): Solid {
  const h = size.map((x) => x / 2) as V3;
  const faces: Face[] = [];
  for (let axis = 0; axis < 3; axis++) for (const s of [-1, 1]) {
    let a = (axis + 1) % 3, b = (axis + 2) % 3;
    if (size[a] < size[b]) [a, b] = [b, a]; // textures run their grain along the long side
    const printed = !!front && axis === 2 && s === 1;
    if (printed) { a = 0; b = 1; }
    const corner = (i: number, j: number): Vert => {
      const p: V3 = [0, 0, 0]; p[axis] = s * h[axis]; p[a] = i * h[a]; p[b] = j * h[b];
      return [...p, printed ? (i + 1) / 2 : p[a] + size[1] * 3.7 * (axis + 1), printed ? (j + 1) / 2 : p[b] + size[0] * 2.3];
    };
    let v = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
    const n: V3 = [0, 0, 0]; n[axis] = s;
    if (dot(normalOf(v), n) < 0) v = v.reverse();
    faces.push({ v, kind: printed ? 2 : 0, cut: v.map(() => false), n });
  }
  return { faces };
}

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crossV = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function normalOf(v: Vert[]): V3 {
  const n: V3 = [0, 0, 0];
  for (let i = 1; i < v.length - 1; i++) {
    const c = crossV([v[i][0] - v[0][0], v[i][1] - v[0][1], v[i][2] - v[0][2]], [v[i + 1][0] - v[0][0], v[i + 1][1] - v[0][1], v[i + 1][2] - v[0][2]]);
    n[0] += c[0]; n[1] += c[1]; n[2] += c[2];
  }
  return n;
}

/** Keeps the part where dot(n, p) <= d and closes the hole with a broken face. */
export function slice(s: Solid, n: V3, d: number, hot?: number): Solid | null {
  const l = Math.hypot(...n); n = [n[0] / l, n[1] / l, n[2] / l]; d /= l;
  const faces: Face[] = [], rim: Vert[] = [];
  for (const f of s.faces) {
    const side = f.v.map((p) => { const x = n[0] * p[0] + n[1] * p[1] + n[2] * p[2] - d; return Math.abs(x) < 1e-7 ? -1e-9 : x; });
    const v: Vert[] = [], cut: boolean[] = [];
    f.v.forEach((p, i) => {
      const j = (i + 1) % f.v.length, a = side[i], b = side[j];
      if (a <= 0) { v.push(p); cut.push(f.cut[i]); }
      if (a <= 0 !== b <= 0) {
        const t = a / (a - b), m = p.map((x, k) => x + (f.v[j][k] - x) * t) as Vert;
        v.push(m); cut.push(a <= 0 ? true : f.cut[i]); rim.push(m);
      }
    });
    if (v.length >= 3) faces.push({ ...f, v, cut });
  }
  if (!faces.length) return null;
  if (rim.length >= 3) {
    const c: V3 = [0, 0, 0]; for (const p of rim) for (let k = 0; k < 3; k++) c[k] += p[k] / rim.length;
    const e: V3 = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], x = crossV(e, n), xl = Math.hypot(...x), ax: V3 = [x[0] / xl, x[1] / xl, x[2] / xl], ay = crossV(n, ax);
    const pts = rim.map((p) => { const q: V3 = [p[0] - c[0], p[1] - c[1], p[2] - c[2]], u = dot(q, ax), w = dot(q, ay); return { p: [p[0], p[1], p[2], u, w] as Vert, a: Math.atan2(w, u) }; }).sort((a, b) => a.a - b.a);
    const v: Vert[] = [];
    for (const { p } of pts) { const q = v[v.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 1e-7) v.push(p); }
    if (v.length > 1 && Math.hypot(v[0][0] - v[v.length - 1][0], v[0][1] - v[v.length - 1][1], v[0][2] - v[v.length - 1][2]) < 1e-7) v.pop();
    if (v.length >= 3) faces.push({ v, kind: 1, cut: v.map(() => true), n, ...(hot !== undefined && { hot }) });
  }
  return { ...s, faces };
}

function bounds(s: Solid): { lo: V3; hi: V3 } {
  const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const f of s.faces) for (const p of f.v) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
  return { lo, hi };
}

function placeSeeds(s: Solid, pattern: SeedPattern, rng: Rng): V3[] {
  const { lo, hi } = bounds(s), size = hi.map((x, k) => x - lo[k]) as V3, thin = size.indexOf(Math.min(...size));
  const inside = (p: V3) => s.faces.every((f) => dot(f.n, [p[0] - f.v[0][0], p[1] - f.v[0][1], p[2] - f.v[0][2]]) <= 1e-9);
  const seeds: V3[] = [], big = Math.max(...size);
  if (pattern.radial && pattern.impact) {
    const a = (thin + 1) % 3, b = (thin + 2) % 3, mid = (lo[thin] + hi[thin]) / 2, im = pattern.impact;
    const rays = Math.max(6, Math.round(Math.sqrt(pattern.count) * 1.75)), rings = Math.max(2, Math.round(pattern.count / rays));
    const turn = rng() * 7, angles = Array.from({ length: rays }, (_, i) => turn + ((i + range(rng, -0.32, 0.32)) / rays) * Math.PI * 2);
    for (let r = 0; r < rings; r++) {
      const reach = 0.012 + big * 0.8 * ((r + 0.5) / rings) ** 2.1;
      for (const ang of angles) {
        const p: V3 = [0, 0, 0], rr = reach * range(rng, 0.72, 1.28), w = ang + range(rng, -0.09, 0.09);
        p[thin] = mid; p[a] = im[a] + Math.cos(w) * rr; p[b] = im[b] + Math.sin(w) * rr;
        if (inside(p)) seeds.push(p);
      }
    }
    if (seeds.length > 3) return seeds;
    seeds.length = 0;
  }
  const g = pattern.grain ?? [1, 1, 1];
  const gd = (p: V3, q: V3) => Math.hypot((p[0] - q[0]) * g[0], (p[1] - q[1]) * g[1], (p[2] - q[2]) * g[2]);
  let scale = big * 0.6, misses = 0, tries = 0;
  while (seeds.length < pattern.count && tries++ < 6000) {
    const p = lo.map((x, k) => (k === thin && size[k] < big * 0.12 ? (x + hi[k]) / 2 : range(rng, x, hi[k]))) as V3;
    if (!inside(p)) continue;
    const near = pattern.impact ? Math.min(1, Math.hypot(p[0] - pattern.impact[0], p[1] - pattern.impact[1], p[2] - pattern.impact[2]) / (big * 0.5)) : 1;
    const r = scale * (1 / pattern.concentration + (1 - 1 / pattern.concentration) * near);
    if (seeds.every((q) => gd(p, q) > r)) { seeds.push(p); misses = 0; } else if (++misses > 20) { scale *= 0.88; misses = 0; }
  }
  return seeds;
}

export function fractureSolid(s: Solid, pattern: SeedPattern): Solid[] {
  const rng = makeRng(pattern.seed), seeds = placeSeeds(s, pattern, rng), g = pattern.grain ?? [1, 1, 1], out: Solid[] = [];
  // A little independent stretch per seed pair would break the partition, so roughness tilts the seeds instead.
  for (const p of seeds) for (let k = 0; k < 3; k++) p[k] += range(rng, -1, 1) * pattern.roughness;
  seeds.forEach((a, i) => {
    const order = seeds.map((b, j) => ({ b, j, d: Math.hypot((a[0] - b[0]) * g[0], (a[1] - b[1]) * g[1], (a[2] - b[2]) * g[2]) })).filter((x) => x.j !== i && x.d > 1e-6).sort((x, y) => x.d - y.d);
    let cell: Solid | null = s;
    for (const { b } of order) {
      const n = a.map((x, k) => (b[k] - x) * g[k] * g[k]) as V3;
      cell = slice(cell, n, a.reduce((sum, x, k) => sum + (b[k] * b[k] - x * x) * g[k] * g[k], 0) / 2);
      if (!cell) break;
    }
    if (cell && cell.faces.length >= 4) out.push(cell);
  });
  return out;
}

export function solidCracks(pieces: Solid[]): Float32Array {
  const out: number[] = [], seen = new Set<string>(), q = (x: number) => Math.round(x * 5e3);
  for (const s of pieces) for (const f of s.faces) if (f.kind !== 1) f.v.forEach((a, i) => {
    if (!f.cut[i]) return;
    const b = f.v[(i + 1) % f.v.length], ka = `${q(a[0])},${q(a[1])},${q(a[2])}`, kb = `${q(b[0])},${q(b[1])},${q(b[2])}`, k = ka < kb ? ka + kb : kb + ka;
    if (seen.has(k)) return; seen.add(k);
    // Split long cracks, so they can stop part way across.
    const steps = Math.max(1, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 0.025));
    for (let t = 0; t < steps; t++) for (const [m, e] of [[t / steps, (t + 1) / steps]]) out.push(...[0, 1, 2].map((c) => a[c] + (b[c] - a[c]) * m), ...[0, 1, 2].map((c) => a[c] + (b[c] - a[c]) * e), ...f.n);
  });
  return new Float32Array(out);
}

/** `cells` divides each face into a grid, for metal that needs vertices to dent. */
export function buildSolid(s: Solid, cells = 1, rough = false): PieceMesh {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], surf: number[] = [], idx: number[] = [], pts: number[] = [];
  let area = 0;
  for (const f of s.faces) {
    const l = Math.hypot(...normalOf(f.v)) / 2; area += l / 2;
    const base = pos.length / 3, put = (p: Vert, across = f.kind === 1 ? 0.5 : 0) => { pos.push(p[0], p[1], p[2]); if (p.length > 5 && f.kind !== 1) nor.push(p[5], p[6], p[7]); else nor.push(...f.n); uv.push(p[3], p[4]); surf.push(f.kind === 1 ? (f.hot === undefined ? 1 : 10 + f.hot) : 0, f.kind === 2 ? 2 : across); };
    for (const p of f.v) pts.push(p[0], p[1], p[2]);
    if (cells > 1 && f.v.length === 4 && f.kind !== 1) {
      const len = (a: Vert, b: Vert) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), side = Math.max(...s.faces.flatMap((x) => [len(x.v[0], x.v[1]), len(x.v[1], x.v[2])]));
      const nu = Math.max(1, Math.round((cells * len(f.v[0], f.v[1])) / side)), nv = Math.max(1, Math.round((cells * len(f.v[1], f.v[2])) / side));
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const a = i / nu, b = j / nv; put(f.v[0].map((x, k) => (x * (1 - a) + f.v[1][k] * a) * (1 - b) + (f.v[3][k] * (1 - a) + f.v[2][k] * a) * b) as Vert); }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const o = base + j * (nu + 1) + i; idx.push(o, o + 1, o + nu + 2, o, o + nu + 2, o + nu + 1); }
      continue;
    }
    if (s.round && f.kind === 1) { // skin at the rim, core in the middle
      const m = f.v[0].map((_, k) => f.v.reduce((sum, p) => sum + p[k], 0) / f.v.length); put(m, 1); f.v.forEach((p) => put(p, 0));
      for (let i = 0; i < f.v.length; i++) idx.push(base, base + 1 + i, base + 1 + ((i + 1) % f.v.length)); continue;
    }
    f.v.forEach((p) => put(p));
    for (let i = 1; i < f.v.length - 1; i++) idx.push(base, base + i, base + i + 1);
  }
  let volume = 0; const c: V3 = [0, 0, 0];
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, d] = [idx[t], idx[t + 1], idx[t + 2]].map((i): V3 => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]), v = dot(a, crossV(b, d)) / 6;
    volume += v; for (let k = 0; k < 3; k++) c[k] += (v * (a[k] + b[k] + d[k])) / 4;
  }
  if (volume > 1e-13) for (let k = 0; k < 3; k++) c[k] /= volume; else { volume = 0; c[0] = pts[0]; c[1] = pts[1]; c[2] = pts[2]; }
  let radius = 0;
  for (let i = 0; i < pos.length; i += 3) { for (let k = 0; k < 3; k++) pos[i + k] -= c[k]; radius = Math.max(radius, Math.hypot(pos[i], pos[i + 1], pos[i + 2])); }
  for (let i = 0; i < pts.length; i++) pts[i] -= c[i % 3];
  return { position: new Float32Array(pos), normal: new Float32Array(nor), uv: new Float32Array(uv), surf: new Float32Array(surf), index: new Uint16Array(idx), centroid: c, volume, area, radius, hulls: [new Float32Array(supportPoints(pts, rough))] };
}

export const sliceBoth = (s: Solid, n: V3, d: number, hot: number): Solid[] => [slice(s, n, d, hot), slice(s, [-n[0], -n[1], -n[2]], -d, hot)].filter((x) => x !== null);
export function facesToSolid(faces: number[][][]): Solid {
  return { round: true, faces: faces.map((v): Face => { const c = normalOf(v), l = Math.hypot(...c) || 1; return { v, kind: 0, cut: v.map(() => false), n: [c[0] / l, c[1] / l, c[2] / l] }; }) };
}
