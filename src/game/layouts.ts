/** Room layouts saved in this browser. */
export interface SavedThing { id: string; p: [number, number, number]; q: [number, number, number, number] }
export interface Layout { name: string; room: string; things: SavedThing[] }
const KEY = "break-room.layouts";
const nums = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every((x) => typeof x === "number" && Number.isFinite(x) && Math.abs(x) < 20);

/** Accepts only well-formed layouts whose items still exist, so an old or damaged save can never break the room. */
export function parseLayouts(text: string | null, known: (id: string) => boolean): Layout[] {
  try {
    const raw: unknown = JSON.parse(text ?? "[]"); if (!Array.isArray(raw)) return [];
    return raw.flatMap((l: Partial<Layout>) => typeof l?.name === "string" && Array.isArray(l.things) ? [{ name: l.name.slice(0, 40), room: typeof l.room === "string" ? l.room : "empty", things: l.things.filter((t) => t && typeof t.id === "string" && known(t.id) && nums(t.p, 3) && nums(t.q, 4)).slice(0, 400) }] : []);
  } catch { return []; }
}
export const readLayouts = (known: (id: string) => boolean): Layout[] => { try { return parseLayouts(localStorage.getItem(KEY), known); } catch { return []; } };
export function writeLayouts(l: Layout[]): boolean { try { localStorage.setItem(KEY, JSON.stringify(l)); return true; } catch { return false; } }
