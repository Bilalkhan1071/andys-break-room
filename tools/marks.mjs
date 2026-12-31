// Close-ups of the damage left on walls, floor, desk and metal.
import { open } from "./lib.mjs";
const { page, shot, done, wait } = await open({ scale: 1, width: 1200, height: 700 });
const run = (f, a) => page.evaluate(f, a);
await run(async () => { const g = window.game; g.manual = true; await g.things.load(["filingCabinet", "deskLong"]); await g.openRoom("empty"); });
const at = (x, z, yaw, pitch) => run(([x, z, yaw, pitch]) => { const g = window.game; g.player.position.set(x, 0.84, z); g.player.yaw = yaw; g.player.pitch = pitch; g.advance(60); }, [x, z, yaw, pitch]);
const hit = async (tool, hold) => { await run((t) => { if (window.game.toolId !== t) window.game.equip(t); window.game.advance(300); }, tool); await run((h) => { const g = window.game; g.press(); g.advance(h); g.release(); g.advance(9); }, hold); await wait(120); await run(() => window.game.advance(900)); };
await at(2.2, -2.3, 0, -0.1); await hit("bat", 950); await at(2.5, -2.3, 0, -0.25); await hit("sledge", 1500); await at(1.9, -2.3, 0, -0.3); await hit("bat", 300); await at(2.2, -2.3, 0, -0.15); await shot("m0-wall");
await at(0, 0.6, 0, -0.62); await hit("bat", 260); await at(0.18, 0.6, 0, -0.62); await hit("crowbar", 200); await at(-0.2, 0.6, 0, -0.6); await hit("golf", 200); await at(0, 0.35, 0, -0.9); await shot("m1-desk");
await run(() => { const g = window.game, V = g.player.position.constructor; g.things.spawn("filingCabinet", new V(-2.2, 0.004, -2.6)); g.advance(200); }); await at(-2.2, -1.35, 0, -0.6); await hit("bat", 300); await at(-2.25, -1.35, 0, -0.75); await hit("pan", 700); await at(-2.0, -1.4, 0, -0.65); await shot("m2-metal");
await done();
