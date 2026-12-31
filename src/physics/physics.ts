import RAPIER from "@dimforge/rapier3d-simd-compat";

export { RAPIER };
/** Swings and walking are worked out this often... */
export const STEP = 1 / 120;
/** ...and the physics of loose things half as often, which looks the same and costs half as much. */
export const PHYSICS_STEP = 1 / 60;
export const GRAVITY = 9.81;

const WORLD = 1, ITEM = 2, DEBRIS = 4, PLAYER = 8, CHUNK = 16;
const groups = (member: number, collides: number) => (member << 16) | collides;
export const GROUPS = {
  world: groups(WORLD, 0xffff),
  item: groups(ITEM, 0xffff),
  debris: groups(DEBRIS, WORLD | ITEM | CHUNK),
  chunk: groups(CHUNK, WORLD | ITEM | DEBRIS | CHUNK),
  player: groups(PLAYER, WORLD | ITEM),
  grab: groups(0xffff, ITEM | CHUNK | DEBRIS),
  toolSweep: groups(0xffff, WORLD | ITEM | CHUNK),
  aim: groups(0xffff, WORLD | ITEM | CHUNK),
};

export async function createWorld(): Promise<RAPIER.World> {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  world.timestep = PHYSICS_STEP;
  world.integrationParameters.numSolverIterations = 3;
  return world;
}

export function addBox(world: RAPIER.World, c: readonly [number, number, number], half: readonly [number, number, number]): RAPIER.Collider {
  return world.createCollider(RAPIER.ColliderDesc.cuboid(...half).setTranslation(...c).setFriction(0.7).setRestitution(0.1).setCollisionGroups(GROUPS.world));
}
