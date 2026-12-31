import * as THREE from "three";
import type { Style, SwingTool } from "../data/tools";

export interface Pose { /** Where the lower hand holds the tool, and where it points. Camera space, metres. */ hands: THREE.Vector3; dir: THREE.Vector3 }
export type SwingPhase = "idle" | "windup" | "swing" | "recoil" | "recover";

const IDLE: Pose = { hands: new THREE.Vector3(0.25, -0.37, -0.5), dir: new THREE.Vector3(-0.3, 0.8, -0.52).normalize() };
const FORWARD = new THREE.Vector3(0, 0, -1), OUT = new THREE.Vector3(0, 0, -1);
const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
export const clonePose = (p: Pose): Pose => ({ hands: p.hands.clone(), dir: p.dir.clone() });
const TAU = Math.PI * 2;

/**
 * Every swing is a real path through the crosshair, measured in metres. Hits are found by sweeping the tool along
 * that path, so what you see is what connects. `angle` is 0 as the tool crosses the crosshair.
 *
 * Power changes the whole motion, not just the speed: a flick starts close, snaps and recovers at once; a full swing
 * loads far back, leans in, and carries all the way through.
 */
export class Swing {
  phase: SwingPhase = "idle";
  charge = 0; angle = 0; reach = 1.2; speed = 0; power = 0;
  kind: "swing" | "tap" = "swing";
  connected = false; hits = 0;
  style: Style;
  onLaunch: (() => void) | null = null;
  onSettle: (() => void) | null = null;
  private start = 0; private end = 2; private slow = 1; private time = 0; private held = false; private blend = 0; private next = 0; private rest = 0.42; private queued = false; private stillHeld = false;
  private from = clonePose(IDLE); private readonly pose = clonePose(IDLE);

  constructor(public tool: SwingTool) { this.style = tool.styles[0]; }

  equip(tool: SwingTool): void { this.tool = tool; this.next = 0; this.style = tool.styles[0]; this.phase = "idle"; this.angle = 0; this.charge = 0; this.held = this.queued = false; }
  get busyKick(): boolean { return this.style.move === "kick" && this.phase !== "idle"; }
  private get free(): boolean { return this.phase === "idle" || this.phase === "recover"; }

  /** Each press takes the next move in the tool's combination. */
  press(style?: Style): boolean {
    if (!this.free) { if (!style && this.phase !== "windup") this.queued = this.stillHeld = true; return false; } // an early click waits its turn
    this.style = style ?? this.tool.styles[this.next++ % this.tool.styles.length];
    this.begin("swing"); this.held = !style; return true;
  }
  release(): void { this.held = this.stillHeld = false; }
  tap(): void { if (!this.free) return; this.style = this.tool.styles[0]; this.begin("tap"); this.held = false; }
  private begin(kind: "swing" | "tap"): void { this.from = clonePose(this.pose); Object.assign(this, { phase: "windup", kind, charge: 0, time: 0, blend: 0, angle: kind === "tap" ? -0.42 : -0.95, connected: false, hits: 0 }); }
  cancel(): void { this.from = clonePose(this.pose); this.phase = "recover"; this.time = 0; this.held = this.queued = false; }
  /** Holding fists long enough becomes something else entirely. */
  upgrade(style: Style): void { this.style = style; }

  followThrough(kept: number): void { this.connected = true; this.hits++; this.slow = Math.max(0.4, this.slow * kept); } // never grinds to a halt
  bounce(): void { this.connected = true; this.hits++; this.phase = "recoil"; this.time = 0; this.start = this.angle; }

  step(dt: number): void {
    this.time += dt;
    const t = this.tool, linear = this.style.move === "punch" || this.style.move === "kick";
    if (this.phase === "windup") {
      const load = this.kind === "tap" ? 0.13 : linear ? 0.075 : 0.11 + 0.03 * Math.min(2, t.effectiveMass);
      this.blend = Math.min(1, this.time / load);
      if (this.kind === "swing") { this.charge = Math.min(1, Math.max(0, this.time - load) / t.chargeSeconds); this.angle = linear ? -0.8 - 0.35 * smooth(this.charge) : -0.95 - 1.2 * smooth(this.charge); }
      if (!this.held && this.blend >= 1) {
        this.phase = "swing"; this.time = 0; this.start = this.angle; this.slow = 1; this.power = this.kind === "tap" ? 0 : this.charge;
        this.speed = (this.kind === "tap" ? t.tapSpeed : t.minSpeed + (t.maxSpeed - t.minSpeed) * this.charge ** 0.9) * (this.style.speed ?? 1);
        this.end = linear ? 0.22 : this.style.turn === 0.25 ? 0.95 : 1.15 + 0.95 * this.charge;
        this.rest = linear ? 0.17 : 0.22 + 0.34 * this.charge;
        this.onLaunch?.();
      }
    } else if (this.phase === "swing") {
      this.angle += this.rate() * dt;
      if (this.angle >= (this.kind === "tap" ? (this.connected ? this.angle : 0.3) : this.end)) this.settle();
    } else if (this.phase === "recoil") {
      this.angle = this.start - (linear ? 0.3 : 0.55) * Math.sin(Math.min(1, this.time / 0.2) * Math.PI * 0.5);
      if (this.time > 0.2) this.settle();
    } else if (this.phase === "recover") { this.blend = Math.min(1, this.time / this.rest); if (this.blend >= 1) this.phase = "idle"; }
    this.compute();
  }

