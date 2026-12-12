// Builds the sample game's songs, and the library's extra songs, as
// nes-tracker save files:
//   node tools/build_songs.mjs   ->  art/starter/songs/*.json, art/library/songs/*.json
// Then run node tools/build_starter.mjs and node tools/build_library.mjs.
// The .json files open in nes-tracker as they are.
//
// Notes are written per 16-step pattern, one string per channel:
//   "C5.3"  C in octave 5, 3 steps long   (a step is an eighth note here)
//   "Bb4.2" "F#4.2"  flats and sharps
//   "C3.2'" short: sounds for half its length (rounded up)
//   "C3.2_" a little short: one step less than its length
//   "r.2"   rest
//   noise:  "k" kick, "s" snare, "h" hat (same length rules)
// Each string must add up to 16 steps. Bars are split with "|" for reading.
import { writeFileSync, mkdirSync } from "node:fs";

const OUT = new URL("../art/starter/songs/", import.meta.url);
const LIB = new URL("../art/library/songs/", import.meta.url);
const PULSE = {
  pluck: [15, 11, 8, 6, 4, 3, 2, 1, 1, 0, 0, 0, 0, 0, 0, 0],
  lead: [12, 15, 14, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13],
  soft: [5, 7, 8, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9],
  long: [15, 14, 13, 13, 12, 12, 11, 11, 10, 10, 9, 9, 9, 8, 8, 8],
};
const NOISE = {
  crisp: [15, 10, 6, 3, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  tight: [8, 5, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
};
const DRUM = { k: 12, s: 7, h: 1 };
const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function cells(str, noise, where) {
  const out = [];
  for (const tok of str.replace(/\|/g, " ").trim().split(/\s+/)) {
    const m = /^([A-Gkshr])([#b]?)(\d?)\.(\d+)(['_]?)$/.exec(tok);
    if (!m) throw new Error(`${where}: can't read "${tok}"`);
    const [, name, acc, oct, lenS, cut] = m;
    const len = +lenS;
    const sound = cut === "'" ? Math.ceil(len / 2) : cut === "_" ? Math.max(1, len - 1) : len;
    let cell = null;
    if (name !== "r") {
      if (noise) { if (!(name in DRUM)) throw new Error(`${where}: "${tok}" isn't a drum`); cell = { n: DRUM[name], len: sound }; }
      else { if (!(name in NAMES)) throw new Error(`${where}: "${tok}" isn't a note`); cell = { n: 12 * (+oct + 1) + NAMES[name] + (acc === "#" ? 1 : acc === "b" ? -1 : 0), len: sound }; }
    }
    out.push(cell, ...Array(len - 1).fill(null));
  }
  if (out.length !== 16) throw new Error(`${where}: ${out.length} steps, not 16`);
  return out;
}

// song: { name, bpm, p1: [duty, vol, shape], p2, noise: [vol, shape], parts: [{ p1, p2, tri, noise }], order }
function song(file, s, out = OUT) {
  const empty = "r.16";
  const patterns = s.parts.map((pt, i) => Object.fromEntries(["p1", "p2", "tri", "noise"].map((ch) =>
    [ch, cells(pt[ch] ?? empty, ch === "noise", `${file} part ${i + 1} ${ch}`)])));
  const pulse = ([duty, vol, shape]) => ({ duty, vol, shape, env: [...PULSE[shape]] });
  const doc = {
    format: "nestracker-v2",
    name: s.name,
    bpm: s.bpm,
    patterns,
    order: s.order ?? s.parts.map((_, i) => i),
    chans: { p1: pulse(s.p1), p2: pulse(s.p2), tri: {}, noise: { vol: s.noise[0], shape: s.noise[1], env: [...NOISE[s.noise[1]]] } },
    oct: { p1: 5, p2: 4, tri: 2 },
  };
  writeFileSync(new URL(`${file}.json`, out), JSON.stringify(doc, null, 1) + "\n");
  return doc;
}

// chord helpers for the backing parts (one bar = 8 steps)
const march = { C: "C3.2' G2.2' C3.2' G2.2'", G: "G2.2' D3.2' G2.2' D3.2'", F: "F2.2' C3.2' F2.2' C3.2'", Dm: "D3.2' A2.2' D3.2' A2.2'" };
const offbeat = { C: "r.1 E4.1 r.1 G4.1 r.1 E4.1 r.1 G4.1", G: "r.1 B3.1 r.1 D4.1 r.1 B3.1 r.1 D4.1", F: "r.1 A3.1 r.1 C4.1 r.1 A3.1 r.1 C4.1", Dm: "r.1 F3.1 r.1 A3.1 r.1 F3.1 r.1 A3.1" };
const bars = (table, ...names) => names.map((n) => table[n]).join(" | ");
mkdirSync(OUT, { recursive: true });
mkdirSync(LIB, { recursive: true });

// ---- title: a march in C ----
const marchDrums = "k.2 s.2 k.2 s.1 s.1 | k.2 s.2 k.2 s.1 s.1";
song("title", {
  name: "title", bpm: 56, p1: [2, 11, "lead"], p2: [1, 7, "pluck"], noise: [5, "tight"],
  parts: [
    { p1: "G4.1 G4.1 G4.1 r.1 C5.4 | B4.1 B4.1 B4.1 r.1 D5.4", p2: "E4.1 E4.1 E4.1 r.1 G4.4 | G4.1 G4.1 G4.1 r.1 B4.4",
      tri: "C3.1 C3.1 C3.1 r.1 C3.4_ | G2.1 G2.1 G2.1 r.1 G2.4_", noise: "s.1 s.1 s.1 r.1 s.1 s.1 s.1 s.1 | s.1 s.1 s.1 r.1 s.1 s.1 s.1 s.1" },
    { p1: "C5.3 G4.1 C5.2 E5.2 | G5.4 E5.2 C5.2", p2: bars(offbeat, "C", "C"), tri: bars(march, "C", "C"), noise: marchDrums },
    { p1: "D5.3 C5.1 B4.2 G4.2 | G4.2 A4.2 B4.2 D5.2", p2: bars(offbeat, "G", "G"), tri: bars(march, "G", "G"), noise: marchDrums },
    { p1: "E5.3 D5.1 E5.2 F5.2 | G5.4 C6.4", p2: bars(offbeat, "C", "C"), tri: bars(march, "C", "C"), noise: marchDrums },
    { p1: "A5.2 G5.2 F5.2 D5.2 | D5.6 r.2", p2: bars(offbeat, "F", "G"), tri: bars(march, "F", "G"), noise: marchDrums },
    { p1: "A5.3 G5.1 F5.2 A5.2 | G5.4 E5.4", p2: bars(offbeat, "F", "C"), tri: bars(march, "F", "C"), noise: marchDrums },
    { p1: "F5.3 E5.1 D5.2 F5.2 | E5.2 G5.2 C6.4", p2: bars(offbeat, "Dm", "C"), tri: bars(march, "Dm", "C"), noise: marchDrums },
    { p1: "D5.2 E5.2 F5.2 B4.2 | C5.6 r.2", p2: bars(offbeat, "G", "C"), tri: "G2.2' D3.2' G2.2' B2.2' | C3.4' G2.2' C2.2'",
      noise: "k.2 s.2 k.2 s.1 s.1 | k.2 s.1 s.1 s.1 s.1 s.1 s.1" },
  ],
  order: [0, 1, 2, 3, 4, 1, 5, 6, 7],
});

// ---- village: gentle, in F ----
const arp = { F: "C4.1 F4.1 A4.1 F4.1 C4.1 F4.1 A4.1 F4.1", C: "C4.1 E4.1 G4.1 E4.1 C4.1 E4.1 G4.1 E4.1", C7: "Bb3.1 E4.1 G4.1 E4.1 Bb3.1 E4.1 G4.1 E4.1",
  Bb: "D4.1 F4.1 Bb4.1 F4.1 D4.1 F4.1 Bb4.1 F4.1", Gm: "D4.1 G4.1 Bb4.1 G4.1 D4.1 G4.1 Bb4.1 G4.1" };
const halves = { F: "F2.4_ C3.4_", C: "C3.4_ G2.4_", C7: "C3.4_ G2.4_", Bb: "Bb2.4_ F2.4_", Gm: "G2.4_ D3.4_" };
const vil = (p1, a, b) => ({ p1, p2: bars(arp, a, b), tri: bars(halves, a, b) });
song("village", {
  name: "village", bpm: 45, p1: [1, 10, "long"], p2: [2, 6, "pluck"], noise: [4, "tight"],
  parts: [
    vil("A4.3 C5.1 F5.4 | E5.2 D5.2 C5.4", "F", "C7"),
    vil("D5.3 E5.1 F5.2 D5.2 | C5.6 r.2", "Bb", "F"),
    vil("A4.3 C5.1 F5.4 | G5.2 A5.2 G5.4", "F", "C"),
    { p1: "F5.2 D5.2 C5.2 E5.2 | F5.6 r.2", p2: "D4.1 F4.1 Bb4.1 F4.1 Bb3.1 E4.1 G4.1 E4.1 | " + arp.F, tri: "Bb2.4_ C3.4_ | " + halves.F },
    vil("D5.3 C5.1 Bb4.4 | A4.2 F4.2 C5.4", "Bb", "F"),
    vil("G4.3 A4.1 Bb4.2 G4.2 | E4.2 G4.2 C5.4", "Gm", "C"),
    vil("D5.3 C5.1 Bb4.4 | A4.2 C5.2 F5.4", "Bb", "F"),
    vil("Bb4.2 A4.2 G4.2 E4.2 | F4.6 r.2", "C7", "F"),
  ],
});

// ---- field: on the road, A minor ----
const pump = { Am: "A2.1 A3.1 A2.1 A3.1 A2.1 A3.1 A2.1 A3.1", F: "F2.1 F3.1 F2.1 F3.1 F2.1 F3.1 F2.1 F3.1", G: "G2.1 G3.1 G2.1 G3.1 G2.1 G3.1 G2.1 G3.1",
  E: "E2.1 E3.1 E2.1 E3.1 E2.1 E3.1 E2.1 E3.1", C: "C3.1 C2.1 C3.1 C2.1 C3.1 C2.1 C3.1 C2.1", Dm: "D3.1 D2.1 D3.1 D2.1 D3.1 D2.1 D3.1 D2.1" };
const inner = { Am: "C4.4 E4.4", F: "C4.4 A3.4", G: "B3.4 D4.4", E: "B3.4 G#3.4", C: "E4.4 G4.4", Dm: "D4.4 F4.4" };
const hats = "h.2 h.1 h.1 s.2 h.1 h.1 | h.2 h.1 h.1 s.2 h.1 h.1";
const fld = (p1, a, b) => ({ p1, p2: bars(inner, a, b), tri: bars(pump, a, b), noise: hats });
song("field", {
  name: "field", bpm: 60, p1: [2, 11, "lead"], p2: [1, 7, "long"], noise: [4, "crisp"],
  parts: [
    fld("E5.4 A4.2 B4.2 | C5.2 D5.2 E5.4", "Am", "Am"),
    fld("F5.3 E5.1 D5.2 C5.2 | D5.4 B4.2 G4.2", "F", "G"),
    fld("E5.4 A4.2 B4.2 | C5.2 E5.2 A5.4", "Am", "Am"),
    fld("G5.3 F5.1 E5.2 D5.2 | E5.6 r.2", "G", "E"),
    fld("C5.3 D5.1 E5.2 C5.2 | D5.4 G4.4", "F", "G"),
    fld("E5.3 D5.1 C5.2 G4.2 | A4.4 C5.2 E5.2", "C", "Am"),
    fld("F5.3 E5.1 D5.2 F5.2 | E5.2 D5.2 C5.2 B4.2", "Dm", "E"),
    { p1: "C5.2 B4.2 A4.2 G#4.2 | A4.6 r.2", p2: "E4.4 B3.4 | " + inner.Am, tri: "A2.1 A3.1 A2.1 A3.1 E2.1 E3.1 E2.1 E3.1 | " + pump.Am, noise: hats },
  ],
});

// ---- battle: fast, E minor ----
const drive = { Em: "E2.1 E3.1 E2.1 E3.1 E2.1 E3.1 E2.1 E3.1", C: "C2.1 C3.1 C2.1 C3.1 C2.1 C3.1 C2.1 C3.1", B: "B1.1 B2.1 B1.1 B2.1 B1.1 B2.1 B1.1 B2.1",
  G: "G2.1 G3.1 G2.1 G3.1 G2.1 G3.1 G2.1 G3.1", Am: "A2.1 A3.1 A2.1 A3.1 A2.1 A3.1 A2.1 A3.1", F: "F2.1 F3.1 F2.1 F3.1 F2.1 F3.1 F2.1 F3.1" };
const broken = { Em: "E4.1 G4.1 B4.1 G4.1 E4.1 G4.1 B4.1 G4.1", C: "E4.1 G4.1 C5.1 G4.1 E4.1 G4.1 C5.1 G4.1", B: "D#4.1 F#4.1 B4.1 F#4.1 D#4.1 F#4.1 B4.1 F#4.1",
  G: "D4.1 G4.1 B4.1 G4.1 D4.1 G4.1 B4.1 G4.1", Am: "E4.1 A4.1 C5.1 A4.1 E4.1 A4.1 C5.1 A4.1", F: "F4.1 A4.1 C5.1 A4.1 F4.1 A4.1 C5.1 A4.1" };
const beat = "k.1 h.1 s.1 h.1 k.1 k.1 s.1 h.1 | k.1 h.1 s.1 h.1 k.1 k.1 s.1 s.1";
const bat = (p1, a, b) => ({ p1, p2: bars(broken, a, b), tri: bars(drive, a, b), noise: beat });
song("battle", {
  name: "battle", bpm: 82, p1: [2, 12, "lead"], p2: [0, 8, "pluck"], noise: [7, "crisp"],
  parts: [
    { p1: "E5.1 r.1 E5.1 r.1 E5.1 r.1 F5.1 r.1 | F#5.1 r.1 F#5.1 r.1 G5.1 r.1 B5.2", p2: "B4.1 r.1 B4.1 r.1 B4.1 r.1 C5.1 r.1 | C#5.1 r.1 C#5.1 r.1 D5.1 r.1 F#5.2",
      tri: "E2.1 E2.1 E2.1 E2.1 E2.1 E2.1 F2.1 F2.1 | F#2.1 F#2.1 F#2.1 F#2.1 G2.1 G2.1 B2.2'", noise: "k.1 r.1 k.1 r.1 k.1 r.1 s.1 s.1 | s.1 s.1 s.1 s.1 s.1 s.1 s.1 s.1" },
    bat("E5.2 G5.2 B5.3 A5.1 | G5.2 F#5.2 E5.4", "Em", "Em"),
    bat("C5.2 E5.2 A5.3 G5.1 | F#5.2 E5.2 D#5.4", "C", "B"),
    bat("E5.2 G5.2 B5.3 C6.1 | D6.2 C6.2 B5.4", "Em", "G"),
    bat("A5.2 C6.2 B5.2 A5.2 | G5.2 A5.2 F#5.4", "Am", "B"),
    bat("C6.3 B5.1 A5.2 E5.2 | F5.4 A5.2 C6.2", "Am", "F"),
    bat("B5.3 A5.1 G5.2 D5.2 | E5.4 G5.2 B5.2", "G", "Em"),
    bat("C6.3 B5.1 A5.2 E5.2 | F5.2 A5.2 D6.4", "Am", "F"),
    bat("B5.2 A5.2 G5.2 F#5.2 | E5.6 r.2", "B", "Em"),
  ],
});

// ---- victory: a fanfare in C (plays once) ----
song("victory", {
  name: "victory", bpm: 90, p1: [2, 12, "long"], p2: [1, 8, "long"], noise: [6, "crisp"],
  parts: [
    { p1: "G4.1 C5.1 E5.1 G5.2 E5.1 G5.2 | A5.2 F5.1 A5.1 C6.4", p2: "E4.1 G4.1 C5.1 E5.2 C5.1 E5.2 | F5.2 C5.1 F5.1 A5.4",
      tri: "C3.3' r.1 C3.2' G2.2' | F2.4' F3.4_", noise: "s.1 s.1 s.1 s.2 s.1 s.2 | s.2 s.1 s.1 k.4" },
    { p1: "B5.1 A5.1 G5.1 F5.1 E5.1 D5.1 B4.2 | C5.8", p2: "G5.1 F5.1 E5.1 D5.1 C5.1 B4.1 G4.2 | E4.8",
      tri: "G2.4' G3.4_ | C3.8_", noise: "s.1 s.1 s.1 s.1 s.1 s.1 s.2 | k.2 r.6" },
  ],
});

// ---- level up: a short jingle (plays once) ----
song("levelup", {
  name: "level up", bpm: 112, p1: [2, 12, "long"], p2: [1, 8, "pluck"], noise: [5, "tight"],
  parts: [
    { p1: "C5.1 E5.1 G5.1 C6.1 r.1 G5.1 C6.2 | D6.1 C6.1 B5.1 D6.1 C6.4", p2: "E4.1 G4.1 C5.1 E5.1 r.1 C5.1 E5.2 | F5.1 E5.1 D5.1 F5.1 E5.4",
      tri: "C3.4' G2.4' | G2.4' C3.4_", noise: "k.1 h.1 h.1 h.1 s.2 h.1 h.1 | s.1 s.1 s.1 s.1 k.4" },
  ],
});

// ---- inn: a lullaby while the party sleeps (plays once) ----
song("inn", {
  name: "inn", bpm: 100, p1: [1, 9, "soft"], p2: [2, 6, "pluck"], noise: [4, "tight"],
  parts: [
    { p1: "C5.2 A4.2 F4.2 A4.2 | Bb4.2 G4.2 E4.4", p2: "F3.1 C4.1 A3.1 C4.1 F3.1 C4.1 A3.1 C4.1 | C3.1 G3.1 Bb3.1 G3.1 C3.1 G3.1 Bb3.1 G3.1",
      tri: "F2.8_ | C3.8_" },
    { p1: "F4.2 A4.2 C5.2 Bb4.1 G4.1 | F4.8", p2: "F3.1 C4.1 A3.1 C4.1 C3.1 G3.1 Bb3.1 G3.1 | F3.1 C4.1 A3.1 C4.1 F4.4",
      tri: "F2.4_ C3.4_ | F2.8_" },
  ],
});
console.log("songs: title, village, field, battle, victory, levelup, inn");

// ======== the library: extra songs to start from (not in the sample game) ========

// ---- castle: stately, D major ----
const royal = { D: "D3.4_ A2.4_", G: "G2.4_ D3.4_", A: "A2.4_ E3.4_", Bm: "B2.4_ F#3.4_", Em: "E3.4_ B2.4_" };
const court = { D: "A3.2' D4.2' F#4.2' D4.2'", G: "B3.2' D4.2' G4.2' D4.2'", A: "C#4.2' E4.2' A4.2' E4.2'", Bm: "B3.2' D4.2' F#4.2' D4.2'",
  Em: "B3.2' E4.2' G4.2' E4.2'" };
const cas = (p1, a, b) => ({ p1, p2: bars(court, a, b), tri: bars(royal, a, b), noise: "k.4 s.2 s.2 | k.4 s.2 s.1 s.1" });
song("castle", {
  name: "castle", bpm: 50, p1: [2, 11, "long"], p2: [1, 6, "pluck"], noise: [4, "tight"],
  parts: [
    cas("F#5.3 E5.1 D5.2 A4.2 | C#5.2 D5.2 E5.4", "D", "A"),
    cas("D5.3 C#5.1 B4.2 D5.2 | G5.4 F#5.2 E5.2", "Bm", "G"),
    cas("F#5.3 G5.1 A5.2 F#5.2 | E5.2 F#5.2 E5.2 C#5.2", "D", "A"),
    cas("B5.3 A5.1 G5.2 E5.2 | D5.6 r.2", "G", "D"),
  ],
}, LIB);

// ---- cave: slow and eerie, D minor ----
const deep = { Dm: "D2.8_", Bb: "Bb2.8_", Gm: "G2.8_", A: "A2.8_" };
const drip = { Dm: "D4.1 A4.1 F4.1 A4.1 D4.1 A4.1 F4.1 A4.1", Bb: "D4.1 Bb4.1 F4.1 Bb4.1 D4.1 Bb4.1 F4.1 Bb4.1",
  Gm: "D4.1 Bb4.1 G4.1 Bb4.1 D4.1 Bb4.1 G4.1 Bb4.1", A: "C#4.1 A4.1 E4.1 A4.1 C#4.1 A4.1 E4.1 A4.1" };
const cav = (p1, a, b) => ({ p1, p2: bars(drip, a, b), tri: bars(deep, a, b), noise: "r.7 h.1 | r.5 h.1 r.2" });
song("cave", {
  name: "cave", bpm: 40, p1: [1, 9, "soft"], p2: [2, 5, "pluck"], noise: [3, "tight"],
  parts: [
    cav("r.4 A4.4 | G#4.2 A4.2 F4.4", "Dm", "Dm"),
    cav("r.4 D5.4 | C#5.6 r.2", "Bb", "A"),
    cav("r.4 F5.4 | E5.2 D5.2 Bb4.4", "Dm", "Gm"),
    cav("A4.3 G4.1 E4.2 C#4.2 | D4.6 r.2", "A", "Dm"),
  ],
}, LIB);

// ---- boss: fast and dark, C minor ----
const doom = { Cm: "C2.1 C3.1 C2.1 C3.1 C2.1 C3.1 C2.1 C3.1", Ab: "Ab2.1 Ab3.1 Ab2.1 Ab3.1 Ab2.1 Ab3.1 Ab2.1 Ab3.1",
  G: "G2.1 G3.1 G2.1 G3.1 G2.1 G3.1 G2.1 G3.1", Fm: "F2.1 F3.1 F2.1 F3.1 F2.1 F3.1 F2.1 F3.1" };
const stab = { Cm: "Eb4.1 G4.1 C5.1 G4.1 Eb4.1 G4.1 C5.1 G4.1", Ab: "Eb4.1 Ab4.1 C5.1 Ab4.1 Eb4.1 Ab4.1 C5.1 Ab4.1",
  G: "D4.1 G4.1 B4.1 G4.1 D4.1 G4.1 B4.1 G4.1", Fm: "F4.1 Ab4.1 C5.1 Ab4.1 F4.1 Ab4.1 C5.1 Ab4.1" };
const bos = (p1, a, b) => ({ p1, p2: bars(stab, a, b), tri: bars(doom, a, b), noise: beat });
song("boss", {
  name: "boss", bpm: 88, p1: [2, 12, "lead"], p2: [0, 8, "pluck"], noise: [7, "crisp"],
  parts: [
    { p1: "C5.1 r.1 C5.1 r.1 Db5.1 r.1 C5.1 r.1 | B4.1 r.1 B4.1 r.1 G4.4", p2: "G4.1 r.1 G4.1 r.1 Ab4.1 r.1 G4.1 r.1 | F4.1 r.1 F4.1 r.1 D4.4",
      tri: "C2.1 C2.1 C2.1 C2.1 Db2.1 Db2.1 C2.1 C2.1 | G2.1 G2.1 G2.1 G2.1 G2.4'", noise: "k.1 k.1 k.1 k.1 k.1 k.1 k.1 k.1 | s.1 s.1 s.1 s.1 s.4" },
    bos("C5.2 Eb5.2 G5.3 F5.1 | Eb5.2 D5.2 C5.4", "Cm", "Cm"),
    bos("Ab5.3 G5.1 F5.2 Eb5.2 | D5.2 B4.2 G4.4", "Ab", "G"),
    bos("C5.2 Eb5.2 G5.2 C6.2 | Ab5.4 F5.4", "Cm", "Fm"),
    bos("Eb5.2 F5.2 G5.2 Ab5.2 | B5.4 G5.4", "Ab", "G"),
    bos("C6.3 Bb5.1 Ab5.2 F5.2 | G5.4 Eb5.2 C5.2", "Fm", "Cm"),
    bos("D5.2 F5.2 B4.2 D5.2 | C5.6 r.2", "G", "Cm"),
  ],
}, LIB);

// ---- shrine: calm and holy, G major ----
const hum = { G: "D4.8_", C: "E4.8_", D: "F#4.8_", Em: "G4.8_", Am: "E4.8_" };
const floor = { G: "G2.8_", C: "C3.8_", D: "D3.8_", Em: "E2.8_", Am: "A2.8_" };
const shr = (p1, a, b) => ({ p1, p2: bars(hum, a, b), tri: bars(floor, a, b) });
song("shrine", {
  name: "shrine", bpm: 42, p1: [1, 9, "soft"], p2: [2, 5, "long"], noise: [3, "tight"],
  parts: [
    shr("D5.4 B4.2 D5.2 | E5.4 G5.4", "G", "C"),
    shr("E5.2 D5.2 C5.2 A4.2 | D5.6 r.2", "Am", "D"),
    shr("D5.4 G5.2 F#5.2 | E5.2 D5.2 B4.4", "G", "Em"),
    shr("C5.2 E5.2 D5.2 A4.2 | G4.6 r.2", "C", "G"),
  ],
}, LIB);
console.log("library songs: castle, cave, boss, shrine");
