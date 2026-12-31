import * as THREE from "three";
import { makeRng, noise3, range, type Rng } from "../core/rng";

/** Surfaces and views made by code: marble, wallpaper, tiles, carpet, and what you see out of the window. */
type C = CanvasRenderingContext2D;
export interface Painted { map: THREE.Texture; normal: THREE.Texture; arm: THREE.Texture }

const canvas = (w: number, h = w): [HTMLCanvasElement, C] => { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d", { willReadFrequently: true })!]; };
function texture(c: HTMLCanvasElement, srgb = true): THREE.CanvasTexture { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }

/** Relief and shine from a height picture (grey) and a roughness, matching the photographed materials' format. */
function finish(colour: HTMLCanvasElement, height: HTMLCanvasElement | null, rough: number | ((h: number) => number), depth = 2): Painted {
  const s = colour.width, [n, nx] = canvas(s), [a, ax] = canvas(s), N = nx.createImageData(s, s), A = ax.createImageData(s, s), src = height?.getContext("2d")!.getImageData(0, 0, s, s).data;
  const H = (x: number, y: number) => (src ? src[(((y + s) % s) * s + ((x + s) % s)) * 4] / 255 : 0.5);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const o = (y * s + x) * 4, dx = (H(x - 1, y) - H(x + 1, y)) * depth, dy = (H(x, y + 1) - H(x, y - 1)) * depth, l = Math.hypot(dx, dy, 1), h = H(x, y);
    N.data[o] = 127.5 + (127.5 * dx) / l; N.data[o + 1] = 127.5 + (127.5 * dy) / l; N.data[o + 2] = 127.5 + 127.5 / l; N.data[o + 3] = 255;
    A.data[o] = 255; A.data[o + 1] = 255 * (typeof rough === "number" ? rough : rough(h)); A.data[o + 2] = 0; A.data[o + 3] = 255;
  }
  nx.putImageData(N, 0, 0); ax.putImageData(A, 0, 0); return { map: texture(colour), normal: texture(n, false), arm: texture(a, false) };
}

/** Polished marble: veins are the thin places where warped noise crosses zero. */
export function paintMarble(x: C, s: number, seed: number, base: [number, number, number], vein: [number, number, number], gold = 0): void {
  const im = x.createImageData(s, s), f = 4.2 / s;
  for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
    const u = i * f, v = j * f, wx = noise3(u * 1.3, v * 1.3, 1, seed) * 1.1 + noise3(u * 4, v * 4, 2, seed) * 0.25, wy = noise3(u * 1.3 + 9, v * 1.3, 3, seed) * 1.1;
    const a = Math.abs(noise3((u + wx) * 1.1, (v + wy) * 0.7, 5, seed)), b = Math.abs(noise3((u + wx) * 2.6 + 4, (v + wy) * 2.2, 6, seed)), cloud = noise3(u * 0.9, v * 0.9, 7, seed) * 0.5 + 0.5;
    const k = Math.min(1, Math.exp(-a * 26) * 0.85 + Math.exp(-b * 38) * 0.4 + cloud * 0.16), g = gold * Math.exp(-a * 60) * Math.max(0, noise3(u, v, 9, seed)), o = (j * s + i) * 4;
    for (let c = 0; c < 3; c++) im.data[o + c] = base[c] + (vein[c] - base[c]) * k + [60, 26, -30][c] * g; im.data[o + 3] = 255;
  }
  x.putImageData(im, 0, 0);
}

