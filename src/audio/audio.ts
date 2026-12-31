import type * as THREE from "three";
import { settings } from "../core/settings";
import type { SoundId } from "./synth";
import type { SynthOutput } from "./synth.worker";

type Bus = "impacts" | "debris" | "ambience";
export interface PlayOptions { gain: number; at?: { x: number; y: number; z: number }; bus?: Bus; rate?: number; delay?: number; /** 0 muffled to 1 bright */ bright?: number }

/** Past this the ear cannot tell, but the processor can. Debris gives way to impacts. */
const MAX_VOICES = 34, MAX_DEBRIS = 16;

export class Audio {
  private readonly ctx = new AudioContext({ latencyHint: "interactive" });
  private readonly master = this.ctx.createGain();
  private readonly buses: Record<Bus, GainNode>;
  private readonly bank = new Map<SoundId, AudioBuffer[]>();
  private readonly last = new Map<SoundId, number>();
  private voices = 0;
  /** Follows slow motion, so sounds stretch with the picture. */
  speed = 1;

  constructor() {
    const limiter = this.ctx.createDynamicsCompressor();
    limiter.threshold.value = -9; limiter.knee.value = 6; limiter.ratio.value = 9; limiter.attack.value = 0.002; limiter.release.value = 0.14;
    this.master.connect(limiter).connect(this.ctx.destination);
    this.buses = { impacts: this.ctx.createGain(), debris: this.ctx.createGain(), ambience: this.ctx.createGain() };
    for (const b of Object.values(this.buses)) b.connect(this.master);
    this.applySettings();
  }

  get ready(): boolean { return this.bank.size > 0; }

  async load(): Promise<void> {
    const w = new Worker(new URL("./synth.worker.ts", import.meta.url), { type: "module" });
    const out = await new Promise<SynthOutput>((res, rej) => { w.onmessage = (e: MessageEvent<SynthOutput>) => res(e.data); w.onerror = (e) => rej(new Error(e.message)); w.postMessage(this.ctx.sampleRate); });
    w.terminate();
    const buffer = (...ch: Float32Array[]) => { const b = this.ctx.createBuffer(ch.length, ch[0].length, this.ctx.sampleRate); ch.forEach((c, i) => b.copyToChannel(c as Float32Array<ArrayBuffer>, i)); return b; };
    for (const [id, list] of Object.entries(out.bank) as [SoundId, Float32Array[]][]) this.bank.set(id, list.map((c) => buffer(c)));
    const verb = this.ctx.createConvolver(); verb.buffer = buffer(...out.impulse);
    const send = this.ctx.createGain(); send.gain.value = 0.3;
    this.buses.impacts.connect(send); this.buses.debris.connect(send); send.connect(verb).connect(this.master);
    const tone = this.ctx.createBufferSource(); tone.buffer = buffer(out.tone); tone.loop = true;
    const g = this.ctx.createGain(); g.gain.value = 0.5; tone.connect(g).connect(this.buses.ambience); tone.start();
    const hum = this.ctx.createBufferSource(); hum.buffer = buffer(out.hum); hum.loop = true; const hg = this.ctx.createGain(); hg.gain.value = 0; hum.connect(hg).connect(this.buses.impacts); hum.start(); this.blade = { src: hum, gain: hg };
    void this.loadRecordings();
  }

  private blade: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  /** The hum of the blade: louder and higher the faster it moves. */
  hum(level: number, pitch: number): void { const b = this.blade; if (!b) return; const t = this.ctx.currentTime; b.gain.gain.setTargetAtTime(level, t, 0.05); b.src.playbackRate.setTargetAtTime(pitch * (0.5 + 0.5 * this.speed), t, 0.04); }

  /** Real recordings listed in public/audio/manifest.json replace the generated sounds. See docs/SOUNDS.md. */
  private async loadRecordings(): Promise<void> {
    try {
      const r = await fetch("./audio/manifest.json");
      if (!r.ok) return;
      const manifest = (await r.json()) as Record<string, unknown>;
      for (const [id, files] of Object.entries(manifest)) {
        if (!this.bank.has(id as SoundId) || !Array.isArray(files) || !files.length) continue;
        const loaded = await Promise.allSettled(files.map(async (f) => {
          const file = await fetch(`./audio/${String(f)}`);
          if (!file.ok) throw new Error(`${String(f)}: ${file.status}`);
          return this.ctx.decodeAudioData(await file.arrayBuffer());
        }));
        const good = loaded.flatMap((x) => (x.status === "fulfilled" ? [x.value] : []));
        for (const x of loaded) if (x.status === "rejected") console.warn("Sound file skipped:", x.reason);
        if (good.length) this.bank.set(id as SoundId, good);
      }
    } catch (e) { console.warn("No usable sound manifest; using generated sounds.", e); }
  }

  resume(): void { void this.ctx.resume(); }
  suspend(): void { void this.ctx.suspend(); }

  applySettings(): void {
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(settings.master, t, 0.03);
    for (const b of ["impacts", "debris", "ambience"] as const) this.buses[b].gain.setTargetAtTime(settings[b], t, 0.03);
  }

  listen(cam: THREE.Camera): void {
    const e = cam.matrixWorld.elements, l = this.ctx.listener;
    if (l.positionX) {
      l.positionX.value = e[12]; l.positionY.value = e[13]; l.positionZ.value = e[14];
      l.forwardX.value = -e[8]; l.forwardY.value = -e[9]; l.forwardZ.value = -e[10];
      l.upX.value = e[4]; l.upY.value = e[5]; l.upZ.value = e[6];
    } else { l.setPosition(e[12], e[13], e[14]); l.setOrientation(-e[8], -e[9], -e[10], e[4], e[5], e[6]); }
  }

  play(id: SoundId, o: PlayOptions): void {
    const list = this.bank.get(id);
    if (!list || o.gain < 0.004 || this.ctx.state !== "running") return;
    if (this.voices >= (o.bus === "debris" ? MAX_DEBRIS : MAX_VOICES)) return;
    let pick = Math.floor(Math.random() * list.length);
    if (list.length > 1 && pick === this.last.get(id)) pick = (pick + 1) % list.length; // never the same take twice
    this.last.set(id, pick);
    const src = this.ctx.createBufferSource(); src.buffer = list[pick];
    src.playbackRate.value = (o.rate ?? 1) * (0.45 + 0.55 * this.speed) * (0.94 + Math.random() * 0.12);
    const g = this.ctx.createGain(); g.gain.value = o.gain;
    let node: AudioNode = src;
    if (o.bright !== undefined && o.bright < 0.98) { const f = this.ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 700 * 26 ** Math.max(0, o.bright); node = node.connect(f); }
    node = node.connect(g);
    if (o.at) {
      const p = this.ctx.createPanner(); p.panningModel = "equalpower"; p.distanceModel = "inverse"; p.refDistance = 1.3; p.rolloffFactor = 0.9;
      p.positionX.value = o.at.x; p.positionY.value = o.at.y; p.positionZ.value = o.at.z; node = node.connect(p);
    }
    node.connect(this.buses[o.bus ?? "impacts"]);
    this.voices++; src.onended = () => { this.voices--; };
    src.start(this.ctx.currentTime + (o.delay ?? 0));
  }
}
