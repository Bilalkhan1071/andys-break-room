/** Surfaces. One shader draws them all from this table, so hundreds of different things share one draw call. */
export type LayerId =
  | "white" | "vaseBlue" | "vaseGreen" | "vaseRed" | "plywood" | "walnut" | "planks" | "brick" | "metal" | "greenMetal" | "speckle" | "melon" | "pinata"
  | "spreadsheet" | "noSignal" | "phone" | "vending" | "board" | "plate" | "books" | "keys" | "label" | "can" | "piano" | "guitar" | "marble" | "shaker" | "oven" | "fabric" | "paintingSea" | "paintingField" | "clockface" | "whiteboard" | "server" | "arcade" | "floralCloth"
  | "gnome" | "bust" | "cat" | "tv" | "microwave" | "clock" | "chair" | "duck" | "wrench";

export interface Look {
  layer: LayerId; tint: string; rough: number; metal?: number;
  /** Texture repeats per metre on box shapes. */
  scale?: number;
  /** Broken interior: two shades and how they mix. */
  inner?: [string, string]; grain?: "clay" | "wood" | "melon";
  /** Strength of surface relief taken from the picture. */
  bump?: number;
  glow?: number;
  /** Drawn with the see-through pass. */
  glass?: boolean;
}
const L = <T extends Record<string, Look>>(t: T): Record<keyof T, Look> => t;
const wood: Pick<Look, "inner" | "grain"> = { inner: ["#b98a55", "#e6c698"], grain: "wood" }, clay: Pick<Look, "inner" | "grain"> = { inner: ["#9e8a70", "#dbccb2"], grain: "clay" };
const plastic = (tint: string, rough = 0.5): Look => ({ layer: "speckle", tint, rough, scale: 6, inner: [tint, tint], bump: 0.3 });
const metal = (tint: string, rough = 0.42, m = 0.55): Look => ({ layer: "metal", tint, rough, metal: m, scale: 1.2, bump: 0.25 });
const mesh = (layer: LayerId, rough: number, rest: Partial<Look> = {}): Look => ({ layer, tint: "#ffffff", rough, bump: 0.6, ...clay, ...rest });