function chequer(): Painted { // big polished marble squares, white and near-black
  const s = 1024, [c, x] = canvas(s), [h, hx] = canvas(s), [t, tx] = canvas(s / 2); hx.fillStyle = "#fff"; hx.fillRect(0, 0, s, s);
  for (let i = 0; i < 4; i++) { const dark = (i % 2) ^ (i >> 1); paintMarble(tx, s / 2, 30 + i, dark ? [44, 47, 50] : [236, 234, 229], dark ? [78, 80, 82] : [150, 152, 156], dark ? 0.25 : 0.5); x.drawImage(t, (i % 2) * (s / 2), (i >> 1) * (s / 2)); }
  for (const k of [0, s / 2]) for (const y of [hx, x]) { y.fillStyle = y === hx ? "#8a8a8a" : "rgba(90,86,80,.85)"; y.fillRect(k - 1.5, 0, 3, s); y.fillRect(0, k - 1.5, s, 3); if (!k) { y.fillRect(s - 1.5, 0, 2, s); y.fillRect(0, s - 1.5, s, 2); } }
  return finish(c, h, (v) => (v > 0.9 ? 0.11 : 0.7), 1.5);
}
function metro(): Painted { // glazed brick tiles, laid like brickwork
  const s = 512, [c, x] = canvas(s), [h, hx] = canvas(s), r = makeRng(5); x.fillStyle = "#c9c5bb"; x.fillRect(0, 0, s, s); hx.fillStyle = "#222"; hx.fillRect(0, 0, s, s);
  const W = s / 4, H = s / 8; for (let j = 0; j < 8; j++) for (let i = -1; i < 4; i++) { const px = i * W + (j % 2 ? W / 2 : 0), v = range(r, -7, 5); for (const q of [0, i < 0 || px + W > s ? s * (i < 0 ? 1 : -1) : 0]) { x.fillStyle = `rgb(${240 + v},${239 + v},${232 + v})`; x.beginPath(); x.roundRect(px + 2 + q, j * H + 2, W - 4, H - 4, 3); x.fill(); hx.filter = "blur(1.6px)"; hx.fillStyle = "#fff"; hx.beginPath(); hx.roundRect(px + 4 + q, j * H + 4, W - 8, H - 8, 4); hx.fill(); hx.filter = "none"; } }
  return finish(c, h, (v) => (v > 0.7 ? 0.1 : 0.75), 3);
}
function wallpaper(): Painted { // faded roses on a trellis
  const s = 1024, [c, x] = canvas(s), r = makeRng(12); x.fillStyle = "#d9cdb0"; x.fillRect(0, 0, s, s);
  for (let i = 0; i < 16; i++) { x.fillStyle = i % 2 ? "rgba(178,150,112,.26)" : "rgba(255,250,232,.2)"; x.fillRect((i * s) / 16, 0, s / 16, s); }
  const put = (px: number, py: number, f: () => void) => { for (const a of [-s, 0, s]) for (const b of [-s, 0, s]) { if (Math.abs(px + a - s / 2) > s * 0.7 || Math.abs(py + b - s / 2) > s * 0.7) continue; x.save(); x.translate(px + a, py + b); f(); x.restore(); } };
  const leaf = (l: number, a: number, col: string) => { x.save(); x.rotate(a); x.fillStyle = col; x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(l * 0.5, -l * 0.34, l, 0); x.quadraticCurveTo(l * 0.5, l * 0.3, 0, 0); x.fill(); x.strokeStyle = "rgba(230,224,190,.5)"; x.lineWidth = 2; x.beginPath(); x.moveTo(4, 0); x.lineTo(l * 0.85, 0); x.stroke(); x.restore(); };
  const rose = (z: number, hue: string[]) => { for (let i = 0; i < 9; i++) leaf(z * range(r, 1.1, 1.7), (i / 9) * 6.28 + range(r, -0.3, 0.3), i % 2 ? "#7d8c62" : "#93a077"); for (let k = 5; k > 0; k--) for (let p = 0; p < 5 + k; p++) { const a = (p / (5 + k)) * 6.28 + k; x.fillStyle = hue[(k + p) % hue.length]; x.beginPath(); x.ellipse(Math.cos(a) * z * k * 0.15, Math.sin(a) * z * k * 0.15, z * 0.3, z * 0.23, a, 0, 7); x.fill(); } };
  x.strokeStyle = "rgba(125,140,98,.75)"; x.lineWidth = 7; for (const [ox, d] of [[0, 1], [s / 2, -1], [s, 1]]) { x.beginPath(); for (let y = -20; y <= s + 20; y += 12) x.lineTo(ox + d * Math.sin((y / s) * 6.283) * 96, y); x.stroke(); }
  for (let i = 0; i < 26; i++) { const px = r() * s, py = r() * s; put(px, py, () => leaf(range(r, 26, 46), r() * 6.28, "rgba(136,150,108,.8)")); }
  for (const [px, py, z] of [[s * 0.25, s * 0.25, 78], [s * 0.75, s * 0.75, 78], [s * 0.75, s * 0.2, 46], [s * 0.25, s * 0.72, 46], [s * 0.02, s * 0.5, 40], [s * 0.5, s * 0.98, 40]]) put(px, py, () => rose(z, z > 60 ? ["#b5686c", "#c98484", "#a3535a", "#d9a09b"] : ["#c98f7c", "#dcb09a", "#b9776a"]));
  x.fillStyle = "rgba(120,92,50,.07)"; x.fillRect(0, 0, s, s); return finish(c, null, 0.88);
}
function carpetTiles(): Painted {
  const s = 512, [c, x] = canvas(s), [h, hx] = canvas(s), r = makeRng(8);
  for (let q = 0; q < 4; q++) { const ox = (q % 2) * 256, oy = (q >> 1) * 256, turn = (q % 2) ^ (q >> 1); x.fillStyle = turn ? "#414b57" : "#3b444f"; x.fillRect(ox, oy, 256, 256); hx.fillStyle = "#777"; hx.fillRect(ox, oy, 256, 256); for (let i = 0; i < 9000; i++) { const a = r() * 256, b = r() * 256, l = range(r, 3, 9), v = r(); x.fillStyle = v < 0.06 ? "rgba(190,140,80,.3)" : v < 0.5 ? "rgba(16,20,26,.28)" : "rgba(130,144,160,.11)"; hx.fillStyle = v < 0.5 ? "rgba(0,0,0,.3)" : "rgba(255,255,255,.3)"; for (const y of [x, hx]) y.fillRect(ox + a, oy + b, turn ? 2 : Math.min(l, 256 - a), turn ? Math.min(l, 256 - b) : 2); } }
  x.fillStyle = "rgba(10,12,16,.5)"; for (const k of [0, 255]) { x.fillRect(k, 0, 1.5, s); x.fillRect(0, k, s, 1.5); } return finish(c, h, 0.98, 2.2);
}
function ceilingTiles(): Painted {
  const s = 512, [c, x] = canvas(s), [h, hx] = canvas(s), r = makeRng(3); x.fillStyle = "#e4e4de"; x.fillRect(0, 0, s, s); hx.fillStyle = "#ddd"; hx.fillRect(0, 0, s, s);
  for (let i = 0; i < 2600; i++) { const a = r() * s, b = r() * s, z = range(r, 0.6, 2.4); x.fillStyle = "rgba(110,108,100,.5)"; x.beginPath(); x.arc(a, b, z, 0, 7); x.fill(); hx.fillStyle = "#555"; hx.beginPath(); hx.arc(a, b, z, 0, 7); hx.fill(); }
  for (const y of [x, hx]) { y.fillStyle = y === x ? "#f4f4f0" : "#fff"; y.fillRect(0, 0, s, 12); y.fillRect(0, 0, 12, s); } return finish(c, h, 0.9, 1.6);
}
function plain(): Painted { const s = 64, [c, x] = canvas(s); x.fillStyle = "#fff"; x.fillRect(0, 0, s, s); return finish(c, null, 0.6); }
/** Raised panels, for wainscot and doors. */
function panelling(): Painted {
  const s = 512, [c, x] = canvas(s), [h, hx] = canvas(s); x.fillStyle = "#fff"; x.fillRect(0, 0, s, s); hx.fillStyle = "#999"; hx.fillRect(0, 0, s, s); hx.filter = "blur(2px)";
  for (const [i, v] of [[40, "#444"], [54, "#ddd"], [70, "#777"], [96, "#fff"]] as const) { hx.fillStyle = v; hx.fillRect(i, i, s - 2 * i, s - 2 * i); } x.strokeStyle = "rgba(60,46,30,.3)"; x.lineWidth = 5; x.strokeRect(46, 46, s - 92, s - 92); return finish(c, h, 0.42, 5);
}

