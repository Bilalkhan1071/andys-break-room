/**
 * Shell fracture: exact, watertight breaking of thin-walled objects.
 *
 * A thin object is a "patch": polygons whose every vertex knows its point on the outer surface AND the matching
 * point on the inner surface. We cut the patch along the (noise-bent) borders between seed points, then extrude
 * each piece through the real wall thickness. Pieces are patches too, so any shard can be broken again.
 *
 * Pure code: no Three.js, no DOM. It runs in the worker and in tests.
 */
import { makeRng, noise3, range, type Rng } from "../core/rng";

export type V3 = [number, number, number];

/** outer xyz, inner xyz, outer normal xyz, inner normal xyz, u, v, warped xyz (scratch for cutting) */
const STRIDE = 17;
const IN = 3, NO = 6, NI = 9, UV = 12, WARP = 14;

export interface Poly {
  /** Vertex indices, counter-clockwise seen from outside. */
  v: number[];
  /** Per edge v[i] -> v[i+1]: 0 = continuous surface, otherwise a broken edge. */
  cut: number[];
}

export interface Patch {
  verts: number[];
  polys: Poly[];
}

export interface Lathe {
  /** Outer silhouette as [radius, height], from the centre of the base up to the lip. */
  profile: readonly (readonly [number, number])[];
  thickness: number;
  baseThickness: number;
  segments: number;
  rows: number;
}

export interface SeedPattern {
  /** Impact in the object's own space; null breaks it evenly. */
  impact: V3 | null;
  count: number;
  /** How much smaller the pieces are at the impact than far away. 1 = even. */
  concentration: number;
  /** How far, in metres, cracks wander from straight lines. */
  roughness: number;
  seed: number;
  /** Distances along each axis are multiplied by this. Below 1 stretches pieces along that axis, like wood grain. */
  grain?: V3;
  /** Cracks run outward from the impact, as in a window pane. */
  radial?: boolean;
}

export interface MeshSource { position: Float32Array; normal: Float32Array; uv: Float32Array; index: Uint32Array }

export interface PieceMesh {
  position: Float32Array;
  normal: Float32Array;
  uv: Float32Array;
  /** x: 0 finished surface, 1 broken interior. y: 0 outside to 1 inside across a wall, or 2 on a printed front. */
  surf: Float32Array;
  index: Uint16Array;
  /** Middle of the piece in the object's space; positions are relative to it. */
  centroid: V3;
  volume: number;
  area: number;
  radius: number;
  hulls: Float32Array[];
}

function catmull(p0: number, p1: number, p2: number, p3: number, t: number): number {
  return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3);
}

function sampleProfile(profile: Lathe["profile"], rows: number): { r: number; y: number; s: number }[] {
  const dense: { r: number; y: number; s: number }[] = [];
  const at = (i: number) => profile[Math.max(0, Math.min(profile.length - 1, i))];
  let s = 0;
  for (let i = 0; i < profile.length - 1; i++) {
    for (let k = i === 0 ? 0 : 1; k <= 24; k++) {
      const t = k / 24;
      const r = Math.max(0, catmull(at(i - 1)[0], at(i)[0], at(i + 1)[0], at(i + 2)[0], t));
      const y = catmull(at(i - 1)[1], at(i)[1], at(i + 1)[1], at(i + 2)[1], t);
      const prev = dense[dense.length - 1];
      if (prev) s += Math.hypot(r - prev.r, y - prev.y);
      dense.push({ r, y, s });
    }
  }
  const out: typeof dense = [];
  let j = 0;
  for (let i = 0; i <= rows; i++) {
    const target = (s * i) / rows;
    while (j < dense.length - 2 && dense[j + 1].s < target) j++;
    const a = dense[j], b = dense[j + 1];
    const t = b.s > a.s ? Math.min(1, (target - a.s) / (b.s - a.s)) : 0;
    out.push({ r: a.r + (b.r - a.r) * t, y: a.y + (b.y - a.y) * t, s: target });
  }
  out[0].r = 0;
  return out;
}

