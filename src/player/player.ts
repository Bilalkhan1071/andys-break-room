import * as THREE from "three";
import { settings } from "../core/settings";
import { GRAVITY, GROUPS, RAPIER } from "../physics/physics";

const EYE = 1.66, HALF = 0.55, RADIUS = 0.27;

export class Player {
  readonly position = new THREE.Vector3(0, HALF + RADIUS + 0.02, 0.78);
  yaw = 0;
  pitch = -0.44;
  readonly velocity = new THREE.Vector3();
  onStep: (() => void) | null = null;
  private readonly keys = new Set<string>();
  private readonly body: RAPIER.RigidBody;
  private readonly collider: RAPIER.Collider;
  private readonly ctrl: RAPIER.KinematicCharacterController;
  private readonly prev = this.position.clone();
  private fall = 0;
  private grounded = true;
  private stride = 0;

  constructor(world: RAPIER.World) {
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(this.position.x, this.position.y, this.position.z));
    this.collider = world.createCollider(RAPIER.ColliderDesc.capsule(HALF, RADIUS).setCollisionGroups(GROUPS.player), this.body);
    this.ctrl = world.createCharacterController(0.015);
    this.ctrl.enableAutostep(0.25, 0.15, false); this.ctrl.enableSnapToGround(0.2);
    this.ctrl.setApplyImpulsesToDynamicBodies(true); this.ctrl.setCharacterMass(55);
  }

  /** Analogue walking for touch, -1 to 1. */
  readonly stick = new THREE.Vector2();
  key(code: string, down: boolean): void { if (down) this.keys.add(code); else this.keys.delete(code); }
  private on(...c: string[]): number { return c.some((x) => this.keys.has(x)) ? 1 : 0; }
  /** x: right, y: forward. */
  wish(): THREE.Vector2 { const k = settings.keys; return WISH.set(this.on(k.right, "ArrowRight") - this.on(k.left, "ArrowLeft") + this.stick.x, this.on(k.forward, "ArrowUp") - this.on(k.back, "ArrowDown") + this.stick.y); }
  feet(): THREE.Vector3 { return this.position.clone().setY(0.02); }
  /** Back to the doorway, facing in. */
  enter(): void { this.position.set(0, HALF + RADIUS + 0.02, 0.78); this.prev.copy(this.position); this.velocity.set(0, 0, 0); this.fall = 0; this.body.setTranslation(this.position, true); this.yaw = 0; this.pitch = -0.42; }
  releaseKeys(): void { this.keys.clear(); }

  look(dx: number, dy: number): void {
    const k = 0.0021 * settings.sensitivity;
    this.yaw -= dx * k;
    this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - dy * k));
  }

  step(dt: number): void {
    const { x: r, y: f } = this.wish();
    const speed = (this.on(settings.keys.run, "ShiftRight") ? 4 : 2.5) / Math.max(1, Math.hypot(f, r));
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const k = 1 - Math.exp(-11 * dt);
    this.velocity.x += ((-sin * f + cos * r) * speed - this.velocity.x) * k;
    this.velocity.z += ((-cos * f - sin * r) * speed - this.velocity.z) * k;
    if (this.grounded) this.fall = this.on(settings.keys.jump) ? 3.1 : -0.5; else this.fall -= GRAVITY * dt;
    this.ctrl.computeColliderMovement(this.collider, { x: this.velocity.x * dt, y: this.fall * dt, z: this.velocity.z * dt }, undefined, GROUPS.player);
    const m = this.ctrl.computedMovement();
    this.grounded = this.ctrl.computedGrounded();
    this.prev.copy(this.position);
    this.position.add(m as THREE.Vector3);
    this.body.setNextKinematicTranslation(this.position);
    const moved = Math.hypot(m.x, m.z);
    if (this.grounded) this.stride += moved;
    if (this.stride > 0.78) { this.stride = 0; this.onStep?.(); }
  }

  applyTo(cam: THREE.PerspectiveCamera, alpha: number): void {
    cam.position.lerpVectors(this.prev, this.position, alpha);
    const bob = settings.reducedMotion ? 0 : Math.min(1, Math.hypot(this.velocity.x, this.velocity.z) / 2.5);
    cam.position.y += EYE - HALF - RADIUS - 0.012 * bob * (1 - Math.cos((this.stride / 0.78) * Math.PI * 2));
    cam.rotation.set(this.pitch, this.yaw, 0, "YXZ");
  }
}
const WISH = new THREE.Vector2();
