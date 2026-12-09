// Song previews in the editor: nes-tracker's own Player (src/core/apu.js)
// makes the samples, a little ahead of the sound output's clock, so a song
// sounds here exactly as it does in nes-tracker.
import { Player, APU, compileSong } from "../core/apu.js";
import { SFX } from "../core/sfx.js";
import { push, clear, soundRate, soundClock, wake } from "./sound.js";

const LEAD = 0.1;        // seconds of sound made ahead of time
let cur = null;          // { song, player, timer, made, start, onPart }

export const previewing = () => cur?.song ?? null;
export const previewPart = () => cur?.part ?? 1;

// play a song from the top, over and over. onPart(part) says which part
// (1-based) is playing.
export function startPreview(song, onPart) {
  stopPreview();
  wake();
  const rate = soundRate();
  const player = new Player(rate);
  const c = compileSong(song, { mode: "song" });
  player.setSong(c);
  player.play();
  player.onStep = (s) => {
    if (s % 16 || !cur) return;
    cur.part = Math.floor(s / 16) + 1;
    cur.onPart?.(cur.part);
  };
  cur = { song, player, made: 0, start: null, onPart, part: 1 };
  const tick = () => {
    if (!cur || cur.player !== player) return;
    const now = soundClock();
    if (cur.start == null) { if (now > 0) cur.start = now; else return; }
    const want = now - cur.start + LEAD * rate - cur.made;
    if (want < 256) return;
    const block = new Float32Array(Math.min(Math.floor(want), rate));
    player.process(block);
    if (push(block)) cur.made += block.length;
    else cur.start = null;                       // sound went off: start again when it's back
  };
  cur.timer = setInterval(tick, 25);
  tick();
}

export function stopPreview() {
  if (!cur) return;
  clearInterval(cur.timer);
  cur = null;
  clear();
}

// play a built-in sound effect once (stops a song preview): the same
// frames the game writes, through nes-tracker's APU
export function playEffect(k, tries = 10) {
  const e = SFX[k];
  if (!e) return;
  stopPreview();
  const rate = soundRate();                      // (opens the sound output)
  wake();
  if (soundClock() <= 0) {                       // sound is still waking up
    if (tries > 0) setTimeout(() => playEffect(k, tries - 1), 50);
    return;
  }
  const apu = new APU(rate);
  const per = rate / 60;
  const out = new Float32Array(Math.ceil(per * (e.frames.length + 6)));
  let n = 0, hi = -1;
  e.frames.forEach((f, i) => {
    if (e.ch === "noise") { apu.noise.pi = f.p; apu.noise.vol = f.v; }
    else {
      apu.p2.duty = f.d; apu.p2.vol = f.v;
      if (f.t >> 8 !== hi) { apu.p2.setNote(f.t); hi = f.t >> 8; } else apu.p2.timer = f.t;
    }
    for (const end = Math.round(per * (i + 1)); n < end; n++) out[n] = apu.sample();
  });
  apu.silence();
  for (; n < out.length; n++) out[n] = apu.sample();
  push(out);
}