/** Builds the intact patch of a lathed object. The wall closes at the lip, so the shell is watertight. */
export function lathePatch(def: Lathe): Patch {
  const rows = sampleProfile(def.profile, def.rows);
  const total = rows[rows.length - 1].s;
  const verts: number[] = [];
  const lipLength = def.thickness * 0.9;
  for (let i = 0; i <= def.rows; i++) {
    const p = rows[i], a = rows[Math.max(0, i - 1)], b = rows[Math.min(def.rows, i + 1)];
    const len = Math.hypot(b.r - a.r, b.y - a.y) || 1;
    // Outward normal of a silhouette walked from base centre to lip.
    let nr = (b.y - a.y) / len, ny = -(b.r - a.r) / len;
    if (i === 0) { nr = 0; ny = -1; }
    const flat = Math.max(0, -ny);
    let th = def.thickness + (def.baseThickness - def.thickness) * flat ** 4;
    const toLip = total - p.s;
    if (toLip < lipLength) th *= Math.sqrt(Math.max(0, 1 - (1 - toLip / lipLength) ** 2));
    const ir = i === 0 ? 0 : Math.max(0, p.r - nr * th), iy = p.y - ny * th;
    for (let j = 0; j <= def.segments; j++) {
      const ang = ((j % def.segments) / def.segments) * Math.PI * 2;
      const c = Math.cos(ang), s = Math.sin(ang);
      verts.push(
        p.r * c, p.y, p.r * s, ir * c, iy, ir * s,
        nr * c, ny, nr * s, -nr * c, -ny, -nr * s,
        j / def.segments, p.s / total, 0, 0, 0,
      );
    }
  }
  const polys: Poly[] = [];
  const w = def.segments + 1;
  for (let i = 0; i < def.rows; i++) {
    for (let j = 0; j < def.segments; j++) {
      const a = i * w + j, b = a + 1, c = a + w, d = c + 1;
      const v = i === 0 ? [a, c, d] : [a, c, d, b];
      polys.push({ v, cut: v.map(() => 0) });
    }
  }
  return { verts, polys };
}

/** Any triangle mesh becomes a hollow shell of the given thickness: how plaster statues and chair frames break. */
export function meshPatch(m: MeshSource, thickness: number): Patch {
  const verts: number[] = [], polys: Poly[] = [];
  for (let i = 0; i < m.position.length / 3; i++) {
    const p = [0, 1, 2].map((k) => m.position[i * 3 + k]), n = [0, 1, 2].map((k) => m.normal[i * 3 + k]);
    verts.push(...p, ...p.map((x, k) => x - n[k] * thickness), ...n, ...n.map((x) => -x), m.uv[i * 2], m.uv[i * 2 + 1], 0, 0, 0);
  }
  for (let t = 0; t < m.index.length; t += 3) polys.push({ v: [m.index[t], m.index[t + 1], m.index[t + 2]], cut: [0, 0, 0] });
  return { verts, polys };
}

/** Collapses the inner surface onto the middle axis, so the pieces are solid all the way through. */
export function fillSolid(p: Patch, core: number): Patch {
  let lo = Infinity, hi = -Infinity;
  for (let o = 0; o < p.verts.length; o += STRIDE) { lo = Math.min(lo, p.verts[o + 1]); hi = Math.max(hi, p.verts[o + 1]); }
  const mid = (lo + hi) / 2;
  for (let o = 0; o < p.verts.length; o += STRIDE) { p.verts[o + 3] = p.verts[o] * core; p.verts[o + 5] = p.verts[o + 2] * core; p.verts[o + 4] = mid + (p.verts[o + 1] - mid) * 0.45; }
  return p;
}

function polyCentre(p: Patch, poly: Poly, offset: number): V3 {
  const c: V3 = [0, 0, 0];
  for (const i of poly.v) for (let k = 0; k < 3; k++) c[k] += p.verts[i * STRIDE + offset + k] / poly.v.length;
  return c;
}

