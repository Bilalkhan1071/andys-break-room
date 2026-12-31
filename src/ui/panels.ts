import { ACTIONS, defaultKeys, saveSettings, settings, type Action } from "../core/settings";
import { ITEMS, type Category } from "../data/items";
import { ROOMS } from "../data/rooms";
import { TOOL_IDS, TOOLS } from "../data/tools";
import type { Game } from "../game/game";

export const $ = <T extends Element = HTMLElement>(q: string): T => document.querySelector<T>(q)!;
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", cls = ""): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
export const keyName = (code: string): string => code.replace(/^Key|^Digit/, "").replace("ShiftLeft", "Shift").replace("ShiftRight", "Shift").replace("ControlLeft", "Ctrl").replace(/^Arrow/, "");

let tapeTimer = 0;
export function tape(text: string, small = "", ms = 1700): void { const t = $("#tape"); t.textContent = text; if (small) t.append(make("small", small)); t.classList.add("on"); clearTimeout(tapeTimer); tapeTimer = window.setTimeout(() => t.classList.remove("on"), ms); }

export function drawKeyList(): void {
  const k = settings.keys, row = (a: string, b: string) => { const d = make("div"); d.append(make("dt", a), make("dd", b)); return d; };
  $("#keylist").replaceChildren(row("Click, or hold and let go", "Quick hit, or a big one. Every click is a different swing"), row("Right click", "Gentle tap"), row(`${keyName(k.rack)}, or the scroll wheel`, "Change tools"), row(keyName(k.grab), "Pick up. Hold click and let go to throw"), row(keyName(k.order), "Order more things to break"), row(`${keyName(k.slow)}   ${keyName(k.replay)}   ${keyName(k.receipt)}`, "Slow motion, replay, the bill"), row(`${keyName(k.kick)}   ${keyName(k.sweep)}   ${keyName(k.reset)}`, "Kick, sweep up, start over"));
}

export function mountKeys(): void {
  const box = $("#keys"); let waiting: { a: Action; b: HTMLButtonElement } | null = null;
  const draw = () => { waiting = null; box.replaceChildren(...(Object.keys(ACTIONS) as Action[]).map((a) => { const d = make("div"), b = make("button", keyName(settings.keys[a])); b.type = "button"; b.setAttribute("aria-label", `${ACTIONS[a][1]}: ${keyName(settings.keys[a])}. Change key`); b.onclick = () => { draw(); const n = box.querySelectorAll("button")[(Object.keys(ACTIONS) as Action[]).indexOf(a)]; n.textContent = "Press"; n.classList.add("wait"); n.focus(); waiting = { a, b: n }; }; d.append(make("span", ACTIONS[a][1]), b); return d; })); drawKeyList(); };
  window.addEventListener("keydown", (e) => {
    if (!waiting) return; e.preventDefault(); e.stopImmediatePropagation(); if (e.code === "Escape") { draw(); return; }
    const taken = (Object.keys(ACTIONS) as Action[]).find((x) => settings.keys[x] === e.code), { a } = waiting; if (taken && taken !== a) settings.keys[taken] = settings.keys[a]; // swap, so nothing is left without a key
    settings.keys[a] = e.code; saveSettings(); draw();
  }, true);
  $<HTMLButtonElement>("#keysreset").onclick = () => { settings.keys = defaultKeys(); saveSettings(); draw(); }; draw();
}

