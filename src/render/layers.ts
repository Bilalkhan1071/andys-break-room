import * as THREE from "three";
import { makeRng, range, type Rng } from "../core/rng";
import { LAYER_IDS, type LayerId } from "../data/looks";
import { paintMarble } from "./paints";
import { GLAZES, pooling, SIZE, speckle, wrap, type C } from "./glaze";

const IMAGES: Partial<Record<LayerId, string>> = {
  plywood: "textures/plywood/diffuse.jpg", walnut: "layers/dark_wood.jpg", planks: "layers/wood_planks.jpg", brick: "layers/red_brick.jpg", greenMetal: "layers/green_metal_rust.jpg",
  gnome: "baked/garden_gnome.jpg", bust: "baked/marble_bust_01.jpg", cat: "baked/concrete_cat_statue.jpg", tv: "baked/Television_01.jpg", microwave: "baked/vintage_microwave.jpg", clock: "baked/wall_clock.jpg", chair: "baked/painted_wooden_chair_01.jpg", duck: "baked/rubber_duck_toy.jpg", wrench: "baked/pipe_wrench.jpg",
};
const fill = (x: C, c: string) => { x.fillStyle = c; x.fillRect(0, 0, SIZE, SIZE); };
const text = (x: C, t: string, px: number, py: number, font: string, color: string, align: CanvasTextAlign = "center") => { x.font = font; x.fillStyle = color; x.textAlign = align; x.fillText(t, px, py); };

