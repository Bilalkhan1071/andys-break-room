// Paints out makers' names on downloaded textures. Run after bake-models.mjs.
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
// fill: [x, y, w, h, colour taken from x, y]   copy: [x, y, w, h, copied from x, y]. On a 1024 grid.
const JOBS = {
  Television_01: { fill: [[376, 706, 104, 28, 474, 738], [510, 744, 30, 108, 560, 738], [850, 47, 34, 74, 820, 60]] },
  vintage_microwave: { fill: [[42, 242, 104, 22, 200, 252]] },
  wall_clock: { fill: [[240, 604, 78, 60, 330, 640]] },
  pipe_wrench: { copy: [[56, 92, 32, 92, 56, 190], [333, 92, 34, 92, 333, 190]] },
};
const browser = await chromium.launch({ channel: "chrome", headless: true }), page = await browser.newPage();
for (const [name, job] of Object.entries(JOBS)) {
  const path = `public/assets/baked/${name}.jpg`;
  const out = await page.evaluate(async ([data, { fill = [], copy = [] }]) => {
    const i = new Image(); i.src = `data:image/jpeg;base64,${data}`; await i.decode(); const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; const x = c.getContext("2d"), k = i.width / 1024; x.drawImage(i, 0, 0);
    for (const [a, b, w, h, sx, sy] of fill) { const p = x.getImageData(sx * k - 3, sy * k - 3, 6, 6).data, m = [0, 1, 2].map((n) => { let s = 0; for (let q = n; q < p.length; q += 4) s += p[q]; return s / 36; }); x.fillStyle = `rgb(${m.join()})`; x.fillRect(a * k, b * k, w * k, h * k); }
    for (const [a, b, w, h, sx, sy] of copy) x.drawImage(i, sx * k, sy * k, w * k, h * k, a * k, b * k, w * k, h * k);
    return c.toDataURL("image/jpeg", 0.92).split(",")[1];
  }, [readFileSync(path).toString("base64"), job]);
  writeFileSync(path, Buffer.from(out, "base64")); console.log("cleaned", name);
}
await browser.close();
