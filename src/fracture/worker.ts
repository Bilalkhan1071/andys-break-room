import { boxSolid, buildSolid, facesToSolid, fractureSolid, sliceBoth, solidCracks, type Solid } from "./convex";
import type { FractureResult, Request, Response, WorkerPiece } from "./protocol";
import { buildPiece, crackSegments, fillSolid, fracturePatch, lathePatch, meshPatch, patchFaces, slicePatch, type HullMode, type Patch, type PieceMesh } from "./shell";

declare const self: DedicatedWorkerGlobalScope;
type Source = { solid: Solid } | { patch: Patch; hulls: HullMode; filled?: boolean };

const whole = new Map<string, Source>();
const pieces = new Map<number, Source>();
let nextId = 1;

const buffers = (p: PieceMesh): ArrayBufferLike[] => [p.position, p.normal, p.uv, p.surf, p.index, ...p.hulls].map((a) => a.buffer);
const reply = (r: Response, transfer: ArrayBufferLike[]) => self.postMessage(r, { transfer: transfer as ArrayBuffer[] });

self.onmessage = (e: MessageEvent<Request>) => {
  const m = e.data;
  if (m.type === "release") { for (const id of m.ids) pieces.delete(id); return; }
  try {
    if (m.type === "define") {
      const s = m.shape;
      let source: Source, piece: PieceMesh;
      if (s.kind === "box") { const solid = boxSolid(s); source = { solid }; piece = buildSolid(solid, s.cells); }
      else {
        if (s.kind === "mesh" && !m.mesh) throw new Error(`No mesh for ${s.model}`);
        const patch = s.kind === "lathe" ? (s.solid ? fillSolid(lathePatch(s), 0.04) : lathePatch(s)) : meshPatch(m.mesh!, s.thickness);
        const solid = s.kind === "lathe" && s.solid;
        source = { patch, hulls: s.kind === "mesh" ? { cell: 0.11 } : solid ? "single" : "lathe", filled: !!solid };
        piece = buildPiece(patch, 1, s.hulls ?? (solid ? "single" : "lathe"));
      }
      whole.set(m.key, source);
      reply({ type: "defined", req: m.req, piece }, buffers(piece));
      return;
    }
    const t = performance.now(), source = typeof m.source === "string" ? whole.get(m.source) : pieces.get(m.source);
    if (!source) throw new Error(`Unknown fracture source ${m.source}`);
    const out: WorkerPiece[] = [], keep = (s: Source, p: PieceMesh) => { const id = nextId++; pieces.set(id, s); out.push({ ...p, id }); };
    let cracks: FractureResult["cracks"] = new Float32Array();
    if (m.type === "slice") {
      const solid = "solid" in source ? source.solid : source.filled ? facesToSolid(patchFaces(source.patch)) : null;
      if (solid) for (const s of sliceBoth(solid, m.n, m.d, m.hot)) { const p = buildSolid(s, 1, true); if (p.volume > 0) keep({ solid: s }, p); }
      if (!solid && "patch" in source) for (const patch of slicePatch(source.patch, m.n, m.d, m.hot)) keep({ patch, hulls: source.hulls }, buildPiece(patch, 1, source.hulls, true));
      reply({ type: "fractured", req: m.req, result: { pieces: out, cracks, ms: performance.now() - t } }, out.flatMap(buffers)); return;
    }
    if ("solid" in source) {
      const parts = fractureSolid(source.solid, m.pattern);
      for (const solid of parts) { const p = buildSolid(solid, 1, true); if (p.volume > 0) keep({ solid }, p); }
      if (typeof m.source === "string") cracks = solidCracks(parts);
    } else {
      const parts = fracturePatch(source.patch, m.pattern);
      for (const patch of parts) keep({ patch, hulls: source.hulls }, buildPiece(patch, m.pattern.seed, source.hulls, true));
      if (typeof m.source === "string") cracks = crackSegments(parts);
    }
    reply({ type: "fractured", req: m.req, result: { pieces: out, cracks, ms: performance.now() - t } }, [...out.flatMap(buffers), cracks.buffer]);
  } catch (err) {
    reply({ type: "failed", req: m.req, message: String(err) }, []);
  }
};
