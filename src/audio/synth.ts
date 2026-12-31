/** Every built-in sound is modelled by code: struck objects ring as sums of decaying modes, plus shaped noise. */
import { makeRng, range, type Rng } from "../core/rng";

const TAU = Math.PI * 2;

class Buf {
  readonly d: Float32Array;
  constructor(readonly sr: number, seconds: number) { this.d = new Float32Array(Math.ceil(sr * seconds)); }

  mode(at: number, freq: number, decay: number, amp: number, phase = 0): void {
    if (freq > this.sr * 0.45) return;
    // Two-term resonator: a decaying sine without calling sin() per sample.
    const w = (TAU * freq) / this.sr, r = Math.exp(-1 / (decay * this.sr));
    const c = 2 * r * Math.cos(w), r2 = r * r;
    let y1 = amp * Math.sin(phase), y2 = (amp * Math.sin(phase - w)) / r;
    const s = Math.floor(at * this.sr), end = Math.min(this.d.length, s + Math.floor(decay * 7 * this.sr));
    for (let i = s; i < end; i++) { this.d[i] += y1; const y = c * y1 - r2 * y2; y2 = y1; y1 = y; }
  }

  /** Band-limited noise with an attack and exponential decay. */
  noise(rng: Rng, at: number, len: number, lo: number, hi: number, amp: number, attack = 0.0004, grit = 0): void {
    const s = Math.floor(at * this.sr), n = Math.min(this.d.length - s, Math.floor(len * 6 * this.sr));
    const kl = 1 - Math.exp((-TAU * lo) / this.sr), kh = 1 - Math.exp((-TAU * hi) / this.sr);
    let l = 0, h = 0, h2 = 0, g = 1;
    for (let i = 0; i < n; i++) {
      const t = i / this.sr;
      if (grit && rng() < 0.012) g = 1 - grit + grit * 2.4 * rng() ** 2;
      const x = rng() * 2 - 1;
      h += kh * (x - h); h2 += kh * (h - h2); l += kl * (h2 - l);
      this.d[s + i] += (h2 - l) * amp * g * Math.min(1, t / attack) * Math.exp(-t / len);
    }
  }

  finish(peak: number, drive = 1): Float32Array {
    let m = 1e-6;
    for (let i = 0; i < this.d.length; i++) { this.d[i] = Math.tanh(this.d[i] * drive); m = Math.max(m, Math.abs(this.d[i])); }
    const fade = Math.min(this.d.length, Math.floor(this.sr * 0.01));
    for (let i = 0; i < this.d.length; i++) this.d[i] *= (peak / m) * Math.min(1, (this.d.length - 1 - i) / fade);
    return this.d;
  }
}

/** Ratios of a free plate: what makes a shard sound like fired clay and not a bell. */
const PLATE = [1, 1.59, 2.14, 2.83, 3.46, 4.31, 5.2];

function shard(b: Buf, rng: Rng, at: number, f0: number, amp: number, ring: number): void {
  for (const r of PLATE) {
    const f = f0 * r * range(rng, 0.96, 1.04);
    b.mode(at, f, (ring * range(rng, 0.6, 1.3)) / (1 + (f / 5200) ** 1.4), (amp * range(rng, 0.4, 1)) / r ** 0.75, rng() * TAU);
  }
}

type Gen = (sr: number, rng: Rng) => Float32Array;

const tinkle = (f: number, ring: number, len: number): Gen => (sr, rng) => {
  const b = new Buf(sr, len);
  const f0 = f * range(rng, 0.8, 1.28);
  b.noise(rng, 0, 0.0018, 2500, 12000, 0.9);
  shard(b, rng, 0, f0, 0.5, ring);
  // Shards rarely land once: a couple of quick chatters.
  let t = 0, a = 0.5;
  for (let i = 0; i < 3 && rng() < 0.62; i++) { t += range(rng, 0.018, 0.07) / (1 + i * 0.6); a *= 0.52; shard(b, rng, t, f0 * range(rng, 0.97, 1.06), a, ring * 0.8); b.noise(rng, t, 0.0012, 3000, 12000, a); }
  return b.finish(0.8);
};

