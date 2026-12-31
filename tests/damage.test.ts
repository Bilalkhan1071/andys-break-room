import { describe, expect, it } from "vitest";
import { applyImpact, pieceCount, shardBreakEnergy, type Impact } from "../src/damage/damage";
import { MATERIALS } from "../src/data/materials";
import { TOOLS, type SwingTool } from "../src/data/tools";

const mat = MATERIALS.ceramic;
const bat = TOOLS.bat as SwingTool;
const hit = (speed: number, over: Partial<Impact> = {}): Impact => ({ speed, hitterMass: bat.effectiveMass, targetMass: 1.4, contactArea: bat.contactArea, weakness: 1, ...over });

describe("damage", () => {
  it("a brush does nothing, however often", () => {
    let d = 0;
    for (let i = 0; i < 100; i++) d = applyImpact(d, hit(1), mat, 1).damage;
    expect(d).toBe(0);
  });
  it("a tap cracks but does not break; repeated taps do", () => {
    const first = applyImpact(0, hit(bat.tapSpeed), mat, 1);
    expect(first.state).toBe("cracked");
    let d = first.damage, taps = 1;
    while (d < 1) { d = applyImpact(d, hit(bat.tapSpeed), mat, 1).damage; taps++; }
    expect(taps).toBeGreaterThanOrEqual(2);
    expect(taps).toBeLessThanOrEqual(5);
  });
  it("harder swings break it into more pieces", () => {
    const soft = applyImpact(0, hit(bat.minSpeed), mat, 1), hard = applyImpact(0, hit(bat.maxSpeed), mat, 1);
    expect(soft.state).toBe("broken");
    expect(pieceCount(hard.severity, mat)).toBeGreaterThan(pieceCount(soft.severity, mat) * 1.6);
  });
  it("weight, contact area, location and strength all matter", () => {
    const base = applyImpact(0, hit(4), mat, 1).damage;
    expect(applyImpact(0, hit(4, { hitterMass: 5 }), mat, 1).damage).toBeGreaterThan(base);
    expect(applyImpact(0, hit(4, { contactArea: 0.01 }), mat, 1).damage).toBeLessThan(base);
    expect(applyImpact(0, hit(4, { weakness: 1.5 }), mat, 1).damage).toBeGreaterThan(base);
    expect(applyImpact(0, hit(4), mat, 10).damage).toBeLessThan(base);
  });
  it("falling off the bench breaks a vase, a 10 cm drop does not", () => {
    const fall = (h: number) => applyImpact(0, hit(Math.sqrt(2 * 9.81 * h), { hitterMass: Infinity }), mat, 1).state;
    expect(fall(0.86)).toBe("broken");
    expect(fall(0.1)).not.toBe("broken");
  });
  it("small shards survive what big ones do not", () => {
    expect(shardBreakEnergy(0.0009, mat)).toBe(Infinity);
    expect(shardBreakEnergy(0.02, mat)).toBeLessThan(shardBreakEnergy(0.004, mat));
  });
});
