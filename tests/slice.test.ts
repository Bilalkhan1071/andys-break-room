import { describe, expect, it } from "vitest";
import { ITEMS } from "../src/data/items";
import { boxSolid, buildSolid, facesToSolid, sliceBoth } from "../src/fracture/convex";
import { buildPiece, fillSolid, lathePatch, patchFaces, slicePatch, type Lathe, type PieceMesh, type V3 } from "../src/fracture/shell";

const sum = (l: PieceMesh[]) => l.reduce((s, p) => s + p.volume, 0), unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
const lathe = (id: string) => lathePatch(ITEMS[id].parts[0].shape as unknown as Lathe), hot = (p: PieceMesh) => p.surf.some((x, i) => i % 2 === 0 && x > 5);

describe("hot blade", () => {
  it.each([[[1, 0, 0]], [[0.3, 1, 0.2]], [[1, 1, -1]]] as [V3][])("cuts a plank in two along %j without losing any", (n) => {
    const s = boxSolid({ size: [0.9, 0.04, 0.6] }), two = sliceBoth(s, unit(n), 0.005, 3).map((p) => buildSolid(p));
    expect(two).toHaveLength(2); expect(sum(two)).toBeCloseTo(0.9 * 0.04 * 0.6, 7); expect(two.every(hot)).toBe(true);
  });
  it("cuts a hollow vase cleanly, and again", () => {
    const vase = lathe("vaseBlue"), whole = buildPiece(vase).volume, two = slicePatch(vase, unit([0.2, 1, 0.1]), 0.2, 3), built = two.map((p) => buildPiece(p));
    expect(two).toHaveLength(2); expect(Math.abs(sum(built) / whole - 1)).toBeLessThan(0.003); expect(built.every(hot)).toBe(true);
    const again = slicePatch(two[0], [1, 0, 0], 0, 4); expect(again.length).toBeGreaterThan(1); expect(Math.abs(sum(again.map((p) => buildPiece(p))) / built[0].volume - 1)).toBeLessThan(0.01);
  });
  it("cuts a watermelon flat, rind to rind", () => {
    const melon = facesToSolid(patchFaces(fillSolid(lathe("watermelon"), 0.04))), whole = buildSolid(melon).volume, two = sliceBoth(melon, unit([0.4, 1, 0]), 0.17, 3).map((p) => buildSolid(p));
    expect(two).toHaveLength(2); expect(Math.abs(sum(two) / whole - 1)).toBeLessThan(0.002); expect(two.every((p) => p.position.length / 3 <= 7000 && p.index.length <= 30000)).toBe(true);
  });
  it("leaves things alone when it misses", () => { expect(sliceBoth(boxSolid({ size: [1, 1, 1] }), [1, 0, 0], 2, 0)).toHaveLength(1); expect(slicePatch(lathe("plate"), [0, 1, 0], 5, 0)).toHaveLength(1); });
});
