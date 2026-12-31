import * as THREE from "three";
import { ROOM } from "./room";

const TONE = new THREE.Color("#d9cbb4");
const CHIPS = 2200, DUST = 300;
export interface Surface { x: number; z: number; w: number; d: number; y: number }
const rnd = (a: number, b: number) => a + (b - a) * Math.random();

/** Crumbs too small for the physics engine. They bounce, settle and stay; the oldest are quietly reused. */
export class Chips {
  readonly mesh: THREE.InstancedMesh;
  private readonly p = new Float32Array(CHIPS * 3);
  private readonly v = new Float32Array(CHIPS * 3);
  private readonly spin = new Float32Array(CHIPS * 3);
  private readonly rot = new Float32Array(CHIPS * 3);
  private readonly size = new Float32Array(CHIPS);
  private readonly live = new Uint8Array(CHIPS);
  private readonly long = new Uint8Array(CHIPS);
  private readonly drag = new Float32Array(CHIPS);
  private surfaces: Surface[] = [];
  private next = 0;
  onSpawn: ((again: () => void) => void) | null = null;
  gravity = 9.81;
  private saved: Float32Array[] | null = null;
  /** Reports a few landings so the sound can follow. */
  onLand: ((x: number, y: number, z: number, speed: number) => void) | null = null;