const dist = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function polyArea(p: Patch, poly: Poly): number {
  const P = (i: number, k: number) => p.verts[poly.v[i] * STRIDE + k];
  let x = 0, y = 0, z = 0;
  for (let i = 1; i < poly.v.length - 1; i++) {
    const ax = P(i, 0) - P(0, 0), ay = P(i, 1) - P(0, 1), az = P(i, 2) - P(0, 2);
    const bx = P(i + 1, 0) - P(0, 0), by = P(i + 1, 1) - P(0, 1), bz = P(i + 1, 2) - P(0, 2);
    x += ay * bz - az * by; y += az * bx - ax * bz; z += ax * by - ay * bx;
  }
  return Math.hypot(x, y, z) / 2;
}

/** Scatters seeds over the surface, packed tightly near the impact and sparsely away from it. */
export function placeSeeds(patch: Patch, pattern: SeedPattern, rng: Rng): V3[] {
  const cumulative: number[] = [];
  let area = 0;
  for (const poly of patch.polys) cumulative.push((area += polyArea(patch, poly)));
  const pick = (): V3 => {
    const t = rng() * area;
    let lo = 0, hi = cumulative.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cumulative[m] < t) lo = m + 1; else hi = m; }
    const poly = patch.polys[lo];
    const weights = poly.v.map(() => -Math.log(1 - rng() * 0.9999));
    const sum = weights.reduce((x, y) => x + y, 0);
    const out: V3 = [0, 0, 0];
    poly.v.forEach((vi, i) => { for (let k = 0; k < 3; k++) out[k] += (patch.verts[vi * STRIDE + k] * weights[i]) / sum; });
    return out;
  };
  const reach = Math.sqrt(area) * 0.45;
  const spacingAt = (p: V3) => {
    if (!pattern.impact) return 1;
    const near = Math.min(1, dist(p, pattern.impact) / reach);
    return 1 / pattern.concentration + (1 - 1 / pattern.concentration) * near;
  };
  const seeds: V3[] = [];
  let scale = Math.sqrt(area / pattern.count) * 2.2;
  let misses = 0;
  while (seeds.length < pattern.count) {
    const p = pick();
    const r = scale * spacingAt(p);
    if (seeds.every((s) => dist(s, p) > r)) { seeds.push(p); misses = 0; }
    else if (++misses > 24) { scale *= 0.9; misses = 0; }
  }
  return seeds;
}

const quant = (n: number) => Math.round(n * 2e5);
const posKey = (verts: number[], i: number) => {
  const o = i * STRIDE;
  return `${quant(verts[o])},${quant(verts[o + 1])},${quant(verts[o + 2])}`;
};

class PatchBuilder {
  readonly patch: Patch = { verts: [], polys: [] };
  private readonly ids = new Map<string, number>();
  vertex(src: ArrayLike<number>, o: number): number {
    const key = `${quant(src[o])},${quant(src[o + 1])},${quant(src[o + 2])},${Math.round(src[o + UV] * 2e4)},${Math.round(src[o + UV + 1] * 2e4)}`;
    let id = this.ids.get(key);
    if (id === undefined) {
      id = this.patch.verts.length / STRIDE;
      this.ids.set(key, id);
      for (let k = 0; k < STRIDE; k++) this.patch.verts.push(src[o + k]);
    }
    return id;
  }
}

/** Keeps the side of a polygon nearer to seed `a` than seed `b`. */
function clip(poly: number[][], cut: number[], a: V3, b: V3, tag: number): { poly: number[][]; cut: number[] } {
  const nx = b[0] - a[0], ny = b[1] - a[1], nz = b[2] - a[2];
  const d = (b[0] ** 2 + b[1] ** 2 + b[2] ** 2 - a[0] ** 2 - a[1] ** 2 - a[2] ** 2) / 2;
  const side = poly.map((p) => p[WARP] * nx + p[WARP + 1] * ny + p[WARP + 2] * nz - d);
  const out: number[][] = [], outCut: number[] = [];
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    const si = side[i], sj = side[j];
    if (si <= 0) { out.push(poly[i]); outCut.push(cut[i]); }
    if ((si <= 0) !== (sj <= 0)) {
      // Always interpolate in the same direction, so neighbouring polygons get the identical point.
      const t = si / (si - sj);
      const mid = poly[i].map((x, k) => x + (poly[j][k] - x) * t);
      out.push(mid);
      outCut.push(si <= 0 ? tag : cut[i]);
    }
  }
  return { poly: out, cut: outCut };
}

