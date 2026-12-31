// Real-time frame pacing on the real GPU. Run it alone: anything else using the GPU skews the numbers.
import { open } from "./lib.mjs";
const { page, loadMs, done, wait } = await open();
const cdp = await page.context().newCDPSession(page);
const diag = (n) => page.evaluate(() => { const g = window.game, d = g.diagnostics(), slow = g.frameTimes.filter((x) => x > 20).length, all = g.frameTimes.length; g.frameTimes.length = 0; return { fps: Math.round(1000 / d.p50), p95: d.p95, p99: d.p99, worst: d.max, slowFrames: `${slow}/${all}`, workMs: d.workMs, bodies: d.bodies, awake: d.awake, shards: d.shards, quality: d.quality }; }).then((d) => console.log(n.padEnd(34), JSON.stringify(d)));
const rampage = () => page.evaluate(async () => {
  const g = window.game, s = (ms) => new Promise((r) => setTimeout(r, ms)); await g.reset(); g.frameTimes.length = 0;
  for (const [tool, x, z, yaw, pitch] of [["sledge", 0, 0.75, 0, -0.42], ["bat", -0.7, -2.1, 0.2, -0.3], ["sledge", 1.35, -2.2, 0, -0.35], ["piano", -0.6, -0.4, 0.9, -0.3], ["bat", 1.1, -1.7, -1.5, -0.4]]) { g.equip(tool); g.player.position.set(x, 0.84, z); g.player.yaw = yaw; g.player.pitch = pitch; for (let i = 0; i < 2; i++) { await s(150); g.press(); await s(tool === "sledge" ? 1350 : 800); g.release(); await s(450); } }
});
console.log("load ms", loadMs); await page.evaluate(() => { window.game.frameTimes.length = 0; }); await wait(2000); await diag("full room, standing still");
await rampage(); await diag("rampage");
await page.evaluate(() => { const p = window.game.pipeline; p.setLoad(1.42); }); await rampage(); await diag("rampage, 2x pixels");
await page.evaluate(() => { const p = window.game.pipeline; p.setLoad(1); }); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 2 }); await rampage(); await diag("rampage, processor at half speed");
await done();