  /** Fraction of full speed at an angle: loads up, peaks at the crosshair, then runs out. */
  speedAt(angle: number): number {
    if (angle < 0) return 0.22 + 0.78 * smooth(1.1 - (0.9 * angle) / Math.min(this.start, -0.05));
    return 1 - 0.86 * smooth((angle - this.end * 0.25) / (this.end * 0.8));
  }
  private rate(): number {
    const move = this.style.move, travel = move === "punch" ? Math.max(0.35, this.reach - 0.3) : move === "kick" ? Math.max(0.8, this.reach) : (move === "slam" ? 0.16 : this.tool.sweetSpot) + 0.28;
    return (this.speed / travel) * this.speedAt(this.angle) * this.slow;
  }
  private settle(): void { this.from = clonePose(this.pose); this.phase = "recover"; this.time = 0; this.onSettle?.(); if (this.queued) { this.queued = false; this.press(); this.held = this.stillHeld; } }
  current(): Pose { return this.pose; }

  private compute(): void {
    const out = this.pose;
    if (this.phase === "idle") { out.hands.copy(IDLE.hands); out.dir.copy(IDLE.dir); return; }
    if (this.phase === "recover") {
      const k = smooth(this.blend), arc = this.style.move === "arc" ? Math.sin(k * Math.PI) * 0.5 : 0;
      out.hands.lerpVectors(this.from.hands, IDLE.hands, k);
      out.dir.lerpVectors(this.from.dir, IDLE.dir, k).add(V1.set(0, arc * 0.5, -arc)).normalize(); return; // round the front, not through your head
    }
    this.arc(this.angle, out);
    if (this.phase === "windup" && this.blend < 1) { const k = smooth(this.blend); out.hands.lerpVectors(this.from.hands, out.hands, k); out.dir.lerpVectors(this.from.dir, out.dir, k).normalize(); }
  }

  /** Pose at any angle, ignoring blends. Also used to predict the hit before it happens. */
  arc(angle: number, out: Pose): Pose {
    const { move, side } = this.style;
    if (move === "punch" || move === "kick") {
      const s = side === "left" ? -1 : 1, t = 1 + angle, hook = this.style.name === "Hook" ? 1 : 0;
      if (move === "kick") V1.set(0.16, -1.15, 0.05); else V1.set(s * (0.2 + 0.16 * hook), -0.24, -0.3);
      OUT.set(0, 0, -this.reach + (move === "kick" ? 0.1 : 0.05));
      out.hands.lerpVectors(V1, OUT, t); out.hands.x += s * hook * 0.26 * Math.sin(Math.min(1, Math.max(0, t)) * Math.PI);
      out.dir.copy(OUT).sub(V1).normalize(); return out;
    }
    const roll = (this.style.turn ?? 0) * TAU, len = move === "slam" ? 0.16 : this.tool.sweetSpot;
    const hz = Math.min(move === "slam" ? 1.35 : 1.12, Math.max(0.2, this.reach - len * 0.94)), over = Math.max(0, Math.sin(roll)), flip = Math.cos(roll) < -0.3 ? 1 : 0;
    out.hands.set(0.07 - 0.12 * flip, -0.27, -hz);
    out.dir.set(0, 0, -this.reach).sub(out.hands).normalize();
    // Turning the swing's axis about the line of sight turns a side swing into an overhead or an uppercut.
    const axis = V2.set(-0.14, 1, 0.1).applyAxisAngle(FORWARD, -roll).normalize();
    axis.addScaledVector(out.dir, -axis.dot(out.dir)).normalize();
    out.dir.applyAxisAngle(axis, angle);
    if (angle < -0.6 && over < 0.7) { out.dir.y += 0.85 * smooth((-angle - 0.6) / 1.5) * (Math.sin(roll) < -0.3 ? -0.5 : 1); out.dir.normalize(); }
    const back = smooth(-angle / 2.1), thru = smooth(angle / 2.05), tx = -Math.cos(roll), ty = -Math.sin(roll);
    out.hands.x += -tx * 0.24 * back + tx * 0.36 * thru;
    out.hands.y += -ty * 0.34 * back + 0.1 * back * (1 - over) + ty * 0.2 * thru;
    out.hands.z += (hz - 0.36) * Math.max(back, thru * (1 - over * 0.6));
    return out;
  }
}
const V1 = new THREE.Vector3(), V2 = new THREE.Vector3();
