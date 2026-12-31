import { range, type Rng } from "../core/rng";

/** Hand-painted glazes, drawn by code on a 1024 square. Up is up. */
export const SIZE = 1024;
export type C = CanvasRenderingContext2D;
const Y = (h: number) => SIZE * (1 - h);

/** Draws something three times so it wraps around the seam. */
export function wrap(ctx: C, x: number, y: number, draw: () => void): void {
  for (const k of [-SIZE, 0, SIZE]) { ctx.save(); ctx.translate(x + k, y); draw(); ctx.restore(); }
}

export function speckle(ctx: C, rng: Rng, n: number, color: string, max: number): void {
  ctx.fillStyle = color;
  for (let i = 0; i < n; i++) { ctx.globalAlpha = range(rng, 0.05, 0.35); ctx.beginPath(); ctx.arc(rng() * SIZE, rng() * SIZE, range(rng, 0.4, max), 0, 7); ctx.fill(); }
  ctx.globalAlpha = 1;
}

export function pooling(ctx: C, rng: Rng, color: string, alpha: number): void {
  for (let i = 0; i < 70; i++) {
    const r = range(rng, 60, 200), x = rng() * SIZE, y = rng() * SIZE;
    wrap(ctx, x, y, () => {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, color); g.addColorStop(1, "transparent");
      ctx.globalAlpha = alpha; ctx.fillStyle = g; ctx.fillRect(-r, -r, 2 * r, 2 * r);
    });
  }
  ctx.globalAlpha = 1;
}

