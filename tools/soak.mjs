// 50 smash-and-reset rounds of the full room, then checks that nothing piled up.
import { open } from "./lib.mjs";
const { page, done } = await open({ scale: 1, width: 640, height: 400 });
const cdp = await page.context().newCDPSession(page);
const sample = async () => { for (let i = 0; i < 3; i++) await cdp.send("HeapProfiler.collectGarbage"); return page.evaluate(() => { const g = window.game, d = g.diagnostics(); return { heapMB: +(performance.memory.usedJSHeapSize / 1e6).toFixed(1), bodies: g.world.bodies.len(), colliders: g.world.colliders.len(), geometries: d.geometries, textures: d.textures, parts: d.parts, freeSlots: g.shards.freeSlots, nodes: document.querySelectorAll("*").length }; }); };
const rounds = (n) => page.evaluate(async (n) => { const g = window.game, s = (ms) => new Promise((r) => setTimeout(r, ms)); g.manual = true; g.applyQuality("low"); let broken = 0; const tools = ["bat", "sledge", "crowbar", "hands"];
  for (let i = 0; i < n; i++) { g.equip(tools[i % 4]); g.player.position.set(0, 0.84, 0.78); g.advance(30); g.press(); g.advance(1000, 16); g.release(); g.advance(9); await s(30); g.advance(700, 16); broken += g.things.stats().shards > 0 ? 1 : 0; await g.reset(); await s(10); g.advance(30); } return broken; }, n);
await page.evaluate(() => window.game.things.load(["vaseBlue"])); await page.waitForTimeout(2500); await rounds(5); const a = await sample(), broken = await rounds(50), b = await sample();
console.log("rounds with breakage", broken, "/ 50"); if (broken < 48) console.log("FAIL some full swings hit nothing"); console.log("before", JSON.stringify(a)); console.log("after ", JSON.stringify(b));
console.log(["bodies", "colliders", "geometries", "textures", "parts", "freeSlots", "nodes"].every((k) => a[k] === b[k]) && b.heapMB - a.heapMB < 12 ? "PASS nothing leaked" : "FAIL something grew"); await done();
