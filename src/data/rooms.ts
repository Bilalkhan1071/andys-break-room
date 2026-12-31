/** Rooms are lists of [item, x, y, z, turn in quarter-turns]. y is what it stands on. */
export type Placement = readonly [item: string, x: number, y: number, z: number, turn?: number];
export interface RoomDef { name: string; note: string; items: Placement[] }

const D = 0.863, O = 0.743, T = 0.753, ST = 0.603, /** Marble island and worktops. */ IS = 0.915, U = 0.905;
const wall = -3.48;
const shelved = (x: number, z: number, turn: number, rows: readonly (readonly (readonly [string, number])[])[]): Placement[] => {
  const a = (turn * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a);
  return [["bookshelf", x, 0.004, z, turn], ...rows.flatMap((row, r) => row.map(([id, along]): Placement => [id, x + c * along, 0.0845 + r * 0.4, z - s * along, turn]))];
};
const books = (from: number, n: number): [string, number][] => { const out: [string, number][] = []; let x = from; for (let i = 0; i < n; i++) { const [id, w] = ([["bookRed", 0.032], ["bookBlue", 0.045], ["bookGreen", 0.026]] as const)[(i * 7 + n) % 3]; out.push([id, x + w / 2]); x += w + 0.003; } return out; };
const stack = (id: string, x: number, y: number, z: number, n: number, step: number): Placement[] => Array.from({ length: n }, (_, i) => [id, x, y + i * step, z, (i * 0.37) % 4] as const);