const RECIPES = { chequer, metro, wallpaper, carpetTiles, ceilingTiles, plain, panelling };
export type PaintId = keyof typeof RECIPES;
const made = new Map<PaintId, Painted>();
export const paint = (id: PaintId): Painted => { let p = made.get(id); if (!p) made.set(id, (p = RECIPES[id]())); return p; };

/** A Persian rug, seen from above. */
export function rug(): THREE.Texture {
  const [c, x] = canvas(1024, 720), r = makeRng(4), W = 1024, H = 720; x.fillStyle = "#6e1f22"; x.fillRect(0, 0, W, H);
  const frame = (i: number, w: number, col: string) => { x.strokeStyle = col; x.lineWidth = w; x.strokeRect(i, i, W - 2 * i, H - 2 * i); };
  frame(14, 20, "#1f2a3f"); frame(34, 6, "#c9a96a"); frame(72, 60, "#24324b"); frame(106, 6, "#c9a96a");
  const flower = (px: number, py: number, z: number, a: string, b: string) => { for (let k = 0; k < 8; k++) { const t = (k / 8) * 6.283; x.fillStyle = k % 2 ? a : b; x.beginPath(); x.ellipse(px + Math.cos(t) * z * 0.6, py + Math.sin(t) * z * 0.6, z * 0.42, z * 0.24, t, 0, 7); x.fill(); } x.fillStyle = "#e0c98c"; x.beginPath(); x.arc(px, py, z * 0.28, 0, 7); x.fill(); };
  for (let i = 0; i < 17; i++) for (const y of [72, H - 72]) flower(72 + i * 55, y, 20, "#b5493d", "#d6b574"); for (let i = 1; i < 11; i++) for (const px of [72, W - 72]) flower(px, 72 + i * 52.4, 20, "#b5493d", "#d6b574");
  for (let q = 0; q < 90; q++) { const px = 140 + r() * (W - 280), py = 135 + r() * (H - 270); if (Math.hypot((px - W / 2) / 290, (py - H / 2) / 190) < 1) continue; flower(px, py, range(r, 9, 17), "#2f4260", "#c08a4e"); }
  for (const [z, col] of [[1, "#24324b"], [0.92, "#c9a96a"], [0.88, "#8c2b2b"], [0.62, "#24324b"], [0.57, "#d6b574"], [0.5, "#5c1a1f"]] as const) { x.fillStyle = col; x.beginPath(); for (let k = 0; k <= 64; k++) { const t = (k / 64) * 6.283, w = 1 + 0.09 * Math.cos(t * 16); x.lineTo(W / 2 + Math.cos(t) * 270 * z * w, H / 2 + Math.sin(t) * 172 * z * w); } x.fill(); }
  flower(W / 2, H / 2, 74, "#c9a96a", "#2f4260"); for (let i = 0; i < 16; i++) { const t = (i / 16) * 6.283; flower(W / 2 + Math.cos(t) * 200, H / 2 + Math.sin(t) * 126, 17, "#d6b574", "#b5493d"); }
  for (let i = 0; i < 30000; i++) { x.fillStyle = r() < 0.5 ? "rgba(0,0,0,.09)" : "rgba(255,235,200,.06)"; x.fillRect(r() * W, r() * H, 4, 1.4); } return texture(c);
}