  constructor() {
    const g = new THREE.TetrahedronGeometry(1, 0); g.scale(1, 0.42, 0.8);
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 0.75, flatShading: true }), CHIPS);
    this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    for (let i = 0; i < CHIPS; i++) this.mesh.setColorAt(i, TONE); // made now, because adding it later means a new shader mid-hit
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    this.clear();
  }

  /** Sets the current crumbs aside while a replay borrows the system. */
  stash(): void { this.saved = [this.p, this.v, this.rot, this.size, Float32Array.from(this.live), Float32Array.from(this.long), this.mesh.instanceMatrix.array as Float32Array, (this.mesh.instanceColor?.array ?? new Float32Array()) as Float32Array].map((a) => a.slice()); }
  unstash(): void {
    if (!this.saved) return; const [p, v, rot, size, live, long, m, c] = this.saved; this.saved = null;
    this.p.set(p); this.v.set(v); this.rot.set(rot); this.size.set(size); this.live.set(live); this.long.set(long); (this.mesh.instanceMatrix.array as Float32Array).set(m); this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor && c.length) { (this.mesh.instanceColor.array as Float32Array).set(c); this.mesh.instanceColor.needsUpdate = true; }
  }

  clear(): void {
    this.live.fill(0); this.size.fill(0);
    M.makeScale(0, 0, 0);
    for (let i = 0; i < CHIPS; i++) this.mesh.setMatrixAt(i, M);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  spawn(at: THREE.Vector3, vel: THREE.Vector3, size: number, color: THREE.Color, long = false, drag = 1.1): void {
    if (this.onSpawn) { const a = at.clone(), v = vel.clone(), c = color.clone(); this.onSpawn(() => this.spawn(a, v, size, c, long, drag)); }
    const i = this.next, k = i * 3; this.long[i] = long ? 1 : 0; this.drag[i] = drag; this.next = (i + 1) % CHIPS;
    this.p.set([at.x, at.y, at.z], k); this.v.set([vel.x, vel.y, vel.z], k);
    this.spin.set([rnd(-30, 30), rnd(-30, 30), rnd(-30, 30)], k); this.rot.set([rnd(0, 6), rnd(0, 6), rnd(0, 6)], k);
    this.size[i] = size; this.live[i] = 1;
    this.mesh.setColorAt(i, color);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  /** Tells crumbs what they can land on. Any that lose their support fall again. */
  setSurfaces(list: Surface[]): void {
    this.surfaces = list;
    for (let i = 0; i < CHIPS; i++) { const y = this.p[i * 3 + 1]; if (this.live[i] || !this.size[i] || y < 0.03) continue; if (!list.some((f) => Math.abs(y - f.y) < 0.02 && Math.abs(this.p[i * 3] - f.x) < f.w && Math.abs(this.p[i * 3 + 2] - f.z) < f.d)) this.live[i] = 1; }
  }

  update(dt: number): void {
    if (dt <= 0) return;
    let changed = false;
    for (let i = 0; i < CHIPS; i++) {
      if (!this.live[i]) continue;
      changed = true;
      const k = i * 3, p = this.p, v = this.v, s = this.size[i];
      const was = p[k + 1];
      v[k + 1] -= this.gravity * dt; if (p[k + 1] > ROOM.h - s) { p[k + 1] = ROOM.h - s; v[k + 1] *= -0.3; }
      const drag = Math.exp(-this.drag[i] * dt); v[k] *= drag; v[k + 1] *= drag; v[k + 2] *= drag;
      for (let a = 0; a < 3; a++) { p[k + a] += v[k + a] * dt; this.rot[k + a] += this.spin[k + a] * dt; }
      if (Math.abs(p[k]) > ROOM.w / 2 - s) { p[k] = Math.sign(p[k]) * (ROOM.w / 2 - s); v[k] *= -0.3; }
      if (Math.abs(p[k + 2]) > ROOM.d / 2 - s) { p[k + 2] = Math.sign(p[k + 2]) * (ROOM.d / 2 - s); v[k + 2] *= -0.3; }
      let floor = 0; for (const f of this.surfaces) if (f.y > floor && was >= f.y - 0.004 && Math.abs(p[k] - f.x) < f.w && Math.abs(p[k + 2] - f.z) < f.d) floor = f.y;
      const ground = floor + s * 0.25;
      if (p[k + 1] < ground) {
        const fall = -v[k + 1];
        p[k + 1] = ground; v[k + 1] = fall * rnd(0.15, 0.36);
        const grip = rnd(0.35, 0.75); v[k] = v[k] * grip + rnd(-0.1, 0.1) * fall; v[k + 2] = v[k + 2] * grip + rnd(-0.1, 0.1) * fall;
        for (let a = 0; a < 3; a++) this.spin[k + a] *= 0.55;
        if (fall > 1.1) this.onLand?.(p[k], p[k + 1], p[k + 2], fall);
        if (fall < 0.35) { this.live[i] = 0; this.rot[k] = Math.round(this.rot[k] / Math.PI) * Math.PI; this.rot[k + 2] = rnd(-0.12, 0.12); }
      }
      M.makeRotationFromEuler(E.set(this.rot[k], this.rot[k + 1], this.rot[k + 2])).scale(this.long[i] ? S.set(s * 3.2, s * 0.5, s * 0.45) : S.setScalar(s)).setPosition(p[k], p[k + 1], p[k + 2]);
      this.mesh.setMatrixAt(i, M);
    }
    if (changed) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
const M = new THREE.Matrix4(), E = new THREE.Euler(), S = new THREE.Vector3();

/** Soft plaster-coloured puffs that hang in the lamp light. */
export class Dust {
  readonly points: THREE.Points;
  onSpawn: ((again: () => void) => void) | null = null;
  private readonly pos = new Float32Array(DUST * 3);
  private readonly vel = new Float32Array(DUST * 3);
  /** age, lifetime, size, opacity */
  private readonly info = new Float32Array(DUST * 4);
  private readonly color = new Float32Array(DUST * 3);
  private readonly geo = new THREE.BufferGeometry();
  private next = 0;
  private readonly uniforms = { scale: { value: 1 } };

  constructor() {
    this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute("info", new THREE.BufferAttribute(this.info, 4));
    this.geo.setAttribute("tone", new THREE.BufferAttribute(this.color, 3));
    this.points = new THREE.Points(this.geo, new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false,
      vertexShader: `attribute vec4 info; attribute vec3 tone; varying vec3 warm; uniform float scale; varying float vA; varying float vSeed;
        void main(){ warm = tone; float t = info.x / max(info.y, .001); vec4 mv = modelViewMatrix * vec4(position, 1.);
          vA = t >= 1. ? 0. : info.w * smoothstep(0., .06, t) * pow(1. - t, 1.7) * smoothstep(.25, .8, -mv.z);
          vSeed = info.z * 731.; gl_Position = projectionMatrix * mv;
          gl_PointSize = t >= 1. ? 0. : min(500., scale * info.z * (.35 + 1.5 * sqrt(t)) / -mv.z); }`,
      fragmentShader: `varying vec3 warm; varying float vA; varying float vSeed;
        float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1)) + vSeed) * 43758.5); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){ vec2 q = gl_PointCoord - .5; float d = length(q) * 2.; float c = n(gl_PointCoord * 4.) * .6 + n(gl_PointCoord * 9.) * .4;
          float a = vA * smoothstep(1., .1, d + (c - .5) * .8); if (a < .003) discard; gl_FragColor = vec4(warm * .62, a); }`,
    }));
    this.points.frustumCulled = false; for (const a of Object.values(this.geo.attributes)) (a as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
  }

  clear(): void { for (let i = 0; i < DUST; i++) this.info[i * 4 + 1] = 0; }
  resize(height: number, fov: number): void { this.uniforms.scale.value = height / (2 * Math.tan((fov * Math.PI) / 360)); }

  spawn(at: THREE.Vector3, vel: THREE.Vector3, size: number, alpha: number, life: number, tone: THREE.Color = TONE): void {
    if (this.onSpawn) { const a = at.clone(), v = vel.clone(), c = tone.clone(); this.onSpawn(() => this.spawn(a, v, size, alpha, life, c)); }
    const i = this.next; this.color.set([tone.r, tone.g, tone.b], i * 3); this.geo.getAttribute("tone").needsUpdate = true; this.next = (i + 1) % DUST;
    this.pos.set([at.x, at.y, at.z], i * 3); this.vel.set([vel.x, vel.y, vel.z], i * 3); this.info.set([0, life, size, alpha], i * 4);
  }

  update(dt: number): void {
    const drag = Math.exp(-3.4 * dt);
    for (let i = 0; i < DUST; i++) {
      if (this.info[i * 4] >= this.info[i * 4 + 1]) continue;
      this.info[i * 4] += dt;
      const k = i * 3;
      this.vel[k] *= drag; this.vel[k + 2] *= drag; this.vel[k + 1] = this.vel[k + 1] * drag - 0.05 * dt;
      for (let a = 0; a < 3; a++) this.pos[k + a] += this.vel[k + a] * dt;
    }
    this.geo.getAttribute("position").needsUpdate = this.geo.getAttribute("info").needsUpdate = true;
  }
}
