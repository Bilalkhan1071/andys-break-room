// A phone-sized screen with touch. This is emulation: it proves the controls work, not how a real phone performs.
import { open } from "./lib.mjs";
const { page, shot, done, wait } = await open({ mobile: true, width: 844, height: 390, scale: 2, enter: false });
await page.tap("#enter"); await wait(900); const st = () => page.evaluate(() => { const g = window.game; return { shards: g.things.stats().shards, z: g.player.position.z, yaw: g.player.yaw, q: g.pipeline.quality, fps: Math.round(1000 / g.diagnostics().p50) }; }), ok = (n, p, d) => console.log(p ? "PASS" : "FAIL", n, p ? "" : JSON.stringify(d));
const cdp = await page.context().newCDPSession(page), box = (q) => page.locator(q).boundingBox(), touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] }), mid = (b) => [b.x + b.width / 2, b.y + b.height / 2];
await shot("p0-touch"); let a = await st(); ok("battery mode by default, 30 fps cap", a.q === "low" && a.fps <= 32, a);
const hit = mid(await box("[data-t=hit]")); await touch("touchStart", ...hit); await wait(1000); await touch("touchEnd"); await wait(900); let b = await st(); ok("holding Hit swings", b.shards > 10, b);
await touch("touchStart", 420, 120); await touch("touchMove", 480, 120); await touch("touchEnd"); await wait(100); b = await st(); ok("dragging looks round", Math.abs(b.yaw - a.yaw) > 0.1, b);
const s = mid(await box("#stick")); await touch("touchStart", ...s); await touch("touchMove", s[0], s[1] + 45); await wait(700); await touch("touchEnd"); b = await st(); ok("the stick walks", Math.abs(b.z - a.z) > 0.4, [a, b]);
await page.tap("[data-t=rack]"); await wait(1500); await shot("p1-rack"); await page.tap(".tool:has-text('Crowbar')"); await wait(200); ok("tools can be picked", (await page.evaluate(() => window.game.toolId)) === "crowbar"); await page.tap("[data-t=pause]"); await wait(300); await shot("p2-menu"); ok("menu opens", await page.isVisible("#sheet")); await done();
