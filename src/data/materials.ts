import type { SoundId } from "../audio/synth";

/** How each material responds to a hit. Energies are joules on a 10 cm² contact. */
export interface MaterialDef {
  density: number;
  /** Hits below this leave no trace, however many times they land. */
  fatigueFloor: number;
  crackEnergy: number;
  /** Infinity means it never shatters. */
  breakEnergy: number;
  restitution: number;
  friction: number;
  fracture: { minPieces: number; maxPieces: number; concentration: number; roughness: number; /** Pieces stretch along the longest side by this much. */ grain?: number; radial?: boolean };
  /** Metal and other soft things: the energy that starts a dent, and the deepest dent in metres. */
  dent?: { yield: number; depth: number };
  /** How violently pieces fly apart, and what comes off. */
  burst: number;
  chips: { colors: string[]; amount: number; long?: boolean };
  dust: number; dustColor: string;
  sparks?: boolean;
  /** How easily broken pieces break again. 0 = never. */
  rebreak: number;
  /** Colour of the marks a hit leaves. */
  mark?: "wood" | "stone";
  sounds: { break: SoundId; hit: SoundId; land: [SoundId, SoundId, SoundId]; pitch?: number };
}

const M = <T extends Record<string, MaterialDef>>(t: T): Record<keyof T, MaterialDef> => t;