function pane(b: Buf, rng: Rng, at: number, f0: number, amp: number, ring: number): void {
  for (const r of [1, 1.72, 2.54, 3.41, 4.6]) { const f = f0 * r * range(rng, 0.97, 1.03); b.mode(at, f, (ring * range(rng, 0.7, 1.3)) / (1 + (f / 9000) ** 1.5), (amp * range(rng, 0.4, 1)) / r ** 0.9, rng() * TAU); }
}
/** A bubble: pitch rises as it closes. */
function blip(b: Buf, at: number, f: number, len: number, amp: number): void {
  let ph = 0; const s = Math.floor(at * b.sr), n = Math.floor(len * 4 * b.sr);
  for (let i = 0; i < n && s + i < b.d.length; i++) { const t = i / b.sr; ph += (TAU * f * (1 + t / (len * 3))) / b.sr; b.d[s + i] += Math.sin(ph) * amp * Math.exp(-t / len) * Math.min(1, t / 0.001); }
}
/** Plucked string (Karplus-Strong). */
function pluck(b: Buf, rng: Rng, at: number, f: number, hold: number, amp: number): void {
  const n = Math.round(b.sr / f), line = Float32Array.from({ length: n }, () => rng() * 2 - 1); let p = 0;
  for (let i = Math.floor(at * b.sr); i < b.d.length; i++) { const q = (p + 1) % n, y = line[p]; line[p] = hold * 0.5 * (y + line[q]); b.d[i] += y * amp; p = q; }
}
const glassy = (f: number, ring: number, len: number): Gen => (sr, rng) => {
  const b = new Buf(sr, len), f0 = f * range(rng, 0.8, 1.25); b.noise(rng, 0, 0.0012, 4000, 16000, 0.7); pane(b, rng, 0, f0, 0.5, ring);
  let t = 0, a = 0.4; for (let i = 0; i < 3 && rng() < 0.6; i++) { t += range(rng, 0.02, 0.08); a *= 0.5; pane(b, rng, t, f0 * range(rng, 0.97, 1.05), a, ring * 0.8); }
  return b.finish(0.75);
};
const knock = (f: number, ring: number, len: number, bite = 0.8): Gen => (sr, rng) => {
  const b = new Buf(sr, len), k = range(rng, 0.8, 1.25); b.noise(rng, 0, 0.002, 500, 7000, bite, 0.0001);
  for (const [r, a] of [[1, 1], [2.2, 0.6], [3.7, 0.35]] as const) b.mode(0, f * r * k, ring / r ** 0.6, a, 1);
  if (rng() < 0.6) { const t = range(rng, 0.025, 0.06); b.mode(t, f * k * 1.06, ring * 0.8, 0.45, 1); b.noise(rng, t, 0.0015, 500, 7000, 0.35, 0.0001); }
  return b.finish(0.75);
};
const ringing = (f: number, ring: number, len: number): Gen => (sr, rng) => {
  const b = new Buf(sr, len), k = range(rng, 0.88, 1.13); b.noise(rng, 0, 0.0018, 1200, 14000, 1.1, 0.0001);
  for (const r of [1, 1.52, 2.27, 2.9, 4.1, 5.4]) b.mode(0, f * r * k, (ring * range(rng, 0.7, 1.2)) / r ** 0.55, 0.8 / r ** 0.7, rng() * 6);
  return b.finish(0.8);
};

