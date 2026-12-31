import * as THREE from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { Audio } from "../audio/audio";
import { isTouch, settings, type QualityChoice } from "../core/settings";
import { tune } from "../core/tuning";
import { ITEMS } from "../data/items";
import { ROOMS } from "../data/rooms";
import { KICK, SLAM, TOOL_IDS, TOOLS, type Style, type SwingTool, type Tool } from "../data/tools";
import { FractureClient } from "../fracture/client";
import { addBox, createWorld, GRAVITY, GROUPS, PHYSICS_STEP, RAPIER, STEP } from "../physics/physics";
import { Player } from "../player/player";
import { clonePose, Swing, type Pose } from "../player/swing";
import { Decals } from "../render/decals";
import { buildLayers } from "../render/layers";
import { Chips, Dust } from "../render/particles";
import { Pipeline, type Quality } from "../render/pipeline";
import { buildRoom, ROOM, type Room } from "../render/room";
import { pieceGeometry, ShardRenderer } from "../render/shards";
import { NOW, surfaceMaterial } from "../render/surface";
import { ViewModel } from "../render/viewmodel";
import { readLayouts, writeLayouts, type Layout, type SavedThing } from "./layouts";
import { Receipt } from "./receipt";
import { Replay } from "./replay";
import { jitter, Things, type BreakEvent, type Hit, type Part, type Thing } from "./things";

const FOV = 66;
const MAX_LIFT = 45;
type Found = { part: Part | undefined; along: number; dir: THREE.Vector3; point: THREE.Vector3; normal: THREE.Vector3; toi: number };