function splitConnected(patch: Patch): Patch[] {
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r)!;
    while (parent.get(k) !== r) { const n = parent.get(k)!; parent.set(k, r); k = n; }
    return r;
  };
  const keys = patch.polys.map((poly) => poly.v.map((i) => posKey(patch.verts, i)));
  for (const ks of keys) {
    for (const k of ks) if (!parent.has(k)) parent.set(k, k);
    for (let i = 1; i < ks.length; i++) parent.set(find(ks[i]), find(ks[0]));
  }
  const groups = new Map<string, PatchBuilder>();
  patch.polys.forEach((poly, i) => {
    const root = find(keys[i][0]);
    let g = groups.get(root);
    if (!g) groups.set(root, (g = new PatchBuilder()));
    g.patch.polys.push({ v: poly.v.map((vi) => g.vertex(patch.verts, vi * STRIDE)), cut: poly.cut });
  });
  return [...groups.values()].map((g) => g.patch);
}

export function fracturePatch(patch: Patch, pattern: SeedPattern): Patch[] {
  const rng = makeRng(pattern.seed);
  const g = pattern.grain ?? [1, 1, 1];
  const seeds = placeSeeds(patch, pattern, rng).map((s): V3 => [s[0] * g[0], s[1] * g[1], s[2] * g[2]]);
  const src = patch.verts.slice();
  const f1 = 28, f2 = 95, amp = pattern.roughness;
  for (let o = 0; o < src.length; o += STRIDE) {
    const x = src[o], y = src[o + 1], z = src[o + 2];
    for (let k = 0; k < 3; k++) {
      const s = pattern.seed + k * 101;
      src[o + WARP + k] = g[k] * (src[o + k] + amp * (noise3(x * f1, y * f1, z * f1, s) + 0.35 * noise3(x * f2, y * f2, z * f2, s + 7)));
    }
  }
  const warped: Patch = { verts: src, polys: patch.polys };
  const builders = seeds.map(() => new PatchBuilder());
  for (const poly of patch.polys) {
    const c = polyCentre(warped, poly, WARP);
    let rad = 0;
    for (const vi of poly.v) rad = Math.max(rad, Math.hypot(src[vi * STRIDE + WARP] - c[0], src[vi * STRIDE + WARP + 1] - c[1], src[vi * STRIDE + WARP + 2] - c[2]));
    const d = seeds.map((s) => dist(s, c));
    const min = Math.min(...d);
    const near: number[] = [];
    d.forEach((x, i) => { if (x <= min + 2 * rad + 1e-9) near.push(i); });
    const corners = poly.v.map((vi) => src.slice(vi * STRIDE, (vi + 1) * STRIDE));
    for (const a of near) {
      let piece = { poly: corners, cut: poly.cut };
      for (const b of near) {
        if (b === a) continue;
        piece = clip(piece.poly, piece.cut, seeds[a], seeds[b], b + 1);
        if (piece.poly.length < 3) break;
      }
      if (piece.poly.length < 3) continue;
      const builder = builders[a];
      const v: number[] = [], cut: number[] = [];
      piece.poly.forEach((p, i) => {
        const id = builder.vertex(p, 0);
        if (v.length && v[v.length - 1] === id) { cut[cut.length - 1] = piece.cut[i]; return; }
        v.push(id); cut.push(piece.cut[i]);
      });
      if (v.length > 1 && v[0] === v[v.length - 1]) { v.pop(); cut.pop(); }
      if (v.length >= 3) builder.patch.polys.push({ v, cut });
    }
  }
  return builders.filter((b) => b.patch.polys.length).flatMap((b) => splitConnected(b.patch));
}

/** Cut tags at or above this came from a hot blade; the rest of the number is when, in seconds. */
const HOT = 1e5;