export const LOOKS = L({
  vaseBlue: { layer: "vaseBlue", tint: "#d6d6d6", rough: 0.17, ...clay }, vaseGreen: { layer: "vaseGreen", tint: "#d6d6d6", rough: 0.17, ...clay }, vaseRed: { layer: "vaseRed", tint: "#d6d6d6", rough: 0.17, ...clay },
  china: { layer: "plate", tint: "#dcdcdc", rough: 0.16, ...clay }, mugRed: { layer: "white", tint: "#a8322a", rough: 0.2, ...clay }, mugWhite: { layer: "white", tint: "#d8d5cc", rough: 0.2, ...clay }, mugTeal: { layer: "white", tint: "#2d6f73", rough: 0.2, ...clay },
  plywood: { layer: "plywood", tint: "#e2dccf", rough: 0.6, scale: 1.1, bump: 0.5, ...wood }, walnut: { layer: "walnut", tint: "#a3a89a", rough: 0.45, scale: 1.3, bump: 0.5, inner: ["#7a4e2c", "#b78354"], grain: "wood" },
  planks: { layer: "planks", tint: "#c2cdb8", rough: 0.8, scale: 1.2, bump: 0.8, ...wood }, paintedWood: { layer: "white", tint: "#c9c2ae", rough: 0.55, ...wood },
  brick: { layer: "speckle", tint: "#9c4a34", rough: 0.92, scale: 5, bump: 1.4, inner: ["#8a3d2a", "#c0705a"], grain: "clay" },
  drywall: { layer: "white", tint: "#cfcbbd", rough: 0.9, bump: 0.3, inner: ["#d9d4c8", "#f4f1ea"], grain: "clay" },
  steel: metal("#70797b"), steelDark: metal("#2c3132", 0.5), cabinet: metal("#7b8272", 0.48, 0.25), chrome: metal("#dfe3e4", 0.14, 1), vendRed: metal("#a51f22", 0.34, 0.2), greenMetal: { ...metal("#ffffff"), layer: "greenMetal", rough: 0.6, metal: 0.2 }, brass: metal("#c99c45", 0.28, 1),
  black: plastic("#1d1e20"), grey: plastic("#77787a"), beige: plastic("#b9b09a", 0.6), white: plastic("#cfcfca"), darkGrey: plastic("#38393c"),
  glass: { layer: "white", tint: "#dcefe9", rough: 0.04, glass: true }, greenGlass: { layer: "white", tint: "#3f7a43", rough: 0.05, glass: true }, brownGlass: { layer: "white", tint: "#7a3f14", rough: 0.05, glass: true }, water: { layer: "white", tint: "#8fc4c9", rough: 0.02, glass: true },
  mirror: { layer: "white", tint: "#eef2f2", rough: 0.03, metal: 1, inner: ["#7fa79b", "#b9d6cd"] },
  spreadsheet: { layer: "spreadsheet", tint: "#ffffff", rough: 0.2, glow: 0.7, inner: ["#1a1c1f", "#3a3f45"] }, noSignal: { layer: "noSignal", tint: "#ffffff", rough: 0.12, glow: 0.7, inner: ["#2a3330", "#8fb0a6"] }, phone: { layer: "phone", tint: "#ffffff", rough: 0.1, glow: 0.6, inner: ["#1a1c1f", "#55606a"] },
  board: { layer: "board", tint: "#ffffff", rough: 0.55, bump: 1, inner: ["#1f5a34", "#8a9a5a"] }, vending: { layer: "vending", tint: "#ffffff", rough: 0.4, glow: 0.35 }, keys: { layer: "keys", tint: "#ffffff", rough: 0.6 },
  melon: { layer: "melon", tint: "#d8d8d8", rough: 0.42, bump: 0.2, inner: ["#c4202c", "#ee5257"], grain: "melon" }, pinata: { layer: "pinata", tint: "#ffffff", rough: 0.95, bump: 2, inner: ["#b89a70", "#d6bd94"] },
  bookRed: { layer: "books", tint: "#a5443a", rough: 0.75, inner: ["#e6dcc4", "#f1ead8"] }, bookBlue: { layer: "books", tint: "#3e5f86", rough: 0.75, inner: ["#e6dcc4", "#f1ead8"] }, bookGreen: { layer: "books", tint: "#53714c", rough: 0.75, inner: ["#e6dcc4", "#f1ead8"] }, paper: { layer: "white", tint: "#e2ded2", rough: 0.9, inner: ["#e6dcc4", "#f1ead8"] },
  shade: { layer: "white", tint: "#c9ac77", rough: 0.9, inner: ["#c9b68e", "#e6d9b8"], glow: 0.12 }, can: { layer: "can", tint: "#ffffff", rough: 0.28, metal: 0.5 }, bottleLabel: { layer: "label", tint: "#ffffff", rough: 0.8 },
  marble: { layer: "marble", tint: "#f4f2ee", rough: 0.12, scale: 1.1, inner: ["#d9d6cf", "#f6f4ef"], grain: "clay" }, blackSlate: { layer: "white", tint: "#1d1f21", rough: 0.35, inner: ["#2c2e30", "#55585a"], grain: "clay" },
  greenWood: { layer: "white", tint: "#2c4a41", rough: 0.42, ...wood }, cabinetDoor: { layer: "shaker", tint: "#2c4a41", rough: 0.42, bump: 3, ...wood }, cabinetInside: { layer: "plywood", tint: "#efe6d4", rough: 0.6, scale: 1.4, ...wood },
  inox: { layer: "white", tint: "#c9cdcf", rough: 0.27, metal: 0.8 }, inoxDark: { layer: "white", tint: "#4a4e52", rough: 0.33, metal: 0.7 }, enamel: { layer: "white", tint: "#e9e4d6", rough: 0.22, metal: 0.1 }, ovenFront: { layer: "oven", tint: "#ffffff", rough: 0.1, metal: 0.1, glow: 0.25, inner: ["#1a1c1f", "#444a50"] },
  roseCloth: { layer: "floralCloth", tint: "#ffffff", rough: 0.98, scale: 1.6, bump: 0.6, inner: ["#e4dac4", "#fffaf0"] }, greyCloth: { layer: "fabric", tint: "#5d6b78", rough: 0.98, scale: 3, bump: 1, inner: ["#e4dac4", "#fffaf0"] }, blueCloth: { layer: "fabric", tint: "#2f5d7c", rough: 0.98, scale: 3, bump: 1, inner: ["#e4dac4", "#fffaf0"] },
  paintingSea: { layer: "paintingSea", tint: "#ffffff", rough: 0.6, bump: 1.4, inner: ["#e6dcc4", "#f1ead8"] }, paintingField: { layer: "paintingField", tint: "#ffffff", rough: 0.6, bump: 1.4, inner: ["#e6dcc4", "#f1ead8"] }, gilt: { layer: "metal", tint: "#b98a3a", rough: 0.32, metal: 0.8, scale: 2, bump: 0.6, ...wood }, clockface: { layer: "clockface", tint: "#ffffff", rough: 0.4, ...wood },
  whiteboard: { layer: "whiteboard", tint: "#ffffff", rough: 0.16, inner: ["#b9b9b9", "#efefef"] }, server: { layer: "server", tint: "#ffffff", rough: 0.4, metal: 0.3, glow: 0.8 }, arcade: { layer: "arcade", tint: "#ffffff", rough: 0.1, glow: 0.9, inner: ["#1a1c1f", "#55606a"] }, arcadeSide: { layer: "white", tint: "#3b2a8c", rough: 0.35, ...wood }, arcadePink: { layer: "white", tint: "#d8327f", rough: 0.35, ...wood },
  leaf: { layer: "white", tint: "#3f7a3a", rough: 0.6, inner: ["#4f8a45", "#8fb86f"] }, leafDark: { layer: "white", tint: "#2b5c32", rough: 0.6, inner: ["#4f8a45", "#8fb86f"] }, soil: { layer: "speckle", tint: "#3d2c20", rough: 1, scale: 4, bump: 2 }, terracotta: { layer: "speckle", tint: "#a8593a", rough: 0.85, bump: 0.6, inner: ["#9a4c30", "#c67a55"] },
  gnome: mesh("gnome", 0.5), bust: mesh("bust", 0.75, { inner: ["#cfc9bd", "#f4f1ea"] }), cat: mesh("cat", 0.85, { inner: ["#a9a59b", "#d6d2c8"] }), tv: mesh("tv", 0.5, { inner: ["#40362c", "#5c4c3c"], grain: "clay" }), microwave: mesh("microwave", 0.4, { metal: 0.15 }), clock: mesh("clock", 0.5), chair: mesh("chair", 0.65, wood), duck: mesh("duck", 0.3), wrench: mesh("wrench", 0.45, { metal: 0.6 }),
  iron: metal("#34373a", 0.62, 0.7), stone: { layer: "speckle", tint: "#7d7a74", rough: 0.95, scale: 3, bump: 2 }, bowling: { layer: "speckle", tint: "#23386b", rough: 0.08, bump: 0 }, tennis: { layer: "speckle", tint: "#b9d234", rough: 1, bump: 1.5 },
  ball1: { layer: "white", tint: "#d9a516", rough: 0.08 }, ball2: { layer: "white", tint: "#1c3f94", rough: 0.08 }, ball3: { layer: "white", tint: "#b3201f", rough: 0.08 }, ball8: { layer: "white", tint: "#101012", rough: 0.08 },
  pianoBlack: { layer: "white", tint: "#141213", rough: 0.12, inner: ["#8d6138", "#c79a64"], grain: "wood" }, pianoKeys: { layer: "piano", tint: "#ffffff", rough: 0.3, ...wood }, guitar: { layer: "guitar", tint: "#ffffff", rough: 0.14, ...wood },
});
export type LookId = keyof typeof LOOKS;
export const LOOK_IDS = Object.keys(LOOKS) as LookId[];
export const LAYER_IDS = [...new Set(LOOK_IDS.map((l) => LOOKS[l].layer))];
