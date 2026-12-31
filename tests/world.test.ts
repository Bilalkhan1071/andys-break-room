import { describe, expect, it } from "vitest";
import { groupsOf } from "../src/game/bonds";
import { parseLayouts } from "../src/game/layouts";
import { ITEMS } from "../src/data/items";
import { LOOKS } from "../src/data/looks";
import { MATERIALS } from "../src/data/materials";
import { ROOMS } from "../src/data/rooms";
import { TOOLS } from "../src/data/tools";

describe("bonds", () => {
  it("a table keeps together until its top is gone", () => {
    const bonds = [[1, 0], [2, 0], [3, 0]] as const;
    expect(groupsOf([0, 1, 2, 3], bonds)).toHaveLength(1);
    expect(groupsOf([1, 2, 3], bonds)).toHaveLength(3);
  });
});
describe("saved layouts", () => {
  const known = (id: string) => id in ITEMS, good = { name: "Mine", room: "office", things: [{ id: "vaseBlue", p: [0, 1, 2], q: [0, 0, 0, 1] }] };
  it("round trips", () => expect(parseLayouts(JSON.stringify([good]), known)).toEqual([good]));
  it("survives rubbish", () => {
    for (const bad of [null, "", "{", "7", '[null,3,{"name":1}]']) expect(parseLayouts(bad, known)).toEqual([]);
    expect(parseLayouts(JSON.stringify([{ ...good, things: [{ id: "nope", p: [0, 0, 0], q: [0, 0, 0, 1] }, { id: "plate", p: [0, "x", 0], q: [0, 0, 0, 1] }, ...good.things] }]), known)[0].things).toHaveLength(1);
  });
});
describe("data", () => {
  it("every item, part, room and tool refers to things that exist", () => {
    for (const [id, i] of Object.entries(ITEMS)) { expect(i.parts.length, id).toBeGreaterThan(0); i.parts.forEach((p, n) => { expect(MATERIALS[p.mat], id).toBeDefined(); expect(LOOKS[p.look], id).toBeDefined(); expect(p.to ?? 0, `${id} part ${n}`).toBeLessThan(i.parts.length); if (n) expect(p.to, `${id} part ${n}`).not.toBe(n); }); for (const c of i.contains ?? []) expect(ITEMS[c.item], id).toBeDefined(); }
    for (const [id, r] of Object.entries(ROOMS)) for (const [item, x, y, z] of r.items) { expect(ITEMS[item], `${id}: ${item}`).toBeDefined(); expect(Math.abs(x), `${id}: ${item}`).toBeLessThan(4); expect(Math.abs(z), `${id}: ${item}`).toBeLessThan(3.5); expect(y).toBeGreaterThanOrEqual(0); }
    for (const t of Object.values(TOOLS)) for (const item of t.kind === "throw" ? t.items : t.kind === "drop" || t.kind === "cannon" ? [t.item] : []) expect(ITEMS[item]).toBeDefined();
  });
  it("every item starts in one piece", () => { for (const [id, i] of Object.entries(ITEMS)) expect(groupsOf(i.parts.map((_, n) => n), i.parts.flatMap((p, n) => (n && (p.to ?? 0) >= 0 ? [[n, p.to ?? 0] as const] : []))), id).toHaveLength(1); });
});