/** One clean cut through a shell. Returns each connected piece, or just the original if the plane missed it. */
export function slicePatch(patch: Patch, n: V3, d: number, hot: number): Patch[] {
  const src = patch.verts.slice();
  for (let o = 0; o < src.length; o += STRIDE) for (let k = 0; k < 3; k++) src[o + WARP + k] = src[o + k];
  const at = (s: number): V3 => [n[0] * (d + s), n[1] * (d + s), n[2] * (d + s)], sides = [new PatchBuilder(), new PatchBuilder()];
  for (const poly of patch.polys) {
    const corners = poly.v.map((vi) => src.slice(vi * STRIDE, (vi + 1) * STRIDE));
    sides.forEach((b, i) => {
      const part = clip(corners, poly.cut, at(i ? 0.5 : -0.5), at(i ? -0.5 : 0.5), HOT + hot); if (part.poly.length < 3) return;
      const v: number[] = [], cut: number[] = [];
      part.poly.forEach((p, k) => { const id = b.vertex(p, 0); if (v.length && v[v.length - 1] === id) { cut[cut.length - 1] = part.cut[k]; return; } v.push(id); cut.push(part.cut[k]); });
      if (v.length > 1 && v[0] === v[v.length - 1]) { v.pop(); cut.pop(); }
      if (v.length >= 3) b.patch.polys.push({ v, cut });
    });
  }
  return sides.filter((b) => b.patch.polys.length).flatMap((b) => splitConnected(b.patch));
}

/** The outside of a filled patch as plain faces: x, y, z, u, v, normal. */
export function patchFaces(p: Patch): number[][][] { return p.polys.map((poly) => poly.v.map((i) => { const o = i * STRIDE; return [...p.verts.slice(o, o + 3), p.verts[o + UV], p.verts[o + UV + 1], ...p.verts.slice(o + NO, o + NO + 3)]; })); }

/** Broken edges on the outer surface, for drawing cracks: start xyz, end xyz, normal xyz per segment. */
export function crackSegments(pieces: Patch[]): Float32Array {
  const out: number[] = [];
  const seen = new Set<string>();
  for (const p of pieces) for (const poly of p.polys) {
    poly.v.forEach((a, i) => {
      if (!poly.cut[i]) return;
      const b = poly.v[(i + 1) % poly.v.length];
      const ka = posKey(p.verts, a), kb = posKey(p.verts, b);
      const key = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      if (ka === kb || seen.has(key)) return;
      seen.add(key);
      const oa = a * STRIDE, ob = b * STRIDE;
      out.push(...p.verts.slice(oa, oa + 3), ...p.verts.slice(ob, ob + 3), ...p.verts.slice(oa + NO, oa + NO + 3));
    });
  }
  return new Float32Array(out);
}

export const HULL_DIRS: V3[] = Array.from({ length: 36 }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / 36, r = Math.sqrt(1 - y * y), a = i * 2.399963;
  return [r * Math.cos(a), y, r * Math.sin(a)];
});

/** Broken pieces only need a rough collision shape; fewer corners make big piles much cheaper. */
const FEW_DIRS = HULL_DIRS.filter((_, i) => i % 3 === 0);
export function supportPoints(points: number[], rough = false): number[] {
  const dirs = rough ? FEW_DIRS : HULL_DIRS;
  if (points.length <= dirs.length * 3) return points;
  const picked = new Set<number>();
  for (const d of dirs) {
    let best = -Infinity, id = 0;
    for (let i = 0; i < points.length; i += 3) {
      const s = points[i] * d[0] + points[i + 1] * d[1] + points[i + 2] * d[2];
      if (s > best) { best = s; id = i; }
    }
    picked.add(id);
  }
  return [...picked].flatMap((i) => [points[i], points[i + 1], points[i + 2]]);
}