export const GLAZES: Record<"vaseBlue" | "vaseGreen" | "vaseRed", (ctx: C, rng: Rng) => void> = {
  vaseBlue(ctx, rng) {
    ctx.fillStyle = "#e9ebe6"; ctx.fillRect(0, 0, SIZE, SIZE);
    pooling(ctx, rng, "#c9d6da", 0.25);
    const ink = (a = 1) => { const v = range(rng, 0, 26); return `rgba(${22 + v},${44 + v},${112 + v * 1.4},${a})`; };
    const band = (h: number, w: number) => {
      ctx.strokeStyle = ink(0.92); ctx.lineWidth = w; ctx.beginPath();
      for (let x = -10; x <= SIZE + 10; x += 16) ctx.lineTo(x, Y(h) + Math.sin((x / SIZE) * 6.283 * 3) * 1.6);
      ctx.stroke();
    };
    for (const [h, w] of [[0.155, 9], [0.175, 3], [0.29, 4], [0.655, 4], [0.675, 10], [0.87, 4], [0.965, 12]] as const) band(h, w);
    // Lappets around the foot.
    for (let i = 0; i < 16; i++) wrap(ctx, ((i + 0.5) / 16) * SIZE, Y(0.185), () => {
      ctx.strokeStyle = ink(0.9); ctx.lineWidth = 4; ctx.fillStyle = ink(0.28);
      ctx.beginPath(); ctx.moveTo(-26, 0); ctx.quadraticCurveTo(-27, -76, 0, -96); ctx.quadraticCurveTo(27, -76, 26, 0); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(0, -66); ctx.stroke();
    });
    const leaf = (len: number, a: number) => {
      ctx.save(); ctx.rotate(a); ctx.fillStyle = ink(0.78);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(len * 0.5, -len * 0.32, len, 0); ctx.quadraticCurveTo(len * 0.5, len * 0.3, 0, 0); ctx.fill();
      ctx.strokeStyle = "rgba(233,235,230,.7)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(len * 0.85, 0); ctx.stroke(); ctx.restore();
    };
    // Scrolling vine with peonies on the belly.
    const vine = (x: number) => Y(0.47) + Math.sin((x / SIZE) * 6.283 * 4) * 66;
    ctx.strokeStyle = ink(0.9); ctx.lineWidth = 7; ctx.beginPath();
    for (let x = -10; x <= SIZE + 10; x += 8) ctx.lineTo(x, vine(x));
    ctx.stroke();
    for (let i = 0; i < 28; i++) { const x = (i / 28) * SIZE; wrap(ctx, x, vine(x), () => leaf(range(rng, 34, 58), (i % 2 ? 1 : -1) * range(rng, 0.7, 1.5) + (i % 3 ? 0 : 2.2))); }
    for (let i = 0; i < 4; i++) wrap(ctx, ((i + 0.5) / 4) * SIZE, Y(i % 2 ? 0.43 : 0.51), () => {
      for (const [ring, count, size] of [[54, 9, 36], [31, 7, 27], [10, 5, 18]] as const) for (let p = 0; p < count; p++) {
        ctx.save(); ctx.rotate((p / count) * 6.283 + ring); ctx.translate(ring, 0);
        ctx.fillStyle = "#e9ebe6"; ctx.strokeStyle = ink(0.95); ctx.lineWidth = 3.5;
        ctx.beginPath(); ctx.ellipse(0, 0, size * 0.8, size * 0.62, 0, 0, 7); ctx.fill(); ctx.fillStyle = ink(0.42); ctx.fill(); ctx.stroke(); ctx.restore();
      }
      ctx.fillStyle = ink(1); ctx.beginPath(); ctx.arc(0, 0, 10, 0, 7); ctx.fill();
    });
    for (let i = 0; i < 12; i++) wrap(ctx, ((i + 0.5) / 12) * SIZE, Y(0.69), () => leaf(range(rng, 130, 150), -Math.PI / 2));
    speckle(ctx, rng, 260, "#3a3020", 1.6);
  },
  vaseGreen(ctx, rng) {
    ctx.fillStyle = "#86a693"; ctx.fillRect(0, 0, SIZE, SIZE);
    pooling(ctx, rng, "#5f8573", 0.32); pooling(ctx, rng, "#b4c9b4", 0.26);
    for (const h of [0.17, 0.3, 0.64, 0.86]) { ctx.fillStyle = "rgba(52,84,70,.5)"; ctx.fillRect(0, Y(h), SIZE, 5); ctx.fillStyle = "rgba(205,222,205,.4)"; ctx.fillRect(0, Y(h) - 4, SIZE, 3); }
    // Fine crazing in the glaze.
    ctx.strokeStyle = "rgba(48,62,50,.34)"; ctx.lineWidth = 1.3;
    for (let i = 0; i < 420; i++) {
      let x = rng() * SIZE, y = rng() * SIZE, a = rng() * 7;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let k = 0; k < 6; k++) { a += range(rng, -0.5, 0.5); x += Math.cos(a) * 16; y += Math.sin(a) * 16; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    speckle(ctx, rng, 500, "#39483c", 1.8);
  },
  vaseRed(ctx, rng) {
    const g = ctx.createLinearGradient(0, 0, 0, SIZE);
    g.addColorStop(0, "#c9b9a0"); g.addColorStop(0.05, "#8e4634"); g.addColorStop(0.16, "#6d140f"); g.addColorStop(0.7, "#560b0b"); g.addColorStop(0.83, "#2c0607"); g.addColorStop(1, "#8d7f6c");
    ctx.fillStyle = g; ctx.fillRect(0, 0, SIZE, SIZE);
    pooling(ctx, rng, "#9c2016", 0.3); pooling(ctx, rng, "#270305", 0.3);
    for (let i = 0; i < 160; i++) { // glaze running down from the lip
      const x = rng() * SIZE, len = range(rng, 30, 190);
      const s = ctx.createLinearGradient(0, 30, 0, 30 + len);
      s.addColorStop(0, "rgba(201,170,140,.45)"); s.addColorStop(1, "transparent");
      ctx.fillStyle = s; ctx.fillRect(x, 30, range(rng, 2, 9), len);
    }
    speckle(ctx, rng, 420, "#1a0304", 2.2);
  },
};