/** What is outside. */
export function view(kind: "garden" | "city" | "dusk"): THREE.Texture {
  const [c, x] = canvas(1024, 768), r = makeRng(kind.length * 7), W = 1024, H = 768, sky = x.createLinearGradient(0, 0, 0, H * 0.7), S = { garden: ["#8fbfe6", "#dcecf2"], city: ["#9db9d2", "#e9e6dc"], dusk: ["#2b2f55", "#e08a5a"] }[kind]; sky.addColorStop(0, S[0]); sky.addColorStop(1, S[1]); x.fillStyle = sky; x.fillRect(0, 0, W, H);
  x.filter = "blur(9px)"; for (let i = 0; i < 26; i++) { x.fillStyle = kind === "dusk" ? "rgba(240,150,120,.25)" : "rgba(255,255,255,.55)"; x.beginPath(); x.ellipse(r() * W, range(r, 40, 270), range(r, 40, 130), range(r, 12, 34), 0, 0, 7); x.fill(); } x.filter = "none";
  if (kind === "city") {
    for (const [depth, y, col] of [[0, 300, "#a3b2bf"], [1, 380, "#7f909f"], [2, 470, "#5b6b7a"]] as const) for (let px = -20; px < W;) { const w = range(r, 60, 130), top = y - range(r, 0, 190); x.fillStyle = col; x.fillRect(px, top, w, H); for (let j = top + 12; j < H; j += 17) for (let i = px + 8; i < px + w - 9; i += 14) { x.fillStyle = r() < 0.14 ? "rgba(255,226,160,.8)" : `rgba(225,238,248,${0.12 + depth * 0.08})`; x.fillRect(i, j, 8, 10); } px += w + range(r, -6, 20); }
  } else {
    const hill = (y: number, amp: number, col: string, f: number) => { x.fillStyle = col; x.beginPath(); x.moveTo(0, H); for (let i = 0; i <= W; i += 12) x.lineTo(i, y + noise3((i / W) * f, y, 1, 6) * amp); x.lineTo(W, H); x.fill(); };
    const d = kind === "dusk"; hill(400, 60, d ? "#4b4460" : "#9dbb9a", 3); hill(470, 40, d ? "#3a3850" : "#7fa56e", 4); hill(560, 20, d ? "#2b2c40" : "#8fb45c", 3);
    const tree = (px: number, py: number, z: number) => { x.fillStyle = d ? "#1f1c26" : "#5a4531"; x.fillRect(px - z * 0.05, py - z * 0.5, z * 0.1, z * 0.6); for (let i = 0; i < 46; i++) { const a = r() * 6.28, k = Math.sqrt(r()) * z * 0.42, l = range(r, 0.6, 1.1); x.fillStyle = d ? `rgb(${30 * l},${38 * l},${44 * l})` : `rgb(${74 * l + 14},${128 * l},${54 * l})`; x.beginPath(); x.arc(px + Math.cos(a) * k, py - z * 0.75 + Math.sin(a) * k * 0.85, z * range(r, 0.07, 0.15), 0, 7); x.fill(); } };
    for (let i = 0; i < 9; i++) tree(r() * W, range(r, 480, 560), range(r, 90, 170)); tree(150, 700, 420); tree(890, 690, 360);
    if (!d) for (let i = 0; i < 260; i++) { x.fillStyle = ["#e5586b", "#f1c44f", "#f4f1ea", "#a679c9"][i % 4]; x.beginPath(); x.arc(r() * W, range(r, 640, 766), range(r, 2.5, 7), 0, 7); x.fill(); }
  }
  return texture(c);
}