/** Curved pieces get several hulls, so a ring or bowl stays hollow for collisions. */
function voxelHulls(patch: Patch, centroid: V3, cell: number, rough: boolean): Float32Array[] {
  const buckets = new Map<string, number[]>();
  for (const poly of patch.polys) {
    const c = polyCentre(patch, poly, 0), key = c.map((x) => Math.floor(x / cell)).join();
    let pts = buckets.get(key); if (!pts) buckets.set(key, (pts = []));
    for (const vi of poly.v) for (const off of [0, IN]) { const o = vi * STRIDE + off; pts.push(patch.verts[o] - centroid[0], patch.verts[o + 1] - centroid[1], patch.verts[o + 2] - centroid[2]); }
  }
  return [...buckets.values()].map((p) => new Float32Array(supportPoints(p, rough)));
}

export type HullMode = "lathe" | "single" | { cell: number };

function buildHulls(patch: Patch, centroid: V3, mode: HullMode, rough: boolean): Float32Array[] {
  if (typeof mode === "object") return voxelHulls(patch, centroid, mode.cell, rough);
  if (mode === "single") return voxelHulls(patch, centroid, 1e6 + 0.5, rough);
  const angles: number[] = [];
  for (const poly of patch.polys) {
    const c = polyCentre(patch, poly, 0);
    if (Math.hypot(c[0], c[2]) > 0.012) angles.push(Math.atan2(c[2], c[0]));
  }
  angles.sort((a, b) => a - b);
  let gap = angles.length ? angles[0] + Math.PI * 2 - angles[angles.length - 1] : 0, start = angles[0] ?? 0;
  for (let i = 1; i < angles.length; i++) if (angles[i] - angles[i - 1] > gap) { gap = angles[i] - angles[i - 1]; start = angles[i]; }
  const span = Math.PI * 2 - gap;
  let lo = Infinity, hi = -Infinity;
  for (const poly of patch.polys) for (const vi of poly.v) { const y = patch.verts[vi * STRIDE + 1]; lo = Math.min(lo, y); hi = Math.max(hi, y); }
  const sectors = span > 1.2 ? Math.ceil(span / 0.95) : 1;
  const bands = hi - lo > 0.13 ? Math.ceil((hi - lo) / 0.09) : 1;
  const buckets = new Map<string, number[]>();
  for (const poly of patch.polys) {
    const c = polyCentre(patch, poly, 0), n = polyCentre(patch, poly, NO);
    let key = "all";
    if (sectors > 1 || bands > 1) {
      if (n[1] < -0.85) key = "base";
      else {
        const a = (Math.atan2(c[2], c[0]) - start + Math.PI * 4) % (Math.PI * 2);
        key = `${Math.min(sectors - 1, Math.floor((a / Math.max(span, 1e-6)) * sectors))}:${Math.min(bands - 1, Math.floor(((c[1] - lo) / (hi - lo)) * bands))}`;
      }
    }
    let pts = buckets.get(key);
    if (!pts) buckets.set(key, (pts = []));
    for (const vi of poly.v) for (const off of [0, IN]) {
      const o = vi * STRIDE + off;
      pts.push(patch.verts[o] - centroid[0], patch.verts[o + 1] - centroid[1], patch.verts[o + 2] - centroid[2]);
    }
  }
  return [...buckets.values()].map((p) => new Float32Array(supportPoints(p, rough)));
}

