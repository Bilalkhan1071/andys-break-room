import { isTouch, saveSettings, settings, type Settings } from "./core/settings";
import { Game } from "./game/game";
import { $, drawKeyList, mountBill, mountKeys, mountOrder, mountRack, mountRooms, mountTouch, tape } from "./ui/panels";

type Mode = "desk" | "play" | "rack" | "order" | "replay" | "tune";
const canvas = $<HTMLCanvasElement>("#view"), sheet = $<HTMLFormElement>("#sheet"), enter = $<HTMLButtonElement>("#enter"), cta = $("#cta"), status = $("#status"), reticle = $("#reticle"), autograph = $("#autograph");
const NAMES = ["A. Visitor", "B. Careful", "Whoops", "Not me", "Al Smithereens", "I. Brokett"];
const testing = import.meta.env.DEV && new URLSearchParams(location.search).has("test"), free = testing || isTouch;
let game: Game | null = null, mode: Mode = "desk", expected = false;
document.body.classList.add("at-desk");

function setMode(m: Mode): void {
  const g = game!; if (mode === "replay" && m !== "replay") g.stopReplay(); mode = m;
  document.body.classList.toggle("at-desk", m === "desk"); document.body.classList.toggle("playing", m === "play");
  $("#rack").hidden = m !== "rack"; $("#order").hidden = m !== "order"; $("#cctv").hidden = m !== "replay"; $("#desk").inert = m !== "desk"; if (isTouch) $("#touch").hidden = m !== "play";
  g.setRunning(m === "play" || m === "tune" || m === "replay");
  if (m === "desk") { cta.textContent = "Sign here to go back in"; enter.focus({ preventScroll: true }); }
  if (m === "play") lock(); else if (document.pointerLockElement) { expected = true; document.exitPointerLock(); }
}
/** Without the mouse captured you cannot look round, so failing to get it goes back to the clipboard. */
function lock(): void { if (free || document.pointerLockElement) return; Promise.resolve(canvas.requestPointerLock()).catch(() => { setMode("desk"); status.textContent = "The browser needs a moment before it can use the mouse again. Try once more."; }); }

for (const input of sheet.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[name]")) {
  if (!(input.name in settings)) continue; const key = input.name as keyof Settings, box = input instanceof HTMLInputElement && input.type === "checkbox";
  if (box) input.checked = Boolean(settings[key]); else input.value = String(settings[key]);
  input.addEventListener("input", () => { Object.assign(settings, { [key]: box ? input.checked : input instanceof HTMLSelectElement ? input.value : Number(input.value) }); saveSettings(); game?.audio.applySettings(); if (key === "quality") game?.applyQuality(); });
}
for (const b of document.querySelectorAll<HTMLButtonElement>(".tabs button")) b.onclick = () => { for (const o of document.querySelectorAll(".tabs button")) o.toggleAttribute("aria-current", o === b); for (const p of document.querySelectorAll<HTMLElement>(".page")) p.hidden = p.dataset.page !== b.dataset.page; };
drawKeyList();

