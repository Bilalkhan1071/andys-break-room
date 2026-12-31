// Offline: turns downloaded glTF models into small, fracture-ready meshes.
// Usage: node tools/bake-models.mjs <folder of downloaded Poly Haven models>
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync } from "node:fs";
const [src, out] = [process.argv[2], "public/assets/baked"];
if (!src) throw new Error("Pass the folder of downloaded models");
mkdirSync(out, { recursive: true });
const JOBS = { garden_gnome: 3000, marble_bust_01: 3000, concrete_cat_statue: 2600, Television_01: 1950, vintage_microwave: 4600, wall_clock: 3200, painted_wooden_chair_01: 724, rubber_duck_toy: 2200, sledgehammer_01: 2000, crowbar_01: 1700, brass_pan_01: 2200, pipe_wrench: 2400 };
const SCALE = { vintage_microwave: 0.52 }; // some sources are not life size
const TYPES = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

function load(name) {
  const g = JSON.parse(readFileSync(`${src}/${name}/${name}.gltf`)), bin = readFileSync(`${src}/${name}/${g.buffers[0].uri}`);
  const read = (i) => { const a = g.accessors[i], v = g.bufferViews[a.bufferView], T = TYPES[a.componentType], n = SIZE[a.type], start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), stride = v.byteStride ?? n * T.BYTES_PER_ELEMENT, o = new Array(a.count * n); const d = new DataView(bin.buffer, bin.byteOffset); const get = { 5121: "getUint8", 5123: "getUint16", 5125: "getUint32", 5126: "getFloat32" }[a.componentType]; for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) o[k * n + c] = d[get](start + k * stride + c * T.BYTES_PER_ELEMENT, true); return o; };
  const pos = [], uv = [], idx = [];
  for (const n of g.nodes) if (n.mesh !== undefined) for (const p of g.meshes[n.mesh].primitives) {
    if (name === "wall_clock" && p.material === 1) continue; // drop the glass, it hides the face
    const base = pos.length / 3, P = read(p.attributes.POSITION), t = n.translation ?? [0, 0, 0];
    for (let i = 0; i < P.length; i += 3) pos.push(P[i] + t[0], P[i + 1] + t[1], P[i + 2] + t[2]);
    uv.push(...read(p.attributes.TEXCOORD_0)); idx.push(...read(p.indices).map((i) => i + base));
  }
  return { pos, uv, idx };
}