export function mountRooms(game: Game, changed: (label: string) => void): void {
  const box = $("#rooms");
  for (const [id, r] of Object.entries(ROOMS)) { const l = make("label"), i = make("input"); Object.assign(i, { type: "radio", name: "room", value: id, checked: id === game.roomId }); i.onchange = () => { void game.openRoom(id).then(() => changed(r.name)); }; l.append(i, make("i"), make("b", r.name), make("small", r.note)); box.append(l); }
  const list = $("#saves"), name = $<HTMLInputElement>("#savename");
  const draw = () => { const all = game.layouts(); list.replaceChildren(...all.map((l) => { const li = make("li"), open = make("button", l.name), del = make("button", "Delete"); open.type = del.type = "button"; open.onclick = () => { void game.openLayout(l).then(() => { for (const r of box.querySelectorAll("input")) r.checked = false; changed(l.name); }); }; del.setAttribute("aria-label", `Delete ${l.name}`); del.onclick = () => { game.deleteLayout(l.name); draw(); }; li.append(open, del); return li; })); if (!all.length) list.append(make("li", "None yet. Move things about, then save.")); };
  $<HTMLButtonElement>("#save").onclick = () => { const n = name.value.trim(); if (!n) { name.focus(); $("#status").textContent = "Give the layout a name first."; return; } $("#status").textContent = game.saveLayout(n) ? `Saved "${n}" in this browser.` : "This browser would not save it. Storage may be full or turned off."; name.value = ""; draw(); };
  name.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $<HTMLButtonElement>("#save").click(); } }); draw();
}

export function mountRack(game: Game, close: () => void): { open: () => void } {
  const box = $("#tools"), hint = $("#toolhint"), buttons = new Map<string, HTMLButtonElement>(), pics = new Map<string, HTMLImageElement>();
  for (const rack of ["Hands", "Swing", "Throw", "Silly"] as const) {
    const f = make("fieldset"), row = make("div", "", "hooks"); f.append(make("legend", rack === "Hands" ? "No tool" : rack), row);
    TOOL_IDS.forEach((id, i) => { const t = TOOLS[id]; if (t.rack !== rack) return; const b = make("button", "", "tool"), img = make("img"); b.type = "button"; img.alt = ""; pics.set(id, img); if (i < 9) b.append(make("i", String(i + 1), "n")); b.append(img, make("span", t.name)); b.onclick = () => { game.equip(id); close(); }; b.onpointerenter = b.onfocus = () => { hint.textContent = t.hint; }; row.append(b); buttons.set(id, b); });
    box.append(f);
  }
  let drawn = false;
  return { open: () => {
    for (const [id, b] of buttons) b.setAttribute("aria-pressed", String(id === game.toolId)); hint.textContent = TOOLS[game.toolId].hint; buttons.get(game.toolId)?.focus({ preventScroll: true });
    if (drawn) return; drawn = true; const put = (id: string, url: string) => { const i = pics.get(id); if (i) i.src = url; };
    void (async () => { await game.toolPortraits(176, put); const icons = new Map(TOOL_IDS.flatMap((id) => { const t = TOOLS[id]; return t.kind === "throw" ? [[t.items[t.items.length - 1], id] as const] : t.kind === "drop" || t.kind === "cannon" ? [[t.item, id] as const] : t.kind === "ball" ? [["wreckingBall", id] as const] : []; })); await game.portraits([...icons.keys()], 176, (item, url) => put(icons.get(item)!, url)); put("gravity", arrows()); })().catch((e: unknown) => console.error("Tool pictures failed", e));
  } };
}
const arrows = () => "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 88 88"><circle cx="44" cy="44" r="31" fill="#f0c22e" stroke="#17181a" stroke-width="5"/><path d="M32 60V30m-9 9 9-10 9 10M56 28v30m-9-9 9 10 9-10" fill="none" stroke="#17181a" stroke-width="6"/></svg>');

