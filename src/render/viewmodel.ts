import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { TOOLS, type Visual } from "../data/tools";
import { loadModel } from "../game/things";
import type { Pose, Swing } from "../player/swing";
import { Arms } from "./gloves";

const TRAIL = 22;

/** A soft streak behind fast tools. Its strength and length come from the real speed of the swing. */
class Streak {
  readonly mesh: THREE.Mesh;
  private readonly pos = new Float32Array(TRAIL * 2 * 3); private readonly fade = new Float32Array(TRAIL * 2);
  private readonly line: { a: THREE.Vector3; b: THREE.Vector3; t: number; k: number }[] = [];
  private readonly mat: THREE.ShaderMaterial;
  constructor() {
    const g = new THREE.BufferGeometry(), idx: number[] = [], side = new Float32Array(TRAIL * 2);
    for (let i = 0; i < TRAIL - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    for (let i = 0; i < TRAIL; i++) side[i * 2 + 1] = 1;
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3)); g.setAttribute("fade", new THREE.BufferAttribute(this.fade, 1)); g.setAttribute("side", new THREE.BufferAttribute(side, 1)); g.setIndex(idx);
    for (const k of ["position", "fade"]) (g.getAttribute(k) as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { tone: { value: new THREE.Color() }, hot: { value: 0 } },
      vertexShader: "attribute float fade, side; varying float vF, vS; void main(){ vF = fade; vS = side; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: "uniform vec3 tone; uniform float hot; varying float vF, vS; void main(){ float edge = smoothstep(0., mix(.35, .06, hot), vS) * smoothstep(1., mix(.82, .97, hot), vS); gl_FragColor = vec4(mix(mix(tone, vec3(1.), .25 + .35 * vS), tone * 1.5 + vF * vF * 1.5, hot), vF * edge); }" });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3;
  }
  tone(c: string, hot = false): void { (this.mat.uniforms.tone.value as THREE.Color).set(c); this.mat.uniforms.hot.value = hot ? 1 : 0; this.mat.blending = hot ? THREE.AdditiveBlending : THREE.NormalBlending; }
  push(a: THREE.Vector3, b: THREE.Vector3, strength: number): void { this.line.unshift({ a: a.clone(), b: b.clone(), t: 0, k: strength }); if (this.line.length > TRAIL) this.line.pop(); }
  update(dt: number): void {
    for (const l of this.line) l.t += dt; while (this.line.length && this.line[this.line.length - 1].t > 0.12) this.line.pop();
    this.mesh.visible = this.line.length > 1; if (!this.mesh.visible) return;
    for (let i = 0; i < TRAIL; i++) { const l = this.line[Math.min(i, this.line.length - 1)], o = i * 6; l.a.toArray(this.pos, o); l.b.toArray(this.pos, o + 3); const f = i >= this.line.length ? 0 : l.k * (1 - l.t / 0.12) ** 1.6; this.fade[i * 2] = this.fade[i * 2 + 1] = f; }
    for (const k of ["position", "fade"]) this.mesh.geometry.getAttribute(k).needsUpdate = true;
  }
}

/** Everything you see of yourself. `rig` normally sits on the camera; a replay can put it anywhere. */
export class ViewModel {
  readonly rig = new THREE.Group();
  readonly streak = new Streak();
  private readonly arms = new Arms();
  private readonly mount = new THREE.Group();
  private readonly visuals = new Map<string, THREE.Object3D>();
  private shown = "";

  /** The blade: a white-hot core inside a coloured glow that does not depend on the bloom effect, so it works on Low. */
  private readonly blade = new THREE.Group();
  /** Always present, because adding a light later would mean rebuilding every shader. */
  private readonly glow = new THREE.PointLight("#58a6ff", 0, 4.5, 1.6);
  private lit = 0; private heat = 0;
  readonly bladeUniforms = { tone: { value: new THREE.Color("#3f9dff") }, power: { value: 1 } };

