import * as THREE from "three";
import type { Chips, Dust } from "../render/particles";
import type { ShardRenderer } from "../render/shards";

const RATE = 30, SECONDS = 10, KEEP = RATE * SECONDS;
interface Frame { t: number; poses: Float32Array[]; rig: Float32Array }
type Log = { t: number; run: () => void };

/** Remembers the last ten seconds, and plays them back from wherever you like. */
export class Replay {
  active = false; time = 0; speed = 0.35; paused = false;
  private frames: Frame[] = []; private log: Log[] = []; private due = 0; private cursor = 0;
  private now: Float32Array[] | null = null;
  constructor(private readonly render: ShardRenderer, private readonly chips: Chips, private readonly dust: Dust, private readonly rig: THREE.Object3D) {
    chips.onSpawn = (run) => this.note(run); dust.onSpawn = (run) => this.note(run);
  }
  private clock = 0;
  private note(run: () => void): void { if (this.active) return; this.log.push({ t: this.clock, run }); if (this.log.length > 6000) this.log.splice(0, 1000); }
  record(clock: number): void {
    this.clock = clock; if (clock < this.due) return; this.due = clock + 1 / RATE;
    const p = this.rig.getWorldPosition(P), q = this.rig.getWorldQuaternion(Q);
    this.frames.push({ t: clock, poses: this.render.snapshot(), rig: new Float32Array([p.x, p.y, p.z, q.x, q.y, q.z, q.w]) }); if (this.frames.length > KEEP) this.frames.shift();
    while (this.log.length && this.log[0].t < this.frames[0].t) this.log.shift();
  }
  get length(): number { return this.frames.length > 1 ? this.frames[this.frames.length - 1].t - this.frames[0].t : 0; }
  forget(): void { this.frames = []; this.log = []; this.due = 0; }

  start(): boolean { if (this.frames.length < 10) return false; this.active = true; this.paused = false; this.now = this.render.snapshot(); this.chips.stash(); this.dust.clear(); this.seek(0); return true; }
  stop(): void { if (!this.active) return; this.active = false; this.render.show(this.now!, this.now!, 0); this.now = null; this.chips.unstash(); this.dust.clear(); }

  /** Moving backwards replays the crumbs quickly from the start, so they always match. */
  seek(t: number): void {
    const from = t < this.time || t === 0 ? 0 : this.time; if (from === 0) { this.chips.clear(); this.dust.clear(); this.cursor = 0; }
    this.time = from; while (this.time < t) this.advance(Math.min(1 / 30, t - this.time)); this.pose();
  }
  private advance(dt: number): void { this.time += dt; const now = this.frames[0].t + this.time; while (this.cursor < this.log.length && this.log[this.cursor].t <= now) this.log[this.cursor++].run(); this.chips.update(dt); this.dust.update(dt); }
  private pose(): void {
    const at = this.frames[0].t + this.time; let i = this.frames.findIndex((f) => f.t > at); if (i < 0) i = this.frames.length - 1; const b = this.frames[i], a = this.frames[Math.max(0, i - 1)], k = b.t > a.t ? (at - a.t) / (b.t - a.t) : 0;
    this.render.show(a.poses, b.poses, Math.min(1, Math.max(0, k))); this.rig.position.fromArray(a.rig).lerp(P.fromArray(b.rig), k); this.rig.quaternion.fromArray(a.rig, 3).slerp(Q.fromArray(b.rig, 3), k);
  }
  update(real: number): void { if (!this.active || this.paused) return; if (this.time + real * this.speed >= this.length) { this.seek(0); return; } this.advance(real * this.speed); this.pose(); }
}
const P = new THREE.Vector3(), Q = new THREE.Quaternion();