export const GENERATORS = {
  /** The vase giving way: crack, crunch, hollow pot, and a spray of splinters. */
  shatter: (sr, rng) => {
    const b = new Buf(sr, 1.25);
    b.noise(rng, 0, 0.0035, 1800, 16000, 3.4, 0.0001);
    b.noise(rng, 0.0005, 0.034, 900, 7500, 2.6, 0.0004, 0.85);
    b.noise(rng, 0.012, 0.11, 1900, 9500, 0.85, 0.006, 0.95);
    for (const [f, d, a] of [[322, 0.026, 0.9], [548, 0.03, 0.8], [887, 0.024, 0.6], [1310, 0.02, 0.5]] as const) b.mode(0, f * range(rng, 0.93, 1.07), d, a, 1);
    for (let i = 0; i < 62; i++) {
      const t = -Math.log(1 - rng() * 0.995) * 0.085;
      if (t > 0.7) continue;
      const early = Math.exp(-t / 0.16);
      shard(b, rng, t, range(rng, 1250, 5200), 0.3 * early * range(rng, 0.2, 1), range(rng, 0.007, 0.034));
      if (rng() < 0.5) b.noise(rng, t, 0.0015, 2500, 14000, 0.5 * early * rng());
    }
    return b.finish(0.95, 0.8);
  },
  /** Ash on ceramic: a short, dry knock. */
  bat: (sr, rng) => {
    const b = new Buf(sr, 0.32), k = range(rng, 0.95, 1.06);
    b.noise(rng, 0, 0.003, 600, 6500, 1.3, 0.0002);
    for (const [f, d, a] of [[172, 0.034, 1], [396, 0.028, 1], [735, 0.02, 0.8], [1190, 0.013, 0.65], [1830, 0.008, 0.45], [2650, 0.005, 0.3]] as const) b.mode(0, f * k * range(rng, 0.98, 1.02), d, a, 1.2);
    return b.finish(0.9, 1.2);
  },
  /** The part of the hit you feel. */
  thump: (sr, rng) => {
    const b = new Buf(sr, 0.4), f = range(rng, 0.94, 1.06);
    let ph = 0;
    for (let i = 0; i < b.d.length; i++) { const t = i / sr; ph += (TAU * (46 + 85 * Math.exp(-t / 0.022)) * f) / sr; b.d[i] = Math.sin(ph) * Math.exp(-t / 0.075) * Math.min(1, t / 0.0015); }
    b.noise(rng, 0, 0.012, 60, 500, 0.8);
    return b.finish(0.95, 1.5);
  },
  crack: (sr, rng) => {
    const b = new Buf(sr, 0.4);
    b.noise(rng, 0, 0.002, 2200, 14000, 1.6, 0.0001);
    shard(b, rng, 0, range(rng, 780, 980), 0.55, 0.045);
    for (let i = 0; i < 4; i++) b.noise(rng, range(rng, 0.004, 0.06), 0.0012, 3000, 14000, range(rng, 0.2, 0.8), 0.0001);
    return b.finish(0.8);
  },
  tinkS: tinkle(3900, 0.05, 0.4),
  tinkM: tinkle(2250, 0.058, 0.45),
  tinkL: tinkle(1180, 0.05, 0.45),
  grit: (sr, rng) => {
    const b = new Buf(sr, 0.12);
    for (let i = 0; i < 3; i++) { const t = rng() * 0.04; b.noise(rng, t, 0.0011, 3500, 15000, range(rng, 0.3, 1), 0.0001); b.mode(t, range(rng, 4800, 9000), 0.006, 0.25, 1); }
    return b.finish(0.6);
  },
  whoosh: (sr, rng) => {
    const b = new Buf(sr, 0.42), peak = range(rng, 0.15, 0.19);
    let l = 0, bp = 0;
    for (let i = 0; i < b.d.length; i++) {
      const t = i / sr, e = Math.exp(-(((t - peak) / 0.062) ** 2));
      const f = 2 * Math.sin((Math.PI * Math.min(4200, 240 + 1150 * e)) / sr);
      const h = rng() * 2 - 1 - l - 0.55 * bp; bp += f * h; l += f * bp;
      b.d[i] = bp * e;
    }
    return b.finish(0.75);
  },
  concrete: (sr, rng) => {
    const b = new Buf(sr, 0.4);
    b.noise(rng, 0, 0.004, 500, 9000, 1.6, 0.0002); b.noise(rng, 0.004, 0.05, 800, 5000, 0.5, 0.003, 0.9);
    for (const [f, d] of [[128, 0.03], [305, 0.02], [640, 0.016], [1420, 0.011]] as const) b.mode(0, f * range(rng, 0.96, 1.04), d, 0.8, 1);
    return b.finish(0.9, 1.2);
  },
  step: (sr, rng) => {
    const b = new Buf(sr, 0.26);
    b.noise(rng, 0, 0.012, 90, 900, 1.1, 0.002); b.noise(rng, 0.03, 0.022, 700, 4200, 0.32, 0.01, 0.8); b.mode(0, 88 * range(rng, 0.9, 1.1), 0.02, 0.5, 1);
    return b.finish(0.55);
  },

  // --- Glass: higher, purer and longer than clay ---
  glass: (sr, rng) => {
    const b = new Buf(sr, 1.5);
    b.noise(rng, 0, 0.0025, 3000, 18000, 3, 0.0001); b.noise(rng, 0.001, 0.03, 2600, 14000, 1.7, 0.0004, 0.9); b.noise(rng, 0.02, 0.15, 4200, 15000, 0.5, 0.01, 0.97);
    for (let i = 0; i < 76; i++) { const t = -Math.log(1 - rng() * 0.996) * 0.12; if (t < 0.95) pane(b, rng, t, range(rng, 2300, 7800), 0.24 * Math.exp(-t / 0.24) * range(rng, 0.2, 1), range(rng, 0.012, 0.09)); }
    return b.finish(0.92, 0.8);
  },
  tempered: (sr, rng) => {
    const b = new Buf(sr, 1.6);
    b.noise(rng, 0, 0.004, 900, 15000, 3.4, 0.0001); b.noise(rng, 0.002, 0.2, 2600, 13000, 1.3, 0.003, 0.96); b.mode(0, 210, 0.04, 1, 1);
    for (let i = 0; i < 170; i++) { const t = 0.01 + rng() ** 1.7 * 1.05; pane(b, rng, t, range(rng, 3400, 9000), 0.12 * Math.exp(-t / 0.36) * range(rng, 0.3, 1), range(rng, 0.004, 0.018)); }
    return b.finish(0.92, 0.9);
  },
  glassTap: (sr, rng) => { const b = new Buf(sr, 0.5); pane(b, rng, 0, range(rng, 1500, 1900), 0.6, 0.11); b.noise(rng, 0, 0.0015, 3000, 15000, 0.9, 0.0001); return b.finish(0.7); },
  glassS: glassy(5200, 0.06, 0.45), glassM: glassy(3300, 0.085, 0.55), glassL: glassy(1950, 0.1, 0.6),

  // --- Wood: short, low, with fibres tearing ---
  woodBreak: (sr, rng) => {
    const b = new Buf(sr, 0.85), k = range(rng, 0.88, 1.12);
    b.noise(rng, 0, 0.004, 400, 9000, 2.4, 0.0002);
    for (const [f, d, a] of [[118, 0.05, 1.1], [242, 0.04, 1], [418, 0.03, 0.9], [760, 0.02, 0.7], [1240, 0.012, 0.5]] as const) b.mode(0, f * k, d, a, 1);
    let t = 0.004;
    for (let i = 0; i < 24; i++) { t += range(rng, 0.002, 0.03) * (1 + i * 0.05); const a = Math.exp(-t / 0.15) * range(rng, 0.3, 1.2); b.noise(rng, t, range(rng, 0.0008, 0.004), 900, 8500, 1.9 * a, 0.0001); b.mode(t, range(rng, 500, 1900) * k, 0.008, 0.5 * a, 1); }
    return b.finish(0.95, 1.1);
  },
  woodHit: (sr, rng) => { const b = new Buf(sr, 0.35), k = range(rng, 0.9, 1.1); b.noise(rng, 0, 0.003, 300, 4500, 1.3, 0.0002); for (const [f, d, a] of [[136, 0.06, 1], [288, 0.045, 0.9], [505, 0.03, 0.6], [910, 0.015, 0.4]] as const) b.mode(0, f * k, d, a, 1); return b.finish(0.9, 1.2); },
  woodS: knock(980, 0.013, 0.16), woodM: knock(520, 0.022, 0.2), woodL: knock(250, 0.035, 0.28),

  plasticBreak: (sr, rng) => {
    const b = new Buf(sr, 0.5);
    for (let i = 0; i < 9; i++) { const t = i ? rng() ** 1.6 * 0.16 : 0, a = i ? range(rng, 0.2, 0.7) : 1.2; b.noise(rng, t, 0.003, 900, 10000, 1.8 * a, 0.0001); for (const f of [410, 830, 1370, 2280]) b.mode(t, f * range(rng, 0.8, 1.25), 0.012, 0.5 * a, 1); }
    return b.finish(0.9, 1.2);
  },
  plasticHit: knock(430, 0.016, 0.2, 1.2), plasticS: knock(1500, 0.008, 0.12, 0.9),

  metalHit: (sr, rng) => {
    const b = new Buf(sr, 1.3), k = range(rng, 0.86, 1.14);
    b.noise(rng, 0, 0.004, 500, 12000, 1.6, 0.0001); b.noise(rng, 0.002, 0.05, 300, 3500, 0.7, 0.001, 0.6);
    for (const r of [1, 1.48, 2.09, 2.56, 3.39, 4.08, 5.6, 7.1]) b.mode(0, 168 * r * k * range(rng, 0.98, 1.02), range(rng, 0.09, 0.26) / (1 + r * 0.16), 0.75 / r ** 0.45, rng() * 6);
    return b.finish(0.9, 1.3);
  },
  metalS: ringing(1150, 0.09, 0.5), clank: ringing(640, 0.1, 0.6), pan: ringing(505, 0.5, 2),

  crumble: (sr, rng) => {
    const b = new Buf(sr, 1.1);
    b.noise(rng, 0, 0.012, 100, 2600, 2.4, 0.0004); b.noise(rng, 0.004, 0.13, 500, 5200, 1.1, 0.004, 0.96); b.mode(0, 96, 0.05, 1.2, 1); b.mode(0, 205, 0.03, 0.8, 1);
    for (let i = 0; i < 46; i++) { const t = 0.02 + rng() ** 1.5 * 0.75; b.noise(rng, t, range(rng, 0.001, 0.005), 400, 6000, 0.9 * Math.exp(-t / 0.3) * rng(), 0.0002); }
    return b.finish(0.92, 1.2);
  },
  stoneHit: (sr, rng) => { const b = new Buf(sr, 0.28); b.noise(rng, 0, 0.006, 200, 4200, 1.7, 0.0002); for (const f of [165, 390, 820]) b.mode(0, f * range(rng, 0.85, 1.15), 0.016, 0.8, 1); return b.finish(0.85, 1.2); },
  stoneS: (sr, rng) => { const b = new Buf(sr, 0.14); b.noise(rng, 0, 0.003, 900, 8000, 1.2, 0.0002); b.noise(rng, range(rng, 0.015, 0.04), 0.002, 900, 8000, 0.5, 0.0002); b.mode(0, range(rng, 900, 1700), 0.006, 0.5, 1); return b.finish(0.7); },

  splat: (sr, rng) => {
    const b = new Buf(sr, 0.9);
    b.noise(rng, 0, 0.012, 150, 3800, 2.2, 0.0005); b.noise(rng, 0.006, 0.09, 250, 1900, 2.2, 0.006, 0.95); b.mode(0, 78, 0.05, 1.3, 1); b.mode(0, 150, 0.035, 0.9, 1);
    for (let i = 0; i < 24; i++) { const t = 0.03 + rng() ** 1.6 * 0.5; blip(b, t, range(rng, 260, 620), range(rng, 0.012, 0.035), 0.45 * Math.exp(-t / 0.22)); }
    return b.finish(0.95, 1.2);
  },
  melonHit: (sr, rng) => { const b = new Buf(sr, 0.3); b.mode(0, 128 * range(rng, 0.94, 1.08), 0.05, 1, 1); b.mode(0, 262, 0.028, 0.6, 1); b.noise(rng, 0, 0.004, 150, 1500, 0.9); return b.finish(0.85, 1.2); },
  squish: (sr, rng) => { const b = new Buf(sr, 0.25); b.noise(rng, 0, 0.025, 200, 1700, 1.4, 0.003, 0.9); blip(b, 0.004, range(rng, 240, 420), 0.03, 0.5); return b.finish(0.6); },
  rip: (sr, rng) => { const b = new Buf(sr, 0.6); b.noise(rng, 0, 0.09, 700, 9000, 2, 0.006, 0.97); b.noise(rng, 0.05, 0.06, 1200, 9000, 1.2, 0.02, 0.97); b.mode(0, 118, 0.04, 0.9, 1); return b.finish(0.85); },
  thud: (sr, rng) => { const b = new Buf(sr, 0.22); b.mode(0, 150 * range(rng, 0.85, 1.15), 0.02, 1, 1); b.noise(rng, 0, 0.01, 100, 1400, 0.9, 0.001); return b.finish(0.7); },
  punch: (sr, rng) => { const b = new Buf(sr, 0.3); b.noise(rng, 0, 0.011, 90, 1900, 1.9, 0.0008); b.mode(0, 92 * range(rng, 0.9, 1.1), 0.04, 1.3, 1); b.mode(0, 210, 0.018, 0.6, 1); return b.finish(0.92, 1.4); },
  boing: (sr, rng) => { const b = new Buf(sr, 0.3), f = range(rng, 0.9, 1.12); let ph = 0; for (let i = 0; i < b.d.length; i++) { const t = i / sr; ph += (TAU * (125 + 95 * Math.exp(-t / 0.03)) * f) / sr; b.d[i] = Math.sin(ph) * Math.exp(-t / 0.05); } b.noise(rng, 0, 0.004, 200, 2400, 0.7); return b.finish(0.75); },
  squeak: (sr, rng) => {
    const b = new Buf(sr, 0.75), f = range(rng, 0.92, 1.08); let ph = 0;
    for (let i = 0; i < b.d.length; i++) { const t = i / sr, p = t < 0.22 ? 780 + 620 * Math.sin((t / 0.22) * 2.4) : 640 + 420 * Math.sin(((t - 0.22) / 0.4) * 2.8), e = Math.min(1, t / 0.012) * (t < 0.2 ? 1 : t < 0.26 ? 0.15 : Math.exp(-(t - 0.26) / 0.16)); ph += (TAU * p * f) / sr; b.d[i] = (Math.sin(ph) + 0.5 * Math.sin(2 * ph) + 0.28 * Math.sin(3 * ph)) * e; }
    b.noise(rng, 0, 0.12, 1500, 6000, 0.25, 0.02); return b.finish(0.7);
  },
  coins: (sr, rng) => { const b = new Buf(sr, 1.4); for (let i = 0; i < 30; i++) { const t = rng() ** 1.3 * 1, f = range(rng, 3100, 5200); for (const r of [1, 1.7, 2.4]) b.mode(t, f * r, 0.05, (0.3 * range(rng, 0.3, 1)) / r, 1); } return b.finish(0.7); },
  /** A chord nobody meant to play, through an amp that is about to regret it. */
  guitar: (sr, rng) => {
    const b = new Buf(sr, 2.6);
    for (const f of [82.4, 123.5, 164.8, 207.7, 246.9, 329.6]) pluck(b, rng, rng() * 0.02, f * range(rng, 0.985, 1.02), 0.9965, 0.6);
    for (let i = 0; i < b.d.length; i++) b.d[i] = Math.tanh(b.d[i] * 5) * 0.6;
    return b.finish(0.62);
  },
  pianoCrash: (sr, rng) => {
    const b = new Buf(sr, 3.4);
    for (let i = 0; i < 26; i++) { const f = 41 * 2 ** (rng() * 4.4), t = rng() ** 2 * 0.22; for (let h = 1; h <= 7; h++) b.mode(t, f * h * (1 + 0.0004 * h * h), range(rng, 0.35, 0.9) / (1 + h * 0.35), (0.34 * range(rng, 0.4, 1)) / h, rng() * 6); }
    b.noise(rng, 0, 0.02, 60, 3000, 3, 0.0005); b.noise(rng, 0.02, 0.18, 200, 3500, 0.9, 0.004, 0.96); return b.finish(0.95, 1.1);
  },
  pop: (sr, rng) => { const b = new Buf(sr, 0.28); let ph = 0; for (let i = 0; i < b.d.length; i++) { const t = i / sr; ph += (TAU * (90 + 320 * Math.exp(-t / 0.012))) / sr; b.d[i] = Math.sin(ph) * Math.exp(-t / 0.035); } b.noise(rng, 0, 0.03, 500, 5000, 0.9, 0.001); return b.finish(0.85, 1.4); },
  splash: (sr, rng) => { const b = new Buf(sr, 1.5); b.noise(rng, 0, 0.17, 300, 5200, 1.8, 0.02, 0.85); for (let i = 0; i < 48; i++) { const t = rng() ** 1.4 * 1.1; blip(b, t, range(rng, 380, 1500), range(rng, 0.008, 0.03), 0.4 * Math.exp(-t / 0.5)); } return b.finish(0.85); },
  hum: (sr, rng) => { const b = new Buf(sr, 1.2), k = range(rng, 0.94, 1.06); let ph = 0; for (let i = 0; i < b.d.length; i++) { const t = i / sr; ph += (TAU * k * (62 + 60 * Math.sin((t / 1.2) * 1.57))) / sr; b.d[i] = (Math.sin(ph) + 0.4 * Math.sin(ph * 2.01)) * Math.sin((Math.PI * t) / 1.2); } return b.finish(0.6); },
  /** Something very hot meeting something that was not ready for it. */
  sizzle: (sr, rng) => {
    const b = new Buf(sr, 0.95); b.noise(rng, 0, 0.1, 2300, 14000, 1.3, 0.004, 0.97); b.noise(rng, 0.02, 0.2, 900, 6500, 0.5, 0.02, 0.95);
    for (let i = 0; i < 54; i++) { const t = rng() ** 1.7 * 0.7; b.noise(rng, t, range(rng, 0.0006, 0.003), 1800, 15000, 1.7 * Math.exp(-t / 0.28) * rng(), 0.0001); }
    let ph = 0; for (let i = 0; i < b.d.length; i++) { const t = i / sr; ph += (TAU * (210 - 90 * Math.min(1, t * 3))) / sr; b.d[i] += Math.sin(ph + 1.6 * Math.sin(ph * 0.5)) * 0.42 * Math.exp(-t / 0.12); }
    return b.finish(0.85, 1.2);
  },
  /** The blade lighting: a snap, then a rising surge of current. */
  ignite: (sr, rng) => {
    const b = new Buf(sr, 0.8); b.noise(rng, 0, 0.004, 900, 12000, 1.4, 0.0002); b.noise(rng, 0.01, 0.09, 700, 7000, 0.7, 0.03, 0.7); let ph = 0;
    for (let i = 0; i < b.d.length; i++) { const t = i / sr; ph += (TAU * (58 + 74 * (1 - Math.exp(-t / 0.09)))) / sr; b.d[i] += (Math.sin(ph) + 0.6 * Math.sin(2 * ph + 0.8) + 0.35 * Math.sin(3.01 * ph)) * 0.6 * Math.min(1, t / 0.05) * Math.exp(-t / 0.3); }
    return b.finish(0.75, 1.3);
  },
  /** Current swept past your ear. */
  bladeSwing: (sr, rng) => {
    const b = new Buf(sr, 0.5), k = range(rng, 0.9, 1.12); let ph = 0;
    for (let i = 0; i < b.d.length; i++) { const t = i / sr, e = Math.exp(-(((t - 0.18) / 0.1) ** 2)); ph += (TAU * k * (96 + 120 * e)) / sr; b.d[i] = (Math.sin(ph) + 0.7 * Math.sin(2 * ph + 1) + 0.45 * Math.sin(3.02 * ph) + 0.25 * Math.sin(5.01 * ph)) * e; }
    b.noise(rng, 0.08, 0.05, 500, 4000, 0.35, 0.06); return b.finish(0.7, 1.4);
  },
  rack: (sr, rng) => { const b = new Buf(sr, 0.16); b.noise(rng, 0, 0.003, 900, 8000, 1); b.mode(0, 1300 * range(rng, 0.9, 1.1), 0.014, 0.6, 1); b.noise(rng, 0.045, 0.003, 600, 6000, 0.7); b.mode(0.045, 700, 0.016, 0.5, 1); return b.finish(0.5); },
} satisfies Record<string, Gen>;

