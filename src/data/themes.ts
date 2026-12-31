import type { BoardStyle, PaintId } from "../render/paints";

/** A surface: a photographed or painted material, its real size in metres, and a tint. */
export interface Skin { photo?: string; /** Keep only the photo's relief, under a fresh coat of paint. */ painted?: boolean; paint?: PaintId; size: number; tint?: string; shine?: number; metal?: number }
type V = [number, number, number];
export interface LightDef { at: V; to?: V; colour: string; power: number; angle?: number }
export interface ThemeDef {
  floor: Skin; wall: Skin; ceiling: Skin; accent?: Skin;
  /** Panelling round the lower wall, with its height. */
  dado?: Skin & { height: number };
  /** Tiles across the back wall between these heights. */
  splash?: Skin & { from: number; to: number };
  skirting: string; cornice?: string;
  hdr: "empty_warehouse_01" | "lebombo" | "neon_photostudio"; ambient: number; sky: string; ground: string; sun: number;
  /** The first light casts the shadows. Always four, so no shader ever has to be rebuilt. */
  lights: [LightDef, LightDef, LightDef, LightDef]; wash: LightDef;
  fixture: "warehouse" | "globe" | "panel" | "fabric" | "tube" | "spot";
  windows?: { view: "garden" | "city" | "dusk"; wall: "left" | "right"; z: number[]; w: number; h: number; y: number; frame: string; dressing: "none" | "curtains" | "blinds"; cloth?: string }[];
  board: { style: BoardStyle; at: V; scale?: number }; notice?: boolean; rug?: { at: [number, number]; w: number; d: number };
  extras?: ("beams" | "cables" | "pipes" | "picturerail")[];
  /** What comes off the walls when you hit them, and how it feels underfoot. */
  crumbs: string[]; dust: string; softStep?: boolean; woodFloor?: boolean;
}

