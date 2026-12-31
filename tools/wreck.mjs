// Wrecks the whole room without stopping and reports what gets slower as the mess grows. Run it alone.
import { open } from "./lib.mjs";
const { page, done } = await open({ width: 1512, height: 860 }), cdp = await page.context().newCDPSession(page), SECONDS = Number(process.env.SECONDS ?? 48);
if (process.env.THROTTLE) await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(process.env.THROTTLE) });
await page.evaluate(async (quality) => {
  window.MATS = (await import('/src/data/materials.ts')).MATERIALS;
  const g = window.game, W = (window.W = { sum: {}, n: 0, gaps: [], on: true }), wrap = (o, k, n) => { const f = o[k].bind(o); o[k] = (...a) => { const t = performance.now(), r = f(...a); W.sum[n] = (W.sum[n] ?? 0) + performance.now() - t; return r; }; };
  wrap(g.world, "step", "physics"); wrap(g.things, "afterStep", "after"); wrap(g.things, "beforeStep", "before"); wrap(g.things, "sync", "sync"); wrap(g.pipeline, "render", "render"); wrap(g.shards, "snapshot", "snapshot"); wrap(g.chips, "update", "chips"); wrap(g.chips, "setSurfaces", "surfaces"); wrap(g.decals, "update", "decals"); wrap(g.things, "shatter", "shatter"); wrap(g.things, "underfoot", "underfoot"); wrap(g.things, "rattle", "rattle");
  setInterval(() => { const n = g.things.live.size; if (n > (W.peak?.n ?? 0)) { const c = {}; for (const t of g.things.live) { const k = `${t.id || 'shard'}:${Object.entries(window.MATS).find(([, m]) => m === t.parts[0]?.mat)?.[0]}${t.parts.length > 1 ? '*' : ''}`; c[k] = (c[k] ?? 0) + 1; } W.peak = { n, limit: g.things.maxBodies, c: Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 9).map((x) => x.join(' ')).join(', ') }; } }, 50);
  let s = 0; const st = g.step.bind(g); g.step = () => { s++; st(); }; let l = performance.now(); const f = g.frame.bind(g); g.frame = (t) => { const n = performance.now(), a = g.time; f(t); if (g.time !== a) { W.gaps.push(n - l); l = n; W.sum.js = (W.sum.js ?? 0) + performance.now() - n; W.n++; W.sum.steps = (W.sum.steps ?? 0) + s; } s = 0; };
  const settings = [...document.querySelectorAll("select[name=quality]")][0]; settings.value = quality; settings.dispatchEvent(new Event("input"));
}, process.env.QUALITY ?? "battery");
if (process.env.ROOM) await page.evaluate((r) => window.game.openRoom(r), process.env.ROOM);
// HEAVY=1: things made of many parts, which is where rubble really piles up.
if (process.env.HEAVY) await page.evaluate(async () => { const g = window.game, V = g.player.position.constructor; await g.openRoom("empty"); const list = [["brickWall", -2.4, -1], ["brickWall", 2.4, -1], ["brickWall", 0, -2.6], ["brickWall", 0, 1.8], ["piano", -2.6, -2.8], ["piano", 2.6, -2.8], ["keyboard", -0.8, 0], ["keyboard", 0.8, 0], ["keyboard", 0, 0.6], ["crate", -1.5, 1], ["crate", 1.5, 1], ["crate", -1.4, -1.6], ["crate", 1.4, -1.6], ["vending", -3.2, 1.5], ["pinata", 0, -1.2], ["printer", 3, 1.8]]; await g.things.load(list.map((l) => l[0])); for (const [id, x, z] of list) g.make(id, new V(x, id === "pinata" ? 1.25 : 0.004, z)); });
void page.evaluate(async () => {
  const g = window.game, s = (ms) => new Promise((r) => setTimeout(r, ms)), tools = ["bat", "sledge", "crowbar", "bat", "guitar", "sledge"]; let k = 0;
  while (window.W.on) {
    let all = [...g.things.all].filter((t) => t.def && !t.frozen && t.mass > 0.3 && t.p1.y < 2.6); const whole = all.filter((t) => !t.opened); if (whole.length < 8 && !location.hash.includes('heavy')) { for (let i = 0; i < 6; i++) { const id = ["vaseBlue", "crate", "tv", "chair", "watermelon", "monitor", "gnome", "printer"][(k + i) % 8]; if (g.things.ready(id)) g.make(id, new (g.player.position.constructor)(Math.random() * 5 - 2.5, 0.02, Math.random() * 4 - 2.4)); } }
    const t = (whole.length ? whole : all)[Math.floor(Math.random() * (whole.length || all.length))]; if (!t) { await s(100); continue; }
    if (k++ % 4 === 0) g.equip(tools[(k >> 2) % 6]); const a = Math.random() * 6.28, c = t.p1.clone(); c.y += Math.min(0.8, t.size * 0.4); const e = g.player.position; e.set(Math.max(-3.6, Math.min(3.6, c.x + Math.cos(a) * 1.15)), 0.84, Math.max(-3.1, Math.min(3.1, c.z + Math.sin(a) * 1.15))); g.player.yaw = Math.atan2(e.x - c.x, e.z - c.z); g.player.pitch = Math.atan2(c.y - 1.66, Math.hypot(e.x - c.x, e.z - c.z)); await s(60); g.press(); await s(520); g.release(); await s(330);
  }
}).catch(() => {});
if (process.env.PROFILE) { await cdp.send("Profiler.enable"); }
const slot = Number(process.env.SLOT ?? 8);
for (let i = 0; i < SECONDS / slot; i++) {
  if (process.env.PROFILE && i === Math.floor(SECONDS / slot) - 1) await cdp.send("Profiler.start");
  await page.waitForTimeout(slot * 1000);
  const line = await page.evaluate((i) => { const g = window.game, W = window.W, q = W.gaps.splice(0).sort((a, b) => a - b), n = W.n, sum = W.sum; W.sum = {}; W.n = 0; const st = g.things.stats(), total = q.reduce((a, b) => a + b, 0), steps = sum.steps; delete sum.steps; return `${String(i).padStart(3)}s  fps ${(1000 * q.length / total).toFixed(0).padStart(3)}  worst ${q[q.length - 1].toFixed(0).padStart(4)}  p95 ${q[Math.floor(q.length * 0.95)].toFixed(0).padStart(3)} | limit ${g.things.maxBodies} bodies ${st.bodies} awake ${st.awake} pieces ${g.things.all.size} colliders ${g.world.colliders.len()} | per frame ms: ${Object.entries(sum).sort((a, b) => b[1] - a[1]).filter(([, v]) => v / n > 0.15).map(([k, v]) => `${k} ${(v / n).toFixed(1)}`).join(" ")} | steps ${(steps / n).toFixed(1)} | sound ${g.audio.ctx.state} voices ${g.audio.voices}`; }, (i + 1) * slot).catch((e) => `NO FRAMES: ${String(e).slice(0, 80)}`); console.log(line); console.log('       peak', await page.evaluate(() => { const p = window.W.peak; window.W.peak = null; return p ? `${p.n} (limit ${p.limit}): ${p.c}` : ''; })); if (line.startsWith("NO")) break;
}
await page.evaluate(() => { window.W.on = false; });
if (process.env.PROFILE) { const { profile } = await cdp.send("Profiler.stop"), self = new Map(), by = new Map(profile.nodes.map((n) => [n.id, n])); profile.samples.forEach((id, i) => { const n = by.get(id), k = `${n.callFrame.functionName || "(anon)"} ${n.callFrame.url.split("/").pop().split("?")[0]}:${n.callFrame.lineNumber}`; self.set(k, (self.get(k) ?? 0) + profile.timeDeltas[i] / 1000); }); console.log(`busiest functions, share of the last ${slot} s:`); for (const [k, v] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 18)) console.log(`  ${(v / slot / 10).toFixed(1).padStart(5)}%  ${k}`); }
await done();
