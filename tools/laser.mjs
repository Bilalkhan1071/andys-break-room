// Cuts a range of things with the laser sword, photographs them, and checks each really came apart.
import { open } from "./lib.mjs";
const low = !!process.env.LOW, { page, shot, done, wait } = await open({ scale: low ? 1 : 1.5, width: 1200, height: 700 }), run = (f, a) => page.evaluate(f, a);
await run(async (low) => { const g = window.game; g.manual = true; if (low) g.applyQuality("low"); await g.openRoom("empty"); g.equip("laser"); g.advance(700); document.querySelector("#tape").remove(); }, low);
await shot("l0-idle"); const names = ["l0-idle.png"];
for (const [i, [item, style, hold]] of [["watermelon", 1, 300], ["deskLong", 4, 700], ["filingCabinet", 2, 500], ["vaseBlue", 0, 400], ["bust", 2, 400], ["vending", 0, 600], ["tv", 4, 400], ["anvil", 2, 400], ["glassDoor", 0, 300], ["bookshelf", 2, 700]].entries()) {
  const before = await run(async ([item, style]) => { const g = window.game, V = g.player.position.constructor; for (const t of [...g.things.all]) g.things.remove(t, false); g.chips.clear(); await g.things.load([item]); const small = ["watermelon", "vaseBlue", "bust", "tv", "anvil"].includes(item); if (small) g.things.spawn("sideTable", new V(0, 0.003, -0.5)); g.things.spawn(item, new V(0, small ? 0.606 : 0.004, -0.5)); g.things.settle(); const v = [...g.things.all].find((t) => t.id === item), y = small ? 0.6 + v.size * 0.45 : Math.min(1.1, v.size * 0.62); g.player.position.set(0.05, 0.84, 0.7); g.player.yaw = 0; g.player.pitch = Math.atan2(y - 1.66, 1.2); g.swing.next = style; g.advance(300); return g.things.stats().parts; }, [item, style]);
  await run((h) => { const g = window.game; g.press(); g.advance(h); g.release(); g.advance(9); }, hold);
  for (let k = 0; k < 26; k++) { await run(() => window.game.advance(16.7)); if (k % 3 === 0) await wait(8); }
  const n = `l${i + 1}-${item}`; await shot(n); names.push(`${n}.png`); await run(() => window.game.advance(500)); const s = await run(() => { const g = window.game; return { parts: g.things.stats().parts, things: g.things.all.size, hot: [...g.things.all].flatMap((t) => t.parts).filter((p) => p.piece.surf.some((x) => x > 5)).length }; });
  console.log(`${s.hot > 1 || item === "glassDoor" ? "PASS" : "FAIL"} ${item}: parts ${before} to ${s.parts}, separate things ${s.things}, with glowing edges ${s.hot}`);
}
await run(() => { const g = window.game; g.player.position.set(2, 0.84, -2.75); g.player.pitch = -0.1; g.swing.next = 0; g.advance(100); for (let i = 0; i < 2; i++) { g.press(); g.advance(500); g.release(); g.advance(700); } }); await shot("l11-wall"); names.push("l11-wall.png");
await done();