const PAINT: Partial<Record<LayerId, (x: C, r: Rng) => void>> = {
  ...GLAZES,
  white(x, r) { fill(x, "#ffffff"); pooling(x, r, "#e9e9e9", 0.06); speckle(x, r, 260, "#a8a8a8", 1.2); },
  speckle(x, r) { fill(x, "#ececec"); for (let i = 0; i < 26000; i++) { x.fillStyle = r() < 0.5 ? "rgba(0,0,0,.1)" : "rgba(255,255,255,.4)"; x.fillRect(r() * SIZE, r() * SIZE, 2 + r() * 5, 2 + r() * 5); } },
  metal(x, r) {
    fill(x, "#e6e6e6"); pooling(x, r, "#bdbdbd", 0.25);
    for (let i = 0; i < 700; i++) { x.strokeStyle = r() < 0.6 ? "rgba(255,255,255,.35)" : "rgba(40,40,40,.18)"; x.lineWidth = range(r, 0.5, 1.6); const px = r() * SIZE, py = r() * SIZE, a = r() * 7, l = range(r, 10, 130); x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); }
    speckle(x, r, 240, "#3a2f26", 3);
  },
  melon(x, r) {
    fill(x, "#3f7a35"); pooling(x, r, "#68a04c", 0.3);
    for (let i = 0; i < 11; i++) for (let k = 0; k < 5; k++) {
      x.strokeStyle = `rgba(14,48,20,${range(r, 0.35, 0.75)})`; x.lineWidth = range(r, 6, 26); x.lineJoin = "round"; x.beginPath();
      const cx = ((i + 0.5) / 11) * SIZE + range(r, -14, 14); for (let y = -20; y < SIZE + 20; y += 26) x.lineTo(cx + range(r, -17, 17), y); x.stroke();
    }
    speckle(x, r, 900, "#a9c77f", 2);
  },
  pinata(x, r) {
    const c = ["#e8413c", "#f6a821", "#f4dd31", "#4bb04f", "#2f9fd0", "#7a4fb0", "#e65aa0"], rows = 28, h = SIZE / rows;
    for (let i = rows; i >= 0; i--) { for (let px = 0; px < SIZE; px += 11) { x.fillStyle = c[i % 7]; x.fillRect(px, i * h - 4, 10, h + range(r, 6, 17)); x.fillStyle = `rgba(0,0,0,${range(r, 0, 0.2)})`; x.fillRect(px, i * h + h * 0.6, 10, h * 0.5); } }
  },
  spreadsheet(x, r) {
    fill(x, "#f3f5f2"); x.fillStyle = "#23633f"; x.fillRect(0, 0, SIZE, 92); text(x, "Q3_final_FINAL_v9.sheet", 28, 62, "600 46px Overpass", "#eef5ee", "left");
    x.fillStyle = "#dfe5de"; x.fillRect(0, 92, SIZE, 44); x.fillRect(0, 92, 74, SIZE);
    const cols = ["Synergy", "Vibes", "Regret", "Lunch"];
    cols.forEach((c, i) => text(x, c, 194 + i * 238, 128, "700 32px Overpass", "#38443b"));
    for (let i = 0; i < 17; i++) { const y = 188 + i * 52; text(x, String(i + 1), 37, y, "500 28px Overpass", "#56625a"); cols.forEach((_, c) => { const bad = r() < 0.16; if (bad) { x.fillStyle = "#f6c9c2"; x.fillRect(76 + c * 238, y - 38, 236, 50); } text(x, bad ? "#REF!" : (r() * 9000).toFixed(0), 296 + c * 238, y, "500 30px Overpass", bad ? "#a12a1c" : "#26302a", "right"); }); }
    x.strokeStyle = "rgba(60,80,66,.25)"; x.lineWidth = 2; for (let y = 146; y < SIZE; y += 52) { x.beginPath(); x.moveTo(0, y); x.lineTo(SIZE, y); x.stroke(); }
  },
  noSignal(x, r) {
    ["#c9c9c4", "#c3bd2c", "#2bb8b4", "#2fae3b", "#b63bb0", "#b8332c", "#2f38b0"].forEach((c, i) => { x.fillStyle = c; x.fillRect((i * SIZE) / 7, 0, SIZE / 7 + 1, SIZE * 0.72); });
    x.fillStyle = "#16171b"; x.fillRect(0, SIZE * 0.72, SIZE, SIZE * 0.28); text(x, "PLEASE STAND BACK", SIZE / 2, SIZE * 0.89, "900 84px Overpass", "#dedfd8");
    x.fillStyle = "rgba(0,0,0,.26)"; for (let y = 0; y < SIZE; y += 6) x.fillRect(0, y, SIZE, 2); speckle(x, r, 1600, "#ffffff", 2);
  },
  phone(x) { const g = x.createLinearGradient(0, 0, 0, SIZE); g.addColorStop(0, "#24576b"); g.addColorStop(1, "#d9824c"); x.fillStyle = g; x.fillRect(0, 0, SIZE, SIZE); text(x, "9:41", 512, 300, "500 230px Overpass", "#fff"); x.fillStyle = "rgba(255,255,255,.86)"; x.beginPath(); x.roundRect(70, 430, 884, 190, 40); x.fill(); text(x, "Reminder: buy a case", 512, 548, "700 78px Overpass", "#20262b"); },
  vending(x, r) {
    fill(x, "#a31c20"); x.fillStyle = "#c93a32"; x.fillRect(0, 0, SIZE, 190); text(x, "THIRSTY?", 512, 142, "900 150px Overpass", "#fbe9c8");
    x.fillStyle = "#15171b"; x.fillRect(40, 200, 700, 690); const c = ["#d33f36", "#2f79b5", "#e9a72c", "#3f9a5a", "#8b4fa8", "#e8e4d8"];
    for (let j = 0; j < 5; j++) { x.fillStyle = "#5a6066"; x.fillRect(40, 322 + j * 135, 700, 10); for (let i = 0; i < 7; i++) { x.fillStyle = c[(i + j * 2) % 6]; x.beginPath(); x.roundRect(62 + i * 97, 216 + j * 135, 72, 106, 14); x.fill(); x.fillStyle = "rgba(255,255,255,.35)"; x.fillRect(70 + i * 97, 226 + j * 135, 12, 86); } }
    x.fillStyle = "#23262a"; x.beginPath(); x.roundRect(772, 240, 210, 420, 20); x.fill(); for (let i = 0; i < 12; i++) { x.fillStyle = "#c9cdc9"; x.beginPath(); x.roundRect(794 + (i % 3) * 60, 366 + Math.floor(i / 3) * 66, 46, 46, 8); x.fill(); } text(x, "EXACT", 877, 306, "800 44px Overpass", "#8de07f"); text(x, "CHANGE", 877, 346, "800 38px Overpass", "#8de07f"); speckle(x, r, 200, "#2a0d0c", 4);
  },
  board(x, r) {
    fill(x, "#1f6238"); x.strokeStyle = "#3f8f58"; x.lineWidth = 7; for (let i = 0; i < 90; i++) { let px = Math.round(r() * 32) * 32, py = Math.round(r() * 32) * 32; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 4; k++) { if (k % 2) px += Math.round(range(r, -5, 5)) * 32; else py += Math.round(range(r, -5, 5)) * 32; x.lineTo(px, py); } x.stroke(); x.fillStyle = "#cfae4a"; x.beginPath(); x.arc(px, py, 10, 0, 7); x.fill(); }
    for (let i = 0; i < 26; i++) { x.fillStyle = r() < 0.7 ? "#17191b" : "#9a8a5a"; const w = range(r, 50, 190), h = range(r, 40, 120), px = r() * 850, py = r() * 880; x.fillRect(px, py, w, h); x.fillStyle = "#c9cdc9"; for (let k = 4; k < w - 6; k += 14) { x.fillRect(px + k, py - 10, 7, 10); x.fillRect(px + k, py + h, 7, 10); } }
  },
  plate(x, r) {
    fill(x, "#f0efe8"); const y = (h: number) => SIZE * (1 - h);
    x.fillStyle = "#b8893b"; x.fillRect(0, y(0.965), SIZE, 12); x.fillStyle = "#3f6a8c"; x.fillRect(0, y(0.62), SIZE, 6);
    for (let i = 0; i < 12; i++) wrap(x, ((i + 0.5) / 12) * SIZE, y(0.78), () => { x.rotate(range(r, -0.4, 0.4)); for (let p = 0; p < 5; p++) { x.rotate(1.2566); x.fillStyle = i % 2 ? "#bf5a62" : "#5b7fa8"; x.beginPath(); x.ellipse(0, -22, 13, 20, 0, 0, 7); x.fill(); } x.fillStyle = "#e0b64a"; x.beginPath(); x.arc(0, 0, 9, 0, 7); x.fill(); x.fillStyle = "#6a8c55"; x.beginPath(); x.ellipse(42, 8, 20, 8, 0.4, 0, 7); x.fill(); });
  },
  books(x, r) { fill(x, "#e9e9e9"); speckle(x, r, 3000, "#555", 1.6); x.fillStyle = "#d9b45a"; for (const y of [120, 140, 860, 880]) x.fillRect(0, y, SIZE, 9); },
  keys(x) { fill(x, "#dddddd"); },
  label(x) { fill(x, "#ece2c6"); x.strokeStyle = "#7a2430"; x.lineWidth = 16; for (const k of [0, 512]) { x.strokeRect(k + 40, 50, 432, 924); text(x, "CHÂTEAU", k + 256, 300, "800 78px Overpass", "#3a2020"); text(x, "SMASH", k + 256, 420, "900 122px Overpass", "#7a2430"); text(x, "best served", k + 256, 620, "500 52px Overpass", "#3a2020"); text(x, "at speed", k + 256, 690, "500 52px Overpass", "#3a2020"); } },
  can(x) { fill(x, "#cfd4d6"); x.fillStyle = "#e0572b"; x.fillRect(0, 180, SIZE, 640); for (const k of [0, 512]) { x.save(); x.translate(k + 256, 520); x.rotate(-0.32); x.fillStyle = "#f7e3b5"; x.fillRect(-300, -86, 600, 150); text(x, "FIZZ", 0, 46, "900 170px Overpass", "#a2281c"); x.restore(); } },
  marble(x) { paintMarble(x, SIZE, 71, [240, 238, 233], [146, 148, 152], 0.9); },
  shaker(x) { fill(x, "#ffffff"); const e = 110; x.fillStyle = "#b9b9b9"; x.fillRect(e, e, SIZE - 2 * e, SIZE - 2 * e); x.fillStyle = "#e2e2e2"; x.fillRect(e + 16, e + 16, SIZE - 2 * e - 26, SIZE - 2 * e - 26); x.strokeStyle = "rgba(0,0,0,.45)"; x.lineWidth = 7; x.strokeRect(e, e, SIZE - 2 * e, SIZE - 2 * e); x.strokeStyle = "rgba(0,0,0,.6)"; x.lineWidth = 10; x.strokeRect(3, 3, SIZE - 6, SIZE - 6); },
  oven(x) { fill(x, "#b9bec0"); const g = x.createLinearGradient(0, 240, 0, 840); g.addColorStop(0, "#1a1511"); g.addColorStop(1, "#5a2c10"); x.fillStyle = "#23262a"; x.beginPath(); x.roundRect(70, 230, 884, 650, 30); x.fill(); x.fillStyle = g; x.beginPath(); x.roundRect(120, 280, 784, 550, 20); x.fill(); x.strokeStyle = "rgba(230,190,140,.5)"; x.lineWidth = 6; for (const y of [450, 620]) for (let i = 0; i < 16; i++) { x.beginPath(); x.moveTo(140 + i * 48, y); x.lineTo(140 + i * 48, y + 14); x.moveTo(130, y); x.lineTo(894, y); x.stroke(); } x.fillStyle = "#d9b04a"; x.font = "700 60px Overpass"; x.textAlign = "center"; x.fillText("220°", 512, 150); },
  fabric(x, r) { fill(x, "#cccccc"); for (let j = 0; j < SIZE; j += 8) for (let i = 0; i < SIZE; i += 8) { const v = ((i + j) / 8) % 2 ? 236 : 176, k = range(r, -16, 16); x.fillStyle = `rgb(${v + k},${v + k},${v + k})`; x.fillRect(i, j, 7, 7); } },
  floralCloth(x, r) { fill(x, "#cfc3a8"); for (let i = 0; i < 46; i++) { const px = r() * SIZE, py = r() * SIZE, z = range(r, 22, 52); wrap(x, px, py, () => { for (let k = 0; k < 5; k++) { x.fillStyle = "#7f8f66"; x.save(); x.rotate(k * 1.3); x.beginPath(); x.ellipse(z, 0, z * 0.55, z * 0.2, 0, 0, 7); x.fill(); x.restore(); } for (let q = 3; q > 0; q--) for (let k = 0; k < 7; k++) { const a = (k / 7) * 6.28 + q; x.fillStyle = ["#b05c63", "#c77f7f", "#9c4a53"][(k + q) % 3]; x.beginPath(); x.arc(Math.cos(a) * z * q * 0.2, Math.sin(a) * z * q * 0.2, z * 0.26, 0, 7); x.fill(); } }); } speckle(x, r, 5000, "#6b5a40", 1.5); },
  paintingSea(x, r) { const g = x.createLinearGradient(0, 0, 0, SIZE); g.addColorStop(0, "#e8c79a"); g.addColorStop(0.42, "#c98a72"); g.addColorStop(0.45, "#3c6478"); g.addColorStop(1, "#183a4c"); x.fillStyle = g; x.fillRect(0, 0, SIZE, SIZE); for (let i = 0; i < 2600; i++) { const y = r() * SIZE, sea = y > 460; x.strokeStyle = sea ? `rgba(${range(r, 90, 230)},${range(r, 140, 220)},${range(r, 150, 210)},.3)` : `rgba(255,${range(r, 190, 235)},${range(r, 150, 200)},.24)`; x.lineWidth = range(r, 3, 9); const px = r() * SIZE; x.beginPath(); x.moveTo(px, y); x.lineTo(px + range(r, 20, 80), y + range(r, -5, 5)); x.stroke(); } x.fillStyle = "#2a1c16"; x.beginPath(); x.moveTo(520, 520); x.lineTo(720, 520); x.lineTo(690, 566); x.lineTo(550, 566); x.fill(); x.fillStyle = "#efe2c8"; x.beginPath(); x.moveTo(616, 300); x.lineTo(616, 510); x.lineTo(500, 510); x.fill(); x.beginPath(); x.moveTo(628, 330); x.lineTo(628, 510); x.lineTo(722, 510); x.fill(); },
  paintingField(x, r) { const g = x.createLinearGradient(0, 0, 0, SIZE); g.addColorStop(0, "#7fa8c4"); g.addColorStop(0.5, "#dfe3cf"); g.addColorStop(0.51, "#8c9a4e"); g.addColorStop(1, "#c2a03f"); x.fillStyle = g; x.fillRect(0, 0, SIZE, SIZE); for (let i = 0; i < 4200; i++) { const y = r() * SIZE, land = y > 520, px = r() * SIZE; x.strokeStyle = land ? ["rgba(214,176,70,.5)", "rgba(120,132,58,.5)", "rgba(180,72,48,.45)"][Math.floor(r() * 2.3)] : "rgba(255,255,250,.18)"; x.lineWidth = range(r, 3, 8); x.beginPath(); x.moveTo(px, y); x.lineTo(px + range(r, -8, 8), y - range(r, 14, 44) * (land ? 1 : 0.2)); x.stroke(); } x.fillStyle = "#e9ddc6"; x.fillRect(620, 410, 170, 130); x.fillStyle = "#94472f"; x.beginPath(); x.moveTo(596, 414); x.lineTo(705, 330); x.lineTo(814, 414); x.fill(); },
  clockface(x) { fill(x, "#4b2a17"); x.fillStyle = "#c39a4c"; x.beginPath(); x.arc(512, 512, 470, 0, 7); x.fill(); x.fillStyle = "#f1e8d2"; x.beginPath(); x.arc(512, 512, 430, 0, 7); x.fill(); ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"].forEach((n, i) => { const a = (i / 12) * 6.283; text(x, n, 512 + Math.sin(a) * 345, 540 - Math.cos(a) * 345, "700 84px Courier Prime", "#2a1a10"); }); x.strokeStyle = "#1c120b"; x.lineCap = "round"; for (const [a, l, w] of [[5.3, 210, 24], [0.9, 310, 15]] as const) { x.lineWidth = w; x.beginPath(); x.moveTo(512, 512); x.lineTo(512 + Math.sin(a) * l, 512 - Math.cos(a) * l); x.stroke(); } },
  whiteboard(x) { fill(x, "#f6f8f8"); text(x, "Q4 GOALS", 512, 130, "110px Reenie Beanie", "#1d4f8c"); x.strokeStyle = "#c2392b"; x.lineWidth = 9; x.beginPath(); [[110, 330], [240, 390], [350, 350], [470, 520], [600, 480], [720, 690], [900, 800]].forEach(([a, b]) => x.lineTo(a, b)); x.stroke(); x.strokeStyle = "#23282c"; x.lineWidth = 7; x.beginPath(); x.moveTo(90, 220); x.lineTo(90, 860); x.lineTo(940, 860); x.stroke(); text(x, "morale", 780, 620, "80px Reenie Beanie", "#c2392b"); text(x, "1. Synergy  2. More synergy  3. Lunch?", 512, 960, "72px Reenie Beanie", "#2d7a46"); },
  server(x, r) { fill(x, "#101317"); for (let j = 0; j < 12; j++) { const y = 14 + j * 84; x.fillStyle = "#23282e"; x.fillRect(22, y, 980, 74); x.fillStyle = "#0b0d10"; for (let i = 0; i < 22; i++) x.fillRect(250 + i * 32, y + 12, 22, 50); for (let i = 0; i < 6; i++) { x.fillStyle = r() < 0.7 ? "#3dff8c" : r() < 0.5 ? "#ffb02e" : "#35c8ff"; x.fillRect(50 + i * 28, y + 30, 14, 14); } } },
  arcade(x, r) { fill(x, "#090720"); for (let i = 0; i < 120; i++) { x.fillStyle = "#fff"; x.fillRect(r() * SIZE, r() * SIZE, 4, 4); } const px = (m: string[], ox: number, oy: number, z: number, c: string) => { x.fillStyle = c; m.forEach((l, j) => [...l].forEach((q, i) => { if (q === "#") x.fillRect(ox + i * z, oy + j * z, z, z); })); }; for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) px(["..#..#..", ".######.", "##.##.##", "########", "#.#..#.#"], 110 + i * 140, 250 + j * 120, 13, ["#ff4fa0", "#ffd23c", "#3ce0ff"][j]); px(["...##...", "...##...", ".######.", "########"], 460, 850, 14, "#6dff8a"); x.fillStyle = "#6dff8a"; x.fillRect(512, 700, 8, 70); text(x, "INSERT GLASS", 512, 150, "900 100px Overpass", "#fff"); x.fillStyle = "rgba(0,0,0,.3)"; for (let y = 0; y < SIZE; y += 7) x.fillRect(0, y, SIZE, 3); },
  piano(x) { fill(x, "#f0ece0"); },
  guitar(x, r) {
    const g = x.createRadialGradient(512, 512, 60, 512, 512, 700); g.addColorStop(0, "#e2a13a"); g.addColorStop(0.55, "#b8451c"); g.addColorStop(1, "#1c0a08"); x.fillStyle = g; x.fillRect(0, 0, SIZE, SIZE);
    x.strokeStyle = "rgba(60,20,8,.18)"; for (let i = 0; i < 60; i++) { x.lineWidth = range(r, 2, 9); x.beginPath(); const px = r() * SIZE; x.moveTo(px, 0); x.bezierCurveTo(px + range(r, -60, 60), 340, px + range(r, -60, 60), 680, px, SIZE); x.stroke(); }
    x.fillStyle = "#17181a"; x.beginPath(); x.roundRect(590, 330, 330, 560, 120); x.fill(); x.strokeStyle = "#d9dcdc"; x.lineWidth = 3; for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(452 + i * 24, 0); x.lineTo(452 + i * 24, 720); x.stroke(); }
  },
};

