import * as THREE from "three";
import { NOW } from "./surface";
import { makeRng, noise3, range } from "../core/rng";

export type DecalKind = "stone" | "wood" | "wet" | "pulp" | "scuff" | "burn";
const MAX = 380, S = 256, VARIANTS = 3;
const KINDS: DecalKind[] = ["stone", "wood", "wet", "pulp", "scuff", "burn"];
interface Decal { kind: DecalKind; anchor: { matrixAt(out: THREE.Matrix4): boolean } | null; local: THREE.Matrix4 }

/** Paints height and opacity for a mark, then lights it like real relief. */
function paint(kind: DecalKind, seed: number): { color: Uint8Array; normal: Uint8Array } {
  const rng = makeRng(seed), h = new Float32Array(S * S), a = new Float32Array(S * S), color = new Uint8Array(S * S * 4), normal = new Uint8Array(S * S * 4);
  const spokes = Array.from({ length: Math.round(range(rng, 5, 9)) }, () => ({ a: rng() * 6.283, l: range(rng, 0.45, 0.98), w: range(rng, 0.006, 0.014), s: Math.floor(rng() * 1000) }));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x / S) * 2 - 1, v = (y / S) * 2 - 1, r = Math.hypot(u, v), t = Math.atan2(v, u), i = y * S + x;
    const edge = noise3(Math.cos(t) * 2.2 + 5, Math.sin(t) * 2.2, seed, 1) * 0.1 + noise3(Math.cos(t) * 7, Math.sin(t) * 7, seed, 2) * 0.05, fine = noise3(u * 24, v * 24, seed, 3) * 0.5 + noise3(u * 60, v * 60, seed, 4) * 0.3;
    let c = [0, 0, 0];
    if (kind === "stone") {
      const R = 0.42 + edge * 1.6, pit = Math.max(0, 1 - r / R);
      h[i] = -Math.sqrt(pit) * 0.9 + fine * 0.22 * Math.min(1, pit * 5); a[i] = Math.min(1, pit * 14) * 0.96;
      c = [196, 188, 176].map((k) => k * (0.66 + 0.3 * r + fine * 0.18));
      for (const s of spokes) { const wob = noise3(r * 6, s.s, seed, 6) * 0.22, d = Math.abs(Math.sin(t - s.a - wob)) * r; if (Math.cos(t - s.a) > 0 && r < s.l && r > R * 0.7 && d < s.w * (1.2 - r)) { h[i] -= 0.5; a[i] = Math.max(a[i], 0.9 * (1 - (r / s.l) ** 3)); c = [38, 34, 30]; } }
      const dust = Math.max(0, 1 - r / (0.8 + edge)) * 0.36; if (dust > a[i]) { a[i] = dust; c = [205, 199, 188]; }
    } else if (kind === "wood") {
      const e = Math.hypot(u * 0.72, v * 1.5), R = 0.66 + edge * 1.8, pit = Math.max(0, 1 - e / R), fib = noise3(u * 5, v * 46, seed, 5);
      h[i] = -Math.sqrt(pit) * 0.7 + fib * 0.4 * Math.min(1, pit * 4); a[i] = Math.min(1, pit * 7) * (0.86 + fib * 0.14);
      c = [176, 122, 70].map((k) => k * (0.5 + 0.45 * (fib * 0.5 + 0.5)) * (pit < 0.3 ? 1.35 : 1 - 0.62 * pit));
      const tear = Math.abs(v + noise3(u * 4, 1, seed, 7) * 0.08); if (Math.abs(u) < 0.86 && tear < 0.022 * (1 - Math.abs(u)) + 0.004) { h[i] -= 0.5; a[i] = Math.max(a[i], 0.85); c = [54, 34, 20]; }
    } else if (kind === "burn") { // a molten groove along x, joined end to end
      const w = 0.3 + noise3(u * 3, 1, seed, 9) * 0.05, pit = Math.max(0, 1 - Math.abs(v) / w), ends = Math.min(1, (1 - Math.abs(u)) * 24), soot = Math.max(0, 1 - Math.abs(v) / (0.92 + edge));
      h[i] = -Math.sqrt(pit) * 0.8 + fine * 0.15 * pit; a[i] = Math.max(Math.min(1, pit * 5) * 0.97, soot * 0.55) * ends; c = pit > 0 ? [24 + fine * 12, 19 + fine * 9, 17 + fine * 8] : [22, 19, 17];
    } else {
      const blob = 0.62 + edge * 3.2, k = Math.max(0, Math.min(1, (blob - r) * 9)); a[i] = k * (kind === "wet" ? 0.42 : kind === "pulp" ? 0.8 : 0.35);
      h[i] = kind === "scuff" ? 0 : k * 0.12 + fine * (kind === "pulp" ? 0.2 : 0.01); c = kind === "wet" ? [34, 36, 38] : kind === "pulp" ? [168 + fine * 60, 30, 36] : [30, 28, 26];
      if (kind === "scuff") a[i] *= Math.max(0, noise3(u * 3, v * 22, seed, 8));
    }
    for (let k = 0; k < 3; k++) color[i * 4 + k] = Math.max(0, Math.min(255, c[k])); color[i * 4 + 3] = a[i] * 255;
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const at = (i: number, j: number) => h[Math.min(S - 1, Math.max(0, j)) * S + Math.min(S - 1, Math.max(0, i))], n = new THREE.Vector3((at(x - 1, y) - at(x + 1, y)) * 7, (at(x, y - 1) - at(x, y + 1)) * 7, 1).normalize(), o = (y * S + x) * 4;
    normal.set([n.x * 127 + 128, n.y * 127 + 128, n.z * 127 + 128, 255], o);
  }
  return { color, normal };
}

