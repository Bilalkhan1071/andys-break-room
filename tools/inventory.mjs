// Spawns every item, checks it rests quietly, then hits it hard. Also opens every room and checks nothing breaks by itself.
import { open } from "./lib.mjs";
const { page, done } = await open({ scale: 1, width: 640, height: 400 });
const out = await page.evaluate(async () => {
  const g = window.game, V = g.player.position.constructor, bad = [], s = (ms) => new Promise((r) => setTimeout(r, ms)); g.manual = true; g.applyQuality("low"); await g.openRoom("empty");
  const ids = await (async () => { const m = await import("/src/data/items.ts"); return Object.keys(m.ITEMS); })(); const quiet = ["solid", "rubber", "metal"]; g.player.position.set(3, 0.84, 3);
  for (const id of ids) {
    for (const t of [...g.things.all]) g.things.remove(t, false); await g.things.load([id]); await s(25);
    const hangs = (await import("/src/data/items.ts")).ITEMS[id].hangs && id !== "pinata", t = g.things.spawn(id, new V(0, hangs ? 1 : 0.004, hangs ? -3.47 : 0)); g.advance(900, 16);
    if (!g.things.all.has(t) || t.opened || t.parts.some((p) => p.damage > 0.2)) bad.push(`${id} damages itself at rest: ${t.parts.map((p, i) => [i, +p.damage.toFixed(2), p.look]).filter((x) => x[1] > 0.05).join(" / ")} tilt ${t.q1.toArray().map((x) => x.toFixed(2))} opened ${t.opened}`); else if (id !== "wreckingBall" && t.body.linvel().y ** 2 + t.body.linvel().x ** 2 > 0.05) bad.push(`${id} will not settle`);
    const p = t.parts.reduce((a, b) => (a.piece.area > b.piece.area ? a : b)), at = g.things.centre(p), mats = (await import("/src/data/materials.ts")).MATERIALS, tough = quiet.some((m) => p.mat === mats[m]);
    for (let i = 0; i < 6 && g.things.all.has(t) && t.parts.includes(p); i++) { g.things.strike(p, { point: g.things.centre(p), dir: new V(0.3, -0.1, -1).normalize(), speed: 16, mass: 6, area: 0.002 }); g.advance(120, 16); await s(12); }
    if (!tough && g.things.all.has(t) && t.parts.includes(p)) bad.push(`${id} would not break`);
  }
  for (const r of ["break", "office", "grandma", "kitchen", "electronics", "empty"]) { await g.openRoom(r); await s(60); g.advance(2500, 16); const d = g.things.stats(), moved = [...g.things.all].filter((t) => t.opened || t.parts.some((p) => p.damage > 0.3)).map((t) => t.id), fell = [...g.things.all].filter((t) => Math.abs(t.q1.x) + Math.abs(t.q1.z) > 0.25 && !["bookRed", "bookBlue", "bookGreen"].includes(t.id)).map((t) => t.id); g.advance(3500, 16); d.awake = g.things.stats().awake; if (moved.length || fell.length || d.shards || d.awake > 6) bad.push(`${r}: shards ${d.shards}, awake ${d.awake}, damaged [${moved}], fallen [${fell}]`); }
  return { items: ids.length, bad };
});
console.log(`${out.items} items, 6 rooms`); console.log(out.bad.length ? out.bad.join("\n") : "PASS all rest quietly and all break"); await done();