export const ROOMS: Record<string, RoomDef> = {
  break: { name: "The Break Room", note: "A bit of everything", items: [
    ["desk", 0, 0.003, -0.5], ["vaseBlue", 0, D, -0.5], ["wineGlass", -0.3, D, -0.42], ["wineGlass", -0.36, D, -0.58], ["mugRed", 0.32, D, -0.4, 0.4],
    ["deskLong", -2.55, 0.003, -1.5, 1], ["monitor", -2.6, O, -1.75, 1.1], ["keyboard", -2.32, O, -1.7, 1], ["printer", -2.6, O, -1.08, 1], ["phone", -2.32, O, -1.35, 1.2], ["tower", -3.1, 0.003, -0.5, 1],
    ["table", 2.35, 0.003, -1.6, 1], ["watermelon", 2.35, T, -1.62, 0.3], ["plate", 2.2, T, -2, 0], ["bowl", 2.2, T + 0.012, -2, 0], ["plate", 2.5, T, -1.2, 0], ["bottleWine", 2.6, T, -1.9], ["bottleBeer", 2.55, T, -1.42], ["bottleBeer", 2.1, T, -1.32],
    ["vending", -0.25, 0.003, -3.12, 0], ["filingCabinet", -1.2, 0.003, -3.2, 0], ["cat", -1.2, 1.066, -3.18, 0.1],
    ...shelved(1.35, -3.3, 0, [[...books(-0.42, 9), ["cat", 0.25]], [["bowl", -0.27], ...books(-0.05, 12)], [["bowl", 0.24], ["mugTeal", -0.3], ["mugWhite", -0.16]], [["bottleWine", 0.28], ...books(-0.42, 11)]]),
    ["tv", 3.1, 0.003 + ST, -3.0, -0.5], ["sideTable", 3.1, 0.003, -3.0, 0], ["lamp", -2.7, 0.003, -2.95], ["wallClock", -2.1, 2.05, wall], ["gnome", 3.35, 0.003, 0.35, -1.2], ["bust", 3.1, 0.463, 1.3, -1], ["crate", 3.1, 0.003, 1.3, 0.1],
    ["chair", -1.45, 0.003, -1.35, 1.1], ["chair", 1.55, 0.003, -1.1, -1.2], ["window", -3.2, 0.003, 1.3, 1], ["drywall", 2.6, 0.003, 2.75, 0.3], ["brickWall", -2.5, 0.003, 2.7, 1.72], ["mirror", 3.96, 1.0, -0.6, -1], ["pinata", 1.5, 1.25, 1.4, 0.4],
  ] },
  office: { name: "Office Monday", note: "Nobody wants to be here", items: [
    ["deskLong", 0, 0.003, -0.7], ["monitor", -0.3, O, -0.85], ["monitor", 0.32, O, -0.85, -0.15], ["keyboard", 0, O, -0.5], ["mugWhite", 0.6, O, -0.48], ["phone", -0.55, O, -0.48, 0.1], ["tower", -1.05, 0.003, -0.75], ["partition", 0, 0.003, -1.32],
    ["deskLong", -2.55, 0.003, -2.4, 0], ["monitor", -2.8, O, -2.5], ["keyboard", -2.75, O, -2.2], ["printer", -2.1, O, -2.4], ["partition", -2.55, 0.003, -1.72], ["chair", -2.5, 0.003, -3.05, 0],
    ["deskLong", 2.75, 0.003, -1.6, -1], ["monitor", 2.85, O, -1.85, -1], ["keyboard", 2.55, O, -1.85, -1], ["deskLamp", 2.85, O, -1.15], ["mugRed", 2.5, O, -1.2], ["tower", 3.3, 0.003, -0.5, -1], ["chair", 1.95, 0.003, -1.6, 1], ["partition", 2.75, 0.003, -2.62],
    ["whiteboard", 1.75, 1.35, wall], ["filingCabinet", 0.75, 0.003, -3.2], ["filingCabinet", 1.2, 0.003, -3.2], ["plant", 0.75, 1.066, -3.2], ["plant", -3.55, 0.003, -3.05], ["plant", 3.5, 0.003, 0.5], ["waterCooler", -1.05, 0.003, -3.25], ["vending", 3.35, 0.003, -3.12, -0.15], ["wallClock", -1.05, 2.45, wall],
    ["chair", 0, 0.003, 0.15, 2], ["glassDoor", 2.4, 0.003, 2.2, -0.4], ["bookshelf", 3.8, 0.004, 1.6, -1],
  ] },
  grandma: { name: "Grandma's Cabinet", note: "Don't touch anything", items: [
    ["fireplace", 0, 0.003, -3.32], ["mirror", 0, 1.44, wall], ["vaseCeladon", -0.62, 1.345, -3.28], ["cat", 0.6, 1.345, -3.28, 0.1], ["teapot", 0.24, 1.345, -3.27], 
    ...shelved(-1.75, -3.3, 0, [[["plate", -0.28], ["plate", 0.02], ["plate", 0.3]], [["bowl", -0.3], ["teapot", 0.02], ["bowl", 0.3]], [["wineGlass", -0.36], ["wineGlass", -0.24], ["wineGlass", -0.12], ["wineGlass", 0], ["wineGlass", 0.12], ["wineGlass", 0.24], ["wineGlass", 0.36]], [["mugRed", -0.3], ["mugWhite", -0.15], ["cat", 0.15]]]),
    ...shelved(1.75, -3.3, 0, [books(-0.42, 16), [["bowl", -0.3], ["bowl", -0.1], ["mugWhite", 0.12], ["mugRed", 0.28]], books(-0.42, 13), [["plate", -0.25], ["mugTeal", 0], ["plate", 0.27]]]),
    ["sideTable", 0, 0.003, -0.6], ["vaseBlue", 0, ST, -0.6], ["armchair", -1.35, 0.003, -0.95, 0.55], ["armchair", 1.35, 0.003, -0.95, -0.55], ["grandfatherClock", 2.85, 0.003, -3.28], ["lamp", -2.75, 0.003, -3.1],
    ["table", -2.75, 0.003, -1.55, 1], ["teapot", -2.75, T, -1.5, 0.3], ["mugWhite", -2.5, T, -1.25], ["mugRed", -2.55, T, -1.8], ["plate", -2.9, T, -1.9], ["wineGlass", -2.9, T, -1.15], ["chair", -1.95, 0.003, -1.75, 1],
    ["sideTable", 3.3, 0.003, -1.9], ["tv", 3.3, ST, -1.9, -0.9], ["sideTable", 3.3, 0.003, -0.4], ["deskLamp", 3.3, ST, -0.4], ["paintingSea", 3.975, 1.5, -1.0, -1], ["paintingField", 3.975, 1.45, 0.35, -1], ["paintingField", -3.975, 1.5, -1.6, 1], ["bust", 3.2, 0.603, 1.2, -1], ["sideTable", 3.2, 0.003, 1.2], ["gnome", 2.35, 0.003, -2.35, -0.2], ["piano", 1.4, 0.003, 3.05, 2],
  ] },
  kitchen: { name: "Kitchen Meltdown", note: "Order up. And over", items: [
    ["kitchenIsland", 0, 0.003, -0.75], ["watermelon", 0, IS, -0.8], ...stack("plate", -0.55, IS, -0.8, 4, 0.0175), ...stack("bowl", 0.52, IS, -0.6, 3, 0.034), ["wineGlass", 0.32, IS, -1.0], ["wineGlass", 0.48, IS, -1.02], ["bottleWine", -0.25, IS, -1.02], ["vaseCeladon", 0.8, IS, -0.95],
    ["stool", -0.55, 0.003, 0.05], ["stool", 0.55, 0.003, 0.05], ["kitchenUnit", -2.7, 0.003, -3.18], ["kitchenUnit", -1.79, 0.003, -3.18], ["cooker", -0.88, 0.003, -3.18], ["kitchenUnit", 0.03, 0.003, -3.18], ["kitchenUnit", 0.94, 0.003, -3.18], ["kitchenUnit", 1.85, 0.003, -3.18], ["fridge", 2.8, 0.003, -3.14],
    ["wallCupboard", -2.7, 1.54, -3.325], ["wallCupboard", -1.79, 1.54, -3.325], ["cookerHood", -0.88, 1.6, -3.26], ["wallCupboard", 0.03, 1.54, -3.325], ["wallCupboard", 0.94, 1.54, -3.325], ["wallCupboard", 1.85, 1.54, -3.325],
    ["microwave", -2.65, U, -3.2], ["mugRed", -1.95, U, -3.1], ["mugWhite", -1.8, U, -3.1], ["mugTeal", -1.65, U, -3.1], ["teapot", 0.05, U, -3.12, 0.2], ["bottleWine", 0.75, U, -3.25], ["bottleBeer", 0.88, U, -3.25], ["bottleBeer", 1.0, U, -3.25], ...stack("bowl", 1.3, U, -3.15, 3, 0.034), ["plate", 1.85, U, -3.1],
    ["table", -2.6, 0.003, 0.3, 1], ["vaseBlue", -2.6, T, 0.3], ["plate", -2.6, T, -0.05], ["plate", -2.6, T, 0.7], ["wineGlass", -2.35, T, -0.1], ["wineGlass", -2.35, T, 0.72], ["chair", -1.75, 0.003, 0.3, 1], ["chair", -2.6, 0.003, 1.35, 2],
    ...shelved(3.8, -0.8, -1, [[["bottleWine", -0.36], ["bottleWine", -0.24], ["bottleBeer", -0.1], ["bottleBeer", 0], ["bottleWine", 0.14]], [["bowl", -0.3], ["bowl", -0.08], ["mugRed", 0.12], ["mugTeal", 0.24]], [["plate", -0.26], ["plate", 0.02], ["plate", 0.3]], [["wineGlass", -0.3], ["wineGlass", -0.15], ["wineGlass", 0], ["wineGlass", 0.15]]]),
    ["plant", 3.55, 0.003, 0.45], ["paintingField", 3.975, 1.45, 1.3, -1], ["crate", 2.9, 0.003, 1.6, 0.2], ["watermelon", 2.9, 0.463, 1.6], ["wallClock", 2.8, 2.35, wall],
  ] },
  electronics: { name: "Electronics Graveyard", note: "Warranty void", items: [
    ["deskLong", 0, 0.003, -0.8], ["tv", -0.42, O, -0.8], ["microwave", 0.4, O, -0.85], ["phone", 0, O, -0.5], ["crate", -1.5, 0.003, -1.5], ["tv", -1.5, 0.463, -1.5, 0.2], ["crate", 1.5, 0.003, -1.5], ["monitor", 1.5, 0.463, -1.5, -0.2],
    ["serverRack", -1.6, 0.003, -3.12], ["serverRack", -0.95, 0.003, -3.12], ["serverRack", -0.3, 0.003, -3.12], ["arcadeMachine", 0.65, 0.003, -3.05], ["arcadeMachine", 1.4, 0.003, -3.05], ["arcadeMachine", 2.15, 0.003, -3.05, -0.1],
    ["deskLong", -3.0, 0.003, -1.4, 1], ["monitor", -3.05, O, -1.8, 1], ["monitor", -3.05, O, -1.1, 1], ["keyboard", -2.75, O, -1.75, 1], ["keyboard", -2.75, O, -1.1, 1], ["deskLong", 3.0, 0.003, -1.2, -1], ["printer", 3.0, O, -1.6, -1], ["printer", 3.0, O, -0.85, -1],
    ["tower", -2.55, 0.003, -3.1], ["tower", -2.85, 0.003, -3.1], ["tower", -2.7, 0.428, -3.1], ["tv", 3.2, 0.003, -3, -0.3], ["tv", 3.2, 0.473, -3, -0.2], ["vending", -3.45, 0.003, 0.9, 1], ["lamp", 3.5, 0.003, -2.2], ["guitarItem", 2.6, 0.003, 0.6], ["tv", 2.8, 0.003, 1.9, -1.4], ["microwave", -2.9, 0.003, 2.4, 0.8],
  ] },
  empty: { name: "White Studio", note: "Bring your own", items: [["desk", 0, 0.003, -0.5]] },
};
export type RoomId = string;
