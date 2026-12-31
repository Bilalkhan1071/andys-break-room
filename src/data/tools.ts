import type { SoundId } from "../audio/synth";

export type Move = "arc" | "punch" | "slam" | "kick";
export interface Style {
  name: string; move: Move;
  /** Which way an arc travels across the screen, in turns: 0 right to left, 0.25 downward, 0.5 left to right, 0.75 upward. */
  turn?: number;
  /** Which fist. */
  side?: "left" | "right";
  /** Speed and weight compared with the tool's normal swing. */
  speed?: number; weight?: number;
}
export interface SwingTool {
  kind: "swing"; name: string; model: Visual; styles: Style[];
  /** Mass that takes part in the hit, not the whole tool. */
  effectiveMass: number;
  /** Hitting surface along the tool: [distance from the hands, radius]. */
  sweep: readonly (readonly [number, number])[];
  sweetSpot: number;
  /** Sweet-spot speed in m/s for a tap, a quick click, and a full charge. */
  tapSpeed: number; minSpeed: number; maxSpeed: number;
  chargeSeconds: number;
  /** m²; smaller bites harder. */
  contactArea: number;
  /** Where the second hand sits. */
  grip: number;
  /** Cuts straight through things and never bounces. */
  blade?: { colour: string; from: number; to: number };
  hitSound: SoundId; whoosh: number; blur: string;
}
export interface ThrowTool { kind: "throw"; name: string; items: string[]; minSpeed: number; maxSpeed: number; chargeSeconds: number; spin: number }
export interface DropTool { kind: "drop"; name: string; item: string; height: number; spin: number }
export interface GunTool { kind: "cannon"; name: string; item: string; speed: number; perSecond: number }
export interface SpecialTool { kind: "ball" | "gravity" | "grab"; name: string }
export type Tool = (SwingTool | ThrowTool | DropTool | GunTool | SpecialTool) & { rack: "Swing" | "Throw" | "Silly" | "Hands"; hint: string; icon: string };

/** A baked model (or an item) posed so it points up from the hands. */
export type Visual = { model?: string; item?: string; at: [number, number, number]; turn: [number, number, number]; rough?: number; metal?: number } | { bat: true } | { golf: true } | { saber: true } | { none: true };

const S = (name: string, turn: number, speed = 1, weight = 1): Style => ({ name, move: "arc", turn, speed, weight });