export type BoardStyle = "safety" | "chalk" | "stitch" | "memo" | "neon" | "plaque";
/** The accident counter, dressed for the room it hangs in. */
export function drawBoard(x: C, style: BoardStyle, s: number): void {
  const W = 1024, H = 640, t = (str: string, y: number, font: string, col: string, px = W / 2) => { x.font = font; x.fillStyle = col; x.textAlign = "center"; x.fillText(str, px, y); }, unit = s === 1 ? "second" : "seconds"; x.textBaseline = "alphabetic";
  if (style === "chalk") {
    x.fillStyle = "#23282a"; x.fillRect(0, 0, W, H); x.fillStyle = "rgba(255,255,255,.035)"; for (let i = 0; i < 40; i++) { x.beginPath(); x.ellipse((i * 331) % W, (i * 197) % H, 160, 40, i, 0, 7); x.fill(); } x.strokeStyle = "#a9793f"; x.lineWidth = 34; x.strokeRect(17, 17, W - 34, H - 34);
    t("Today's Special", 150, "112px Reenie Beanie", "#f1ede0"); t(`${s} ${unit}`, 345, "190px Reenie Beanie", "#f4d77a"); t("without a breakage", 460, "96px Reenie Beanie", "#f1ede0"); t("(chef is very proud)", 555, "66px Reenie Beanie", "#a9c4b4");
  } else if (style === "stitch") {
    x.fillStyle = "#efe5cd"; x.fillRect(0, 0, W, H); x.fillStyle = "rgba(150,120,80,.16)"; for (let i = 0; i < W; i += 8) x.fillRect(i, 0, 1, H); for (let i = 0; i < H; i += 8) x.fillRect(0, i, W, 1); x.strokeStyle = "#5a3a20"; x.lineWidth = 40; x.strokeRect(20, 20, W - 40, H - 40);
    const cross = (px: number, py: number, c: string) => { x.strokeStyle = c; x.lineWidth = 3.4; x.beginPath(); x.moveTo(px, py); x.lineTo(px + 10, py + 10); x.moveTo(px + 10, py); x.lineTo(px, py + 10); x.stroke(); }; for (let i = 0; i < 64; i++) for (const y of [62, H - 74]) cross(66 + i * 14, y + (i % 4 === 1 ? -9 : i % 4 === 3 ? 9 : 0), i % 4 === 0 ? "#b4525a" : "#6b8a5a");
    t("Bless this house", 190, "600 84px Courier Prime", "#7a2f38"); t(`${s}`, 372, "700 180px Courier Prime", "#33506e"); t(`${unit} since the last crash`, 470, "600 54px Courier Prime", "#4d6a45");
  } else if (style === "memo") {
    x.fillStyle = "#f7f8f6"; x.fillRect(0, 0, W, H); x.fillStyle = "#1f5f8b"; x.fillRect(0, 0, W, 128); t("PRODUCTIVITY DASHBOARD", 88, "800 62px Overpass", "#fff"); t(String(s), 350, "900 200px Overpass", "#1f5f8b"); t(`${unit} since the last incident`, 440, "600 52px Overpass", "#2b3338"); x.fillStyle = "#dfe6ea"; x.fillRect(112, 500, 800, 40); x.fillStyle = s < 10 ? "#d2562f" : "#4a9a58"; x.fillRect(112, 500, Math.min(800, 20 + s * 13), 40); t("Target: 30. Let's circle back.", 598, "500 38px Overpass", "#5c676d");
  } else if (style === "neon") {
    x.fillStyle = "#0b0d12"; x.fillRect(0, 0, W, H); const g = (str: string, y: number, f: string, c: string) => { x.shadowColor = c; x.shadowBlur = 38; t(str, y, f, c); t(str, y, f, "#fff"); x.shadowBlur = 0; }; g("E-WASTE", 190, "900 170px Overpass", "#ff3fa4"); g(String(s).padStart(4, "0"), 420, "900 220px Overpass", "#35e0ff"); g("SECONDS OF PEACE", 560, "800 74px Overpass", "#ff3fa4");
  } else if (style === "plaque") {
    x.fillStyle = "#f4f3ef"; x.fillRect(0, 0, W, H); t("Untitled (Intact Room)", 200, "700 64px Overpass", "#1d1e20"); t(`${s} ${unit}, mixed media`, 330, "500 60px Overpass", "#1d1e20"); t("Please do not touch the art.", 470, "400 46px Overpass", "#6b6c6e"); t("Or do.", 540, "400 46px Overpass", "#6b6c6e");
  }
}
export const seeded = (n: number): Rng => makeRng(n);