export const MATERIALS = M({
  ceramic: {
    density: 2300, fatigueFloor: 0.35, crackEnergy: 0.9, breakEnergy: 3.6, restitution: 0.18, friction: 0.55,
    fracture: { minPieces: 11, maxPieces: 64, concentration: 4.5, roughness: 0.006 }, burst: 1, chips: { colors: ["#cbb999", "#dfe3e2"], amount: 1 }, dust: 1, dustColor: "#d9cbb4", rebreak: 1,
    sounds: { break: "shatter", hit: "crack", land: ["tinkS", "tinkM", "tinkL"] },
  },
  glass: {
    density: 2500, fatigueFloor: 0.2, crackEnergy: 0.45, breakEnergy: 1.6, restitution: 0.15, friction: 0.4,
    fracture: { minPieces: 16, maxPieces: 62, concentration: 5, roughness: 0.003, radial: true }, burst: 1.1, chips: { colors: ["#e4f4f0", "#bcd9d2"], amount: 1.4 }, dust: 0.12, dustColor: "#dfe8e6", rebreak: 1.6,
    sounds: { break: "glass", hit: "glassTap", land: ["glassS", "glassM", "glassL"] },
  },
  tempered: {
    density: 2500, fatigueFloor: 1.5, crackEnergy: 5, breakEnergy: 9, restitution: 0.2, friction: 0.4,
    fracture: { minPieces: 80, maxPieces: 110, concentration: 1.25, roughness: 0.004 }, burst: 0.7, chips: { colors: ["#d4ece4", "#a9cfc3"], amount: 4 }, dust: 0.1, dustColor: "#dfe8e6", rebreak: 0,
    sounds: { break: "tempered", hit: "glassTap", land: ["glassS", "glassS", "glassM"] },
  },
  wood: {
    density: 620, fatigueFloor: 5, crackEnergy: 16, breakEnergy: 34, restitution: 0.25, friction: 0.6,
    fracture: { minPieces: 4, maxPieces: 17, concentration: 2.2, roughness: 0.004, grain: 0.2 }, burst: 0.55, chips: { colors: ["#c99a5e", "#a97a45", "#e0b97f"], amount: 0.8, long: true }, dust: 0.35, dustColor: "#cdb088", rebreak: 0.35, mark: "wood",
    sounds: { break: "woodBreak", hit: "woodHit", land: ["woodS", "woodM", "woodL"] },
  },
  plastic: {
    density: 1050, fatigueFloor: 2, crackEnergy: 6, breakEnergy: 13, restitution: 0.35, friction: 0.45,
    fracture: { minPieces: 5, maxPieces: 20, concentration: 2.5, roughness: 0.004 }, burst: 0.9, chips: { colors: ["#3c3d40", "#6f7073"], amount: 0.5 }, dust: 0.1, dustColor: "#b9b9b9", rebreak: 0.3,
    sounds: { break: "plasticBreak", hit: "plasticHit", land: ["plasticS", "plasticS", "plasticHit"] },
  },
  board: { // circuit boards
    density: 1800, fatigueFloor: 1, crackEnergy: 3, breakEnergy: 6, restitution: 0.3, friction: 0.45,
    fracture: { minPieces: 5, maxPieces: 12, concentration: 2, roughness: 0.004 }, burst: 1, chips: { colors: ["#1f5a34", "#c9a23a"], amount: 0.7 }, dust: 0.05, dustColor: "#b9b9b9", sparks: true, rebreak: 0,
    sounds: { break: "plasticBreak", hit: "plasticHit", land: ["plasticS", "plasticS", "plasticHit"], pitch: 1.4 },
  },
  metal: {
    density: 1500, fatigueFloor: 6, crackEnergy: Infinity, breakEnergy: Infinity, restitution: 0.25, friction: 0.4,
    fracture: { minPieces: 1, maxPieces: 1, concentration: 1, roughness: 0 }, dent: { yield: 7, depth: 0.075 }, burst: 0, chips: { colors: ["#8f9698"], amount: 0.1 }, dust: 0, dustColor: "#999999", sparks: true, rebreak: 0,
    sounds: { break: "metalHit", hit: "metalHit", land: ["metalS", "metalS", "metalHit"] },
  },
  plaster: {
    density: 900, fatigueFloor: 1, crackEnergy: 4, breakEnergy: 10, restitution: 0.1, friction: 0.7,
    fracture: { minPieces: 9, maxPieces: 42, concentration: 3.5, roughness: 0.007 }, burst: 0.75, chips: { colors: ["#e6e1d6", "#cfc8ba"], amount: 1.6 }, dust: 2.6, dustColor: "#e9e4da", rebreak: 0.6,
    sounds: { break: "crumble", hit: "stoneHit", land: ["stoneS", "stoneS", "stoneHit"] },
  },
  drywall: {
    density: 750, fatigueFloor: 1.5, crackEnergy: 4, breakEnergy: 9, restitution: 0.05, friction: 0.8,
    fracture: { minPieces: 12, maxPieces: 48, concentration: 5, roughness: 0.004 }, burst: 0.5, chips: { colors: ["#ece9e2", "#d7d2c7"], amount: 2 }, dust: 3.4, dustColor: "#f0ede6", rebreak: 0.6,
    sounds: { break: "crumble", hit: "stoneHit", land: ["stoneS", "stoneS", "stoneHit"], pitch: 1.15 },
  },
  brick: {
    density: 1700, fatigueFloor: 8, crackEnergy: 22, breakEnergy: 48, restitution: 0.12, friction: 0.75,
    fracture: { minPieces: 3, maxPieces: 11, concentration: 2, roughness: 0.004 }, burst: 0.5, chips: { colors: ["#a4553c", "#7d3c2a", "#c9b7a4"], amount: 1.4 }, dust: 1.7, dustColor: "#c39a84", rebreak: 0.15, mark: "stone",
    sounds: { break: "crumble", hit: "stoneHit", land: ["stoneS", "stoneHit", "stoneHit"], pitch: 0.85 },
  },
  melon: {
    density: 900, fatigueFloor: 1, crackEnergy: 5, breakEnergy: 8, restitution: 0.08, friction: 0.8,
    fracture: { minPieces: 5, maxPieces: 26, concentration: 2.6, roughness: 0.012 }, burst: 1.1, chips: { colors: ["#d8313a", "#ef5b5b", "#1b1413", "#e9d9b0"], amount: 3 }, dust: 0.5, dustColor: "#d95a5a", rebreak: 0.5,
    sounds: { break: "splat", hit: "melonHit", land: ["squish", "squish", "squish"] },
  },
  slab: { // marble worktops and hearths
    density: 2600, fatigueFloor: 6, crackEnergy: 16, breakEnergy: 34, restitution: 0.1, friction: 0.6,
    fracture: { minPieces: 4, maxPieces: 22, concentration: 2.6, roughness: 0.004 }, burst: 0.55, chips: { colors: ["#e9e6df", "#bfbdb8"], amount: 1.2 }, dust: 1.2, dustColor: "#ece9e2", rebreak: 0.2, mark: "stone",
    sounds: { break: "crumble", hit: "stoneHit", land: ["stoneS", "stoneHit", "stoneHit"], pitch: 1.2 },
  },
  fabric: { // padding and upholstery
    density: 70, fatigueFloor: 2, crackEnergy: Infinity, breakEnergy: 26, restitution: 0.12, friction: 0.9,
    fracture: { minPieces: 3, maxPieces: 9, concentration: 1.6, roughness: 0.012 }, burst: 0.6, chips: { colors: ["#f1ead9", "#fffaf0", "#e4dac4"], amount: 2.6 }, dust: 0.7, dustColor: "#efe8d8", rebreak: 0,
    sounds: { break: "rip", hit: "thud", land: ["thud", "thud", "thud"] },
  },
  paper: {
    density: 260, fatigueFloor: 1.5, crackEnergy: 9, breakEnergy: 16, restitution: 0.1, friction: 0.8,
    fracture: { minPieces: 7, maxPieces: 22, concentration: 2, roughness: 0.009 }, burst: 1, chips: { colors: ["#e8413c", "#f4c531", "#2f9fd0", "#4bb04f", "#e65aa0"], amount: 2 }, dust: 0.3, dustColor: "#d9cbb4", rebreak: 0,
    sounds: { break: "rip", hit: "thud", land: ["thud", "thud", "thud"], pitch: 1.3 },
  },
  rubber: {
    density: 300, fatigueFloor: 1e9, crackEnergy: Infinity, breakEnergy: Infinity, restitution: 0.82, friction: 0.8,
    fracture: { minPieces: 1, maxPieces: 1, concentration: 1, roughness: 0 }, burst: 0, chips: { colors: ["#ffffff"], amount: 0 }, dust: 0, dustColor: "#ffffff", rebreak: 0,
    sounds: { break: "boing", hit: "boing", land: ["boing", "boing", "boing"] },
  },
  solid: { // iron, stone, resin: things you throw at other things
    density: 5200, fatigueFloor: 1e9, crackEnergy: Infinity, breakEnergy: Infinity, restitution: 0.18, friction: 0.6,
    fracture: { minPieces: 1, maxPieces: 1, concentration: 1, roughness: 0 }, burst: 0, chips: { colors: ["#777777"], amount: 0 }, dust: 0, dustColor: "#999999", sparks: true, rebreak: 0,
    sounds: { break: "clank", hit: "clank", land: ["clank", "clank", "clank"] },
  },
});
export type MaterialId = keyof typeof MATERIALS;