export const TOOLS: Record<string, Tool> = {
  hands: { rack: "Hands", kind: "swing", name: "Fists", hint: "Jab, cross, hook. Hold for a two-handed slam. V kicks.", icon: "fist", model: { none: true }, styles: [{ name: "Jab", move: "punch", side: "left" }, { name: "Cross", move: "punch", side: "right", speed: 1.15, weight: 1.2 }, { name: "Hook", move: "punch", side: "left", speed: 1.1, weight: 1.3 }], effectiveMass: 1.7, sweep: [[0, 0.055]], sweetSpot: 0.05, tapSpeed: 1.6, minSpeed: 6, maxSpeed: 11, chargeSeconds: 0.7, contactArea: 0.003, grip: 0, hitSound: "punch", whoosh: 0.5, blur: "#8f7455" },
  bat: { rack: "Swing", kind: "swing", name: "Baseball bat", hint: "The all-rounder. Forehand, backhand, diagonal, overhead.", icon: "bat", model: { bat: true }, styles: [S("Forehand", 0), S("Backhand", 0.5, 0.95), S("Diagonal", 0.12, 1.05), S("Overhead", 0.25, 1, 1.25)], effectiveMass: 0.75, sweep: [[0.24, 0.015], [0.36, 0.019], [0.47, 0.025], [0.56, 0.03], [0.65, 0.032], [0.74, 0.032], [0.82, 0.029]], sweetSpot: 0.62, tapSpeed: 2.6, minSpeed: 7, maxSpeed: 24, chargeSeconds: 0.75, contactArea: 0.0012, grip: 0.098, hitSound: "bat", whoosh: 1, blur: "#9a6a3f" },
  sledge: { rack: "Swing", kind: "swing", name: "Sledgehammer", hint: "Slow, and very final. Takes down walls.", icon: "sledge", model: { model: "sledgehammer_01", at: [0, 0.7, 0], turn: [0, 0, 0], rough: 0.6 }, styles: [S("Overhead", 0.25, 1, 1.2), S("Diagonal", 0.14), S("Backhand", 0.5, 0.95)], effectiveMass: 5, sweep: [[0.45, 0.02], [0.7, 0.024], [0.86, 0.055], [0.92, 0.055]], sweetSpot: 0.88, tapSpeed: 1.8, minSpeed: 5, maxSpeed: 14, chargeSeconds: 1.25, contactArea: 0.0022, grip: 0.24, hitSound: "clank", whoosh: 0.62, blur: "#4a4a48" },
  crowbar: { rack: "Swing", kind: "swing", name: "Crowbar", hint: "Fast, and good at levering things apart.", icon: "crowbar", model: { model: "crowbar_01", at: [0, 0.26, 0], turn: [0, 0, 0], rough: 0.5, metal: 0.4 }, styles: [S("Slash", 0.06, 1.1), S("Backhand", 0.52, 1.05), S("Rake", 0.75, 0.95), S("Chop", 0.25, 1.1)], effectiveMass: 1.1, sweep: [[0.2, 0.012], [0.32, 0.012], [0.43, 0.014], [0.52, 0.02]], sweetSpot: 0.46, tapSpeed: 2.2, minSpeed: 8, maxSpeed: 19, chargeSeconds: 0.55, contactArea: 0.0005, grip: 0.098, hitSound: "clank", whoosh: 1.2, blur: "#3f5a6a" },
  golf: { rack: "Swing", kind: "swing", name: "Golf club", hint: "Very fast, very light. Fore!", icon: "golf", model: { golf: true }, styles: [S("Drive", 0.88, 1.1), S("Chip", 0.62, 0.9), S("Slice", 0.04)], effectiveMass: 0.3, sweep: [[0.4, 0.008], [0.62, 0.008], [0.82, 0.01], [0.95, 0.03]], sweetSpot: 0.92, tapSpeed: 3, minSpeed: 11, maxSpeed: 38, chargeSeconds: 0.7, contactArea: 0.0007, grip: 0.09, hitSound: "clank", whoosh: 1.6, blur: "#c9cfd0" },
  pan: { rack: "Swing", kind: "swing", name: "Frying pan", hint: "Bonnnng.", icon: "pan", model: { model: "brass_pan_01", at: [0.0, 0.3, 0], turn: [-Math.PI / 2, 0, Math.PI / 2], rough: 0.3, metal: 0.7 }, styles: [S("Forehand", 0), S("Backhand", 0.5), S("Flip", 0.75, 0.9), S("Bonk", 0.25, 1, 1.2)], effectiveMass: 1.2, sweep: [[0.18, 0.02], [0.26, 0.05], [0.33, 0.06]], sweetSpot: 0.3, tapSpeed: 2, minSpeed: 6.5, maxSpeed: 16, chargeSeconds: 0.5, contactArea: 0.008, grip: 0.02, hitSound: "pan", whoosh: 0.85, blur: "#b0874a" },
  guitar: { rack: "Swing", kind: "swing", name: "Electric guitar", hint: "Hold it by the neck. You know what to do.", icon: "guitar", model: { item: "guitarItem", at: [0, 1.06, 0], turn: [Math.PI, Math.PI / 2, 0] }, styles: [S("Encore", 0.25, 1, 1.25), S("Windmill", 0.1), S("Backhand", 0.5)], effectiveMass: 2.4, sweep: [[0.35, 0.02], [0.6, 0.03], [0.74, 0.1], [0.9, 0.12]], sweetSpot: 0.82, tapSpeed: 2, minSpeed: 6, maxSpeed: 16, chargeSeconds: 0.95, contactArea: 0.005, grip: 0.11, hitSound: "woodHit", whoosh: 0.7, blur: "#b8551c" },
  laser: { rack: "Swing", kind: "swing", name: "Laser sword", hint: "Cuts through anything, steel included. Right click for a slow slice.", icon: "laser", model: { saber: true }, styles: [S("Slash", 0.04, 1), S("Return", 0.52, 1), S("Diagonal", 0.13, 1.05), S("Rising cut", 0.86, 1), S("Overhead", 0.25, 1.05)], effectiveMass: 0.6, sweep: [[0.2, 0.012], [0.32, 0.012], [0.44, 0.012], [0.56, 0.012], [0.68, 0.012], [0.8, 0.012], [0.92, 0.012], [1.04, 0.012]], sweetSpot: 0.72, tapSpeed: 1.7, minSpeed: 8, maxSpeed: 20, chargeSeconds: 0.55, contactArea: 0.0004, grip: 0.085, hitSound: "sizzle", whoosh: 0.8, blur: "#4aa8ff", blade: { colour: "#3f9dff", from: 0.15, to: 1.08 } },
  brick: { rack: "Throw", kind: "throw", name: "Brick", hint: "A classic.", icon: "brick", items: ["brick"], minSpeed: 5, maxSpeed: 14, chargeSeconds: 0.7, spin: 7 },
  rock: { rack: "Throw", kind: "throw", name: "Rock", hint: "Older than the brick.", icon: "rock", items: ["rock"], minSpeed: 5, maxSpeed: 15, chargeSeconds: 0.7, spin: 9 },
  dumbbell: { rack: "Throw", kind: "throw", name: "Dumbbell", hint: "Short throw. Big landing.", icon: "dumbbell", items: ["dumbbell"], minSpeed: 3.5, maxSpeed: 9.5, chargeSeconds: 1, spin: 5 },
  bowling: { rack: "Throw", kind: "throw", name: "Bowling ball", hint: "Rolls on after it hits.", icon: "bowling", items: ["bowlingBall"], minSpeed: 4, maxSpeed: 12, chargeSeconds: 0.95, spin: 8 },
  billiards: { rack: "Throw", kind: "throw", name: "Billiard balls", hint: "Small, hard, quick.", icon: "billiard", items: ["billiard1", "billiard2", "billiard3", "billiard8"], minSpeed: 9, maxSpeed: 27, chargeSeconds: 0.45, spin: 12 },
  wrench: { rack: "Throw", kind: "throw", name: "Pipe wrench", hint: "Spins end over end.", icon: "wrench", items: ["wrench"], minSpeed: 6, maxSpeed: 16, chargeSeconds: 0.6, spin: 16 },
  ball: { rack: "Silly", kind: "ball", name: "Wrecking ball", hint: "Look where you want it. Click.", icon: "wreckingBall" },
  anvil: { rack: "Silly", kind: "drop", name: "Anvil drop", hint: "Look at the victim. Click.", icon: "anvil", item: "anvil", height: 3, spin: 0.4 },
  piano: { rack: "Silly", kind: "drop", name: "Piano drop", hint: "From the ceiling, with feeling.", icon: "piano", item: "piano", height: 2.15, spin: 0.7 },
  duck: { rack: "Silly", kind: "drop", name: "Giant rubber duck", hint: "It bounces. A lot.", icon: "duck", item: "duck", height: 2.9, spin: 1.5 },
  cannon: { rack: "Silly", kind: "cannon", name: "Tennis ball cannon", hint: "Hold to keep firing.", icon: "tennisBall", item: "tennisBall", speed: 24, perSecond: 9 },
  gravity: { rack: "Silly", kind: "gravity", name: "Gravity flip", hint: "Click to turn the room over. Click again to regret it.", icon: "gravity" },
};
export type ToolId = string;
export const TOOL_IDS = Object.keys(TOOLS);
export const KICK: Style = { name: "Kick", move: "kick", speed: 1.15, weight: 2.4 };
export const SLAM: Style = { name: "Double slam", move: "slam", turn: 0.25, speed: 1, weight: 2.6 };
