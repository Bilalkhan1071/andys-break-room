import { describe, expect, it } from "vitest";
import { boxSolid, buildSolid, fractureSolid, solidCracks } from "../src/fracture/convex";
import type { SeedPattern, V3 } from "../src/fracture/shell";

const pattern = (over: Partial<SeedPattern> = {}): SeedPattern => ({ impact: [0.1, 0.05, 0], count: 30, concentration: 3, roughness: 0.002, seed: 5, ...over });
const total = (l: { volume: number }[]) => l.reduce((s, p) => s + p.volume, 0);

describe("convex fracture", () => {
  const cases: [string, V3, Partial<SeedPattern>][] = [
    ["plank along the grain", [0.9, 0.12, 0.02], { grain: [0.2, 1, 1] }],
    ["window, radial", [0.8, 0.6, 0.004], { radial: true, count: 45 }],
    ["brick", [0.21, 0.065, 0.1], { count: 9 }],
    ["drywall", [1.2, 1.2, 0.013], { count: 40 }],
  ];
  it.each(cases)("%s conserves mass", (_, size, over) => {
    const s = boxSolid({ size }), pieces = fractureSolid(s, pattern(over)).map((p) => buildSolid(p));
    expect(pieces.length).toBeGreaterThan(5);
    expect(Math.abs(total(pieces) / (size[0] * size[1] * size[2]) - 1)).toBeLessThan(0.001);
    expect(solidCracks(fractureSolid(s, pattern(over))).length).toBeGreaterThan(0);
  });
  it("splinters run along the grain", () => {
    const pieces = fractureSolid(boxSolid({ size: [0.9, 0.1, 0.04] }), pattern({ grain: [0.18, 1, 1], impact: null, count: 24 })).map((p) => buildSolid(p));
    const span = (p: Float32Array, k: number) => { let lo = 9, hi = -9; for (let i = k; i < p.length; i += 3) { lo = Math.min(lo, p[i]); hi = Math.max(hi, p[i]); } return hi - lo; };
    const ratio = pieces.map((p) => span(p.position, 0) / Math.max(span(p.position, 1), span(p.position, 2)));
    expect(ratio.reduce((a, b) => a + b, 0) / ratio.length).toBeGreaterThan(3);
  });
  it("pieces can break again", () => {
    const big = fractureSolid(boxSolid({ size: [0.5, 0.5, 0.1] }), pattern({ count: 5 }))[0], v = buildSolid(big).volume;
    expect(Math.abs(total(fractureSolid(big, pattern({ count: 4, impact: null })).map((p) => buildSolid(p))) / v - 1)).toBeLessThan(0.001);
  });
  it("a dentable box has vertices to move", () => {
    const p = buildSolid(boxSolid({ size: [0.4, 1, 0.5] }), 16);
    expect(p.position.length / 3).toBeGreaterThan(500);
    expect(p.volume).toBeCloseTo(0.2, 4);
  });
});