/** Craters, gouges and puddles that stay where they were made, even on furniture that gets moved. */
export class Decals {
  readonly mesh: THREE.InstancedMesh;
  private readonly list: (Decal | null)[] = Array.from({ length: MAX }, () => null);
  private readonly pick = new Float32Array(MAX);
  private readonly attr: THREE.InstancedBufferAttribute;
  private readonly born = new Float32Array(MAX).fill(-1e4);
  private readonly bornAttr: THREE.InstancedBufferAttribute;
  private next = 0;

  constructor() {
    const n = KINDS.length * VARIANTS, color = new Uint8Array(S * S * 4 * n), normal = new Uint8Array(S * S * 4 * n);
    KINDS.forEach((k, i) => { for (let v = 0; v < VARIANTS; v++) { const p = paint(k, 11 + i * 17 + v * 5), o = (i * VARIANTS + v) * S * S * 4; color.set(p.color, o); normal.set(p.normal, o); } });
    const tex = (d: Uint8Array<ArrayBuffer>, srgb: boolean) => { const t = new THREE.DataArrayTexture(d, S, S, n); Object.assign(t, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 4 }); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
    const g = new THREE.PlaneGeometry(1, 1); this.attr = new THREE.InstancedBufferAttribute(this.pick, 1); g.setAttribute("pick", this.attr); this.bornAttr = new THREE.InstancedBufferAttribute(this.born, 1); g.setAttribute("born", this.bornAttr);
    const m = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), maps = { dColor: { value: tex(color, true) }, dNormal: { value: tex(normal, false) } };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, maps, { now: NOW });
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float pick, born; flat varying float vPick, vBorn; varying vec2 vD; varying vec3 vT, vB;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvPick = pick; vBorn = born; vD = uv;").replace("#include <defaultnormal_vertex>", "#include <defaultnormal_vertex>\nmat3 dm = mat3(instanceMatrix); vT = normalize(normalMatrix * dm[0]); vB = normalize(normalMatrix * dm[1]);");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray dColor, dNormal; uniform float now; flat varying float vPick, vBorn; varying vec2 vD; varying vec3 vT, vB;")
        .replace("#include <map_fragment>", "diffuseColor *= texture(dColor, vec3(vD, vPick)); if (diffuseColor.a < .01) discard;")
        .replace("#include <roughnessmap_fragment>", `float roughnessFactor = vPick > ${2 * VARIANTS - 0.5} && vPick < ${3 * VARIANTS - 0.5} ? .06 : vPick > ${3 * VARIANTS - 0.5} && vPick < ${4 * VARIANTS - 0.5} ? .3 : roughness;`)
        .replace("#include <normal_fragment_maps>", "vec3 dn = texture(dNormal, vec3(vD, vPick)).xyz * 2. - 1.; normal = normalize(dn.x * normalize(vT) + dn.y * normalize(vB) + dn.z * normal);")
        .replace("#include <lights_fragment_begin>", "float age = max(0., now - vBorn), core = exp(-pow((vD.y - .5) * 7.5, 2.)) * smoothstep(0., .03, vD.x) * smoothstep(1., .97, vD.x); if (vBorn > -1.) totalEmissiveRadiance += core * (vec3(6., 1.6, .22) * exp(-age * .55) + vec3(6., 5., 3.4) * exp(-age * 4.) + vec3(.6, .04, 0.) * exp(-age * .18));\n#include <lights_fragment_begin>");
    };
    this.mesh = new THREE.InstancedMesh(g, m, MAX); this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.attr.setUsage(THREE.DynamicDrawUsage); this.bornAttr.setUsage(THREE.DynamicDrawUsage); this.clear();
  }

  clear(): void { this.list.fill(null); M.makeScale(0, 0, 0); for (let i = 0; i < MAX; i++) this.mesh.setMatrixAt(i, M); this.mesh.instanceMatrix.needsUpdate = true; }

  /** `along` turns wood marks to follow the grain. */
  add(kind: DecalKind, at: THREE.Vector3, normal: THREE.Vector3, size: number, anchor: Decal["anchor"] = null, along?: THREE.Vector3, width = size, born = -1e4): void {
    const i = this.next; this.next = (i + 1) % MAX;
    const x = along ? along.clone() : new THREE.Vector3().randomDirection(); x.addScaledVector(normal, -x.dot(normal));
    if (x.lengthSq() < 1e-4) x.set(normal.y, normal.z, normal.x).addScaledVector(normal, -(normal.y * normal.x + normal.z * normal.y + normal.x * normal.z));
    x.normalize(); const y = new THREE.Vector3().crossVectors(normal, x);
    const world = new THREE.Matrix4().makeBasis(x.multiplyScalar(size), y.multiplyScalar(width), normal.clone()).setPosition(at.clone().addScaledVector(normal, 0.0012 + 0.00002 * (i % 40)));
    let local = world;
    if (anchor) { if (!anchor.matrixAt(M)) return; local = M.clone().invert().multiply(world); }
    this.list[i] = { kind, anchor, local }; this.pick[i] = KINDS.indexOf(kind) * VARIANTS + Math.floor(Math.random() * VARIANTS); this.attr.needsUpdate = true; this.born[i] = born; this.bornAttr.needsUpdate = true;
    this.mesh.setMatrixAt(i, world); this.mesh.instanceMatrix.needsUpdate = true;
  }

  update(): void {
    let changed = false;
    this.list.forEach((d, i) => { if (!d?.anchor) return; changed = true; if (d.anchor.matrixAt(M)) this.mesh.setMatrixAt(i, M.multiply(d.local)); else { this.mesh.setMatrixAt(i, M.makeScale(0, 0, 0)); this.list[i] = null; } });
    if (changed) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
const M = new THREE.Matrix4();