function weld(m) {
  const ids = new Map(), P = [], map = [];
  for (let i = 0; i < m.pos.length; i += 3) { const k = [0, 1, 2].map((c) => Math.round(m.pos[i + c] * 2e4)).join(); if (!ids.has(k)) { ids.set(k, P.length); P.push(m.pos.slice(i, i + 3)); } map.push(ids.get(k)); }
  const T = []; for (let i = 0; i < m.idx.length; i += 3) { const t = [map[m.idx[i]], map[m.idx[i + 1]], map[m.idx[i + 2]]]; if (new Set(t).size === 3) T.push(t); }
  return { P, T };
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(...a);

/** Quadric edge collapse on the welded surface, so it stays closed. */
function decimate({ P, T }, target) {
  const Q = P.map(() => new Float64Array(10)), vt = P.map(() => new Set()), alive = T.map(() => true); let count = T.length;
  const addPlane = (q, n, d, w) => { const v = [n[0], n[1], n[2], d]; let k = 0; for (let i = 0; i < 4; i++) for (let j = i; j < 4; j++) q[k++] += w * v[i] * v[j]; };
  T.forEach((t, i) => { const n = cross(sub(P[t[1]], P[t[0]]), sub(P[t[2]], P[t[0]])), l = len(n) || 1, u = n.map((x) => x / l); for (const v of t) { vt[v].add(i); addPlane(Q[v], u, -dot(u, P[t[0]]), l); } });
  const err = (q, [x, y, z]) => q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x + q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9];
  const stamp = new Int32Array(P.length), heap = [];
  const push = (e) => { let i = heap.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p].c <= heap[i].c) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const r = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1].c < heap[c].c) c++; if (heap[i].c <= heap[c].c) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return r; };
  const edge = (a, b) => { const q = Q[a].map((x, i) => x + Q[b][i]); let best = null; for (const p of [P[a], P[b], P[a].map((x, i) => (x + P[b][i]) / 2)]) { const c = err(q, p) + 1e-9 * len(sub(P[a], P[b])); if (!best || c < best.c) best = { c, p }; } push({ ...best, a, b, sa: stamp[a], sb: stamp[b] }); };
  const seen = new Set(); for (const t of T) for (let i = 0; i < 3; i++) { const a = Math.min(t[i], t[(i + 1) % 3]), b = Math.max(t[i], t[(i + 1) % 3]), k = a * P.length + b; if (!seen.has(k)) { seen.add(k); edge(a, b); } }
  while (count > target && heap.length) {
    const e = pop(); if (stamp[e.a] !== e.sa || stamp[e.b] !== e.sb) continue;
    let bad = false;
    for (const v of [e.a, e.b]) for (const i of vt[v]) { const t = T[i]; if (t.includes(e.a) && t.includes(e.b)) continue; const n0 = cross(sub(P[t[1]], P[t[0]]), sub(P[t[2]], P[t[0]])), q = t.map((x) => (x === v ? e.p : P[x])), n1 = cross(sub(q[1], q[0]), sub(q[2], q[0])); if (dot(n0, n1) < 0.2 * len(n0) * len(n1)) { bad = true; break; } }
    if (bad) continue;
    P[e.a] = e.p; Q[e.a] = Q[e.a].map((x, i) => x + Q[e.b][i]); stamp[e.b] = -1; stamp[e.a]++;
    for (const i of vt[e.b]) { const t = T[i]; if (t.includes(e.a)) { if (alive[i]) { alive[i] = false; count--; } for (const v of t) vt[v].delete(i); } else { T[i] = t.map((x) => (x === e.b ? e.a : x)); vt[e.a].add(i); } }
    const near = new Set(); for (const i of vt[e.a]) for (const v of T[i]) if (v !== e.a) near.add(v);
    for (const v of near) edge(Math.min(e.a, v), Math.max(e.a, v));
  }
  return { P, T: T.filter((_, i) => alive[i]) };
}

