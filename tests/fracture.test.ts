import { describe, expect, it } from "vitest";
import { ITEMS } from "../src/data/items";
import type { Lathe } from "../src/fracture/shell";
import { buildPiece, crackSegments, fracturePatch, lathePatch, type PieceMesh, type SeedPattern } from "../src/fracture/shell";

const intact = lathePatch(ITEMS.vaseBlue.parts[0].shape as unknown as Lathe);
const pattern = (over: Partial<SeedPattern> = {}): SeedPattern => ({ impact: [0.09, 0.15, 0], count: 40, concentration: 4.5, roughness: 0.006, seed: 7, ...over });

/** Every edge of a closed surface is walked once in each direction. */
function openEdges(m: PieceMesh): number {
  const key = (i: number) => [0, 1, 2].map((k) => Math.round(m.position[i * 3 + k] * 1e5)).join();
  const count = new Map<string, number>();
  for (let t = 0; t < m.index.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = key(m.index[t + e]), b = key(m.index[t + ((e + 1) % 3)]);
    if (a === b) continue;
    const fwd = a < b;
    const k = fwd ? `${a}|${b}` : `${b}|${a}`;
    count.set(k, (count.get(k) ?? 0) + (fwd ? 1 : -1));
  }
  return [...count.values()].filter((n) => n !== 0).length;
}

describe("shell fracture", () => {
  const whole = buildPiece(intact);

  it("builds a believable, closed vase", () => {
    expect(openEdges(whole)).toBe(0);
    const kg = whole.volume * 2300;
    expect(kg).toBeGreaterThan(0.8);
    expect(kg).toBeLessThan(2.5);
  });

  it.each([1, 2, 3, 4, 5, 6])("conserves mass (seed %i)", (seed) => {
    const pieces = fracturePatch(intact, pattern({ seed })).map((p) => buildPiece(p, seed));
    const sum = pieces.reduce((s, p) => s + p.volume, 0);
    expect(Math.abs(sum / whole.volume - 1)).toBeLessThan(0.002);
    expect(pieces.every((p) => p.volume >= 0)).toBe(true);
    expect(pieces.length).toBeGreaterThanOrEqual(35);
  });

  it("makes closed shards with interior walls", () => {
    const pieces = fracturePatch(intact, pattern()).map((p) => buildPiece(p));
    expect(pieces.reduce((s, p) => s + openEdges(p), 0)).toBeLessThan(6);
    expect(pieces.every((p) => p.surf.some((x, i) => i % 2 === 0 && x === 1))).toBe(true);
  });

  it("makes smaller pieces near the impact", () => {
    const impact = [0.09, 0.15, 0] as const;
    const pieces = fracturePatch(intact, pattern()).map((p) => buildPiece(p));
    const d = (p: PieceMesh) => Math.hypot(p.centroid[0] - impact[0], p.centroid[1] - impact[1], p.centroid[2] - impact[2]);
    const mean = (l: PieceMesh[]) => l.reduce((s, p) => s + p.area, 0) / l.length;
    expect(mean(pieces.filter((p) => d(p) < 0.05))).toBeLessThan(mean(pieces.filter((p) => d(p) > 0.14)) * 0.5);
  });

  it("can break a shard again without losing mass", () => {
    const [big] = fracturePatch(intact, pattern({ count: 8 })).sort((a, b) => buildPiece(b).area - buildPiece(a).area);
    const parent = buildPiece(big);
    const kids = fracturePatch(big, pattern({ count: 5, impact: null, seed: 3 })).map((p) => buildPiece(p));
    expect(kids.length).toBeGreaterThan(3);
    // The rough middle of a broken wall is re-rolled, so allow a hair more drift here.
    expect(Math.abs(kids.reduce((s, p) => s + p.volume, 0) / parent.volume - 1)).toBeLessThan(0.02);
  });

  it("is repeatable from a seed, varied between seeds, and quick", () => {
    const t = performance.now();
    const a = crackSegments(fracturePatch(intact, pattern()));
    const ms = performance.now() - t;
    expect(a).toEqual(crackSegments(fracturePatch(intact, pattern())));
    expect(a).not.toEqual(crackSegments(fracturePatch(intact, pattern({ seed: 8 }))));
    console.info(`fracture into 40: ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(150);
  });
});