export type SoundId = keyof typeof GENERATORS;
export const VARIANTS: Record<SoundId, number> = { shatter: 5, bat: 4, thump: 3, crack: 4, tinkS: 8, tinkM: 8, tinkL: 6, grit: 6, whoosh: 4, concrete: 3, step: 6, glass: 5, tempered: 2, glassTap: 3, glassS: 6, glassM: 6, glassL: 4, woodBreak: 5, woodHit: 4, woodS: 5, woodM: 5, woodL: 4, plasticBreak: 4, plasticHit: 4, plasticS: 5, metalHit: 4, metalS: 5, clank: 4, pan: 3, crumble: 4, stoneHit: 4, stoneS: 5, splat: 3, melonHit: 2, squish: 4, rip: 3, thud: 4, punch: 4, boing: 4, squeak: 3, coins: 2, guitar: 2, pianoCrash: 2, pop: 3, splash: 2, hum: 2, rack: 3, sizzle: 4, ignite: 2, bladeSwing: 4 };

export const generate = (id: SoundId, variant: number, sr: number): Float32Array => GENERATORS[id](sr, makeRng(variant * 7919 + id.length * 104729 + id.charCodeAt(0)));

/** Quiet building hum that loops without a seam. */
export function roomTone(sr: number): Float32Array {
  const n = sr * 6, out = new Float32Array(n), rng = makeRng(77);
  let b = 0;
  for (let i = 0; i < n; i++) {
    b = b * 0.996 + (rng() * 2 - 1) * 0.02; const t = i / sr;
    out[i] = b * 0.55 + 0.012 * Math.sin(TAU * 60 * t) + 0.009 * Math.sin(TAU * 120 * t) + 0.0035 * Math.sin(TAU * 240 * t + Math.sin(TAU * 0.5 * t));
  }
  const f = Math.floor(sr * 0.5);
  for (let i = 0; i < f; i++) { const k = i / f; out[i] = out[i] * k + out[n - f + i] * (1 - k); }
  return out.subarray(0, n - f);
}

