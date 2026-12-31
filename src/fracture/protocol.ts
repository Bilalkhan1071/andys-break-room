import type { BoxShape } from "./convex";
import type { HullMode, Lathe, MeshSource, PieceMesh, SeedPattern, V3 } from "./shell";

/** Everything breakable is built from these four kinds of shape. */
export type Shape =
  | ({ kind: "box"; /** Grid density, for metal that dents. */ cells?: number } & BoxShape)
  | ({ kind: "lathe"; solid?: boolean; hulls?: HullMode } & Lathe)
  | { kind: "mesh"; model: string; thickness: number; hulls: HullMode };

export interface WorkerPiece extends PieceMesh { id: number }
export interface FractureResult { pieces: WorkerPiece[]; cracks: Float32Array; ms: number }

export type Request =
  | { type: "define"; req: number; key: string; shape: Shape; mesh?: MeshSource }
  | { type: "fracture"; req: number; source: string | number; pattern: SeedPattern }
  /** A clean cut along the plane dot(n, p) = d, made at game time `hot`. */
  | { type: "slice"; req: number; source: string | number; n: V3; d: number; hot: number }
  | { type: "release"; ids: number[] };

export type Response =
  | { type: "defined"; req: number; piece: PieceMesh }
  | { type: "fractured"; req: number; result: FractureResult }
  | { type: "failed"; req: number; message: string };