export class Game {
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.03, 30);
  readonly frameTimes: number[] = [];
  readonly swing = new Swing(TOOLS.bat as SwingTool);
  readonly receipt = new Receipt();
  readonly audio = new Audio();
  readonly view = new ViewModel();
  player!: Player; things!: Things; replay!: Replay;
  running = false; toolId = "bat"; roomId = "break"; slow = false; flipped = false; placing: { id: string; ghost: THREE.Group; turn: number } | null = null;
  held: Thing | null = null;
  onCharge: ((c: number) => void) | null = null; onTool: ((t: Tool) => void) | null = null; onNote: ((text: string) => void) | null = null; onBill: (() => void) | null = null;
  workMs = 0;

  private readonly renderer: THREE.WebGLRenderer; private readonly pipeline: Pipeline; private readonly scene = new THREE.Scene();
  private readonly chips = new Chips(); private readonly dust = new Dust(); private readonly fracture = new FractureClient(); private decals!: Decals; private shards!: ShardRenderer;
  private materials!: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial]; private ghostMat!: THREE.MeshBasicMaterial;
  private world!: RAPIER.World; private room!: Room;
  private last = 0; private acc = 0; private clock = 0; private time = 0; private pause = 0; private trauma = 0; private viewTime = 0; private lean = 0; private punchFov = 0; private scale = 1; private autoSlow = 0; private autoRest = 0;
  private readonly kick = new THREE.Vector2(); private prevSweep: THREE.Vector3[] = []; private aimsAtThing = false; private target: Thing | null = null;
  private triggerDown = false; private charge = 0; private lower = 0; private rearm = 0; private shotDue = 0; private surfacesDue = 0; private hitsThisSwing = new Set<Part>();
  private readonly undoList: Thing[] = []; private wrecking: { ball: Thing; joint: RAPIER.ImpulseJoint; anchor: RAPIER.RigidBody; top: THREE.Vector3; left: number } | null = null; private readonly chain: THREE.Mesh; private readonly marker: THREE.Mesh;
  private autoQuality: Quality = "high"; private freeCam = { p: new THREE.Vector3(), yaw: 0, pitch: 0 };

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: isTouch ? "low-power" : "high-performance" });
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap; this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.info.autoReset = false;
    this.pipeline = new Pipeline(this.renderer);
    this.chain = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 8), new THREE.MeshStandardMaterial({ color: "#3b3d3f", roughness: 0.5, metalness: 0.8 })); this.chain.visible = false; this.chain.castShadow = true;
    this.marker = new THREE.Mesh(new THREE.RingGeometry(0.17, 0.2, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#f0c22e", transparent: true, opacity: 0.75, depthTest: false })); this.marker.visible = false; this.marker.renderOrder = 5;
    this.swing.onLaunch = () => this.launch();
  }

  // --- Setting up ---

  async load(progress: (text: string) => void): Promise<void> {
    progress("Switching on the lights");
    await Promise.all(["900 80px Overpass", "800 80px Overpass", "600 80px Overpass"].map((f) => document.fonts.load(f)));
    const [world, room, layers] = await Promise.all([createWorld(), buildRoom(), buildLayers(isTouch ? 512 : 768, this.renderer.capabilities.getMaxAnisotropy()), this.audio.load()]);
    this.world = world; this.room = room;
    await this.decorate(this.roomId); this.scene.background = new THREE.Color("#0b0b0b");

    progress("Putting out the good china");
    this.materials = [surfaceMaterial(layers, false), surfaceMaterial(layers, true)]; this.ghostMat = new THREE.MeshBasicMaterial({ color: "#f0c22e", transparent: true, opacity: 0.35, depthWrite: false });
    this.shards = new ShardRenderer(this.materials, isTouch ? 0.7 : 1); this.decals = new Decals();
    this.things = new Things(world, this.fracture, this.shards, this.chips, this.dust, this.decals, this.audio);
    this.things.onBreak = this.broke; this.things.crumbs = this.room.theme;
    this.things.onCut = (parts) => { for (const p of parts) this.hitsThisSwing.add(p); };
    this.things.onEffect = (k, at, power) => this.effect(k, at, power);
    this.chips.onLand = (x, y, z, v) => { if (Math.random() < 0.13) this.audio.play("grit", { gain: Math.min(0.2, 0.032 * v) * tune("soundTail"), at: { x, y, z }, bus: "debris" }); };
    this.scene.add(room.group, ...this.shards.meshes, this.decals.mesh, this.things.crackGroup, this.chips.mesh, this.dust.points, this.camera, this.view.rig, this.view.streak.mesh, this.chain, this.marker);
    const { w, d, h } = ROOM; // thick walls and floor, so nothing fast can slip through
    addBox(world, [0, -0.5, 0], [w, 0.5, d]); addBox(world, [0, h + 0.5, 0], [w, 0.5, d]); addBox(world, [-w / 2 - 0.5, h / 2, 0], [0.5, h, d]); addBox(world, [w / 2 + 0.5, h / 2, 0], [0.5, h, d]); addBox(world, [0, h / 2, -d / 2 - 0.5], [w, h, 0.5]); addBox(world, [0, h / 2, d / 2 + 0.5], [w, h, 0.5]);
    this.player = new Player(world); this.player.onStep = () => this.footstep();
    this.replay = new Replay(this.shards, this.chips, this.dust, this.view.rig);

    progress("Setting the table");
    await this.things.load([...ROOMS[this.roomId].items.map((i) => i[0]), "guitarItem"]);
    await this.view.load((id) => this.things.preview(id, this.materials[0], this.materials[1], pieceGeometry)); this.view.show(this.toolId);
    this.fill(ROOMS[this.roomId].items.map(([id, x, y, z, t = 0]) => ({ id, p: [x, y, z], q: turnQuat(t) })));
    this.applyQuality(); this.updateView(1); this.things.placeAll(); progress("Warming up the lamps"); await this.warmUp();
    this.renderer.setAnimationLoop((t) => { if (!this.manual) this.frame(t); });
    // The rest of the stock arrives while you play.
    void this.things.load(Object.keys(ITEMS), false).catch((e: unknown) => console.error("Some items did not load", e));
  }

  /**
   * Draws one of everything behind the clipboard. Graphics cards build each shader the first time it is needed, which
   * can take a quarter of a second, and that must never happen in the middle of a swing.
   */
  private async warmUp(): Promise<void> {
    const extra = new THREE.Group(), front = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).add(this.camera.position);
    extra.position.copy(front); extra.add(this.things.sampleCrack(), this.things.preview("guitarItem", this.ghostMat, this.ghostMat, pieceGeometry)); this.scene.add(extra);
    this.view.revealAll(); this.chain.visible = this.marker.visible = true;
    this.chips.spawn(front, new THREE.Vector3(), 0.002, new THREE.Color()); this.dust.spawn(front, new THREE.Vector3(), 0.05, 0.05, 1); this.dust.update(0.1); this.decals.add("stone", front, UP, 0.02); this.view.streak.push(front, front.clone().add(UP), 0.1); this.view.streak.push(front, front.clone().add(UP), 0.1); this.view.streak.update(0.001);
    // Shadows: one fixed shader per kind of object. Shared ones get rebuilt whenever the mix of objects changes.
    const depth = new Map<string, THREE.MeshDepthMaterial>();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !o.castShadow || Array.isArray(o.material)) return; const m = o.material as THREE.MeshStandardMaterial;
      const key = `${o instanceof THREE.BatchedMesh}${o instanceof THREE.InstancedMesh}${!!m.map}${m.side}`; let d = depth.get(key); if (!d) depth.set(key, (d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }))); o.customDepthMaterial = d;
    });
    await this.renderer.compileAsync(this.scene, this.camera);
    for (let i = 0; i < 2; i++) { this.pipeline.render(this.scene, this.camera, 0); this.shards.settled(); await new Promise((r) => setTimeout(r)); }
    this.scene.remove(extra); extra.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); this.chain.visible = this.marker.visible = false; this.chips.clear(); this.dust.clear(); this.decals.clear(); this.view.show(this.toolId);
    await this.portraits(["wineGlass", "desk"], 176, () => {}); await this.toolPortraits(176, () => {}); // the rack and order form use other lights, so other shaders
    await this.rehearse(); await this.calibrate();
  }
  /** Breaks a few things for real while the clipboard hides the room, then puts everything back. */
  private async rehearse(): Promise<void> {
    const gl = this.renderer.getContext(), px = new Uint8Array(4), props = ["vaseBlue", "wineGlass", "desk"], front = this.camera.getWorldDirection(new THREE.Vector3()), base = this.camera.position.clone().addScaledVector(front, 1.6);
    this.things.onBreak = null;
    for (let round = 0; round < 2; round++) {
      const victims = props.map((id, i) => this.make(id, base.clone().add(new THREE.Vector3((i - 1) * 0.5, 0.4, 0)))); await new Promise((r) => setTimeout(r, 120));
      for (const v of victims) { const p = v?.parts[0]; if (!p) continue; const point = this.things.centre(p); this.things.strike(p, { point, dir: new THREE.Vector3(0, 0, -1), speed: 1.7, mass: 1, area: 0.001 }); if (v!.parts.includes(p)) this.things.strike(p, { point, dir: new THREE.Vector3(-1, 0, 0), speed: 24, mass: 6, area: 0.001 }); }
      for (let i = 0; i < 8; i++) { for (let k = 0; k < 1; k++) { this.things.beforeStep(); this.world.step(this.things.events); this.things.afterStep(0, GRAVITY); } this.things.sync(1); this.chips.update(0.016); this.dust.update(0.016); this.decals.update(); this.pipeline.render(this.scene, this.camera, 0); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i % 3 === 2) await new Promise((r) => setTimeout(r)); }
    }
    this.things.onBreak = this.broke; const room = ROOMS[this.roomId]; this.wipe(); this.fill(room.items.map(([id, x, y, z, t = 0]) => ({ id, p: [x, y, z], q: turnQuat(t) }))); this.pipeline.render(this.scene, this.camera, 0);
  }
  private readonly broke = (e: BreakEvent): void => { this.room.board.accident(); this.receipt.add(e.def, e.price, e.root); this.onBill?.(); };
  /** Times this machine on the real room, once, and picks the sharpest picture it can draw comfortably. */
  private async calibrate(): Promise<void> {
    const gaps: number[] = []; let last = 0;
    await new Promise<void>((done) => { const tick = (t: number) => { if (last) gaps.push(t - last); last = t; if (gaps.length < 14) requestAnimationFrame(tick); else done(); }; requestAnimationFrame(tick); setTimeout(done, 600); });
    this.refresh = Math.min(16.8, Math.max(8.2, gaps.sort((a, b) => a - b)[gaps.length >> 1] ?? 16.8));
    if (settings.quality !== "auto") return;
    const gl = this.renderer.getContext(), px = new Uint8Array(4), cost = () => { const t = performance.now(); for (let i = 0; i < 8; i++) this.pipeline.render(this.scene, this.camera, 0); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return (performance.now() - t) / 8; };
    cost(); this.drawCost = Math.min(cost(), cost()); const room = this.refresh * 0.55; // the rest is for physics, the browser, and big smashes
    if (this.drawCost > room * 1.9) { this.autoQuality = "medium"; this.applyQuality(); }
    if (this.drawCost > room) this.pipeline.setLoad(Math.max(0.62, Math.sqrt(room / this.drawCost)));
  }
  private drawCost = 0;

  /** Changes the walls, floor, light and reflections. New shaders, if any, are built before the room is shown. */
  private async decorate(id: string): Promise<void> {
    const hdr = await this.room.decorate(id); let env = this.skies.get(hdr);
    if (!env) { const pic = await new HDRLoader().loadAsync(`./assets/hdri/${hdr}_1k.hdr`), pmrem = new THREE.PMREMGenerator(this.renderer); env = pmrem.fromEquirectangular(pic).texture; pic.dispose(); pmrem.dispose(); this.skies.set(hdr, env); }
    this.scene.environment = env; this.scene.environmentIntensity = this.room.theme.ambient; if (this.things) this.things.crumbs = this.room.theme;
    if (this.renderer.info.programs?.length) await this.renderer.compileAsync(this.scene, this.camera);
  }
  private readonly skies = new Map<string, THREE.Texture>();

  resize(): void { this.camera.aspect = innerWidth / innerHeight; this.camera.fov = innerWidth < innerHeight ? 78 : FOV; this.camera.updateProjectionMatrix(); this.pipeline.resize(); this.dust.resize(this.renderer.getDrawingBufferSize(new THREE.Vector2()).y, this.camera.fov); }
  applyQuality(choice: QualityChoice = settings.quality): void {
    const q: Quality = choice === "auto" ? this.autoQuality : choice === "battery" ? "low" : choice, size = q === "high" ? 2048 : 1024;
    this.pipeline.setQuality(q); const s = this.room.key.shadow; if (s.mapSize.x !== size) { s.mapSize.set(size, size); s.map?.dispose(); s.map = null; }
    this.resize();
  }

  // --- The room ---

  private fill(list: readonly SavedThing[]): void { for (const t of list) this.make(t.id, new THREE.Vector3(...t.p), new THREE.Quaternion(...t.q)); this.things.settle(); this.things.placeAll(); this.surfacesDue = 0; }
  private make(...a: Parameters<Things["spawn"]>): Thing | null { const t = this.things.trySpawn(...a); if (!t) this.onNote?.("The room is full. Break something, then sweep up."); return t; }
  private wipe(): void { this.player.enter(); this.held = null; this.endBall(); this.placing && this.cancelPlacing(); this.undoList.length = 0; this.things.clear(); this.replay.forget(); if (this.flipped) this.flip(); this.slow = false; this.autoSlow = 0; this.receipt.clear(); this.onBill?.(); }
  private current: readonly SavedThing[] | null = null;
  async openRoom(id: string): Promise<void> {
    const def = ROOMS[id]; if (!def) return; await this.things.load(def.items.map((i) => i[0]));
    this.current = null; this.roomId = id; this.wipe(); await this.decorate(id); this.fill(def.items.map(([i, x, y, z, t = 0]) => ({ id: i, p: [x, y, z], q: turnQuat(t) }))); this.equip(this.toolId);
  }
  async reset(): Promise<void> { if (this.current) await this.openLayout({ name: "", room: this.roomId, things: [...this.current] }); else await this.openRoom(this.roomId); }
  async openLayout(l: Layout): Promise<void> { await this.things.load(l.things.map((t) => t.id)); this.roomId = ROOMS[l.room] ? l.room : "empty"; this.current = l.things; this.wipe(); await this.decorate(this.roomId); this.fill(l.things); this.equip(this.toolId); }
  layouts(): Layout[] { return readLayouts((id) => id in ITEMS); }
  saveLayout(name: string): boolean {
    const things = [...this.things.all].filter((t) => t.def && !t.opened && t !== this.held && t !== this.wrecking?.ball).map((t): SavedThing => ({ id: t.id, p: [t.p1.x, t.p1.y, t.p1.z].map((x) => +x.toFixed(4)) as SavedThing["p"], q: [t.q1.x, t.q1.y, t.q1.z, t.q1.w].map((x) => +x.toFixed(4)) as SavedThing["q"] }));
    return writeLayouts([...this.layouts().filter((l) => l.name !== name), { name, room: this.roomId, things }]);
  }
  deleteLayout(name: string): void { writeLayouts(this.layouts().filter((l) => l.name !== name)); }
  sweepDebris(): void { if (this.held && (!this.held.def || this.held.opened)) this.held = null; this.things.sweepDebris(); this.replay.forget(); this.audio.play("rip", { gain: 0.15, rate: 0.6 }); }
  undo(): void { const t = this.undoList.pop(); if (!t) { this.onNote?.("Nothing to undo"); return; } if (this.held === t) this.held = null; if (this.things.all.has(t)) this.things.remove(t); }

  startPlacing(id: string): void { this.cancelPlacing(); const ghost = this.things.preview(id, this.ghostMat, this.ghostMat, pieceGeometry); this.scene.add(ghost); this.placing = { id, ghost, turn: 0 }; this.onNote?.("Click to place. Scroll to turn. Right click to cancel."); }
  cancelPlacing(): void { if (!this.placing) return; this.scene.remove(this.placing.ghost); this.placing.ghost.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); this.placing = null; }
  private aimSpot(far = 5): { at: THREE.Vector3; normal: THREE.Vector3 } {
    const o = this.camera.getWorldPosition(new THREE.Vector3()), d = this.camera.getWorldDirection(new THREE.Vector3()), hit = this.world.castRayAndGetNormal(new RAPIER.Ray(o, d), far, true, undefined, GROUPS.aim, undefined, undefined, (c) => this.things.byCollider.get(c.handle)?.thing !== this.held || !this.held);
    if (hit) return { at: o.addScaledVector(d, hit.timeOfImpact), normal: v3(hit.normal) }; const at = o.addScaledVector(d, far); at.y = Math.max(0, at.y); return { at, normal: UP.clone() };
  }
  private placeNow(): void {
    const p = this.placing!, at = p.ghost.position.clone(); const t = this.make(p.id, at, p.ghost.quaternion.clone()); if (!t) return; this.undoList.push(t); this.audio.play("thud", { gain: 0.4, at }); const { id, turn } = p; this.cancelPlacing(); this.startPlacing(id); this.placing!.turn = turn; this.surfacesDue = 0;
  }

  // --- Tools ---

  equip(id: string): void {
    const t = TOOLS[id]; if (!t) return; this.dropLoaded(); this.cancelPlacing(); this.toolId = id; this.triggerDown = false; this.charge = 0;
    if (t.kind === "swing") this.swing.equip(t); this.view.show(id); this.lower = 1; this.rearm = 0; if (t.kind === "swing" && t.blade) this.audio.play("ignite", { gain: 0.6 }); else this.audio.play("rack", { gain: 0.35 }); this.onTool?.(t);
    if (t.kind === "throw") void this.things.load(t.items); if (t.kind === "drop" || t.kind === "cannon") void this.things.load([t.item]); if (t.kind === "ball") void this.things.load(["wreckingBall"]);
  }
  cycle(step: number): void { this.equip(TOOL_IDS[(TOOL_IDS.indexOf(this.toolId) + step + TOOL_IDS.length) % TOOL_IDS.length]); }
  private loaded: Thing | null = null;
  private dropLoaded(): void { if (this.loaded && this.loaded === this.held) { this.things.remove(this.loaded, false); this.held = null; } this.loaded = null; }

  press(): void {
    if (this.replay.active) return; if (this.placing) { this.placeNow(); return; }
    this.triggerDown = true; this.charge = 0; if (this.held) return;
    const t = TOOLS[this.toolId];
    if (t.kind === "swing") this.swing.press(); else if (t.kind === "drop") this.drop(t.item, t.height, t.spin); else if (t.kind === "ball") this.releaseBall(); else if (t.kind === "gravity") this.flip();
  }
  release(): void { if (this.triggerDown && this.held) this.throwHeld(); this.triggerDown = false; this.swing.release(); }
  alt(): void { if (this.placing) { this.cancelPlacing(); return; } if (this.held && this.held !== this.loaded) { this.letGo(); return; } if (TOOLS[this.toolId].kind === "swing" && !this.held) this.swing.tap(); }
  kickNow(): void { if (this.placing || this.replay.active) return; this.swing.press(KICK); }

  grab(): void {
    if (this.held && this.held !== this.loaded) { this.letGo(); return; }
    const o = this.camera.getWorldPosition(new THREE.Vector3()), d = this.camera.getWorldDirection(new THREE.Vector3()), ok = (c: RAPIER.Collider) => { const p = this.things.byCollider.get(c.handle); return !!p && p.thing !== this.held && p.thing !== this.wrecking?.ball; };
    const hit = this.world.castShape(o, NO_TURN, d, GRAB_BALL, 0, 2.5, true, undefined, GROUPS.grab, undefined, undefined, ok), part = hit && this.things.byCollider.get(hit.collider.handle);
    const scenery = part ? null : this.things.findScenery(o, d, 2.5); if (scenery) this.things.thaw(scenery);
    const t = part?.thing ?? scenery; if (!t) return; if (t.mass > MAX_LIFT) { this.onNote?.("Too heavy. Hit it instead."); return; }
    this.dropLoaded(); if (t.hung && part) this.things.strike(part, { point: v3(hit!.witness1), dir: d.clone().negate(), speed: 1.2, mass: 6, area: 0.05 });
    this.take(t); this.audio.play("thud", { gain: 0.25, at: t.p1 });
  }
  private take(t: Thing): void { this.held = t; t.held = true; t.body.setGravityScale(0, true); t.body.setAngularDamping(9); this.holdTurn = t.q1.clone().premultiply(new THREE.Quaternion().setFromAxisAngle(UP, -this.player.yaw)); }
  private holdTurn = new THREE.Quaternion();
  private letGo(): void { const t = this.held; if (!t) return; t.held = false; t.body.setGravityScale(1, true); t.body.setAngularDamping(0.3); this.held = null; if (t === this.loaded) this.loaded = null; }
  turnHeld(step: number): boolean { if (this.placing) { this.placing.turn += step * (Math.PI / 12); return true; } if (this.held && this.held !== this.loaded) { this.holdTurn.premultiply(new THREE.Quaternion().setFromAxisAngle(UP, step * (Math.PI / 12))); return true; } return false; }
  private throwHeld(): void {
    const t = this.held!, tool = TOOLS[this.toolId], own = t === this.loaded && tool.kind === "throw", c = Math.max(0.12, this.charge), lift = 1 / (1 + t.mass / 14), lo = own ? tool.minSpeed : 3, hi = own ? tool.maxSpeed : 5 + 11 * lift, v = lo + (hi - lo) * c, spot = this.aimSpot(7).at, d = spot.sub(v3(t.body.worldCom())), far = d.length();
    // Thrown from the hand but aimed at the crosshair, with just enough loft to get there.
    if (far < 0.35) this.camera.getWorldDirection(d); else d.normalize(); const drop = Math.min(0.45, (GRAVITY * far) / (2 * v * v)); if (!this.flipped) d.y += drop;
    this.letGo(); t.body.setLinvel(d.multiplyScalar(v).addScaledVector(this.player.velocity, 0.6), true); t.body.enableCcd(true); const side = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion); t.body.setAngvel(side.multiplyScalar(-(own ? tool.spin : 5) * (0.5 + c)).add(jitter(1)), true); t.age = 0.03;
    this.audio.play("whoosh", { gain: 0.12 + 0.3 * c, rate: 1.1 - Math.min(0.5, t.mass / 25) }); this.lower = 0.7; this.rearm = 0.32; this.punchFov = 2 * c;
  }
  private drop(item: string, height: number, spin: number): void {
    const { at } = this.aimSpot(7); at.set(clamp(at.x, 3.2), Math.min(height, ROOM.h - 1.25), clamp(at.z, 2.8)); if (item !== "piano") at.y = Math.min(height, 2.85); if (this.flipped) at.y = 0.3;
    const t = this.make(item, at, new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(0.12) * spin, Math.random() * 6.28, rnd(0.12) * spin)), new THREE.Vector3(0, this.flipped ? 2 : -3.5, 0)); if (!t) return; t.body.setAngvel(jitter(spin * 0.6), true); t.body.enableCcd(true); this.undoList.push(t); this.audio.play("whoosh", { gain: 0.4, rate: 0.5, at });
  }
  private releaseBall(): void {
    this.endBall(); const { at } = this.aimSpot(6), L = ROOM.h - 0.75, side = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion).setY(0).normalize(), top = new THREE.Vector3(clamp(at.x, 2.9), ROOM.h - 0.02, clamp(at.z, 2.6)); if (top.x * side.x + top.z * side.z > 0) side.negate();
    const a = Math.asin(Math.min(0.92, Math.max(0.35, (distanceToWall(top, side) - 0.36) / L))), from = top.clone().addScaledVector(side, Math.sin(a) * L).add(new THREE.Vector3(0, -Math.cos(a) * L, 0)), q = new THREE.Quaternion().setFromUnitVectors(UP, top.clone().sub(from).normalize());
    const ball = this.make("wreckingBall", from, q); if (!ball) return; const anchor = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(top.x, top.y, top.z)); ball.body.enableCcd(true); ball.body.setLinvel(side.clone().multiplyScalar(-3.2), true); ball.body.setAngularDamping(0.05);
    const joint = this.world.createImpulseJoint(RAPIER.JointData.spherical({ x: 0, y: 0, z: 0 }, { x: 0, y: L, z: 0 }), anchor, ball.body, true); this.wrecking = { ball, joint, anchor, top, left: 14 }; this.audio.play("clank", { gain: 0.5, at: top, rate: 0.6 }); this.audio.play("whoosh", { gain: 0.6, rate: 0.42, delay: 0.25 });
  }
  private endBall(): void { const w = this.wrecking; if (!w) return; this.wrecking = null; this.world.removeRigidBody(w.anchor); if (this.things.all.has(w.ball)) this.things.remove(w.ball); this.chain.visible = false; }
  private flip(): void { this.flipped = !this.flipped; this.world.gravity = { x: 0, y: this.gravity, z: 0 }; this.chips.gravity = -this.gravity; this.things.wakeScenery(this.things.maxBodies - this.things.live.size); for (const t of this.things.live) if (!t.hung) t.body.wakeUp(); this.audio.play("hum", { gain: 0.6, rate: this.flipped ? 1.2 : 0.7 }); this.jolt(0.3, UP); }
  private get gravity(): number { return this.flipped ? 4.2 : -GRAVITY; }

  private effect(kind: "confetti" | "water" | "sparks" | "papers", at: THREE.Vector3, power: number): void {
    const c = new THREE.Color();
    if (kind === "confetti") { for (let i = 0; i < 260; i++) this.chips.spawn(at.clone().add(jitter(0.08)), jitter(2.4).add(new THREE.Vector3(0, 2.4, 0)), 0.005 + 0.007 * Math.random(), c.setHSL(Math.random(), 0.85, 0.5), Math.random() < 0.4, 3.2); this.audio.play("pop", { gain: 0.7, at }); }
    else if (kind === "papers") for (let i = 0; i < 46; i++) this.chips.spawn(at.clone().add(jitter(0.1)), jitter(1.8).add(new THREE.Vector3(0, 2, 0)), 0.02 + 0.03 * Math.random(), c.set("#e9e5d8"), false, 4.2);
    else if (kind === "sparks") { for (let i = 0; i < 12 + 34 * power; i++) this.chips.spawn(at.clone(), jitter(3.2).add(new THREE.Vector3(0, 1.2, 0)), 0.0012 + 0.0022 * Math.random(), c.setRGB(9, 4.4 + Math.random() * 2, 1.2), true, 1.6); this.audio.play("glassTap", { gain: 0.12 * power, at, rate: 1.9 }); }
    else { for (let i = 0; i < 300; i++) this.chips.spawn(at.clone().add(new THREE.Vector3(rnd(0.25), rnd(0.12), rnd(0.12))), jitter(1.7).add(new THREE.Vector3(0, 0.6, 0)), 0.002 + 0.006 * Math.random(), c.set("#a9cdd2"), false, 0.6); for (let i = 0; i < 9; i++) this.decals.add("wet", new THREE.Vector3(clamp(at.x + rnd(0.9), 3.7), 0, clamp(at.z + rnd(0.7), 3.2)), UP, 0.4 + Math.random() * 0.8); this.audio.play("splash", { gain: 0.9, at }); for (const t of [...this.things.all]) { const w = t.parts.find((p) => p.look === "water"); if (w && t.p1.distanceTo(at) < 0.7) this.things.vanish(w); } }
  }
  private footstep(): void {
    this.audio.play("step", { gain: this.room.theme.softStep ? 0.09 : 0.16, bus: "debris", bright: this.room.theme.softStep ? 0.25 : 0.8, rate: this.room.theme.woodFloor ? 0.85 : 1 }); const f = this.player.feet(), u = this.things.underfoot(f);
    if (u.mat) { this.audio.play(u.mat.sounds.land[0], { gain: 0.16 + 0.05 * Math.min(4, u.count), bus: "debris", rate: 0.85, at: f }); this.audio.play("grit", { gain: 0.3, bus: "debris", rate: 0.8, at: f }); }
  }

  // --- Swinging ---

  private readonly balls = new Map<number, RAPIER.Ball>(); private readonly scratch: Pose = clonePose(this.swing.current());
  private sweepShape(style: Style = this.swing.style): readonly (readonly [number, number])[] { return style.move === "kick" ? [[0, 0.075]] : style.move === "slam" ? [[0.1, 0.085]] : this.swing.tool.sweep; }
  private samples(pose: Pose): THREE.Vector3[] { return this.sweepShape().map(([a]) => pose.hands.clone().addScaledVector(pose.dir, a).applyMatrix4(this.camera.matrixWorld)); }
  private sweep(from: readonly THREE.Vector3[], to: readonly THREE.Vector3[], solids: boolean, angle = this.swing.angle): Found | null {
    let best: Found | null = null; const shape = this.sweepShape(); if (from.length !== shape.length || to.length !== shape.length) return null;
    shape.forEach(([along, radius], i) => {
      let ball = this.balls.get(radius); if (!ball) this.balls.set(radius, (ball = new RAPIER.Ball(radius)));
      const dir = to[i].clone().sub(from[i]); if (dir.lengthSq() < 1e-8) return;
      const hit = this.world.castShape(from[i], NO_TURN, dir, ball, 0, 1, true, undefined, GROUPS.toolSweep, undefined, undefined, (c) => { const p = this.things.byCollider.get(c.handle); if (!p) return solids && !c.parent(); if (this.hitsThisSwing.has(p) || p.thing.held) return false;
        // On the way in, slip past heavy furniture that would stop the swing short of what you aimed at.
        return !(!this.swing.tool.blade && this.target && p.thing !== this.target && angle < 0.15 && !this.swing.connected && p.thing.mass > 7); });
      if (hit && (!best || hit.time_of_impact < best.toi)) best = { part: this.things.byCollider.get(hit.collider.handle), along, dir: dir.normalize(), point: v3(hit.witness1), normal: v3(hit.normal1), toi: hit.time_of_impact };
    });
    return best;
  }
  private aim(): void {
    const o = this.camera.getWorldPosition(new THREE.Vector3()), d = this.camera.getWorldDirection(new THREE.Vector3()), far = 2.05;
    // A fat ray, so "close enough" counts. Breakable things win over whatever is behind them.
    const cast = (ok: (t: Thing) => boolean) => this.world.castShape(o, NO_TURN, d, AIM_BALL, 0, far, true, undefined, GROUPS.aim, undefined, undefined, (c) => { const p = this.things.byCollider.get(c.handle); return !!p && !p.thing.held && ok(p.thing); });
    const first = cast(() => true), light = first ? cast((t) => t.mass <= 7) : null, item = light && light.time_of_impact < first!.time_of_impact + 0.35 ? light : first, solid = this.world.castRay(new RAPIER.Ray(o, d), far, true, undefined, GROUPS.aim, undefined, undefined, (c) => !c.parent());
    this.aimsAtThing = !!item && item.time_of_impact < (solid?.timeOfImpact ?? Infinity) + 0.1; this.target = this.aimsAtThing ? this.things.byCollider.get(item!.collider.handle)?.thing ?? null : null; const near = this.swing.style.move === "arc" ? 0.78 : 0.5;
    const goal = this.aimsAtThing ? item!.time_of_impact + 0.12 : solid ? solid.timeOfImpact : 1.3; this.swing.reach += (Math.min(1.75, Math.max(near, goal)) - this.swing.reach) * 0.25;
  }
  private get weight(): number { return this.swing.tool.effectiveMass * (this.swing.style.weight ?? 1); }
  private get area(): number { return this.swing.style.move === "kick" ? 0.005 : this.swing.tool.contactArea; }

  /** Runs the whole swing ahead of time to find where it will land, and has that exact break made ready. */
  private launch(): void {
    const s = this.swing, p = s.power, t = s.tool, rel = s.speed / t.maxSpeed; this.hitsThisSwing.clear(); this.prevSweep = []; this.scorchFrom = null;
    if (t.blade && s.style.move !== "kick") { // no break to prepare: it cuts where it goes
      this.audio.play("bladeSwing", { gain: 0.25 + 0.5 * rel, rate: 0.75 + 0.5 * rel }); if (p > 0.75 && !settings.reducedMotion) this.punchFov = 4 * p;
      const o = this.camera.getWorldPosition(new THREE.Vector3()); this.things.stir(o.addScaledVector(this.camera.getWorldDirection(new THREE.Vector3()), s.reach), 0.7, 8); return;
    }
    this.audio.play("whoosh", { gain: (0.08 + 0.55 * rel ** 1.4) * Math.min(1.2, 0.6 + t.effectiveMass * 0.3), rate: t.whoosh * (0.72 + 0.5 * rel) });
    if (p > 0.75) { this.audio.play("whoosh", { gain: 0.32 * p, rate: t.whoosh * 0.5 }); if (!settings.reducedMotion) { this.punchFov = 5 * p; const f = this.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize(); this.player.velocity.addScaledVector(f, 0.7 * p); } }
    let prev = this.samples(s.arc(s.angle, this.scratch));
    for (let a = s.angle; a < 0.8; a += 0.06) {
      const next = this.samples(s.arc(a, this.scratch)), found = this.sweep(prev, next, false, a); prev = next; if (!found?.part) continue;
      if (!found.part.def) return; const local = this.things.toLocal(found.part, found.point), est = this.things.estimate(found.part, { speed: this.hitSpeed(a, found.along), mass: this.weight, area: this.area }, local);
      this.things.prepare(found.part, local, Math.max(0.15, est.severity)); return;
    }
  }
  // --- The laser sword ---

  private scorchFrom: { at: THREE.Vector3; n: THREE.Vector3 } | null = null; private sizzleDue = 0;
  private bladePoint(along: number): THREE.Vector3 { const p = this.swing.current(); return p.hands.clone().addScaledVector(p.dir, along).applyMatrix4(this.camera.matrixWorld); }
  /** One moment of a swing: everything the blade passed through is cut, and anything too big to cut is scarred. */
  private slice(now: readonly THREE.Vector3[]): void {
    const s = this.swing, blade = s.current().dir.clone().transformDirection(this.camera.matrixWorld), from = this.prevSweep; if (from.length !== now.length) return;
    for (let i = 0; i < 14; i++) {
      const f = this.sweep(from, now, false); if (!f?.part) break; this.hitsThisSwing.add(f.part);
      const mat = f.part.mat, done = this.things.burn(f.part, f.point, blade, f.dir, this.hitSpeed(s.angle, f.along), this.clock); if (done === "none") continue;
      this.embers(f.point, f.dir, done === "gone" ? 5 : mat.sparks ? 26 : 13, mat.sparks ? 1.5 : 1); this.view.spark();
      if (this.time > this.sizzleDue) { this.sizzleDue = this.time + 0.05; this.audio.play("sizzle", { gain: done === "gone" ? 0.3 : 0.75, at: f.point, rate: mat.sparks ? 0.85 : 1.1 }); }
      this.jolt(0.05, f.dir);
    }
    // Walls, floor and ceiling: a molten line wherever the blade goes in.
    const hilt = this.bladePoint(0.1), reach = s.tool.blade!.to - 0.1, hit = this.world.castRayAndGetNormal(new RAPIER.Ray(hilt, blade), reach, true, undefined, GROUPS.aim, undefined, undefined, (c) => !c.parent());
    if (!hit) { this.scorchFrom = null; return; }
    const at = hilt.addScaledVector(blade, hit.timeOfImpact), n = v3(hit.normal), last = this.scorchFrom;
    if (last && last.n.dot(n) > 0.9) {
      const d = at.clone().sub(last.at), l = d.length(); if (l < 0.012) return;
      if (l < 1.2) { this.decals.add("burn", at.clone().add(last.at).multiplyScalar(0.5), n, l + 0.05, null, d.normalize(), 0.075, this.clock); this.embers(at, n, 7, 1.1); this.view.spark(); if (this.time > this.sizzleDue) { this.sizzleDue = this.time + 0.09; this.audio.play("sizzle", { gain: 0.45, at, rate: 0.8 }); } }
    }
    this.scorchFrom = { at, n };
  }
  /** Glowing droplets and a curl of smoke. */
  private embers(at: THREE.Vector3, dir: THREE.Vector3, n: number, speed: number): void {
    for (let i = 0; i < n; i++) { const h = Math.random(); this.chips.spawn(at, dir.clone().multiplyScalar(1.6 * speed * Math.random()).add(jitter(1.3 * speed)), 0.0011 + 0.0024 * h, EMBER.setRGB(9, 2.4 + 3.5 * h, 0.4 + h), Math.random() < 0.7, 1.4); }
    for (let i = 0; i < 2; i++) this.dust.spawn(at, jitter(0.16).add(new THREE.Vector3(0, 0.4, 0)), 0.07 + 0.1 * Math.random(), 0.1, 1 + Math.random(), SMOKE);
  }

  private hitSpeed(angle: number, along: number): number { const s = this.swing; return s.speed * s.speedAt(angle) * (s.style.move === "arc" ? 0.45 + 0.55 * (along / s.tool.sweetSpot) : 1); }

  private land(f: Found): void {
    const s = this.swing, tool = s.tool, move = s.style.move, tap = s.kind === "tap", sweet = !tap && move === "arc" && Math.abs(f.along - tool.sweetSpot) < 0.1 && s.charge > 0.55;
    const speed = this.hitSpeed(s.angle, f.along) * (sweet ? Math.sqrt(tune("sweetSpot")) : 1), force = Math.min(1, speed / tool.maxSpeed), body = tune("soundBody"), heavy = Math.min(1, (0.5 * this.weight * speed * speed) / 260), own = move === "kick" ? "punch" : tool.hitSound;
    if (!f.part) {
      s.bounce(); this.audio.play("concrete", { gain: (0.2 + 0.8 * Math.max(force, heavy)) * body, at: f.point, bright: 0.35 + 0.65 * force }); this.audio.play(own, { gain: 0.6 * force * body, at: f.point, rate: 0.92 });
      if (tool.name !== "Fists" || move === "slam") { const a = [Math.abs(f.normal.x), Math.abs(f.normal.y), Math.abs(f.normal.z)], k = a.indexOf(Math.max(...a)), n = new THREE.Vector3().setComponent(k, Math.sign(f.normal.getComponent(k)) || 1); this.things.scar(f.point, n, tap ? 0.02 : Math.min(1, 0.08 + heavy * 0.95)); if (own === "clank") this.effect("sparks", f.point, 0.4 * force); }
      else for (let i = 0; i < 5; i++) this.dust.spawn(f.point, f.normal.clone().multiplyScalar(0.3).add(jitter(0.3)), 0.07, 0.07, 0.9);
      this.jolt(0.25 + 0.5 * heavy, f.dir); this.pause = Math.max(this.pause, 0.02 + 0.04 * heavy); this.things.rattle(f.point, 0.4 + heavy); return;
    }
    const { part } = f, { mat } = part, thing = part.thing, hit: Hit = { point: f.point, dir: f.dir, speed, mass: this.weight * (sweet ? tune("sweetSpot") : 1), area: this.area }; this.hitsThisSwing.add(part);
    const wasMass = thing.mass, r = this.things.strike(part, hit);
    if (!part.def) { this.things.sound(mat, "hit", f.point, 0.25 + 0.4 * force); s.followThrough(0.97); return; }
    if (r.state === "broken") {
      const v = r.severity, big = Math.min(1, wasMass / 12);
      this.pause = Math.max(this.pause, Math.min(0.055, (tune("hitPauseMs") / 1000) * (0.25 + 0.5 * v + 0.2 * s.power))); this.jolt(0.25 + 0.5 * v + 0.2 * s.power, f.dir);
      this.audio.play(own, { gain: (0.45 + 0.5 * v) * body, at: f.point, bright: 0.6 + 0.4 * v, rate: sweet ? 0.93 : 1.04 }); this.things.sound(mat, "break", f.point, 0.55 + 0.5 * v, 1.08 - 0.13 * v - 0.12 * big);
      if (v > 0.45) this.things.sound(mat, "break", f.point, 0.3 * v, 0.72); this.audio.play("thump", { gain: (0.18 + 0.6 * v + 0.2 * s.power) * (sweet ? 1.3 : 1) * body, rate: sweet ? 0.86 : 1 }); this.things.rattle(f.point, v);
      s.followThrough(Math.max(0.4, tune("followThrough") - part.mass / (part.mass + this.weight * 9)));
    } else {
      this.things.sound(mat, "hit", f.point, 0.25 + 0.7 * Math.max(force * 0.7, Math.min(1, r.added))); this.audio.play(own, { gain: (0.15 + 0.7 * force) * body, at: f.point, bright: 0.4 + 0.6 * force }); if (heavy > 0.3) this.audio.play("thump", { gain: 0.7 * heavy * body });
      this.jolt(0.08 + 0.4 * heavy, f.dir); this.pause = Math.max(this.pause, 0.045 * heavy);
      if (tap || wasMass > this.weight * 5 || move !== "arc") s.bounce(); else s.followThrough(0.6);
    }
  }
  private jolt(amount: number, dir: THREE.Vector3): void { const k = tune("shake") * settings.shake * (settings.reducedMotion ? 0.15 : 1), l = dir.clone().transformDirection(this.camera.matrixWorldInverse); this.trauma = Math.min(1, this.trauma + amount * k); this.kick.x -= l.x * 0.02 * amount * k; this.kick.y += (l.y * 0.02 + 0.006) * amount * k; }

  // --- Time ---

  private step(): void {
    this.player.step(STEP); const s = this.swing;
    if (s.phase === "windup") { this.aim(); if (this.toolId === "hands" && s.kind === "swing" && s.charge > 0.8 && s.style.move === "punch") s.upgrade(SLAM); }
    const before = s.phase; s.step(STEP); const now = this.samples(s.current());
    if (s.phase === "swing" && before === "swing") {
      const v = this.hitSpeed(s.angle, s.tool.sweetSpot), k = Math.min(0.5, Math.max(0, (v - 5) / 34)) * (0.55 + 0.6 * s.power);
      const cutting = s.style.move !== "kick" ? s.tool.blade : undefined;
      if (cutting) { this.view.streak.push(this.bladePoint(cutting.from), this.bladePoint(cutting.to), 0.3 + 0.4 * Math.min(1, v / 14)); this.slice(now); }
      else if (k > 0.01 && s.style.move === "arc") this.view.streak.push(now[Math.floor(now.length * 0.35)], now[now.length - 1], k);
      if (this.prevSweep.length && !cutting) { const solids = !s.connected && s.angle > -0.7 && (!this.aimsAtThing || s.angle > 0.1), found = this.sweep(this.prevSweep, now, solids); if (found && s.hits < 9) this.land(found); }
    }
    this.prevSweep = now;
    this.clock += STEP; this.half = !this.half;
    if (!this.half) { const t0 = performance.now(); this.carry(); this.things.beforeStep(); this.world.step(this.things.events); this.shards.tick(this.clock); this.things.afterStep(this.clock, this.gravity * -1); this.physicsMs += performance.now() - t0; }
    if (this.wrecking && (this.wrecking.left -= STEP) < 0) this.endBall();
    const t = TOOLS[this.toolId]; if (t.kind === "cannon" && this.triggerDown && !this.held && this.clock > this.shotDue) { this.shotDue = this.clock + 1 / t.perSecond; const d = this.camera.getWorldDirection(new THREE.Vector3()), at = this.camera.getWorldPosition(new THREE.Vector3()).addScaledVector(d, 0.45); at.y -= 0.14; const b = this.make(t.item, at, undefined, d.multiplyScalar(t.speed).add(jitter(0.5))); if (b) { this.undoList.push(b); this.cannonBalls.push(b); } if (this.cannonBalls.length > 60) this.things.remove(this.cannonBalls.shift()!); this.audio.play("pop", { gain: 0.5 }); this.kick.y += 0.004; }
    if (t.kind === "throw" && !this.held && (this.rearm -= STEP) < 0 && !this.placing) { const id = t.items[Math.floor(Math.random() * t.items.length)]; if (this.things.ready(id)) { const at = this.holdSpot(0.2); this.loaded = this.make(id, at); if (!this.loaded) { this.rearm = 3; return; } this.take(this.loaded); this.undoList.push(this.loaded); if (this.undoList.length > 200) this.undoList.shift(); this.lower = 0.5; } }
    if (this.triggerDown && this.held) { const full = t.kind === "throw" && this.held === this.loaded ? t.chargeSeconds : 0.7; this.charge = Math.min(1, this.charge + STEP / full); }
  }
  /** True between physics steps, which happen on every second tick. */
  private half = false; private physicsMs = 0; private physicsLoad = 0; private tidyDue = 0;
  /** How far between the last two physics steps the picture is. */
  private get blend(): number { return Math.min(1, (this.acc + (this.half ? STEP : 0)) / PHYSICS_STEP); }
  /** Smoothness first: allows only as many moving pieces as this machine can manage without dropping frames. */
  private budget(real: number): void {
    this.physicsLoad += (this.physicsMs - this.physicsLoad) * 0.12; this.physicsMs = 0;
    if ((this.tidyDue -= real) > 0) { if (this.things.live.size > this.things.maxBodies * 1.4) this.things.tidy(real); return; } this.tidyDue = 0.15;
    const saving = settings.quality === "battery", most = isTouch ? 90 : saving ? 130 : 240, frame = saving ? 33 : this.refresh, room = frame * 0.32, t = this.things;
    if (this.physicsLoad > room) t.maxBodies = Math.max(45, Math.floor(Math.min(t.maxBodies, t.live.size) * 0.9)); else if (this.physicsLoad < room * 0.55) t.maxBodies = Math.min(most, t.maxBodies + 3);
    t.maxBodies = Math.min(most, t.maxBodies); t.pieceScale = saving || isTouch ? 0.7 : t.maxBodies < 110 ? 0.75 : 1; t.tidy(0.15);
  }
  private readonly cannonBalls: Thing[] = [];
  private holdSpot(size: number): THREE.Vector3 { const own = this.held === this.loaded; return new THREE.Vector3(own ? 0.24 : 0.02, (own ? -0.24 : -0.16) - size * 0.2 + 0.06 * this.charge, -(0.5 + size * (own ? 1.5 : 1.05)) + 0.2 * this.charge).applyMatrix4(this.camera.matrixWorld); }
  private carry(): void {
    const t = this.held; if (!t) return; if (!this.things.all.has(t)) { this.held = null; if (t === this.loaded) this.loaded = null; return; }
    const com = v3(t.body.worldCom()), to = this.holdSpot(Math.min(0.75, t.size)); to.y = Math.max(to.y, 0.08); const d = to.sub(com); if (d.length() > 1.6 && t !== this.loaded) { this.letGo(); return; }
    t.body.setLinvel(d.multiplyScalar(17).clampLength(0, 11), true); const q = new THREE.Quaternion().setFromAxisAngle(UP, this.player.yaw).multiply(this.holdTurn).multiply(t.q1.clone().invert()); if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w); t.body.setAngvel({ x: q.x * 22, y: q.y * 22, z: q.z * 22 }, true);
  }

  private updateView(alpha: number): void {
    const cam = this.camera, s = this.swing, n = this.time;
    if (this.replay.active) { cam.position.copy(this.freeCam.p); cam.rotation.set(this.freeCam.pitch, this.freeCam.yaw, 0, "YXZ"); cam.updateMatrixWorld(); return; }
    this.player.applyTo(cam, alpha);
    const t = this.trauma ** 2, w = (f: number, o: number) => Math.sin(n * f + o) * 0.6 + Math.sin(n * f * 1.73 + o * 2.1) * 0.4, active = s.phase === "windup" || s.phase === "swing" || s.phase === "recoil", roll = (s.style.turn ?? 0) * Math.PI * 2;
    const lean = settings.reducedMotion || !active || s.style.move !== "arc" ? 0 : THREE.MathUtils.clamp(s.angle / 2, -1, 1) * (s.kind === "tap" ? 0.1 : 0.45 + 0.75 * Math.max(s.charge, s.power)); this.lean += (lean - this.lean) * 0.16;
    cam.rotation.x += this.kick.y + t * 0.02 * w(61, 0) - this.lean * 0.05 * Math.sin(roll); cam.rotation.y += this.kick.x + t * 0.02 * w(53, 2) + this.lean * 0.045 * Math.cos(roll); cam.rotation.z += t * 0.028 * w(47, 4) + this.lean * 0.028 * Math.cos(roll);
    const fov = (innerWidth < innerHeight ? 78 : FOV) - (settings.reducedMotion ? 0 : this.punchFov); if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld(); this.view.rig.position.copy(cam.position); this.view.rig.quaternion.copy(cam.quaternion);
    const h = this.held ? { at: v3(this.held.body.worldCom()).applyMatrix4(cam.matrixWorldInverse), size: Math.min(0.32, this.held.size * 0.7) } : null, k = TOOLS[this.toolId].kind;
    const lit = this.view.update(s, n, this.lower, h, !this.placing && (k === "swing" || s.busyKick), Math.max(0, Math.min(0.05, n - this.viewTime))); this.viewTime = n;
    const quick = s.phase === "swing" ? Math.min(1, this.hitSpeed(s.angle, s.tool.sweetSpot) / 16) : 0; this.audio.hum(this.running && !this.replay.active ? lit * (0.13 + 0.2 * quick) : 0, 1 + 0.45 * quick); this.view.rig.updateMatrixWorld(true);
  }

  private frame(t: number): void {
    const passed = (t - this.last) / 1000 || 0, real = Math.min(0.1, passed);
    // Saving battery: 30 pictures a second in play, 8 while the clipboard is up.
    const gap = !this.running ? 0.12 : settings.quality === "battery" ? 1 / 31 : 0; if (gap && passed < gap && !this.manual) return;
    this.last = t; this.time += real; if (real > 0) { this.frameTimes.push(real * 1000); if (this.frameTimes.length > 1200) this.frameTimes.shift(); }
    const start = performance.now();
    if (this.replay.active) { this.fly(real); this.replay.update(real); this.chain.visible = false; }
    else if (this.running) {
      if (this.autoSlow > 0) this.autoSlow -= real; this.autoRest -= real;
      if (settings.autoSlow && !settings.reducedMotion && this.things.flurry > 9 && this.autoRest < 0) { this.autoSlow = 0.8; this.autoRest = 20; this.onNote?.("Slow motion"); }
      const goal = this.slow ? 0.18 : this.autoSlow > 0 ? 0.25 : 1; this.scale += (goal - this.scale) * Math.min(1, real * 14); this.audio.speed = this.scale;
      let dt = real * this.scale; if (this.pause > 0) { this.pause -= real; dt *= 0.12; }
      this.acc = Math.min(this.acc + dt, STEP * 5); /* if a frame is late, time slows a little; it never piles up */ while (this.acc >= STEP) { this.acc -= STEP; this.step(); }
      this.trauma = Math.max(0, this.trauma - real * 1.9); this.kick.multiplyScalar(Math.exp(-9 * real)); this.punchFov *= Math.exp(-5.5 * real); this.lower *= Math.exp(-9 * real);
      if ((this.surfacesDue -= dt) < 0) { this.surfacesDue = 0.4; this.chips.setSurfaces(this.things.surfaces()); this.things.dropUnsupported(); }
      this.chips.update(Math.min(dt, 0.033)); this.dust.update(dt); this.room.board.update(real); NOW.value = this.clock; this.budget(real); this.things.sync(this.blend); this.decals.update(); this.view.streak.update(dt); this.replay.record(this.clock); this.onCharge?.(this.held ? this.charge : this.swing.phase === "windup" ? this.swing.charge : 0);
      this.adapt(real);
    }
    this.updateView(this.acc / STEP); this.guides(); this.audio.listen(this.camera); this.renderer.info.reset(); this.pipeline.render(this.scene, this.camera, t / 1000); this.workMs = performance.now() - start;
  }
  private guides(): void {
    const k = TOOLS[this.toolId].kind, target = this.running && !this.replay.active && !this.placing && !this.held && (k === "drop" || k === "ball"); this.marker.visible = target; if (target) { const { at } = this.aimSpot(7); this.marker.position.set(clamp(at.x, 3.2), Math.max(0.02, at.y + 0.01), clamp(at.z, 2.8)); }
    if (this.placing) { const { at, normal } = this.aimSpot(4.2), g = this.placing.ghost, { hangs, strung } = ITEMS[this.placing.id], hang = hangs && !strung && Math.abs(normal.y) < 0.5; g.position.copy(at).addScaledVector(hang ? normal : UP, hang ? 0.022 : 0.004); g.quaternion.setFromAxisAngle(UP, hang ? Math.atan2(normal.x, normal.z) : this.placing.turn + this.player.yaw); if (hang) g.position.y -= 0.2; if (strung) g.position.y = 1.25; }
    const w = this.wrecking; this.chain.visible = !!w && !this.replay.active; if (w) { const b = w.ball.p1, d = w.top.clone().sub(b); this.chain.position.copy(b).addScaledVector(d, 0.5); this.chain.scale.y = d.length(); this.chain.quaternion.setFromUnitVectors(UP, d.normalize()); }
  }
  /** A safety net if the machine slows down later, say on battery: softens the picture, at most every few seconds. */
  private adapt(real: number): void {
    if (settings.quality !== "auto" || this.manual || document.hidden) return;
    this.recent.push(real * 1000); if (this.recent.length < 240) return;
    const s = this.recent.sort((a, b) => a - b), late = s[180]; this.recent = [];
    this.struggling = late > this.refresh * 1.4 ? this.struggling + 1 : 0;
    if (this.struggling >= 2 && this.pipeline.load > 0.62) { this.struggling = 0; this.pipeline.setLoad(Math.max(0.62, this.pipeline.load - 0.15)); }
  }
  private recent: number[] = []; private refresh = 16.8; private struggling = 0;
  /** For the on-screen readout: what the player is really getting. */
  readout(): string { const f = this.frameTimes.slice(-120), s = [...f].sort((a, b) => a - b), q = (p: number) => s[Math.floor(s.length * p)] ?? 0, size = this.pipeline.size; return `${Math.round(1000 / (q(0.5) || 1))} fps   slowest ${Math.round(q(0.99))} ms   ${size.x}x${size.y} ${this.pipeline.quality} (${this.drawCost.toFixed(1)} ms of ${this.refresh.toFixed(1)})   ${this.things.stats().bodies} moving parts`; }

  // --- Replay ---

  startReplay(): boolean { if (!this.replay.start()) { this.onNote?.("Break something first"); return false; } this.freeCam.p.copy(this.camera.position); this.freeCam.yaw = this.player.yaw; this.freeCam.pitch = this.player.pitch; const back = this.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize(); this.freeCam.p.addScaledVector(back, -0.5).add(new THREE.Vector3(back.z * -0.8, 0.25, back.x * 0.8)); this.things.crackGroup.visible = this.decals.mesh.visible = false; this.view.streak.mesh.visible = false; return true; }
  stopReplay(): void { this.replay.stop(); this.things.crackGroup.visible = this.decals.mesh.visible = true; this.player.releaseKeys(); }
  private fly(dt: number): void { const f = this.freeCam, m = this.player.wish(), e = new THREE.Euler(f.pitch, f.yaw, 0, "YXZ"); f.p.add(new THREE.Vector3(m.x, 0, -m.y).multiplyScalar(2.4 * dt).applyEuler(e)); f.p.set(clamp(f.p.x, 3.85), Math.min(3.25, Math.max(0.1, f.p.y)), clamp(f.p.z, 3.35)); }
  look(dx: number, dy: number): void { if (this.replay.active) { this.freeCam.yaw -= dx * 0.0021 * settings.sensitivity; this.freeCam.pitch = Math.max(-1.5, Math.min(1.5, this.freeCam.pitch - dy * 0.0021 * settings.sensitivity)); } else this.player.look(dx, dy); }

  /** Pictures of things for the order form and tool rack, rendered from the real models. */
  async portraits(ids: string[], size: number, done: (id: string, url: string) => void, model?: (id: string) => THREE.Object3D): Promise<void> {
    const rt = new THREE.WebGLRenderTarget(size, size, { samples: 4 }), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28, 1, 0.01, 40), key = new THREE.DirectionalLight("#fff3e0", 2.6), c = document.createElement("canvas"), buf = new Uint8Array(size * size * 4); c.width = c.height = size; key.position.set(2, 3, 3); scene.add(key); scene.environment = this.scene.environment; scene.environmentIntensity = 0.9; const x = c.getContext("2d")!;
    for (const id of ids) {
      if (!model) await this.things.load([id]); const g = model ? model(id) : this.things.preview(id, this.materials[0], this.materials[1], pieceGeometry), b = new THREE.Box3().setFromObject(g), s = b.getBoundingSphere(new THREE.Sphere()); scene.add(g); cam.position.copy(s.center).add(new THREE.Vector3(0.55, 0.42, 1).normalize().multiplyScalar(s.radius * (model ? 3.4 : 4.1))); cam.lookAt(s.center); await this.renderer.compileAsync(scene, cam); // other lights, other shaders: build them without stopping the game
      this.renderer.setRenderTarget(rt); this.renderer.setClearColor(0, 0); const bg = this.renderer.toneMappingExposure; this.renderer.clear(); this.renderer.render(scene, cam); this.renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf); this.renderer.setRenderTarget(null); this.renderer.toneMappingExposure = bg;
      const img = x.createImageData(size, size), enc = (v: number) => { const l = v / 255; return Math.min(255, 255 * (l <= 0.0031 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055)); };
      for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const o = ((size - 1 - j) * size + i) * 4, p = (j * size + i) * 4, a = buf[o + 3] / 255; for (let k = 0; k < 3; k++) img.data[p + k] = a ? enc(Math.min(255, buf[o + k] / a)) : 0; img.data[p + 3] = buf[o + 3]; }
      x.putImageData(img, 0, 0); done(id, c.toDataURL("image/webp", 0.85)); scene.remove(g); if (!model) g.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); await new Promise((r) => setTimeout(r));
    }
    rt.dispose();
  }

  toolPortraits(size: number, done: (id: string, url: string) => void): Promise<void> { const swing = Object.keys(TOOLS).filter((k) => TOOLS[k].kind === "swing"); return this.portraits(swing, size, done, (id) => this.view.portrait(id)); }

  // --- For tests ---
  /** Stop the clock and move time by hand, to look at single moments. */
  manual = false;
  advance(ms: number, slice = 1000 / 120): void { for (let left = ms; left > 0.01; left -= slice) this.frame(this.last + Math.min(slice, left)); }
  setRunning(on: boolean): void { this.running = on; if (on) this.audio.resume(); else { this.player.releaseKeys(); this.triggerDown = false; if (this.swing.phase === "windup") this.swing.cancel(); } }
  diagnostics(): Record<string, number | string> {
    const f = [...this.frameTimes].sort((a, b) => a - b), at = (q: number) => +(f[Math.floor(f.length * q)] ?? 0).toFixed(2), i = this.renderer.info;
    return { ...this.things.stats(), p50: at(0.5), p95: at(0.95), p99: at(0.99), max: at(0.9999), workMs: +this.workMs.toFixed(2), fractureMs: +this.things.lastFractureMs.toFixed(1), draws: i.render.calls, tris: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, quality: this.pipeline.quality };
  }
}

const EMBER = new THREE.Color(), SMOKE = new THREE.Color("#4a4744");
const AIM_BALL = new RAPIER.Ball(0.07), GRAB_BALL = new RAPIER.Ball(0.05), NO_TURN = { x: 0, y: 0, z: 0, w: 1 }, UP = new THREE.Vector3(0, 1, 0);
const v3 = (v: { x: number; y: number; z: number }) => new THREE.Vector3(v.x, v.y, v.z);
const rnd = (s: number) => (Math.random() * 2 - 1) * s;
const clamp = (x: number, m: number) => Math.max(-m, Math.min(m, x));
const turnQuat = (t: number): SavedThing["q"] => { const a = (t * Math.PI) / 4; return [0, Math.sin(a), 0, Math.cos(a)]; };
const distanceToWall = (p: THREE.Vector3, d: THREE.Vector3) => Math.min(d.x ? (Math.sign(d.x) * (ROOM.w / 2) - p.x) / d.x : 99, d.z ? (Math.sign(d.z) * (ROOM.d / 2) - p.z) / d.z : 99);