/** The blade at rest: a low, slightly unsteady electric hum. Every part repeats exactly, so it loops without a click. */
export function bladeHum(sr: number): Float32Array {
  const out = new Float32Array(sr * 2);
  for (let i = 0; i < out.length; i++) { const t = i / sr, w = 1 + 0.12 * Math.sin(TAU * 4 * t) + 0.07 * Math.sin(TAU * 6.5 * t); out[i] = 0.3 * w * (Math.sin(TAU * 92 * t) + 0.55 * Math.sin(TAU * 184 * t + 0.7) + 0.4 * Math.sin(TAU * 93.5 * t) + 0.24 * Math.sin(TAU * 276.5 * t) + 0.1 * Math.sin(TAU * 552 * t)); }
  return out;
}

export function impulseResponse(sr: number): [Float32Array, Float32Array] {
  const make = (seed: number) => {
    const rng = makeRng(seed), n = Math.floor(sr * 1.5), out = new Float32Array(n);
    let l = 0;
    for (let i = 0; i < n; i++) { const t = i / sr; const k = 0.75 * Math.exp(-t * 2.2) + 0.06; l += k * (rng() * 2 - 1 - l); out[i] = l * Math.exp(-t / 0.27) * Math.min(1, t / 0.004); }
    for (let i = 0; i < 9; i++) out[Math.floor(range(rng, 0.006, 0.05) * sr)] += range(rng, -0.7, 0.7);
    return out;
  };
  return [make(11), make(23)];
}