async function start(): Promise<void> {
  const g = new Game(canvas); await g.load((t) => { cta.textContent = t; }); game = g; if (import.meta.env.DEV) Object.assign(window, { game: g, setMode });
  let charge = -1; g.onCharge = (c) => { if (c === charge) return; charge = c; reticle.style.setProperty("--charge", c.toFixed(3)); reticle.classList.toggle("full", c >= 1); };
  g.onTool = (t) => tape(t.name, t.hint); g.onNote = (t) => tape(t);
  autograph.textContent = NAMES[Math.floor(Math.random() * NAMES.length)]; enter.disabled = false; cta.textContent = "Sign here to enter";
  mountKeys(); mountRooms(g, (n) => { status.textContent = `${n} is ready.`; });
  const rack = mountRack(g, () => setMode("play")), order = mountOrder(g, () => setMode("play")), bill = mountBill(g), tuner = import.meta.env.DEV ? (await import("./ui/tuner")).mountTuner(g) : null;
  const open = (m: "rack" | "order") => { setMode(m); (m === "rack" ? rack : order).open(); };
  if (isTouch) mountTouch(g, (a) => (a === "pause" ? setMode("desk") : open(a)));

  sheet.addEventListener("submit", (e) => { e.preventDefault(); g.audio.resume(); document.body.classList.add("signed"); if (free) { setMode("play"); return; } setTimeout(() => setMode("play"), settings.reducedMotion || mode !== "desk" ? 0 : 380); });
  document.addEventListener("pointerlockchange", () => { if (document.pointerLockElement) { status.textContent = ""; return; } if (expected) { expected = false; return; } if (mode === "play") setMode("desk"); });

  setInterval(() => { const o = $("#speed"); o.hidden = !settings.showSpeed || mode !== "play"; if (!o.hidden) o.textContent = g.readout(); }, 500);

  // Replay controls
  const scrub = $<HTMLInputElement>("#scrub"), pause = $<HTMLButtonElement>("#rp"); let dragging: { x: number; y: number } | null = null;
  const replay = () => { if (mode === "replay") { setMode("play"); return; } if (!g.startReplay()) return; setMode("replay"); scrub.max = g.replay.length.toFixed(2); pause.textContent = "Pause"; };
  pause.onclick = () => { g.replay.paused = !g.replay.paused; pause.textContent = g.replay.paused ? "Play" : "Pause"; }; scrub.oninput = () => { g.replay.paused = true; pause.textContent = "Play"; g.replay.seek(Number(scrub.value)); }; $<HTMLButtonElement>("#rx").onclick = () => setMode("play");
  for (const b of document.querySelectorAll<HTMLButtonElement>("#speeds button")) b.onclick = () => { g.replay.speed = Number(b.dataset.s); for (const o of document.querySelectorAll("#speeds button")) o.setAttribute("aria-pressed", String(o === b)); };
  setInterval(() => { if (mode !== "replay") return; if (!g.replay.paused) scrub.value = String(g.replay.time); $("#stamp").textContent = `-${(g.replay.length - g.replay.time).toFixed(1)}s`; }, 80);
  canvas.addEventListener("pointerdown", (e) => { if (mode === "replay") dragging = { x: e.clientX, y: e.clientY }; }); window.addEventListener("pointerup", () => { dragging = null; });
  window.addEventListener("mousemove", (e) => { if (document.pointerLockElement === canvas) g.look(e.movementX, e.movementY); else if (dragging) { g.look(e.clientX - dragging.x, e.clientY - dragging.y); dragging = { x: e.clientX, y: e.clientY }; } });

  const locked = () => mode === "play" && (free ? !isTouch : document.pointerLockElement === canvas);
  window.addEventListener("mousedown", (e) => { if (!locked()) return; if (e.button === 0) g.press(); if (e.button === 2) g.alt(); });
  window.addEventListener("mouseup", (e) => { if (e.button === 0 && mode === "play" && !isTouch) g.release(); });
  window.addEventListener("contextmenu", (e) => { if (mode !== "desk") e.preventDefault(); });
  let wheel = 0; window.addEventListener("wheel", (e) => { if (mode !== "play" || Math.abs(e.deltaY) < 4 || performance.now() - wheel < 110) return; wheel = performance.now(); const s = Math.sign(e.deltaY); if (!g.turnHeld(s)) g.cycle(s); }, { passive: true });
  window.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return; const k = settings.keys, typing = e.target instanceof HTMLInputElement && ["text", "search"].includes(e.target.type);
    if (e.code === "Backquote" && tuner && (mode === "play" || mode === "tune")) { e.preventDefault(); tuner(); setMode(mode === "tune" ? "play" : "tune"); return; }
    if (e.code === "Escape" && (mode === "rack" || mode === "order" || mode === "replay")) { setMode("play"); return; }
    if (e.code === "Escape" && free && mode === "play") { setMode("desk"); return; }
    if ((mode === "rack" && e.code === k.rack) || (mode === "order" && !typing && e.code === k.order) || (mode === "order" && e.code === "Tab" && k.order === "Tab" && !e.shiftKey && typing)) { e.preventDefault(); setMode("play"); return; }
    if (mode === "replay") { if (e.code === k.replay) replay(); else if (e.code === "Space") { e.preventDefault(); pause.click(); } else g.player.key(e.code, true); return; }
    if (/^Digit[1-9]$/.test(e.code) && (mode === "play" || mode === "rack")) { const i = Number(e.code.slice(5)) - 1; document.querySelectorAll<HTMLButtonElement>(".tool .n").forEach((n) => { if (n.textContent === String(i + 1)) n.parentElement!.click(); }); return; }
    if (mode !== "play") return;
    if (["Space", "ArrowUp", "ArrowDown", "Tab"].includes(e.code) || Object.values(k).includes(e.code)) e.preventDefault(); g.player.key(e.code, true); if (e.repeat) return;
    const run: Record<string, () => void> = { [k.kick]: () => g.kickNow(), [k.grab]: () => g.grab(), [k.rack]: () => open("rack"), [k.order]: () => open("order"), [k.slow]: () => { g.slow = !g.slow; tape(g.slow ? "Slow motion" : "Normal speed"); }, [k.replay]: replay, [k.undo]: () => g.undo(), [k.sweep]: () => { g.sweepDebris(); tape("Swept up"); }, [k.reset]: () => { void g.reset().then(() => tape("Good as new")); }, [k.receipt]: bill };
    run[e.code]?.();
  });
  window.addEventListener("keyup", (e) => g.player.key(e.code, false)); window.addEventListener("blur", () => { g.player.releaseKeys(); g.release(); }); window.addEventListener("resize", () => g.resize());
  document.addEventListener("visibilitychange", () => { if (document.hidden && mode === "play") setMode("desk"); if (document.hidden) g.audio.suspend(); else g.audio.resume(); });
}

start().catch((e: unknown) => { console.error(e); cta.textContent = "The door is stuck"; status.textContent = "This game needs WebGL 2 and WebAssembly. Try an up-to-date Chrome, Edge, Safari or Firefox, then reload."; });
