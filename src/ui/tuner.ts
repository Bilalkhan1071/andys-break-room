import { TUNING, type TuningKey } from "../core/tuning";
import type { Game } from "../game/game";

/** Developer only: change how a hit feels while hitting things. */
export function mountTuner(game: Game): () => void {
  const el = document.createElement("div");
  el.className = "tuner"; el.hidden = true;
  const initial = Object.fromEntries(Object.entries(TUNING).map(([k, v]) => [k, v.value])) as Record<TuningKey, number>;
  const inputs = new Map<TuningKey, () => void>();
  el.append("Hit tuning. Press ` to go back to swinging.");
  for (const k of Object.keys(TUNING) as TuningKey[]) {
    const t = TUNING[k], row = document.createElement("label"), head = document.createElement("span"), out = document.createElement("output"), input = document.createElement("input");
    Object.assign(input, { type: "range", min: String(t.min), max: String(t.max), step: String(t.step) });
    const show = () => { input.value = String(t.value); out.textContent = String(t.value); };
    input.oninput = () => { t.value = Number(input.value); out.textContent = input.value; };
    head.append(t.label, out); row.append(head, input); el.append(row); inputs.set(k, show); show();
  }
  const button = (text: string, f: () => void) => { const b = document.createElement("button"); b.type = "button"; b.textContent = text; b.onclick = f; el.append(b); };
  const values = () => Object.fromEntries(Object.entries(TUNING).map(([k, v]) => [k, v.value]));
  button("Copy values", () => void navigator.clipboard.writeText(JSON.stringify(values(), null, 2)));
  button("Defaults", () => { for (const [k, show] of inputs) { TUNING[k].value = initial[k]; show(); } });
  button("Reset room", () => void game.reset());
  const stats = document.createElement("pre"); el.append(stats);
  setInterval(() => { if (!el.hidden) stats.textContent = Object.entries(game.diagnostics()).map(([k, v]) => `${k} ${v}`).join("  "); }, 400);
  document.body.append(el);
  return () => { el.hidden = !el.hidden; };
}
