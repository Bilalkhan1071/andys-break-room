// Photographs the room, one hit in slow steps, and a few tools. Frame rate is not measured here.
import { open } from "./lib.mjs";
const { page, loadMs, shot, done, wait } = await open();
console.log("load ms", loadMs);
const run = (f, a) => page.evaluate(f, a), diag = async (n) => console.log(n, JSON.stringify(await run(() => window.game.diagnostics())));
await run(() => { window.game.manual = true; window.game.advance(700); }); await shot("a0-room"); await diag("room");
const look = (x, z, yaw, pitch) => run(([x, z, yaw, pitch]) => { const g = window.game; g.player.position.set(x, 0.84, z); g.player.yaw = yaw; g.player.pitch = pitch; g.advance(60); }, [x, z, yaw, pitch]);
for (const [n, ...v] of [["a1-left", -0.6, 0.8, 1.0, -0.2], ["a2-right", 0.6, 0.8, -1.0, -0.2], ["a3-back", 0, -1.6, 3.14, -0.15]]) { await look(...v); await shot(n); }
await look(-0.9, -0.5, 0.75, -0.35); await shot("a4-chair"); await look(1.6, -0.7, -0.75, -0.45); await shot("a5-table"); await look(-0.25, 0.1, 0.1, -0.55); await shot("a6-glass"); await look(0, 0.75, 0, -0.42);
const hit = async (name, hold, frames) => { await run((h) => { const g = window.game; g.press(); g.advance(h); g.release(); g.advance(9); }, hold); await wait(160); await run(() => { const g = window.game; for (let i = 0; i < 40 && !g.swing.connected && g.swing.phase !== "recover"; i++) g.advance(8.34); }); for (const [i, ms] of frames.entries()) { await run((m) => window.game.advance(m), ms); await shot(`${name}-${i}`); } };
await hit("b-bat", 950, [30, 110, 700]);
await hit("c-back", 300, [90]);
await run(() => window.game.equip("sledge")); await run(() => window.game.advance(500)); await hit("d-sledge", 1500, [60, 500]);
await diag("after"); await done();