/** Turns a patch into a closed, renderable mesh with real wall thickness and rough broken edges. */
export function buildPiece(patch: Patch, seed = 1, hulls: HullMode = "lathe", rough = false): PieceMesh {
  const { verts, polys } = patch;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], surf: number[] = [], idx: number[] = [];
  const n = verts.length / STRIDE;
  for (const [p, q, side] of [[0, NO, 0], [IN, NI, 1]] as const) {
    for (let i = 0; i < n; i++) {
      const o = i * STRIDE;
      pos.push(verts[o + p], verts[o + p + 1], verts[o + p + 2]);
      nor.push(verts[o + q], verts[o + q + 1], verts[o + q + 2]);
      uv.push(verts[o + UV], verts[o + UV + 1]);
      surf.push(0, side);
    }
  }
  let area = 0;
  for (const poly of polys) {
    area += polyArea(patch, poly);
    for (let i = 1; i < poly.v.length - 1; i++) {
      const [a, b, c] = [poly.v[0], poly.v[i], poly.v[i + 1]];
      idx.push(a, b, c, a + n, c + n, b + n);
    }
    poly.v.forEach((a, i) => {
      if (!poly.cut[i]) return;
      const b = poly.v[(i + 1) % poly.v.length];
      wall(a, b, poly.cut[i] >= HOT ? 10 + poly.cut[i] - HOT : 1);
    });
  }

  function wall(a: number, b: number, mark: number): void {
    const oa = a * STRIDE, ob = b * STRIDE;
    const ao = verts.slice(oa, oa + 3), ai = verts.slice(oa + IN, oa + IN + 3);
    const bo = verts.slice(ob, ob + 3), bi = verts.slice(ob + IN, ob + IN + 3);
    const mid = (o: number[], i: number[]) => {
      const m = [0, 1, 2].map((k) => (o[k] + i[k]) / 2);
      const amp = dist(o, i) * 0.22;
      return m.map((x, k) => x + amp * noise3(m[0] * 420, m[1] * 420, m[2] * 420, seed + k * 31));
    };
    const am = mid(ao, ai), bm = mid(bo, bi);
    strip(ao, am, bo, bm, 0, 0.5, mark);
    strip(am, ai, bm, bi, 0.5, 1, mark);
  }

  function strip(a0: number[], a1: number[], b0: number[], b1: number[], s0: number, s1: number, mark: number): void {
    const e = [0, 1, 2].map((k) => a1[k] - a0[k] + b1[k] - b0[k]), f = [0, 1, 2].map((k) => b0[k] - a0[k] + b1[k] - a1[k]);
    const x = e[1] * f[2] - e[2] * f[1], y = e[2] * f[0] - e[0] * f[2], z = e[0] * f[1] - e[1] * f[0];
    const l = Math.hypot(x, y, z) || 1;
    const base = pos.length / 3;
    for (const [p, s] of [[a0, s0], [a1, s1], [b0, s0], [b1, s1]] as const) {
      pos.push(p[0], p[1], p[2]); nor.push(x / l, y / l, z / l); uv.push(0, 0); surf.push(mark, s);
    }
    idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
  }

  // Exact volume and centre of mass of the closed mesh (signed tetrahedra).
  let volume = 0;
  const c: V3 = [0, 0, 0];
  const P = (i: number, k: number) => pos[idx[i] * 3 + k];
  for (let t = 0; t < idx.length; t += 3) {
    const v = (P(t, 0) * (P(t + 1, 1) * P(t + 2, 2) - P(t + 1, 2) * P(t + 2, 1))
      - P(t, 1) * (P(t + 1, 0) * P(t + 2, 2) - P(t + 1, 2) * P(t + 2, 0))
      + P(t, 2) * (P(t + 1, 0) * P(t + 2, 1) - P(t + 1, 1) * P(t + 2, 0))) / 6;
    volume += v;
    for (let k = 0; k < 3; k++) c[k] += (v * (P(t, k) + P(t + 1, k) + P(t + 2, k))) / 4;
  }
  if (volume > 1e-12 && volume < 1) for (let k = 0; k < 3; k++) c[k] /= volume;
  else { volume = 0; const m = polyCentre(patch, polys[0], 0); c[0] = m[0]; c[1] = m[1]; c[2] = m[2]; }
  let radius = 0;
  for (let i = 0; i < pos.length; i += 3) {
    for (let k = 0; k < 3; k++) pos[i + k] -= c[k];
    radius = Math.max(radius, Math.hypot(pos[i], pos[i + 1], pos[i + 2]));
  }
  return {
    position: new Float32Array(pos), normal: new Float32Array(nor), uv: new Float32Array(uv), surf: new Float32Array(surf),
    index: new Uint16Array(idx), centroid: c, volume, area, radius, hulls: buildHulls(patch, c, hulls, rough),
  };
}

export const randomSeed = (rng: Rng): number => Math.floor(range(rng, 1, 1e9));