const image = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(`Missing picture ${src}`)); i.src = `./assets/${src}`; });

/** Every surface picture, stacked into one texture array. */
export async function buildLayers(size: number, anisotropy: number): Promise<THREE.DataArrayTexture> {
  const loaded = new Map(await Promise.all(LAYER_IDS.filter((l) => IMAGES[l]).map(async (l) => [l, await image(IMAGES[l]!)] as const)));
  const data = new Uint8Array(size * size * 4 * LAYER_IDS.length), out = document.createElement("canvas"), ink = document.createElement("canvas");
  out.width = out.height = size; ink.width = ink.height = SIZE;
  const o = out.getContext("2d", { willReadFrequently: true })!, x = ink.getContext("2d")!;
  for (const [i, id] of LAYER_IDS.entries()) {
    const img = loaded.get(id);
    x.save(); x.clearRect(0, 0, SIZE, SIZE);
    if (!img) PAINT[id]?.(x, makeRng(40 + i));
    x.restore();
    o.setTransform(1, 0, 0, -1, 0, size); // bottom row first, as the GPU expects
    o.drawImage(img ?? ink, 0, 0, size, size);
    data.set(o.getImageData(0, 0, size, size).data, i * size * size * 4);
    if (i % 4 === 3) await new Promise((r) => setTimeout(r)); // let the page breathe
  }
  const t = new THREE.DataArrayTexture(data, size, size, LAYER_IDS.length);
  Object.assign(t, { colorSpace: THREE.SRGBColorSpace, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy });
  // Once it is on the graphics card, the copy in ordinary memory is dead weight.
  t.onUpdate = () => { (t.image as { data: Uint8Array | null }).data = null; };
  t.needsUpdate = true;
  return t;
}
