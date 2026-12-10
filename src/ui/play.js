// Play tab: builds the ROM and runs it in an NES emulator right on the page.
// Test tools change the running game's memory (see core/debug.js).
import { h, split, seg, confirmBox } from "./dom.js";
import { push, clear, soundRate, soundOn, setSoundOn } from "./sound.js";
import { buildRom, LIMITS } from "../core/export.js";
import { parseLabels, maxStats } from "../core/debug.js";
import { NES, Controller } from "../../vendor/jsnes/index.js";

let enginePromise = null;
export function loadEngine() {
  enginePromise ??= fetch(new URL("../../engine/engine.nes", import.meta.url))
    .then((r) => { if (!r.ok) throw new Error("Couldn't load the engine."); return r.arrayBuffer(); })
    .then((b) => new Uint8Array(b));
  return enginePromise;
}

// engine labels, so test tools know where the party's stats live
let labelPromise = null;
const loadLabels = () => (labelPromise ??= fetch(new URL("../../engine/engine.lbl", import.meta.url))
  .then((r) => { if (!r.ok) throw new Error("Couldn't load the engine labels."); return r.text(); })
  .then(parseLabels));

// The game's battery saves ($7800-$797F: 3 logs) are kept in the browser,
// so "continue" works after restart, like switching a cartridge off and on.
const SAVES_KEY = "ez-rpg-saves-v1";
const SAVE_AT = 0x7800, SAVE_LEN = 384;
function loadSaves(mem) {
  try {
    const b = atob(localStorage.getItem(SAVES_KEY) || "");
    if (b.length === SAVE_LEN) for (let i = 0; i < SAVE_LEN; i++) mem[SAVE_AT + i] = b.charCodeAt(i);
  } catch { /* no saves */ }
}
function keepSaves(run) {
  const mem = run.nes.cpu.mem;
  let s = "";
  for (let i = 0; i < SAVE_LEN; i++) s += String.fromCharCode(mem[SAVE_AT + i]);
  if (s === run.saved) return;
  run.saved = s;
  try { localStorage.setItem(SAVES_KEY, btoa(s)); } catch { /* storage full */ }
}

let running = null;
export function stopPlay() {
  if (!running) return;
  keepSaves(running);
  cancelAnimationFrame(running.raf);
  window.removeEventListener("keydown", running.kd);
  window.removeEventListener("keyup", running.ku);
  running = null;
  clear();
}

// the emulator's sound: jsnes hands over one sample at a time as it runs
// frames; they're sent to the sound output in a block after each batch
function emuSound() {
  let buf = new Float32Array(4096), n = 0;
  return {
    add(l, r) { if (n < buf.length) buf[n++] = (l + r) * 0.5; },
    send() { if (n) { push(buf.slice(0, n)); n = 0; } },
  };
}

const KEYS = {
  ArrowUp: Controller.BUTTON_UP, ArrowDown: Controller.BUTTON_DOWN, ArrowLeft: Controller.BUTTON_LEFT, ArrowRight: Controller.BUTTON_RIGHT,
  KeyX: Controller.BUTTON_A, KeyZ: Controller.BUTTON_B, Enter: Controller.BUTTON_START, ShiftRight: Controller.BUTTON_SELECT,
};

