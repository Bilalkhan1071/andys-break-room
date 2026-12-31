import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { THEMES, type Skin, type ThemeDef } from "../data/themes";
import { drawBoard, paint, rug, view, type BoardStyle } from "./paints";

export const ROOM = { w: 8, d: 7, h: 3.4 };
const loader = new THREE.TextureLoader(), skins = new Map<string, Promise<THREE.MeshStandardMaterial>>();

/** Every wall and floor uses the same kind of material, so changing rooms never needs a new shader. */
function skin(s: Skin): Promise<THREE.MeshStandardMaterial> {
  const key = JSON.stringify(s); let m = skins.get(key); if (!m) skins.set(key, (m = make(s))); return m;
}
async function make(s: Skin): Promise<THREE.MeshStandardMaterial> {
  let set: THREE.Texture[];
  if (s.paint) { const p = paint(s.paint); set = [p.map, p.normal, p.arm].map((t) => t.clone()); }
  else { set = await Promise.all(["diffuse", "nor_gl", "arm"].map((f) => loader.loadAsync(`./assets/textures/${s.photo}/${f}.jpg`))); set[0].colorSpace = THREE.SRGBColorSpace; if (s.painted) set[0] = paint("plain").map.clone(); }
  for (const t of set) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.repeat.setScalar(1 / s.size); t.needsUpdate = true; }
  const [map, normalMap, arm] = set; return new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap: arm, aoMap: arm, color: s.tint ?? "#ffffff", metalness: s.metal ?? 0, roughness: 1 - (s.shine ?? 0) * 0.55, envMapIntensity: 1 });
}

/** Texture coordinates in metres, so every surface shares one real-world scale. */
function metres(g: THREE.BufferGeometry, w: number, h: number, ox = 0, oy = 0): THREE.BufferGeometry { const uv = g.getAttribute("uv"); for (let i = 0; i < uv.count; i++) uv.setXY(i, ox + uv.getX(i) * w, oy + uv.getY(i) * h); return g; }

/** Collects the fixed parts of a room and joins those sharing a material, so a detailed room is still a few draws. */
class Kit {
  private readonly parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  add(m: THREE.Material, g: THREE.BufferGeometry, x = 0, y = 0, z = 0, turn = 0): void { const f = g.index ? g.toNonIndexed() : g; if (turn) f.rotateY(turn); f.translate(x, y, z); for (const k of Object.keys(f.attributes)) if (!["position", "normal", "uv"].includes(k)) f.deleteAttribute(k); let l = this.parts.get(m); if (!l) this.parts.set(m, (l = [])); l.push(f); }
  box(m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, turn = 0): void { this.add(m, new THREE.BoxGeometry(w, h, d), x, y, z, turn); }
  turned(m: THREE.Material, p: [number, number][], x: number, y: number, z: number, n = 32): void { this.add(m, new THREE.LatheGeometry(p.map(([r, h]) => new THREE.Vector2(r, h)), n), x, y, z); }
  /** Flat panel facing into the room from one of the walls. */
  wall(m: THREE.Material, side: "back" | "front" | "left" | "right", along: number, y0: number, w: number, h: number, out: number): void {
    const g = metres(new THREE.PlaneGeometry(w, h), w, h, along - w / 2, y0), y = y0 + h / 2;
    if (side === "back") this.add(m, g, along, y, -ROOM.d / 2 + out); else if (side === "front") this.add(m, g, along, y, ROOM.d / 2 - out, Math.PI); else if (side === "left") this.add(m, g, -ROOM.w / 2 + out, y, along, Math.PI / 2); else this.add(m, g, ROOM.w / 2 - out, y, along, -Math.PI / 2);
  }
  build(glowing: ReadonlySet<THREE.Material>): THREE.Group { const o = new THREE.Group(); for (const [m, l] of this.parts) { const mesh = new THREE.Mesh(mergeGeometries(l), m); mesh.receiveShadow = !glowing.has(m); mesh.castShadow = false; o.add(mesh); } return o; }
}

const flat = new Map<string, THREE.MeshStandardMaterial>();
const solid = (color: string, roughness = 0.5, metalness = 0): THREE.MeshStandardMaterial => { const k = `${color}${roughness}${metalness}`; let m = flat.get(k); if (!m) flat.set(k, (m = new THREE.MeshStandardMaterial({ color, roughness, metalness }))); return m; };
const lit = (color: string, power: number): THREE.MeshStandardMaterial => { const k = `lit${color}${power}`; let m = flat.get(k); if (!m) flat.set(k, (m = new THREE.MeshStandardMaterial({ color: "#000", emissive: color, emissiveIntensity: power }))); return m; };

