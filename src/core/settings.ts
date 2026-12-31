export const ACTIONS = {
  forward: ["KeyW", "Walk forward"], back: ["KeyS", "Walk back"], left: ["KeyA", "Step left"], right: ["KeyD", "Step right"], run: ["ShiftLeft", "Hurry"], jump: ["Space", "Jump"],
  kick: ["KeyV", "Kick"], grab: ["KeyE", "Pick up or put down"], rack: ["KeyQ", "Tool rack"], order: ["Tab", "Order form (add things)"], slow: ["KeyT", "Slow motion"], replay: ["KeyP", "Replay last 10 seconds"],
  undo: ["KeyZ", "Undo last item"], sweep: ["KeyX", "Sweep up debris"], reset: ["KeyR", "Reset the room"], receipt: ["KeyB", "The bill"],
} as const;
export type Action = keyof typeof ACTIONS;
export type QualityChoice = "auto" | "high" | "medium" | "low" | "battery";
export interface Settings { master: number; impacts: number; debris: number; ambience: number; shake: number; sensitivity: number; reducedMotion: boolean; autoSlow: boolean; showSpeed: boolean; quality: QualityChoice; keys: Record<Action, string> }

const KEY = "break-room.settings";
export const isTouch = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches && !matchMedia("(any-pointer: fine)").matches;
export const defaultKeys = (): Record<Action, string> => Object.fromEntries(Object.entries(ACTIONS).map(([k, v]) => [k, v[0]])) as Record<Action, string>;
const defaults = (): Settings => ({ master: 0.8, impacts: 1, debris: 0.9, ambience: 0.5, shake: 1, sensitivity: 1, reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches, autoSlow: true, showSpeed: false, quality: isTouch ? "battery" : "auto", keys: defaultKeys() });

function load(): Settings {
  const s = defaults();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, unknown>;
    for (const k of Object.keys(s) as (keyof Settings)[]) if (k !== "keys" && typeof saved[k] === typeof s[k]) Object.assign(s, { [k]: saved[k] });
    const keys = saved.keys as Record<string, unknown> | undefined; for (const a of Object.keys(ACTIONS) as Action[]) if (typeof keys?.[a] === "string") s.keys[a] = keys[a];
  } catch { /* unreadable settings: use the defaults */ }
  return s;
}
export const settings = load();
export function saveSettings(): void { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private browsing */ } }
