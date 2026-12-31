import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
export async function open({ url = process.env.GAME_URL ?? "http://localhost:5173/?test", width = 1440, height = 800, scale = 2, enter = true, mobile = false, uncapped = false } = {}) {
  mkdirSync("artifacts", { recursive: true });
  const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--enable-gpu", "--mute-audio", ...(uncapped ? ["--disable-gpu-vsync", "--disable-frame-rate-limit"] : []), `--window-size=${width},${height + 100}`, "--autoplay-policy=no-user-gesture-required"] });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale, ...(mobile && { isMobile: true, hasTouch: true }) });
  page.setDefaultTimeout(8000);
  const problems = [];
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) problems.push(`${m.type()}: ${m.text().slice(0, 700)}`); });
  page.on("pageerror", (e) => problems.push(`exception: ${e.message} ${(e.stack ?? "").split("\n").filter((l) => !l.includes("wasm")).slice(1, 9).map((l) => l.trim().replace(/http.*\/([^/?]+)[^:]*:/, "$1:")).join(" < ")}`));
  page.on("crash", () => console.log("PAGE CRASHED", problems.join("\n")));
  const t0 = Date.now();
  await page.goto(url, { timeout: 25000 });
  await page.waitForFunction(() => !document.querySelector("#enter").disabled || document.querySelector("#status").textContent, null, { timeout: 20000 }).catch(() => {});
  // Always hidden. Print the GPU so a software-rendered run is never mistaken for a real one.
  console.log("GPU:", await page.evaluate(() => { const g = document.createElement("canvas").getContext("webgl2"); const e = g?.getExtension("WEBGL_debug_renderer_info"); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : "unknown"; }));
  const loadMs = Date.now() - t0;
  if (enter) { await page.click("#enter"); await page.waitForTimeout(700); }
  const done = async () => { console.log(problems.length ? [...new Set(problems)].slice(0, 12).join("\n") : "no console problems"); await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 4000))]); setTimeout(() => process.exit(), 200); };
  return { page, loadMs, done, shot: (n) => page.screenshot({ path: `artifacts/${n}.png` }), wait: (ms) => page.waitForTimeout(ms) };
}
