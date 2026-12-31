// Every swing of every tool must hit the vase on the desk from the normal spot.
import { open } from "./lib.mjs";
const { page, done } = await open({ scale: 1, width: 640, height: 400 });
console.log((await page.evaluate(async () => {
  const g = window.game, s = (ms) => new Promise((r) => setTimeout(r, ms)), out = []; g.manual = true; g.applyQuality("low"); const V = g.player.position.constructor; await g.openRoom("empty"); await g.things.load(["vaseBlue"]);
  let log = []; const st = g.things.strike.bind(g.things); g.things.strike = (p, h) => { const r = st(p, h); if (h.mass !== Infinity) log.push(`${p.thing.id || "shard"}@${h.speed.toFixed(0)}:${r.state}`); return r; };
  for (const id of ["hands", "bat", "sledge", "crowbar", "golf", "pan", "guitar", "laser"]) for (const hold of [120, 1500]) { g.equip(id); const n = g.swing.tool.styles.length;
    for (let i = 0; i < n; i++) { for (const t of [...g.things.all]) g.things.remove(t, false); const seed = i; g.things.spawn("desk", new V(0, 0.003, -0.5)); const v = g.things.spawn("vaseBlue", new V(0, 0.864, -0.5)); g.things.settle(); g.player.position.set(0, 0.84, 0.78); g.player.yaw = 0; g.player.pitch = -0.42; g.advance(900, 16); g.swing.next = i; log = []; g.advance(700, 16); g.press(); g.advance(hold, 16); const name = g.swing.style.name; g.release(); g.advance(9); await s(60); g.advance(700, 16); if (id === "laser") { await s(70); g.advance(500, 16); } out.push(`${v.opened || !g.things.all.has(v) ? "ok  " : "MISS"} ${id} ${name} ${hold > 500 ? "full" : "quick"} reach ${g.swing.reach.toFixed(2)} ${log.slice(0, 3).join(" ")}`); void seed; } }
  return out; })).join("\n")); await done();