export const THEMES: Record<string, ThemeDef> = {
  break: {
    floor: { photo: "concrete_floor_worn_001", size: 2.2, tint: "#c9c4bb" }, wall: { photo: "concrete_wall_007", size: 2.6, tint: "#c4c8c8" }, ceiling: { photo: "concrete_wall_007", size: 2.6, tint: "#c4c8c8" }, skirting: "#2e3130",
    hdr: "empty_warehouse_01", ambient: 0.55, sky: "#d5dde4", ground: "#7a7168", sun: 0.75, fixture: "warehouse",
    lights: [{ at: [0.35, 2.5, -0.15], to: [0.12, 0, -0.4], colour: "#ffe9cf", power: 40 }, { at: [-2.5, 2.55, -0.6], colour: "#ffd9a8", power: 40 }, { at: [2.5, 2.55, -0.6], colour: "#ffd9a8", power: 40 }, { at: [0, 2.55, 2.1], colour: "#ffd9a8", power: 34 }], wash: { at: [-0.2, 3.2, -1.7], to: [-0.2, 2.2, -3.5], colour: "#ffe7c8", power: 26 },
    board: { style: "safety", at: [-0.72, 2.3, -3.488] }, notice: true, crumbs: ["#8a877f", "#a9a498"], dust: "#b9b3a7",
  },
  kitchen: {
    floor: { paint: "chequer", size: 1.6, shine: 0.9 }, wall: { photo: "plastered_wall_04", painted: true, size: 2.4, tint: "#e9dfc8" }, ceiling: { paint: "plain", size: 1, tint: "#f6f3ea" }, splash: { paint: "metro", size: 0.62, from: 0.9, to: 1.52 }, skirting: "#f3efe4", cornice: "#f6f2e8",
    hdr: "lebombo", ambient: 0.5, sky: "#eaf2fa", ground: "#efe9dd", sun: 0.95, fixture: "globe",
    lights: [{ at: [0.5, 2.35, -0.55], to: [0.1, 0, -0.75], colour: "#ffeccf", power: 24 }, { at: [-0.5, 2.35, -0.55], to: [-0.3, 0, -0.6], colour: "#ffeccf", power: 16 }, { at: [-3.5, 2.9, 0.9], to: [-0.6, 0, 0.1], colour: "#eaf4ff", power: 62, angle: 1.0 }, { at: [1.8, 3.1, 1.9], to: [1.6, 0, 0.6], colour: "#fff1da", power: 30 }], wash: { at: [0, 3.3, -1.4], to: [0, 1.5, -3.5], colour: "#fff0d8", power: 22 },
    windows: [{ view: "garden", wall: "left", z: [-1.2, 1.1], w: 1.7, h: 1.45, y: 1.02, frame: "#f7f4ec", dressing: "none" }],
    board: { style: "chalk", at: [0, 2.83, -3.488], scale: 0.86 }, crumbs: ["#f1ede2", "#d8d2c4"], dust: "#ece7db",
  },
  grandma: {
    floor: { photo: "herringbone_parquet", size: 1.8, tint: "#e8cfae", shine: 0.35 }, wall: { paint: "wallpaper", size: 1.35 }, ceiling: { paint: "plain", size: 1, tint: "#fff6e4" }, dado: { paint: "panelling", size: 0.62, height: 0.93, tint: "#6b4226" }, skirting: "#54321c", cornice: "#efe4cc",
    hdr: "lebombo", ambient: 0.42, sky: "#ffe6c2", ground: "#b89670", sun: 0.9, fixture: "fabric",
    lights: [{ at: [0.2, 2.45, -0.3], to: [0, 0, -0.5], colour: "#ffd29a", power: 30 }, { at: [-3.1, 1.75, -2.6], to: [-2.6, 0, -2.0], colour: "#ffbf7a", power: 11, angle: 1.3 }, { at: [3.1, 1.75, -2.6], to: [2.6, 0, -2.0], colour: "#ffbf7a", power: 11, angle: 1.3 }, { at: [-3.4, 2.7, 1.2], to: [-0.4, 0, 0.6], colour: "#ffe9c6", power: 42, angle: 0.95 }], wash: { at: [0, 3.1, -1.5], to: [0, 1.6, -3.5], colour: "#ffdcae", power: 13 },
    windows: [{ view: "garden", wall: "left", z: [1.2], w: 1.5, h: 1.6, y: 1.0, frame: "#efe6d2", dressing: "curtains", cloth: "#8c3b45" }], rug: { at: [0, -0.2], w: 3.7, d: 2.6 }, extras: ["picturerail"],
    board: { style: "stitch", at: [0, 2.72, -3.488], scale: 0.68 }, crumbs: ["#d9cdb0", "#efe6d2", "#b5686c"], dust: "#e6dcc6", woodFloor: true,
  },
  office: {
    floor: { paint: "carpetTiles", size: 1 }, wall: { photo: "plastered_wall_04", painted: true, size: 2.4, tint: "#eef0f0" }, accent: { photo: "plastered_wall_04", painted: true, size: 2.4, tint: "#3f7f93" }, ceiling: { paint: "ceilingTiles", size: 0.6 }, skirting: "#4a5157",
    hdr: "lebombo", ambient: 0.5, sky: "#f2f7ff", ground: "#dfe3e6", sun: 1.0, fixture: "panel",
    lights: [{ at: [0, 3.3, -0.5], to: [0, 0, -0.6], colour: "#f4f8ff", power: 40, angle: 1.2 }, { at: [-2.5, 3.3, -0.8], colour: "#f4f8ff", power: 34, angle: 1.2 }, { at: [2.5, 3.3, -0.8], colour: "#f4f8ff", power: 34, angle: 1.2 }, { at: [0, 3.3, 2.0], colour: "#f4f8ff", power: 34, angle: 1.2 }], wash: { at: [0, 3.2, -1.6], to: [0, 1.8, -3.5], colour: "#ffffff", power: 18 },
    windows: [{ view: "city", wall: "left", z: [-1.6, 0.3, 2.2], w: 1.75, h: 1.75, y: 0.95, frame: "#5b636a", dressing: "blinds" }],
    board: { style: "memo", at: [-0.1, 2.5, -3.488], scale: 0.9 }, crumbs: ["#e9ebeb", "#c9cfd2"], dust: "#e8eaea", softStep: true,
  },
  electronics: {
    floor: { photo: "metal_plate", size: 1.3, tint: "#b4c0d0", metal: 0.35 }, wall: { photo: "corrugated_iron_02", size: 1.9, tint: "#a9b8cc", metal: 0.25 }, ceiling: { photo: "corrugated_iron_02", size: 1.9, tint: "#4e5662", metal: 0.4 }, skirting: "#15181d",
    hdr: "neon_photostudio", ambient: 0.8, sky: "#8f9ee0", ground: "#5a3868", sun: 1.1, fixture: "tube",
    lights: [{ at: [0.1, 3.1, -0.3], to: [0, 0, -0.6], colour: "#dbe6ff", power: 60, angle: 1.2 }, { at: [-3.3, 2.6, -1.4], to: [-1.6, 0, -1.2], colour: "#ff3fa4", power: 58, angle: 1.2 }, { at: [3.3, 2.6, -1.4], to: [1.6, 0, -1.2], colour: "#26c9ff", power: 58, angle: 1.2 }, { at: [0, 3.1, 2.2], colour: "#b9a5ff", power: 26, angle: 1.1 }], wash: { at: [0, 2.9, -2.2], to: [0, 2.1, -3.5], colour: "#c05bff", power: 20 },
    board: { style: "neon", at: [0, 2.6, -3.47], scale: 0.95 }, extras: ["cables", "beams"], crumbs: ["#6d7787", "#3d434e"], dust: "#8a90a0",
  },
  empty: {
    floor: { photo: "laminate_floor_02", size: 2.2, tint: "#f1e6d6", shine: 0.4 }, wall: { photo: "plastered_wall_04", painted: true, size: 2.4, tint: "#fbfbf9" }, ceiling: { paint: "plain", size: 1, tint: "#fbfbf9" }, skirting: "#ffffff",
    hdr: "lebombo", ambient: 0.5, sky: "#ffffff", ground: "#efebe4", sun: 0.85, fixture: "spot",
    lights: [{ at: [0.6, 3.15, 0.3], to: [0, 0, -0.6], colour: "#fff6e8", power: 42 }, { at: [-2.4, 3.15, -0.4], to: [-2.6, 0.8, -2.2], colour: "#fff6e8", power: 30 }, { at: [2.4, 3.15, -0.4], to: [2.6, 0.8, -2.2], colour: "#fff6e8", power: 30 }, { at: [0, 3.15, 2.2], colour: "#fff6e8", power: 28 }], wash: { at: [0, 3.2, -1.4], to: [0, 1.6, -3.5], colour: "#ffffff", power: 9 },
    board: { style: "plaque", at: [2.6, 1.6, -3.488], scale: 0.42 }, crumbs: ["#f4f3ef", "#dcdad3"], dust: "#f1f0ec", woodFloor: true,
  },
};
