import { describe, expect, it } from "vitest";
import { generate, impulseResponse, roomTone, VARIANTS, type SoundId } from "../src/audio/synth";

const SR = 44100;
describe("generated sound", () => {
  it.each(Object.keys(VARIANTS) as SoundId[])("%s is audible, clean and varied", (id) => {
    const takes = Array.from({ length: VARIANTS[id] }, (_, i) => generate(id, i + 1, SR));
    for (const t of takes) {
      const peak = t.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
      expect(t.every(Number.isFinite)).toBe(true);
      expect(peak).toBeGreaterThan(0.3);
      expect(peak).toBeLessThanOrEqual(1);
      expect(Math.abs(t[t.length - 1])).toBeLessThan(0.01); // no click at the end
    }
    expect(takes[0]).not.toEqual(takes[1]);
  });
  it("room tone and echo are finite", () => {
    expect(roomTone(SR).every(Number.isFinite)).toBe(true);
    for (const c of impulseResponse(SR)) expect(c.every(Number.isFinite)).toBe(true);
  });
});