const SHADE: [number, number][] = [[0.03, 0.2], [0.05, 0.19], [0.06, 0.13], [0.11, 0.09], [0.21, 0.015], [0.225, 0], [0.22, 0.002], [0.2, 0.017], [0.1, 0.08], [0.05, 0.11]];
const ball = (r: number): [number, number][] => Array.from({ length: 15 }, (_, i) => { const a = -Math.PI / 2 + (Math.PI * i) / 14; return [Math.max(0.0001, r * Math.cos(a)), r * Math.sin(a)]; });

function fixture(k: Kit, t: ThemeDef, i: number): void {
  const [x, y, z] = t.lights[i].at, glow = t.lights[i].colour, cord = (m: THREE.Material, from: number) => k.add(m, new THREE.CylinderGeometry(0.005, 0.005, ROOM.h - from, 8), x, (ROOM.h + from) / 2, z);
  if (t.fixture === "warehouse") { const s = solid("#26372f", 0.42, 0.3); k.turned(s, SHADE, x, y - 0.02, z, 48); k.turned(s, SHADE.map(([r, h]): [number, number] => [r * 0.985, h - 0.002]).reverse(), x, y - 0.02, z, 48); k.turned(lit("#ffd9a3", 28), ball(0.038), x, y + 0.025, z, 20); cord(solid("#111111", 0.8), y + 0.17); }
  if (t.fixture === "globe" && i < 2) { const brass = solid("#c79a4a", 0.22, 0.95); k.turned(lit(glow, 5.5), ball(0.125), x, y - 0.02, z, 28); k.turned(brass, [[0.001, 0.17], [0.03, 0.165], [0.05, 0.11], [0.052, 0.095]], x, y - 0.02, z, 28); k.turned(brass, [[0.052, 0.1], [0.05, 0.11], [0.03, 0.165], [0.001, 0.17]], x, y - 0.02, z, 28); cord(brass, y + 0.14); k.turned(brass, [[0.06, -0.02], [0.055, 0], [0.001, 0]], x, ROOM.h - 0.005, z); }
  if (t.fixture === "globe" && i === 3) for (const [a, b] of [[-1, 0], [0, 0], [1, 0], [-1, -1.6], [1, -1.6]]) k.add(lit(glow, 7), new THREE.CylinderGeometry(0.055, 0.055, 0.006, 24), x + a * 1.7 - 1.8, ROOM.h - 0.004, z + b);
  if (t.fixture === "panel") { k.box(lit(glow, 3.4), 1.14, 0.012, 0.54, x, ROOM.h - 0.008, z); k.box(solid("#e9ebec", 0.5), 1.2, 0.014, 0.6, x, ROOM.h - 0.005, z); }
  if (t.fixture === "fabric" && i === 0) { const c = lit("#ffcf8f", 1.5), brass = solid("#a87a35", 0.3, 0.9); k.turned(c, [[0.3, 0], [0.27, 0.12], [0.2, 0.24], [0.13, 0.3]], x, y, z, 40); k.turned(c, [[0.13, 0.3], [0.2, 0.24], [0.27, 0.12], [0.3, 0]], x, y, z, 40); for (let q = 0; q < 30; q++) { const a = (q / 30) * 6.283; k.box(brass, 0.006, 0.06, 0.006, x + Math.cos(a) * 0.298, y - 0.03, z + Math.sin(a) * 0.298); } k.turned(lit("#ffd9a3", 14), ball(0.045), x, y + 0.1, z, 16); cord(brass, y + 0.28); }
  if (t.fixture === "tube" && (i === 0 || i === 3)) { for (const o of [-0.09, 0.09]) k.add(lit(glow, 9), new THREE.CylinderGeometry(0.016, 0.016, 1.5, 12).rotateZ(Math.PI / 2), x, y + 0.02, z + o); k.box(solid("#d7dade", 0.5), 1.6, 0.05, 0.3, x, y + 0.08, z); for (const o of [-0.7, 0.7]) k.box(solid("#22252a", 0.6), 0.01, ROOM.h - y - 0.1, 0.01, x + o, (ROOM.h + y + 0.1) / 2, z); }
  if (t.fixture === "tube" && (i === 1 || i === 2)) k.box(lit(glow, 7), 0.02, 0.035, 5.4, Math.sign(x) * (ROOM.w / 2 - 0.03), 2.75, -0.5);
  if (t.fixture === "spot") { const m = solid("#1b1c1e", 0.5, 0.4); k.box(m, 0.035, 0.03, 0.035, x, ROOM.h - 0.03, z); k.add(m, new THREE.CylinderGeometry(0.045, 0.045, 0.16, 20).rotateX(0.35), x, y + 0.08, z); k.add(lit(glow, 12), new THREE.CylinderGeometry(0.036, 0.036, 0.01, 20).rotateX(0.35), x, y, z - 0.03); }
}

