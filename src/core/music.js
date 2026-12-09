// Songs: nes-tracker save files in, the music bank out. Pure, no DOM.
//
// A song in the project is a nes-tracker document as saved by nes-tracker
// ({ name, bpm, patterns, order, chans }), kept as-is. The ROM data comes
// from nes-tracker's own compileSong() and note periods (apu.js, copied
// unchanged), laid out for engine/music.asm: see docs/DATA_FORMAT.md, "Music".
import { compileSong, midiFreq, pulsePeriod, triPeriod } from "./apu.js";
import { SFX, sfxBytes } from "./sfx.js";

export const MUSIC_BANK = 13;
export const STEPS = 16;             // steps in a nes-tracker pattern
export const SONGS = 16;             // songs per game
export const SONG_NAME = 16;         // letters in a song's name
// song slots, in the order of the 8 slot bytes at the start of the music bank
export const SLOTS = ["title", "battle", "victory", "levelup", "inn", "gameover", "theend"];
const MAPS = 64;                     // map songs table (LIMITS.maps)
const T_SLOTS = 0, T_LO = 8, T_HI = 24, T_MAPS = 40, T_FXLO = T_MAPS + MAPS, T_FXHI = T_FXLO + 16, T_END = T_FXHI + 16;
const H_ORDER = 53;                  // song header size (see music.asm)
const CHANS = ["p1", "p2", "tri", "noise"];

const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

// A nes-tracker save file (text) -> a song, or throws Error with a message
// for the user. `fileName` names the song if the file has no name.
export function readSong(text, fileName = "") {
  let d;
  try { d = JSON.parse(text); } catch { throw new Error("That file isn't a nes-tracker song (it isn't a .json save file)."); }
  if (d && d.patt) throw new Error("That song was saved by an old nes-tracker. Open it in nes-tracker, save it again, then import the new file.");
  const bad = () => new Error("That file isn't a nes-tracker song, or it's damaged.");
  if (!d || typeof d !== "object" || !Array.isArray(d.patterns) || !d.patterns.length || !Array.isArray(d.order) || !d.order.length) throw bad();
  if (d.format != null && d.format !== "nestracker-v2") throw bad();
  if (!isInt(Math.round(d.bpm), 1, 999)) throw bad();
  if (!d.order.every((k) => isInt(k, 0, d.patterns.length - 1))) throw bad();
  if (d.order.length > 255) throw new Error("That song is too long: a song can have up to 255 parts in a row.");
  const cell = (c, noise) => c == null || (typeof c === "object" && isInt(c.n, 0, noise ? 15 : 127) && isInt(c.len, 1, 255));
  for (const pat of d.patterns)
    for (const ch of CHANS)
      if (!pat || !Array.isArray(pat[ch]) || !pat[ch].every((c) => cell(c, ch === "noise"))) throw bad();
  const c = d.chans ?? {};
  const env = (e) => Array.isArray(e) && e.length === 16 && e.every((v) => isInt(v, 0, 15));
  for (const ch of ["p1", "p2"]) if (!c[ch] || !isInt(c[ch].duty, 0, 2) || !isInt(c[ch].vol, 0, 15) || !env(c[ch].env)) throw bad();
  if (!c.noise || !isInt(c.noise.vol, 0, 15) || !env(c.noise.env)) throw bad();
  const name = String(d.name || fileName.replace(/\.json$/i, "") || "song").trim().slice(0, SONG_NAME) || "song";
  const clean = (pat) => Object.fromEntries(CHANS.map((ch) => [ch,
    Array.from({ length: STEPS }, (_, s) => (pat[ch][s] ? { n: pat[ch][s].n, len: pat[ch][s].len } : null))]));
  return {
    name,
    bpm: d.bpm,
    patterns: d.patterns.map(clean),
    order: [...d.order],
    chans: {
      p1: { duty: c.p1.duty, vol: c.p1.vol, env: [...c.p1.env] },
      p2: { duty: c.p2.duty, vol: c.p2.vol, env: [...c.p2.env] },
      tri: {},
      noise: { vol: c.noise.vol, env: [...c.noise.env] },
    },
  };
}