export function mountOrder(game: Game, close: () => void): { open: () => void } {
  const stock = $("#stock"), search = $<HTMLInputElement>("#search"), cats = $("#cats"), ids = Object.keys(ITEMS).filter((i) => !ITEMS[i].hidden), cards = new Map<string, { b: HTMLButtonElement; pic: HTMLElement }>(), names: (Category | "Everything")[] = ["Everything", "Glass and china", "Electronics", "Furniture", "Oddities", "Heavy things"];
  let cat: (typeof names)[number] = "Everything", drawn = false;
  for (const id of ids) { const b = make("button", "", "item"), pic = make("span", "", "wait"); b.type = "button"; b.append(pic, make("b", ITEMS[id].name), `$${ITEMS[id].price}`); b.onclick = () => { game.startPlacing(id); close(); }; cards.set(id, { b, pic }); }
  const none = make("p", "Nothing like that in stock. Try a shorter word.", "none");
  const filter = () => { const q = search.value.trim().toLowerCase(), show = ids.filter((id) => { const i = ITEMS[id]; return (cat === "Everything" || i.category === cat) && (!q || `${i.name} ${i.words ?? ""} ${i.category}`.toLowerCase().includes(q)); }); stock.replaceChildren(...(show.length ? show.map((id) => cards.get(id)!.b) : [none])); };
  const drawCats = () => cats.replaceChildren(...names.map((n) => { const b = make("button", n); b.type = "button"; b.setAttribute("aria-pressed", String(n === cat)); b.onclick = () => { cat = n; drawCats(); filter(); }; return b; }));
  search.oninput = filter; search.onkeydown = (e) => { if (e.key === "Enter") stock.querySelector("button")?.click(); }; drawCats(); filter();
  return { open: () => { search.value = ""; filter(); search.focus(); if (drawn) return; drawn = true; void game.portraits(ids, 208, (id, url) => { const c = cards.get(id)!, img = make("img"); img.src = url; img.alt = ""; c.pic.replaceWith(img); c.pic = img; }).catch((e: unknown) => console.error("Item pictures failed", e)); } };
}

export function mountBill(game: Game): () => void {
  const el = $("#bill"), thanks = ["Thank you for not suing.", "Breakages must be paid for. By someone.", "No refunds. No receipts for the receipt.", "Management has left the building."];
  const draw = () => { if (el.hidden) return; const l = [...game.receipt.lines.values()]; $("#lines").replaceChildren(...(l.length ? l.slice(-9).reverse().map((x) => { const li = make("li"), d = make("div"); d.append(make("span", `${x.count} × ${x.name}`), make("span", `$${x.total}`)); li.append(d, make("small", x.quip)); return li; }) : [make("li", "Nothing broken. Yet.")])); $("#total").textContent = `$${game.receipt.total.toLocaleString("en")}`; };
  game.onBill = draw;
  return () => { el.hidden = !el.hidden; $("#thanks").textContent = thanks[Math.floor(Math.random() * thanks.length)]; draw(); };
}

export function mountTouch(game: Game, act: (a: "rack" | "order" | "pause") => void): void {
  $("#touch").hidden = false; const stick = $("#stick"), knob = $<HTMLElement>("#stick i"), view = $("#view"); let look: { id: number; x: number; y: number } | null = null;
  const move = (e: PointerEvent) => { const r = stick.getBoundingClientRect(), x = (e.clientX - r.x - r.width / 2) / (r.width / 2), y = (e.clientY - r.y - r.height / 2) / (r.height / 2), l = Math.max(1, Math.hypot(x, y)); game.player.stick.set(x / l, -y / l); knob.style.translate = `${(x / l) * 40}px ${(y / l) * 40}px`; };
  stick.onpointerdown = (e) => { stick.setPointerCapture(e.pointerId); move(e); }; stick.onpointermove = (e) => { if (stick.hasPointerCapture(e.pointerId)) move(e); }; stick.onpointerup = stick.onpointercancel = () => { game.player.stick.set(0, 0); knob.style.translate = ""; };
  view.onpointerdown = (e) => { if (e.pointerType === "touch" && !look) look = { id: e.pointerId, x: e.clientX, y: e.clientY }; }; view.onpointermove = (e) => { if (look?.id !== e.pointerId) return; game.look((e.clientX - look.x) * 2.4, (e.clientY - look.y) * 2.4); look.x = e.clientX; look.y = e.clientY; }; view.onpointerup = view.onpointercancel = (e) => { if (look?.id === e.pointerId) look = null; };
  for (const b of document.querySelectorAll<HTMLButtonElement>("#touch button")) { const t = b.dataset.t!; if (t !== "hit") { b.onclick = () => (t === "grab" ? game.grab() : act(t as "rack")); continue; } // on lift, so the same touch cannot land on what opens
    b.onpointerdown = (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); game.press(); }; b.onpointerup = b.onpointercancel = () => game.release(); }
}