/** Texture coordinates come back from the original, one texture island per triangle, so seams stay clean. */
function transferUv(m, low) {
  const nv = m.pos.length / 3, parent = Int32Array.from({ length: nv }, (_, i) => i), find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  for (let i = 0; i < m.idx.length; i += 3) { parent[find(m.idx[i + 1])] = find(m.idx[i]); parent[find(m.idx[i + 2])] = find(m.idx[i]); }
  const cell = 0.02, grid = new Map(), key = (p) => p.map((x) => Math.floor(x / cell));
  for (let i = 0; i < nv; i++) { const k = key(m.pos.slice(i * 3, i * 3 + 3)).join(); (grid.get(k) ?? grid.set(k, []).get(k)).push(i); }
  const nearest = (p, island) => { let best = -1, bd = Infinity; const [x, y, z] = key(p); for (let r = 1; r <= 6; r++) { for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) for (const v of grid.get(`${x + i},${y + j},${z + k}`) ?? []) { if (island !== undefined && find(v) !== island) continue; const d = (m.pos[v * 3] - p[0]) ** 2 + (m.pos[v * 3 + 1] - p[1]) ** 2 + (m.pos[v * 3 + 2] - p[2]) ** 2; if (d < bd) { bd = d; best = v; } } if (best >= 0 && bd < (r * cell) ** 2) break; } return best; };
  // Match each new triangle to the closest original triangle that faces the same way.
  const tris = [], tg = new Map(), size = 0.03, tk = (p) => p.map((x) => Math.floor(x / size));
  for (let i = 0; i < m.idx.length; i += 3) { const q = [0, 1, 2].map((k) => m.pos.slice(m.idx[i + k] * 3, m.idx[i + k] * 3 + 3)), c = [0, 1, 2].map((k) => (q[0][k] + q[1][k] + q[2][k]) / 3), n = cross(sub(q[1], q[0]), sub(q[2], q[0])), l = len(n) || 1; tris.push({ c, n: n.map((x) => x / l), v: m.idx[i] }); const k = tk(c).join(); (tg.get(k) ?? tg.set(k, []).get(k)).push(tris.length - 1); }
  const closest = (c, n) => { const [x, y, z] = tk(c); let best = null, bs = Infinity; for (let r = 1; r <= 8 && !best; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) for (const t of tg.get(`${x + i},${y + j},${z + k}`) ?? []) { const T = tris[t], s = len(sub(T.c, c)) + 0.05 * (1 - dot(T.n, n)); if (s < bs) { bs = s; best = T; } } return best; };
  const ids = new Map(), pos = [], uv = [], idx = [];
  const N = low.P.map(() => [0, 0, 0]); for (const t of low.T) { const n = cross(sub(low.P[t[1]], low.P[t[0]]), sub(low.P[t[2]], low.P[t[0]])); for (const v of t) for (let k = 0; k < 3; k++) N[v][k] += n[k]; }
  const nor = [];
  for (const t of low.T) {
    const c = [0, 1, 2].map((k) => (low.P[t[0]][k] + low.P[t[1]][k] + low.P[t[2]][k]) / 3), n = cross(sub(low.P[t[1]], low.P[t[0]]), sub(low.P[t[2]], low.P[t[0]])), l = len(n) || 1, island = find(closest(c, n.map((x) => x / l)).v);
    for (const v of t) { let o = nearest(low.P[v], island); if (o < 0) o = nearest(low.P[v]); const k = `${v}:${o}`; if (!ids.has(k)) { ids.set(k, pos.length / 3); pos.push(...low.P[v]); uv.push(m.uv[o * 2], 1 - m.uv[o * 2 + 1]); const l = len(N[v]) || 1; nor.push(...N[v].map((x) => x / l)); } idx.push(ids.get(k)); }
  }
  return { pos, nor, uv, idx };
}

/** Small enough already: only smooth the normals. */
function keep(m) {
  const key = (i) => [0, 1, 2].map((c) => Math.round(m.pos[i * 3 + c] * 2e4)).join(), N = new Map(), at = (i) => m.pos.slice(i * 3, i * 3 + 3);
  for (let i = 0; i < m.idx.length; i += 3) { const [a, b, c] = [m.idx[i], m.idx[i + 1], m.idx[i + 2]], n = cross(sub(at(b), at(a)), sub(at(c), at(a))); for (const v of [a, b, c]) { const k = key(v), s = N.get(k) ?? N.set(k, [0, 0, 0]).get(k); for (let j = 0; j < 3; j++) s[j] += n[j]; } }
  const nor = []; for (let i = 0; i < m.pos.length / 3; i++) { const n = N.get(key(i)) ?? [0, 1, 0], l = len(n) || 1; nor.push(...n.map((x) => x / l)); }
  return { pos: m.pos, nor, uv: m.uv.map((x, i) => (i % 2 ? 1 - x : x)), idx: m.idx };
}

for (const [name, target] of Object.entries(JOBS)) {
  const m = load(name); m.pos = m.pos.map((x) => x * (SCALE[name] ?? 1)); const w = weld(m), before = w.T.length, r = before > target ? transferUv(m, decimate(w, target)) : keep(m, w), n = r.pos.length / 3;
  const head = new Uint32Array([n, r.idx.length]);
  writeFileSync(`${out}/${name}.bin`, Buffer.concat([head, new Float32Array(r.pos), new Float32Array(r.nor), new Float32Array(r.uv), new Uint32Array(r.idx)].map((a) => Buffer.from(a.buffer))));
  const tex = readdirSync(`${src}/${name}/textures`).filter((f) => f.includes("diff")).sort((a, b) => a.length - b.length)[0];
  copyFileSync(`${src}/${name}/textures/${tex}`, `${out}/${name}.jpg`);
  console.log(name, before, "->", r.idx.length / 3, "triangles,", n, "vertices", tex);
}
