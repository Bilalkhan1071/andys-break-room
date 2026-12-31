// Photographs every screen, wide and phone-sized.
import { open } from "./lib.mjs";
const { page, shot, done, wait } = await open({ enter: false, scale: 1, width: 1280, height: 760 });
await wait(500); await shot("u0-desk"); await page.click("[data-page=set]"); await shot("u1-prefs"); await page.click("[data-page=keys]"); await shot("u2-keys"); await page.click("[data-page=in]"); await page.click("#enter"); await wait(500);
await page.keyboard.press("q"); await wait(2600); await shot("u3-rack"); await page.keyboard.press("q"); await wait(200);
await page.keyboard.press("Tab"); await wait(5000); await shot("u4-order"); await page.fill("#search", "tv"); await wait(200); await page.keyboard.press("Enter"); await wait(500); await shot("u5-placing"); await page.mouse.click(640, 380); await wait(300); await page.mouse.click(640, 380, { button: "right" });
await page.keyboard.press("b"); for (let i = 0; i < 3; i++) { await page.mouse.down(); await wait(800); await page.mouse.up(); await wait(500); } await shot("u6-bill"); await page.keyboard.press("b");
await page.keyboard.press("p"); await wait(1500); await shot("u7-replay"); await page.keyboard.press("p"); await wait(200);
await page.keyboard.press("Escape"); await page.setViewportSize({ width: 390, height: 800 }); await wait(400); await shot("u8-phone");
await done();
