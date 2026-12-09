// Built-in sound effects. Pure, no DOM.
//
// Each effect borrows one channel (pulse 2 or noise) for a few frames and
// sets it every frame: pulse { d: duty 0-2, v: volume 0-15, t: timer
// period }, noise { v, p: period index 0-15 }. The exporter packs them into
// the music bank (sfxBytes); the editor plays the same frames through
// nes-tracker's APU (src/ui/preview.js). The engine starts some of them
// itself (menus, bumping into walls, battles, shops): those are the SFX_*
// numbers in engine/music.asm, which must stay in this order.
import { midiFreq, pulsePeriod } from "./apu.js";

const P = (note) => pulsePeriod(midiFreq(note));

// one note: a period held while the volume follows `vols`
const tone = (note, vols, d = 2) => vols.map((v) => ({ d, v, t: P(note) }));
// the period moves from note a to note b over the volumes' frames
const slide = (a, b, vols, d = 2) => vols.map((v, i) => ({ d, v, t: Math.round(P(a) + ((P(b) - P(a)) * i) / Math.max(1, vols.length - 1)) }));
const rest = (n, d = 2) => Array.from({ length: n }, () => ({ d, v: 0, t: P(60) }));
const hiss = (pairs) => pairs.map(([p, v]) => ({ p, v }));
const fade = (from, n) => Array.from({ length: n }, (_, i) => Math.max(1, Math.round(from * (1 - i / n))));

// key (saved in projects' steps by number, so only ever add to the end),
// name (shown in the editor), ch, frames, and where the game plays it itself
export const SFX = [
  { key: "cursor", name: "menu move", ch: "pulse", auto: "moving a menu's cursor",
    frames: tone(84, [7, 5, 3, 1], 1) },
  { key: "confirm", name: "menu pick", ch: "pulse", auto: "picking from a menu, opening the menu",
    frames: [...tone(88, [9, 7], 1), ...tone(93, [9, 7, 5, 3, 2, 1], 1)] },
  { key: "bump", name: "bump", ch: "pulse", auto: "walking into a wall or a person",
    frames: [...slide(45, 41, [12, 11, 9, 7, 4, 2]), ...rest(10)] },
  { key: "door", name: "door", ch: "noise",
    frames: hiss([[13, 12], [13, 12], [13, 10], [12, 9], [12, 8], [12, 7], [12, 6], [12, 5], [12, 4], [12, 3], [12, 2], [12, 1]]) },
  { key: "stairs", name: "stairs", ch: "pulse",
    frames: [79, 76, 72, 67, 64, 60].flatMap((n) => tone(n, [9, 6, 3], 1)) },
  { key: "chest", name: "chest", ch: "noise",
    frames: hiss([[5, 8], [5, 6], [5, 0], [5, 0], [11, 13], [11, 11], [11, 9], [11, 7], [11, 5], [11, 3], [11, 2], [11, 1]]) },
  { key: "hit", name: "hit", ch: "noise", auto: "the party hits an enemy",
    frames: hiss([[2, 15], [4, 14], [6, 12], [8, 10], [9, 8], [10, 6], [11, 4], [12, 2]]) },
  { key: "hurt", name: "hurt", ch: "noise", auto: "an enemy hits the party",
    frames: hiss([[12, 15], [12, 15], [13, 14], [13, 14], [14, 12], [14, 10], [14, 9], [14, 8], [14, 6], [14, 5], [14, 4], [14, 3], [14, 2], [14, 1]]) },
  { key: "miss", name: "miss", ch: "pulse", auto: "a miss or a dodge",
    frames: slide(70, 86, [8, 8, 7, 6, 4, 2], 0) },
  { key: "spell", name: "spell", ch: "pulse", auto: "someone casts a spell",
    frames: Array.from({ length: 24 }, (_, i) => ({ d: 2, v: i < 16 ? 9 : 9 - (i - 15), t: P(72 + i / 2 + (i & 2 ? 3 : 0)) })) },
  { key: "heal", name: "heal", ch: "pulse", auto: "someone gets HP back",
    frames: [...[84, 88, 91, 96].flatMap((n) => tone(n, [10, 8, 6], 1)), ...[84, 88, 91, 96].flatMap((n) => tone(n, [5, 4, 3], 1))] },
  { key: "defeat", name: "enemy defeated", ch: "pulse", auto: "an enemy is defeated",
    frames: slide(84, 52, fade(12, 20)) },
  { key: "run", name: "run away", ch: "pulse", auto: "the party runs away",
    frames: [76, 74, 72, 71, 69, 67, 65, 64].flatMap((n) => tone(n, [8, 4], 1)) },
  { key: "coin", name: "coins", ch: "pulse", auto: "buying or selling in a shop",
    frames: [...tone(83, [10, 10, 10], 1), ...tone(88, fade(10, 10), 1)] },
];

// an effect -> its bytes in the music bank: channel (0 pulse 2, 1 noise),
// then each frame (pulse: duty|$30|volume, period lo, period hi; noise:
// $30|volume, period index), then 0
export function sfxBytes(e) {
  const out = [e.ch === "noise" ? 1 : 0];
  for (const f of e.frames)
    if (e.ch === "noise") out.push(0x30 | f.v, f.p);
    else out.push((f.d << 6) | 0x30 | f.v, f.t & 0xff, (f.t >> 8) & 7);
  out.push(0);
  return out;
}
