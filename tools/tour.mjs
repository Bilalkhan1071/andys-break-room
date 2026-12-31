// Uses every tool on a fitting victim and photographs the result.
import { open } from "./lib.mjs";
const { page, shot, done, wait } = await open({ scale: 1, width: 1200, height: 700 });
const run = (f, a) => page.evaluate(f, a);
await run(() => { window.game.manual = true; return window.game.openRoom("empty"); });
const cases = [["hands", "watermelon", 900], ["hands", "drywall", 900], ["crowbar", "crate", 600], ["golf", "tv", 700], ["pan", "gnome", 600], ["guitar", "monitor", 1000], ["bat", "pinata", 800], ["sledge", "brickWall", 1300], ["sledge", "vending", 1300], ["bat", "filingCabinet", 800], ["bat", "window", 800], ["bat", "glassDoor", 800], ["billiards", "mirror", 700], ["bowling", "bookshelf", 1000], ["anvil", "table", 0], ["piano", "deskLong", 0], ["duck", "chair", 0], ["ball", "brickWall", 0], ["cannon", "fishTank", 1500], ["wrench", "printer", 700]];
const names = [];
for (const [tool, item, hold] of cases) {
  const before = await run(async ([tool, item]) => { const g = window.game; for (const t of [...g.things.all]) g.things.remove(t, false); await g.things.load([item]); g.equip(tool); g.advance(500);
    const V = g.player.position.constructor, tall = ["brickWall", "drywall", "vending", "filingCabinet", "window", "glassDoor", "bookshelf", "mirror", "table", "deskLong", "chair"].includes(item); let y = 0.004; if (!tall) { g.things.spawn("desk", new V(0, 0.003, -0.5)); y = 0.864; }
    g.things.spawn(item, new V(0, item === "mirror" ? 1 : y, item === "mirror" ? -3.48 : -0.5)); const far = ["anvil", "piano", "duck", "ball", "bowling", "billiards", "cannon", "wrench"].includes(tool); g.player.position.set(0.05, 0.84, item === "mirror" ? -1.5 : far ? 1.7 : 0.72); const v = [...g.things.all].find((t) => t.id === item), big = v.parts.reduce((a, b) => (a.piece.area > b.piece.area ? a : b)), c = g.things.centre(big), e = g.player.position; g.player.yaw = Math.atan2(e.x - c.x, e.z - c.z); g.player.pitch = Math.atan2(Math.max(c.y, 0.5) - 1.66, Math.hypot(c.x - e.x, c.z - e.z)); g.advance(400); return g.things.stats(); }, [tool, item]);
  await wait(160); await run((h) => { const g = window.game; g.press(); g.advance(h || 9); g.release(); g.advance(9); }, hold); await wait(120);
  await run((t) => window.game.advance(t), ["anvil", "piano", "duck"].includes(tool) ? 820 : tool === "ball" ? 1500 : 330); const n = `t-${names.length.toString().padStart(2, "0")}-${tool}-${item}`; await shot(n); names.push(`${n}.png`);
  const s = await run(() => { const g = window.game; g.advance(500); return { ...g.things.stats(), dents: [...g.things.all].flatMap((t) => t.parts).filter((p) => p.ownPiece).length }; }); if (process.env.VERBOSE || (s.parts === before.parts && !s.dents)) console.log(`${tool} -> ${item}: parts ${before.parts} to ${s.parts}, shards ${s.shards}, things ${s.things}, dents ${s.dents}`);
}
await done();
