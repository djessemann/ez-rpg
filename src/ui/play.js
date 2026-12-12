// Play tab: builds the ROM and runs it in an NES emulator right on the page.
// Test tools change the running game's memory (see core/debug.js).
import { h, split, seg, select, num, confirmBox } from "./dom.js";
import { push, clear, soundRate, soundOn, setSoundOn } from "./sound.js";
import { buildRom, LIMITS } from "../core/export.js";
import { parseLabels, maxStats, healAll, addGold, setSwitch, switchOn, setFlag, GHOST, NO_BATTLES, goTo } from "../core/debug.js";
import { switchName } from "../core/project.js";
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
    ...testTools(app.project, note),
    h("p", { class: "hint" }, "Only for testing here; the exported game is not changed. Restart puts everything back."),
    h("p", { class: "hint" }, "Saved games stay in this browser, so restart works like switching the game off and on."));

  loadEngine().then((engine) => {
    let rom;
    try { rom = buildRom(app.project, engine).rom; }
    catch (e) { msg.replaceChildren(h("div", { class: "err" }, "Can't build the game yet: ", e.message)); return; }
    start(screen, rom);
  }).catch((e) => msg.replaceChildren(h("div", { class: "err" }, e.message)));
}

// Run fn(mem, labels) on the running game, if there is one.
function poke(note, fn) {
  if (!running) return;
  loadLabels().then((lbl) => { if (running) fn(running.nes.cpu.mem, lbl); })
    .catch((e) => { note.textContent = e.message; });
}

let refreshTools = null;      // shows the game's switches; called twice a second
function testTools(p, note) {
  const say = (t) => { note.textContent = t; };
  // walk through walls / no battles: on-off buttons the engine checks
  const toggle = (label, flag, on, off) => {
    const b = h("button", { class: "btn sm", "aria-pressed": "false", onClick: () => poke(note, (mem, lbl) => {
      const now = b.getAttribute("aria-pressed") !== "true";
      setFlag(mem, lbl, flag, now);
      b.classList.toggle("on", now);
      b.setAttribute("aria-pressed", String(now));
      say(now ? on : off);
    }) }, label);
    return b;
  };
  // go to: a map and a spot (the middle of the map to start with)
  const go = { map: p.start.map, x: p.start.x, y: p.start.y };
  const xy = h("span", { class: "row" });
  const drawXY = () => {
    const m = p.maps[go.map];
    go.x = Math.min(go.x, m.w - 1); go.y = Math.min(go.y, m.h - 1);
    xy.replaceChildren("x", num(go.x, 0, m.w - 1, (n) => { go.x = n; }), "y", num(go.y, 0, m.h - 1, (n) => { go.y = n; }));
  };
  drawXY();
  // switches: tap to flip; they follow the game while it runs
  const swBtns = p.switches.map((_, n) => h("button", { class: "btn sm", "aria-pressed": "false", onClick: () => poke(note, (mem, lbl) => {
    const now = !switchOn(mem, lbl, n);
    setSwitch(mem, lbl, n, now);
    showSwitches(mem, lbl);
    say(`"${switchName(p, n)}" is ${now ? "on" : "off"}.`);
  }) }, switchName(p, n)));
  const showSwitches = (mem, lbl) => swBtns.forEach((b, n) => {
    const on = switchOn(mem, lbl, n);
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", String(on));
  });
  refreshTools = swBtns.length ? showSwitches : null;
  return [
    h("div", { class: "row" },
      h("button", { class: "btn sm", onClick: () => poke(note, (mem, lbl) => { maxStats(p, mem, lbl); say(`Everyone is level ${LIMITS.level} with full HP and MP.`); }) }, "max stats"),
      h("button", { class: "btn sm", onClick: () => poke(note, (mem, lbl) => { healAll(mem, lbl); say("Everyone has full HP and MP."); }) }, "heal"),
      h("button", { class: "btn sm", onClick: () => poke(note, (mem, lbl) => say(`The party has ${addGold(mem, lbl, 1000)} gold.`)) }, "+ 1000 gold")),
    h("div", { class: "row", style: "margin-top:8px" },
      toggle("walk through walls", GHOST, "Walking through anything: walls, water, people.", "Walls stop you again."),
      toggle("no random battles", NO_BATTLES, "No random battles while you walk.", "Random battles are back.")),
    h("div", { class: "row", style: "margin-top:8px" },
      select(p.maps.map((m, i) => [i, m.name]), go.map, (val) => { go.map = +val; drawXY(); }, { "aria-label": "go to map" }),
      xy,
      h("button", { class: "btn sm", onClick: () => poke(note, (mem, lbl) => { goTo(mem, lbl, go.map, go.x, go.y); say(`Off to ${p.maps[go.map].name} at ${go.x}, ${go.y} (as soon as the hero is free to walk).`); }) }, "go")),
    p.switches.length ? h("div", { class: "row", style: "margin-top:8px" }, h("span", { class: "hint" }, "switches:"), ...swBtns) : "",
    note,
  ];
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
  let labels = null;
  loadLabels().then((l) => { labels = l; }).catch(() => {});
  const run = { nes, raf: 0, last: performance.now(), acc: 0, saved: null, n: 0 };
  const typing = (e) => e.target?.closest?.("input, select, textarea");
  run.kd = (e) => { if (KEYS[e.code] != null && !typing(e)) { e.preventDefault(); nes.buttonDown(1, KEYS[e.code]); } };
  run.ku = (e) => { if (KEYS[e.code] != null) nes.buttonUp(1, KEYS[e.code]); };
  window.addEventListener("keydown", run.kd);
  window.addEventListener("keyup", run.ku);
  const tick = (now) => {
    run.acc += Math.min(100, now - run.last);
    run.last = now;
    let n = 0;
    while (run.acc >= 1000 / 60 && n < 4) { nes.frame(); run.acc -= 1000 / 60; n++; }
    snd?.send();
    if ((run.n += n) >= 30) { run.n = 0; keepSaves(run); if (refreshTools && labels) refreshTools(nes.cpu.mem, labels); }
    if (n) ctx.putImageData(img, 0, 0);
    run.raf = requestAnimationFrame(tick);
  };
  running = run;
  run.raf = requestAnimationFrame(tick);
}
