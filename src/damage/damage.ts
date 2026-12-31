import type { MaterialDef } from "../data/materials";

export interface Impact {
  /** Closing speed along the hit, m/s. */
  speed: number;
  /** Mass of what is hitting. Infinity for floors and walls. */
  hitterMass: number;
  targetMass: number;
  /** m² */
  contactArea: number;
  /** 1 = ordinary spot; higher is more fragile. */
  weakness: number;
}

const REFERENCE_AREA = 0.001;

/** Energy available to do damage: the kinetic energy lost when both objects stick, focused by contact area. */
export function impactEnergy(i: Impact): number {
  const reduced = Number.isFinite(i.hitterMass) ? (i.hitterMass * i.targetMass) / (i.hitterMass + i.targetMass) : i.targetMass;
  return 0.5 * reduced * i.speed * i.speed * Math.sqrt(REFERENCE_AREA / i.contactArea) * i.weakness;
}

export type DamageState = "intact" | "cracked" | "broken";

export interface DamageResult {
  damage: number;
  state: DamageState;
  /** How far past breaking the hit went, 0 (barely) to 1 (obliterated). */
  severity: number;
  /** Share of the break this hit alone contributed. */
  added: number;
}

export function applyImpact(previous: number, impact: Impact, mat: MaterialDef, strength: number): DamageResult {
  const energy = impactEnergy(impact) / strength;
  const added = energy < mat.fatigueFloor || mat.breakEnergy === Infinity ? 0 : energy / mat.breakEnergy;
  const damage = previous + added;
  const state: DamageState = damage >= 1 ? "broken" : added > 0 && damage * mat.breakEnergy >= mat.crackEnergy ? "cracked" : "intact";
  const severity = state === "broken" ? Math.min(1, Math.log2(Math.max(1, damage)) / 5) : 0;
  return { damage, state, severity, added };
}

export function pieceCount(severity: number, mat: MaterialDef): number {
  const { minPieces, maxPieces } = mat.fracture;
  return Math.round(minPieces + (maxPieces - minPieces) * severity ** 0.9);
}

/** Small shards are far tougher than big ones: less area to flex, less weight behind them. */
export function shardBreakEnergy(area: number, mat: MaterialDef): number {
  const size = Math.sqrt(area);
  if (size < 0.045 || mat.rebreak <= 0) return Infinity;
  return (mat.breakEnergy * 0.07 * (0.08 / size)) / mat.rebreak;
}

/** How deep a hit dents metal, in metres. */
export function dentDepth(energy: number, mat: MaterialDef): number {
  if (!mat.dent || energy < mat.dent.yield) return 0;
  return mat.dent.depth * (1 - Math.exp(-(energy - mat.dent.yield) / 75));
}