function windows(k: Kit, t: ThemeDef, glowing: Set<THREE.Material>): void {
  for (const w of t.windows ?? []) {
    const see = new THREE.MeshStandardMaterial({ color: "#000", emissive: "#fff", emissiveMap: view(w.view), emissiveIntensity: 1.55, roughness: 0.06 }), frame = solid(w.frame, 0.45), side = w.wall, s = side === "left" ? -1 : 1, X = (o: number) => s * (ROOM.w / 2 - o); glowing.add(see);
    w.z.forEach((z, i) => {
      const g = new THREE.PlaneGeometry(w.w, w.h), uv = g.getAttribute("uv"); for (let q = 0; q < uv.count; q++) uv.setX(q, uv.getX(q) * 0.6 + (i * 0.37) % 0.4); k.add(see, g, X(0.012), w.y + w.h / 2, z, -s * Math.PI / 2);
      const bar = (h: number, d: number, y: number, zz: number, out = 0.07) => k.box(frame, out, h, d, X(out / 2), y, zz); for (const e of [-1, 1]) { bar(w.h + 0.16, 0.08, w.y + w.h / 2, z + e * (w.w / 2 + 0.04)); bar(0.08, w.w, w.y + (e > 0 ? w.h + 0.04 : -0.04), z); } bar(w.h, 0.035, w.y + w.h / 2, z, 0.045); bar(0.035, w.w, w.y + w.h * 0.62, z, 0.045); bar(0.045, w.w + 0.3, w.y - 0.1, z, 0.2);
      if (w.dressing === "blinds") for (let q = 0; q < 13; q++) k.add(solid("#dfe2e2", 0.6), new THREE.BoxGeometry(0.045, 0.003, w.w - 0.04).rotateZ(s * 0.5), X(0.1), w.y + w.h - 0.03 - q * 0.05, z);
      if (w.dressing === "curtains") { const cloth = solid(w.cloth ?? "#8c3b45", 0.95); for (const e of [-1, 1]) for (let q = 0; q < 9; q++) k.add(cloth, new THREE.CylinderGeometry(0.034, 0.045, w.h + 0.75, 10), X(0.13 + 0.025 * (q % 2)), w.y + w.h / 2 - 0.22, z + e * (w.w / 2 + 0.2 - q * 0.052)); k.add(solid("#a87a35", 0.3, 0.9), new THREE.CylinderGeometry(0.014, 0.014, w.w + 0.9, 12).rotateX(Math.PI / 2), X(0.14), w.y + w.h + 0.17, z); for (const e of [-1, 1]) k.turned(solid("#a87a35", 0.3, 0.9), ball(0.032), X(0.14), w.y + w.h + 0.17, z + e * (w.w / 2 + 0.47), 14); }
    });
  }
}

