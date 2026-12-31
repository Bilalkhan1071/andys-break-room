// Photographs every room from two corners, and checks each settles without breaking anything.
import { open } from "./lib.mjs";
const { page, shot, done } = await open({ scale: 1, width: 1280, height: 720 }), low = process.env.LOW ? "low" : null;
for (const r of (process.env.ROOMS ?? "break,office,grandma,kitchen,electronics,empty").split(",")) {
  const s = await page.evaluate(async ([r, low]) => { const g = window.game; g.manual = true; if (low) g.applyQuality(low); const t = performance.now(); await g.openRoom(r); const ms = Math.round(performance.now() - t); document.querySelector("#tape").style.display = "none"; g.camera.children; g.view.rig.visible = false; g.player.position.set(0.3, 0.84, 2.9); g.player.yaw = 0.03; g.player.pitch = -0.06; g.advance(700, 16); const d = g.things.stats(); return `${r}: opened in ${ms} ms, ${d.things} things, ${d.parts} parts, awake ${d.awake}, shards ${d.shards}, colliders ${g.world.colliders.len()}, draws ${g.diagnostics().draws}, fallen [${[...g.things.all].filter((t) => Math.abs(t.q1.x) + Math.abs(t.q1.z) > 0.25 && !t.id.startsWith("book")).map((t) => t.id)}], damaged [${[...g.things.all].filter((t) => t.opened).map((t) => t.id)}]`; }, [r, low]); console.log(s);
  await shot(`room-${r}-a`); await page.evaluate(() => { const g = window.game; g.player.position.set(2.6, 0.84, 2.3); g.player.yaw = 0.95; g.player.pitch = -0.08; g.advance(60); }); await shot(`room-${r}-b`);
}
await done();