  constructor() {
    const shell = (r: number, core: boolean) => {
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, 0.93, 6, 20).translate(0, 0.465, 0), new THREE.ShaderMaterial({
        uniforms: this.bladeUniforms, transparent: !core, depthWrite: core, blending: core ? THREE.NormalBlending : THREE.AdditiveBlending,
        vertexShader: "varying vec3 vN, vV; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }",
        fragmentShader: core ? "uniform vec3 tone; uniform float power; varying vec3 vN, vV; void main(){ float f = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(mix(tone * 3.4, vec3(5.2), smoothstep(.12, .6, f)) * power, 1.); }"
          : "uniform vec3 tone; uniform float power; varying vec3 vN, vV; void main(){ float f = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(tone * power * 1.15, pow(f, 2.6) * .5); }",
      })); m.renderOrder = core ? 0 : 4; return m;
    };
    this.blade.add(shell(0.0085, true), shell(0.021, false), shell(0.046, false)); this.blade.position.y = 0.15; this.glow.position.set(0, 0.6, 0); this.mount.add(this.glow); this.rig.add(this.mount, this.arms.group);
  }
  /** Lights the blade when it is drawn, and makes it flare as it burns through something. */
  spark(): void { this.heat = 1; }
  private bladeTick(dt: number, armed: boolean): number {
    const t = TOOLS[this.shown], on = armed && t?.kind === "swing" && !!t.blade; this.lit = on ? Math.min(1, this.lit + dt / 0.22) : 0; this.heat *= Math.exp(-7 * dt);
    const flicker = 1 + 0.05 * Math.sin(performance.now() * 0.071) + 0.04 * Math.sin(performance.now() * 0.113); this.blade.scale.set(1, Math.max(0.001, this.lit), 1); this.bladeUniforms.power.value = flicker * (1 + this.heat * 0.9);
    this.glow.intensity = this.lit * (5.5 + this.heat * 9) * flicker; this.glow.color.set("#58a6ff").lerp(WARM, this.heat * 0.6); return this.lit;
  }

  async load(item: (id: string) => THREE.Group): Promise<void> {
    await Promise.all(Object.entries(TOOLS).map(async ([id, t]) => { if (t.kind === "swing") { const v = await this.build(t.model, item); v.visible = false; this.visuals.set(id, v); this.mount.add(v); } }));
  }
  private async build(v: Visual, item: (id: string) => THREE.Group): Promise<THREE.Object3D> {
    const g = new THREE.Group();
    if ("none" in v) return g;
    if ("bat" in v) { const b = (await new GLTFLoader().loadAsync("./assets/models/baseball_bat/baseball_bat.gltf")).scene; b.position.y = 0.2; b.traverse((o) => { if (o instanceof THREE.Mesh) (o.material as THREE.MeshStandardMaterial).metalness = 0; }); g.add(b); }
    else if ("golf" in v) {
      const steel = new THREE.MeshStandardMaterial({ color: "#cfd4d6", roughness: 0.18, metalness: 0.9 }), rubber = new THREE.MeshStandardMaterial({ color: "#17181a", roughness: 0.9 });
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0062, 0.72, 12).translate(0, 0.58, 0), steel), hold = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0135, 0.29, 16).translate(0, 0.095, 0), rubber);
      const s = new THREE.Shape(); s.moveTo(-0.012, 0); s.quadraticCurveTo(0.03, -0.012, 0.082, -0.004); s.quadraticCurveTo(0.094, 0.03, 0.08, 0.052); s.quadraticCurveTo(0.03, 0.03, -0.008, 0.022); s.closePath();
      const head = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 2 }), steel); head.position.set(0, 0.93, -0.006); head.rotation.set(0.35, Math.PI / 2, 0); g.add(shaft, hold, head);
    } else if ("saber" in v) {
      const steel = new THREE.MeshStandardMaterial({ color: "#b9bfc2", roughness: 0.24, metalness: 0.9 }), dark = new THREE.MeshStandardMaterial({ color: "#1b1c1f", roughness: 0.75 }), brass = new THREE.MeshStandardMaterial({ color: "#a9823f", roughness: 0.3, metalness: 0.9 });
      const ring = (r: number, h: number, y: number, m: THREE.Material, top = r) => { const x = new THREE.Mesh(new THREE.CylinderGeometry(top, r, h, 28).translate(0, y, 0), m); g.add(x); return x; };
      ring(0.0165, 0.2, 0.045, steel); ring(0.0185, 0.016, -0.06, dark); ring(0.0195, 0.022, 0.138, steel, 0.0175); ring(0.0175, 0.012, 0.118, brass); for (let i = 0; i < 6; i++) ring(0.0183, 0.0075, -0.035 + i * 0.0225, dark);
      const button = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.02, 0.008).translate(0, 0.1, 0.018), new THREE.MeshStandardMaterial({ color: "#c4261c", roughness: 0.4 })); g.add(button);
      g.add(this.blade);
    } else {
      let inner: THREE.Object3D;
      if (v.item) inner = item(v.item);
      else {
        const m = await loadModel(v.model!), geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(m.position, 3)); geo.setAttribute("normal", new THREE.BufferAttribute(m.normal, 3)); geo.setAttribute("uv", new THREE.BufferAttribute(m.uv, 2)); geo.setIndex(new THREE.BufferAttribute(m.index, 1));
        const map = await new THREE.TextureLoader().loadAsync(`./assets/baked/${v.model}.jpg`); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; inner = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, roughness: v.rough ?? 0.5, metalness: v.metal ?? 0 }));
      }
      inner.rotation.set(...v.turn); inner.position.set(...v.at); g.add(inner);
    }
    g.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = o.receiveShadow = !(o.material instanceof THREE.ShaderMaterial); o.frustumCulled = false; } });
    return g;
  }

  portrait(id: string): THREE.Object3D { const g = new THREE.Group(), v = id === "hands" ? this.arms.glove() : this.visuals.get(id)!.clone(); v.visible = true; if (id !== "hands") g.rotation.z = -0.7; g.add(v); return g; }
  /** Everything visible at once, so the graphics card can meet it all before play starts. */
  revealAll(): void { for (const v of this.visuals.values()) v.visible = true; this.mount.visible = this.arms.boot.visible = this.streak.mesh.visible = true; }
  show(id: string): void { this.shown = id; for (const [k, v] of this.visuals) v.visible = k === id; const t = TOOLS[id]; if (t?.kind === "swing") this.streak.tone(t.blur, !!t.blade); }

  /** `carry`: hands around a held object, at this distance and width. */
  update(swing: Swing, time: number, lower: number, carry: { at: THREE.Vector3; size: number } | null, armed: boolean, dt = 0.016): number {
    const lit = this.bladeTick(dt, armed && !carry); this.pose(swing, time, lower, carry, armed); return lit;
  }
  private pose(swing: Swing, time: number, lower: number, carry: { at: THREE.Vector3; size: number } | null, armed: boolean): void {
    const pose: Pose = swing.current(), t = TOOLS[this.shown], sway = Math.sin(time * 1.7) * 0.004 - lower * 0.6;
    this.mount.visible = true; for (const [k, v] of this.visuals) v.visible = k === this.shown && armed && !carry; this.arms.boot.visible = false;
    if (carry) {
      const w = Math.min(0.3, Math.max(0.05, carry.size * 0.8));
      for (const [side, s] of [["right", 1], ["left", -1]] as const) { if (side === "left" && carry.size < 0.1) { this.arms.hide("left"); continue; } H.set(carry.at.x + s * w, carry.at.y - 0.03 + sway, carry.at.z + 0.05); this.arms.fist(side, H, D.set(-s * 0.5, 0.25, -0.8), 0.8); }
      return;
    }
    if (!armed || t?.kind !== "swing") { this.arms.hide(); return; }
    const move = swing.phase === "idle" ? "arc" : swing.style.move, fists = this.shown === "hands";
    H.copy(pose.hands); H.y += sway;
    if (move === "kick") { this.arms.boot.visible = true; this.arms.boot.position.copy(H); this.arms.boot.quaternion.setFromUnitVectors(UP, D.copy(pose.dir)); }
    if (fists) {
      const guard = (s: number) => G.set(s * 0.17, -0.27 + sway - (move === "kick" ? 0.06 : 0), -0.4), rest = D2.set(0, 0.22, -1);
      if (move === "slam") { for (const [side, s] of [["right", 1], ["left", -1]] as const) this.arms.fist(side, G.copy(H).addScaledVector(pose.dir, 0.1).add(D2.set(s * 0.05, 0, 0)), pose.dir, 0.9); return; }
      const lead = swing.style.side;
      for (const [side, s] of [["right", 1], ["left", -1]] as const) {
        const live = move === "punch" && side === lead && swing.phase !== "idle";
        if (live && swing.phase === "recover") this.arms.fist(side, guard(s).lerp(H, Math.max(0, 1 - this.ease)), rest, 0.35);
        else if (live) this.arms.fist(side, H, pose.dir, swing.style.name === "Hook" ? 0.7 : 0.1); else this.arms.fist(side, guard(s), rest, 0.35);
      }
      this.ease = swing.phase === "recover" ? Math.min(1, this.ease + 0.12) : 0;
      return;
    }
    if (move === "kick") { H.set(0.25, -0.42 + sway, -0.5); D.set(-0.3, 0.8, -0.52).normalize(); } else D.copy(pose.dir);
    this.mount.position.copy(H); this.mount.quaternion.setFromUnitVectors(UP, D);
    const gap = t.grip; this.arms.grip("right", G.copy(H).addScaledVector(D, gap), D2.copy(D));
    if (gap < 0.05) this.arms.fist("left", G.set(-0.2, -0.36 + sway, -0.4), D2.set(0.1, 0.25, -1), 0.4); else this.arms.grip("left", G.copy(H), D2.copy(D));
  }
  private ease = 0;
}
const WARM = new THREE.Color("#ff9a3c");
const H = new THREE.Vector3(), D = new THREE.Vector3(), D2 = new THREE.Vector3(), G = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