// A song -> a nes-tracker save file (text), as nes-tracker saves it, so it
// opens there to be changed. Sound shapes get their nes-tracker names back.
const SHAPES = {
  pluck: [15, 11, 8, 6, 4, 3, 2, 1, 1, 0, 0, 0, 0, 0, 0, 0], lead: [12, 15, 14, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13],
  soft: [5, 7, 8, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9], long: [15, 14, 13, 13, 12, 12, 11, 11, 10, 10, 9, 9, 9, 8, 8, 8],
  crisp: [15, 10, 6, 3, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], tight: [8, 5, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  boom: [15, 13, 12, 10, 9, 8, 6, 5, 4, 3, 2, 2, 1, 1, 0, 0], wash: [7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7],
};
const PULSE_NAMES = ["pluck", "lead", "soft", "long"], NOISE_NAMES = ["crisp", "tight", "boom", "wash"];
const shapeOf = (env, names) => names.find((n) => SHAPES[n].every((v, i) => v === env[i])) ?? "custom";
export function songFile(s) {
  const c = s.chans;
  return JSON.stringify({
    format: "nestracker-v2", name: s.name, bpm: s.bpm, patterns: s.patterns, order: s.order,
    chans: {
      p1: { ...c.p1, shape: shapeOf(c.p1.env, PULSE_NAMES) },
      p2: { ...c.p2, shape: shapeOf(c.p2.env, PULSE_NAMES) },
      tri: {},
      noise: { ...c.noise, shape: shapeOf(c.noise.env, NOISE_NAMES) },
    },
    oct: { p1: 4, p2: 4, tri: 3 },
  }, null, 1);
}

// How long a song is, for the music tab: parts (patterns in a row) and seconds.
export function songLength(s) {
  const fps = compileSong(s, { mode: "song" }).framesPerStep;
  return { parts: s.order.length, seconds: Math.round((s.order.length * STEPS * fps) / 60) };
}

// one channel of one pattern -> 16 steps, exactly as nes-tracker's
// export6502 stepTables(): pulse/triangle 3 bytes (period lo, hi or $ff =
// nothing new, length in steps), noise 2 bytes (period index or $ff, length)
function block(cells, ch) {
  if (ch === "noise") return cells.flatMap((c) => (c ? [c.n, c.len] : [0xff, 0]));
  const period = ch === "tri" ? triPeriod : pulsePeriod;
  return cells.flatMap((c) => {
    if (!c) return [0, 0xff, 0];
    const t = period(midiFreq(c.n));
    return [t & 0xff, (t >> 8) & 0x07, c.len];
  });
}

// The project's music -> the music bank's bytes (placed at $8000).
// fail(message) reports a problem the user must fix.
export function musicBank(p, fail) {
  const songs = p.songs ?? [];
  if (songs.length > SONGS) fail(`Too many songs: ${songs.length} of ${SONGS}.`);
  const songOk = (k) => k == null || (Number.isInteger(k) && k >= 0 && k < songs.length);
  const out = new Array(T_END).fill(0xff);
  SLOTS.forEach((slot, i) => {
    const k = p.music?.[slot];
    if (!songOk(k)) fail("A song picked in the music tab doesn't exist. Pick another.");
    if (k != null) out[T_SLOTS + i] = k;
  });
  p.maps.forEach((m, i) => {
    if (!songOk(m.song)) fail(`Map "${m.name}" plays a song that doesn't exist. Pick another in the map tab.`);
    if (m.song != null && i < MAPS) out[T_MAPS + i] = m.song;
  });
  // the built-in sound effects
  for (const [k, e] of SFX.entries()) {
    const addr = 0x8000 + out.length;
    out[T_FXLO + k] = addr & 0xff;
    out[T_FXHI + k] = addr >> 8;
    out.push(...sfxBytes(e));
  }
  for (let k = SFX.length; k < 16; k++) out[T_FXHI + k] = 0;       // none
  // song headers and rows first, then the 16-step blocks, each kept once
  const headers = songs.map((s) => {
    const c = compileSong(s, { mode: "song" });
    const ctrl = (d) => (d << 6) | 0x30;          // duty + constant volume + length halt
    return [c.framesPerStep, ctrl(c.chans.p1.duty), ctrl(c.chans.p2.duty), 0, s.order.length,
      ...c.chans.p1.env, ...c.chans.p2.env, ...c.chans.noise.env];
  });
  let at = 0x8000 + out.length + songs.reduce((n, s) => n + H_ORDER + 8 * s.order.length, 0);
  const blocks = new Map(), blockBytes = [];
  const blockAt = (bytes) => {
    const key = bytes.join(",");
    if (!blocks.has(key)) { blocks.set(key, at); blockBytes.push(...bytes); at += bytes.length; }
    return blocks.get(key);
  };
  songs.forEach((s, k) => {
    const addr = 0x8000 + out.length;
    out[T_LO + k] = addr & 0xff;
    out[T_HI + k] = addr >> 8;
    out.push(...headers[k]);
    for (const pi of s.order)
      for (const ch of CHANS) { const a = blockAt(block(s.patterns[pi][ch], ch)); out.push(a & 0xff, a >> 8); }
  });
  out.push(...blockBytes);
  return out;
}