export function renderPlayTab(root, app) {
  stopPlay();
  const screen = h("canvas", { class: "px screen", width: 256, height: 240 });
  const msg = h("div"), note = h("p", { class: "hint" }, `max stats: everyone jumps to level ${LIMITS.level} with their class's top stats and spells, full HP and MP.`);
  const [stage, side] = split(root);
  stage.append(msg, screen);
  side.append(
    h("div", { class: "pad" },
      h("div", { class: "dpad" },
        h("span"), padBtn("▲", Controller.BUTTON_UP), h("span"),
        padBtn("◀", Controller.BUTTON_LEFT), h("span"), padBtn("▶", Controller.BUTTON_RIGHT),
        h("span"), padBtn("▼", Controller.BUTTON_DOWN), h("span")),
      h("div", { class: "ab" }, padBtn("B", Controller.BUTTON_B), padBtn("A", Controller.BUTTON_A))),
    h("div", { class: "ss" }, padBtn("start", Controller.BUTTON_START)),
    h("div", { class: "row", style: "margin-top:14px" },
      h("button", { class: "btn sm", onClick: () => app.render() }, "restart"),
      h("button", { class: "btn sm", onClick: async () => {
        if (!(await confirmBox("Erase the 3 saved games? This can't be undone.", "erase"))) return;
        localStorage.removeItem(SAVES_KEY);
        app.render();
      } }, "erase saves")),
    h("div", { class: "row", style: "margin-top:10px" }, h("span", { class: "hint" }, "sound"),
      seg([[true, "on"], [false, "off"]], soundOn(), (on) => { setSoundOn(on); app.render(); })),
    h("p", { class: "hint" }, "Keyboard: arrows to walk, X = A (talk, next), Z = B, Enter = start (menu)."),
    h("h2", {}, "test tools"),
    h("div", { class: "row" },
      h("button", { class: "btn sm", onClick: () => {
        if (!running) return;
        loadLabels().then((lbl) => { if (running) { maxStats(app.project, running.nes.cpu.mem, lbl); note.textContent = `Everyone is level ${LIMITS.level} with full HP and MP.`; } })
          .catch((e) => { note.textContent = e.message; });
      } }, "max stats")),
    note,
    h("p", { class: "hint" }, "Only for testing here; the exported game is not changed. Restart puts everything back."),
    h("p", { class: "hint" }, "Saved games stay in this browser, so restart works like switching the game off and on."));

  loadEngine().then((engine) => {
    let rom;
    try { rom = buildRom(app.project, engine).rom; }
    catch (e) { msg.replaceChildren(h("div", { class: "err" }, "Can't build the game yet: ", e.message)); return; }
    start(screen, rom);
  }).catch((e) => msg.replaceChildren(h("div", { class: "err" }, e.message)));
}

function padBtn(label, button) {
  const b = h("button", {}, label);
  const down = (e) => { e.preventDefault(); b.classList.add("held"); running?.nes.buttonDown(1, button); };
  const up = () => { b.classList.remove("held"); running?.nes.buttonUp(1, button); };
  b.addEventListener("pointerdown", down);
  b.addEventListener("pointerup", up);
  b.addEventListener("pointercancel", up);
  b.addEventListener("pointerleave", up);
  return b;
}

function start(canvas, rom) {
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(256, 240);
  const buf32 = new Uint32Array(img.data.buffer);
  const snd = soundOn() ? emuSound() : null;
  const nes = new NES({
    onFrame: (fb) => { for (let i = 0; i < 256 * 240; i++) buf32[i] = 0xff000000 | fb[i]; },
    onAudioSample: snd ? (l, r) => snd.add(l, r) : () => {},
    emulateSound: !!snd,
    sampleRate: soundRate(),
  });
  clear();
  let s = "";
  for (const b of rom) s += String.fromCharCode(b);
  nes.loadROM(s);
  loadSaves(nes.cpu.mem);
  const run = { nes, raf: 0, last: performance.now(), acc: 0, saved: null, n: 0 };
  run.kd = (e) => { if (KEYS[e.code] != null) { e.preventDefault(); nes.buttonDown(1, KEYS[e.code]); } };
  run.ku = (e) => { if (KEYS[e.code] != null) nes.buttonUp(1, KEYS[e.code]); };
  window.addEventListener("keydown", run.kd);
  window.addEventListener("keyup", run.ku);
  const tick = (now) => {
    run.acc += Math.min(100, now - run.last);
    run.last = now;
    let n = 0;
    while (run.acc >= 1000 / 60 && n < 4) { nes.frame(); run.acc -= 1000 / 60; n++; }
    snd?.send();
    if ((run.n += n) >= 30) { run.n = 0; keepSaves(run); }
    if (n) ctx.putImageData(img, 0, 0);
    run.raf = requestAnimationFrame(tick);
  };
  running = run;
  run.raf = requestAnimationFrame(tick);
}