/** Builds everything fixed in a room: surfaces, trims, windows and lamps. */
async function dress(t: ThemeDef): Promise<THREE.Group> {
  const k = new Kit(), glowing = new Set<THREE.Material>(), { w, d, h } = ROOM, [floor, wall, ceiling, accent, dado, splash] = await Promise.all([skin(t.floor), skin(t.wall), skin(t.ceiling), skin(t.accent ?? t.wall), skin(t.dado ?? t.wall), skin(t.splash ?? t.wall)]);
  k.add(floor, metres(new THREE.PlaneGeometry(w, d), w, d).rotateX(-Math.PI / 2)); k.add(ceiling, metres(new THREE.PlaneGeometry(w, d), w, d).rotateX(Math.PI / 2), 0, h);
  const low = t.dado?.height ?? 0, SIDES = [["back", w], ["front", w], ["left", d], ["right", d]] as const, trim = solid(t.skirting, 0.45);
  for (const [s, len] of SIDES) {
    k.wall(s === "back" ? accent : wall, s, 0, low, len, h - low, 0); if (low) k.wall(dado, s, 0, 0, len, low, 0);
    const strip = (m: THREE.Material, high: number, deep: number, y: number) => (s === "back" || s === "front" ? k.box(m, len, high, deep, 0, y, (s === "back" ? -1 : 1) * (d / 2 - deep / 2)) : k.box(m, deep, high, len, (s === "left" ? -1 : 1) * (w / 2 - deep / 2), y, 0));
    strip(trim, 0.11, 0.02, 0.055); if (low) strip(trim, 0.045, 0.035, low); if (t.cornice) { const c = solid(t.cornice, 0.6); strip(c, 0.05, 0.12, h - 0.025); strip(c, 0.05, 0.075, h - 0.075); strip(c, 0.05, 0.035, h - 0.125); } if (t.extras?.includes("picturerail")) strip(trim, 0.03, 0.022, 2.28);
  }
  if (t.splash) k.wall(splash, "back", 0, t.splash.from, w, t.splash.to - t.splash.from, 0.006);
  if (t.rug) { const m = new THREE.MeshStandardMaterial({ map: rug(), roughness: 1 }); k.add(m, new THREE.PlaneGeometry(t.rug.w, t.rug.d).rotateX(-Math.PI / 2), t.rug.at[0], 0.004, t.rug.at[1]); }
  if (t.extras?.includes("beams")) for (const z of [-2.2, 0, 2.2]) { const m = solid("#2a2f38", 0.5, 0.5); k.box(m, w, 0.16, 0.03, 0, h - 0.08, z); k.box(m, w, 0.02, 0.14, 0, h - 0.17, z); }
  if (t.extras?.includes("cables")) for (let i = 0; i < 13; i++) { const x0 = -3.7 + i * 0.6, sag = 0.25 + (i % 3) * 0.16, z0 = -3.3 + (i % 4) * 0.4, c = new THREE.CatmullRomCurve3([new THREE.Vector3(x0, h - 0.05, z0), new THREE.Vector3(x0 + 0.5, h - sag, z0 + 0.9), new THREE.Vector3(x0 + 0.9, h - sag * 0.8, z0 + 2), new THREE.Vector3(x0 + 0.7, h - 0.05, z0 + 3.1)]); k.add(solid(["#16181c", "#7d2434", "#1f4a66"][i % 3], 0.6), new THREE.TubeGeometry(c, 22, 0.009, 6)); }
  for (let i = 0; i < 4; i++) fixture(k, t, i); windows(k, t, glowing);
  for (const m of flat.values()) if (m.emissiveIntensity > 1) glowing.add(m); return k.build(glowing);
}

/** The "time since last accident" board. It keeps an honest count. */
export class SafetyBoard {
  readonly mesh: THREE.Mesh;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly tex: THREE.CanvasTexture;
  private shown = -1;
  private since = 0;
  private style: BoardStyle = "safety";

  constructor() {
    const c = document.createElement("canvas"); c.width = 1024; c.height = 640;
    this.ctx = c.getContext("2d")!;
    this.tex = new THREE.CanvasTexture(c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.94, 0.018), [1, 2, 3, 4, 0, 5].map((i) => i === 0
      ? new THREE.MeshStandardMaterial({ map: this.tex, roughness: 0.5 }) : new THREE.MeshStandardMaterial({ color: "#8d8f8c", roughness: 0.5, metalness: 0.6 })));
    this.mesh.castShadow = this.mesh.receiveShadow = true;
  }

  accident(): void { this.since = 0; }
  dress(style: BoardStyle): void { this.style = style; this.shown = -1; this.since = 0; this.update(0); }

  update(dt: number): void {
    this.since += dt;
    const s = Math.floor(this.since);
    if (s === this.shown) return;
    this.shown = s;
    const x = this.ctx;
    if (this.style !== "safety") { x.clearRect(0, 0, 1024, 640); drawBoard(x, this.style, s); this.tex.needsUpdate = true; return; }
    x.fillStyle = "#e8e4d6"; x.fillRect(0, 0, 1024, 640);
    x.fillStyle = "#1c5b3a"; x.beginPath(); x.roundRect(22, 22, 980, 132, 18); x.fill();
    x.fillStyle = "#f3f0e4"; x.textAlign = "center"; x.textBaseline = "alphabetic";
    x.font = "900 92px Overpass"; x.fillText("SAFETY FIRST", 512, 121);
    x.fillStyle = "#20231f"; x.font = "800 50px Overpass"; x.fillText("THIS ROOM HAS WORKED", 512, 226);
    x.fillStyle = "#15171a"; x.beginPath(); x.roundRect(232, 254, 560, 190, 10); x.fill();
    x.fillStyle = "#f2c230"; x.font = "900 172px Overpass"; x.fillText(String(s).padStart(4, "0"), 512, 411);
    x.fillStyle = "#20231f"; x.font = "800 50px Overpass"; x.fillText(s === 1 ? "SECOND" : "SECONDS", 512, 506); x.fillText("WITHOUT AN ACCIDENT", 512, 566);
    x.strokeStyle = "#1c5b3a"; x.lineWidth = 8; x.beginPath(); x.roundRect(10, 10, 1004, 620, 24); x.stroke();
    x.globalAlpha = 0.1; x.fillStyle = "#5a4a30";
    for (let i = 0; i < 90; i++) x.fillRect((i * 379) % 1024, (i * 211) % 640, 2 + (i % 5), 1 + (i % 3));
    x.globalAlpha = 1;
    this.tex.needsUpdate = true;
  }
}

function noticeSign(): THREE.Mesh {
  const c = document.createElement("canvas"); c.width = 512; c.height = 640;
  const x = c.getContext("2d")!;
  x.fillStyle = "#f0c22e"; x.fillRect(0, 0, 512, 640);
  x.fillStyle = "#17181a"; x.fillRect(16, 16, 480, 112);
  x.fillStyle = "#f0c22e"; x.textAlign = "center"; x.font = "900 74px Overpass"; x.fillText("CAUTION", 256, 98);
  x.fillStyle = "#17181a"; x.font = "800 38px Overpass";
  ["HOLD CLICK", "to hit harder", "Q", "tool rack", "E", "pick things up", "TAB", "order more stuff"].forEach((t, i) => {
    x.font = i % 2 ? "600 34px Overpass" : "900 44px Overpass";
    x.fillText(t, 256, 186 + Math.floor(i / 2) * 114 + (i % 2) * 42);
  });
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.775, 0.006), new THREE.MeshStandardMaterial({ map, roughness: 0.55 }));
  m.castShadow = true; return m;
}

export interface Room { group: THREE.Group; board: SafetyBoard; key: THREE.SpotLight; theme: ThemeDef; /** Redecorates. Returns the lighting picture to use for reflections. */ decorate(id: string): Promise<ThemeDef["hdr"]> }

export async function buildRoom(): Promise<Room> {
  const group = new THREE.Group(), board = new SafetyBoard(), notice = noticeSign(), built = new Map<string, THREE.Group>(); notice.position.set(0.52, 2.3, -ROOM.d / 2 + 0.006); notice.rotation.z = -0.018;
  // The same lights serve every room, moved and recoloured: a different number would mean rebuilding every shader.
  const spots = [0, 1, 2, 3, 4].map((i) => { const s = new THREE.SpotLight("#fff", 1, i === 0 ? 9 : 8, 1.08, i === 0 ? 0.75 : 0.9, 2); group.add(s, s.target); return s; }), key = spots[0], hemi = new THREE.HemisphereLight("#fff", "#777", 1);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.camera.near = 0.25; key.shadow.camera.far = 5; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.006; key.shadow.radius = 3; group.add(board.mesh, notice, hemi);
  let shown: THREE.Group | null = null;
  const room: Room = { group, board, key, theme: THEMES.break, async decorate(id) {
    const t = THEMES[id] ?? THEMES.break; let next = built.get(id); if (!next) built.set(id, (next = await dress(t)));
    if (shown) group.remove(shown); group.add(next); shown = next; room.theme = t;
    [...t.lights, t.wash].forEach((l, i) => { const s = spots[i]; s.position.set(...l.at); s.target.position.set(...(l.to ?? [l.at[0], 0, l.at[2] - 0.2])); s.color.set(l.colour); s.intensity = l.power; s.angle = l.angle ?? (i === 4 ? 0.95 : 1.1); });
    hemi.color.set(t.sky); hemi.groundColor.set(t.ground); hemi.intensity = t.sun; board.dress(t.board.style); board.mesh.position.set(...t.board.at); board.mesh.scale.setScalar(t.board.scale ?? 1); notice.visible = !!t.notice; return t.hdr;
  } };
  return room;
}
