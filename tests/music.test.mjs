// Music: nes-tracker songs in the game. The engine must write exactly what
// nes-tracker's own NES driver writes to the sound chip, frame by frame, so
// a song sounds the same in the game as in the tracker. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { Emu, engineBytes } from "./emu.mjs";
import { trackerWrites } from "./tracker/run.mjs";
import { buildRom } from "../src/core/export.js";
import { readSong, musicBank, songLength, songFile } from "../src/core/music.js";
import { STARTER } from "../src/core/starter.js";
import { clone, normalize, addSong, removeSong, blankMap, VERSION } from "../src/core/project.js";

// a made-up song in nes-tracker's save format: 3 patterns played
// [0, 1, 0, 2, 1]; notes on every channel, some held across patterns
function demoSong(name = "demo", seed = 3, bpm = 140) {
  const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const pattern = () => {
    const p = {};
    for (const ch of ["p1", "p2", "tri", "noise"]) {
      p[ch] = Array(16).fill(null);
      for (let s = 0; s < 16; s += 1 + Math.floor(rand() * 3))
        p[ch][s] = { n: ch === "noise" ? Math.floor(rand() * 16) : 45 + Math.floor(rand() * 30), len: 1 + Math.floor(rand() * 5) };
    }
    return p;
  };
  return {
    format: "nestracker-v2", name, bpm,
    patterns: [pattern(), pattern(), pattern()], order: [0, 1, 0, 2, 1],
    chans: {
      p1: { duty: 2, vol: 12, shape: "pluck", env: [15, 11, 8, 6, 4, 3, 2, 1, 1, 0, 0, 0, 0, 0, 0, 0] },
      p2: { duty: 0, vol: 9, shape: "long", env: [15, 14, 13, 13, 12, 12, 11, 11, 10, 10, 9, 9, 9, 8, 8, 8] },
      tri: {},
      noise: { vol: 8, shape: "crisp", env: [15, 10, 6, 3, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
    },
    oct: { p1: 4, p2: 4, tri: 3 },
  };
}
const imported = (d) => readSong(JSON.stringify(d));
// the sample game without its music
function bare() {
  const p = clone(STARTER);
  p.songs = []; p.music = {};
  for (const m of p.maps) m.song = null;
  return p;
}

// the sound chip after each frame: register values, and which notes were
// (re)started that frame (writing $4003/$4007/$400B/$400F restarts a note)
const REGS = [0x4000, 0x4002, 0x4003, 0x4004, 0x4006, 0x4007, 0x4008, 0x400a, 0x400b, 0x400c, 0x400e, 0x400f];
const TRIG = [0x4003, 0x4007, 0x400b, 0x400f];
function states(init, frames) {
  const st = {};
  for (const [a, v] of init) st[a] = v;
  return frames.map((ws) => {
    const trig = new Set();
    for (const [a, v] of ws) { st[a] = v; if (TRIG.includes(a)) trig.add(a); }
    return REGS.map((r) => (st[r] ?? "-").toString(16)).join(" ") + " | " + [...trig].sort().join(",");
  });
}
// play a ROM, logging sound chip writes per frame
function recorder(rom) {
  const e = new Emu(rom, { title: true });
  const log = [];
  const write = e.nes.papu.writeReg.bind(e.nes.papu);
  e.nes.papu.writeReg = (a, v) => { log.at(-1)?.push([a, v]); write(a, v); };
  e.frames = (n) => { for (let i = 0; i < n; i++) { log.push([]); e.nes.frame(); } };
  e.log = log;
  return e;
}
const newGame = (e) => {
  for (let i = 0; i < 300 && !(e.ram("mn_n") && !e.ram("fade_lv")); i++) e.frames(1);
  e.frames(2);
  e.press("a", 2, 10);
  return e.log.length;                       // (the menu's sound has ended)
};
// frame where the song starts: the first note started after `from`
const firstNote = (log, from = 0) => log.findIndex((ws, f) => f >= from && ws.some(([a]) => TRIG.includes(a)));

test("a song plays exactly as in nes-tracker's own NES driver, frame by frame", () => {
  const doc = demoSong();
  const p = bare();
  p.songs = [imported(doc)];
  p.maps[0].song = 0;
  const e = recorder(buildRom(p, engineBytes()).rom);
  const go = newGame(e);
  e.frames(900);
  const f0 = firstNote(e.log, go);
  assert.ok(f0 > 0, "the song started");
  const mine = states([], e.log).slice(f0);
  const ref = trackerWrites(doc, mine.length);
  const theirs = states(ref.init, ref.frames);
  // 5 patterns x 16 steps x 6 frames = 480 frames: past the loop point
  for (let f = 0; f < mine.length; f++) assert.equal(mine[f], theirs[f], `frame ${f}`);
  assert.ok(mine.length > 600);
});

test("the song keeps playing through a door (the screen goes dark), unchanged", () => {
  const doc = demoSong("walk", 9, 150);
  const p = bare();
  p.songs = [imported(doc)];
  p.maps[0].song = 0; p.maps[1].song = 0;    // the village and the house
  for (const ev of p.maps[0].events) for (const pg of ev.pages) pg.script = pg.script.filter((c) => c.op !== "sfx");   // (song alone)
  p.start = { map: 0, x: 8, y: 5, dir: "up" };
  const e = recorder(buildRom(p, engineBytes()).rom);
  const go = newGame(e);
  e.frames(30);
  e.press("up", 2, 120);                     // through the house door
  assert.equal(e.ram("map_id"), 1, "in the house");
  e.frames(300);
  const f0 = firstNote(e.log, go);
  const mine = states([], e.log).slice(f0);
  const ref = trackerWrites(doc, mine.length);
  const theirs = states(ref.init, ref.frames);
  for (let f = 0; f < mine.length; f++) assert.equal(mine[f], theirs[f], `frame ${f}`);
});

test("each map's song; a map with none is silent; the title screen's song", () => {
  const p = bare();
  p.songs = [imported(demoSong("a", 1)), imported(demoSong("b", 2, 180))];
  p.music = { title: 1 };
  p.maps[0].song = 0;                        // the village; the house has none
  p.start = { map: 0, x: 8, y: 5, dir: "up" };
  const e = recorder(buildRom(p, engineBytes()).rom);
  for (let i = 0; i < 120; i++) e.frames(1);
  assert.equal(e.ram("mus_cur"), 1, "the title song");
  assert.equal(e.ram("mus_on"), 1);
  newGame(e);
  e.frames(30);
  assert.equal(e.ram("mus_cur"), 0, "the village's song");
  e.press("up", 2, 120);
  assert.equal(e.ram("map_id"), 1);
  assert.equal(e.ram("mus_cur"), 0xff, "the house is silent");
  assert.equal(e.ram("mus_on"), 0);
  const st = states([], e.log).at(-1).split(" ");
  assert.deepEqual([st[0], st[3], st[6], st[9]], ["30", "30", "80", "30"], "all four channels quiet");
});

test("reading nes-tracker files: good ones come in clean, bad ones say why", () => {
  const s = readSong(JSON.stringify({ ...demoSong(), name: "" }), "Town Theme.json");
  assert.equal(s.name, "Town Theme");
  assert.equal(s.oct, undefined, "only what the game needs");
  assert.equal(s.patterns[0].p1.length, 16);
  assert.deepEqual(songLength(s), { parts: 5, seconds: 8 });
  assert.throws(() => readSong("not json"), /isn't a nes-tracker song/);
  assert.throws(() => readSong(JSON.stringify({ patt: {}, bpm: 120 })), /old nes-tracker/);
  assert.throws(() => readSong(JSON.stringify({ ...demoSong(), order: [7] })), /damaged/);
  assert.throws(() => readSong(JSON.stringify({ ...demoSong(), format: "something-else" })), /isn't a nes-tracker song/);
  const long = demoSong(); long.order = Array(256).fill(0);
  assert.throws(() => readSong(JSON.stringify(long)), /too long/);
});

test("songs: add up to 16, delete keeps maps and slots right; old projects; export checks", () => {
  const p = bare();
  for (let k = 0; k < 16; k++) assert.equal(addSong(p, imported(demoSong("s" + k, k + 1))), null);
  assert.match(addSong(p, imported(demoSong())), /up to 16 songs/);
  p.maps[0].song = 3; p.maps[1].song = 5; p.music = { title: 5, battle: 2 };
  removeSong(p, 3);
  assert.deepEqual([p.maps[0].song, p.maps[1].song, p.music.title, p.music.battle], [null, 4, 4, 2]);
  assert.equal(p.songs.length, 15);
  // repeated parts are stored once: 15 songs of 3 patterns fit easily
  const bytes = musicBank(p, (m) => { throw new Error(m); });
  assert.ok(bytes.length < 15 * 3 * 4 * 48 + 15 * 100, `${bytes.length} bytes`);
  buildRom(p, engineBytes());
  p.maps[2].song = 40;
  assert.throws(() => buildRom(p, engineBytes()), /plays a song that doesn't exist/);
  const old = bare();
  delete old.songs; delete old.music; for (const m of old.maps) delete m.song; old.version = 13;
  normalize(old);
  assert.deepEqual([old.songs, old.music, old.maps[0].song, old.version], [[], {}, null, VERSION]);
  assert.equal(blankMap(old, "x").song, null);
});

// ---- step 3: battles, fanfares, the inn, game over, the end ----
const row = (e, r, c = 3, n = 26) => String.fromCharCode(...e.nes.ppu.vramMem.slice(0x2000 + r * 32 + c, 0x2000 + r * 32 + c + n)).replace(/[\0\s]+$/, "");
const box = (e) => [21, 23, 25].map((r) => row(e, r)).join("|");
const short = (name, parts = 1) => { const d = demoSong(name, name.length * 7, 300); d.order = d.order.slice(0, parts); return imported(d); };
// songs: 0 village, 1 battle, 2 victory, 3 level up, 4 inn, 5 game over, 6 the end, 7 a fanfare
function musicP() {
  const p = bare();
  p.songs = [imported(demoSong("village")), imported(demoSong("battle", 4)), short("victory"), short("level up"),
    short("inn"), imported(demoSong("game over", 6)), imported(demoSong("the end", 7)), short("chest")];
  p.music = { battle: 1, victory: 2, levelup: 3, inn: 4, gameover: 5, theend: 6 };
  p.maps[0].song = 0;
  p.start = { map: 0, x: 5, y: 11, dir: "down" };          // above the practice-battle soldier
  return p;
}
const play = (p) => { const e = new Emu(buildRom(p, engineBytes()).rom); e.frames(60); return e; };

test("battle song in fights, the victory and level up fanfares, then the map's song", () => {
  const p = musicP();
  Object.assign(p.enemies[0], { hp: 1, def: 0, xp: 200 });  // one hit, and a level up
  const e = play(p);
  assert.equal(e.ram("mus_cur"), 0);
  e.press("a", 2, 120); e.press("a", 2, 60);               // "Want to practice?" -> battle
  assert.equal(e.ram("bt_on"), 1);
  assert.equal(e.ram("mus_cur"), 1, "the battle song");
  const seen = new Set();
  for (let i = 0; i < 200 && e.ram("bt_on"); i++) {
    e.press("a", 2, 0);
    for (let f = 0; f < 20; f++) { e.frames(1); if (e.ram("mus_on")) seen.add(`${e.ram("mus_cur")}${e.ram("mus_once") ? " once" : ""}`); }
  }
  assert.ok(seen.has("2 once"), "the victory fanfare, once");
  assert.ok(seen.has("3 once"), "the level up fanfare, once");
  e.frames(30);
  assert.equal(e.ram("bt_on"), 0);
  assert.equal(e.ram("mus_cur"), 0, "the village's song again");
  assert.equal(e.ram("mus_once"), 0);
});

test("no battle song: the map's song keeps playing through the fight", () => {
  const p = musicP();
  p.music = {};
  const e = play(p);
  e.press("a", 2, 120); e.press("a", 2, 60);
  assert.equal(e.ram("bt_on"), 1);
  assert.equal(e.ram("mus_cur"), 0);
});

test("play song, play fanfare (waits, then the song before), the inn", () => {
  const p = musicP();
  p.start = { map: 0, x: 8, y: 8, dir: "down" };
  p.maps[0].events.push({ x: 8, y: 9, pages: [{ trigger: "talk", char: 1, script: [
    { op: "song", song: 6 }, { op: "text", text: "A new song." }, { op: "fanfare", song: 7 }, { op: "text", text: "After the jingle." },
    { op: "song", song: null }, { op: "text", text: "Quiet." }, { op: "inn", price: 0 }] }] });
  const e = play(p);
  e.press("a", 2, 90);
  assert.match(box(e), /A new song/);
  assert.equal(e.ram("mus_cur"), 6);
  e.press("a", 2, 10);
  assert.equal(e.ram("mus_cur"), 7, "the fanfare");
  assert.doesNotMatch(box(e), /After the jingle/, "the next step waits for it");
  for (let i = 0; i < 600 && e.ram("mus_once"); i++) e.frames(1);
  e.frames(60);
  assert.match(box(e), /After the jingle/);
  assert.equal(e.ram("mus_cur"), 6, "the song from before, again");
  e.press("a", 2, 60);
  assert.equal(e.ram("mus_on"), 0, "none: quiet");
  e.press("a", 2, 60);                                       // -> the inn
  e.press("a", 2, 30);                                       // yes, stay
  let inn = false;
  for (let i = 0; i < 300; i++) { e.frames(1); inn ||= e.ram("mus_cur") === 4 && !!e.ram("mus_once"); }
  assert.ok(inn, "the inn's song, once");
  assert.equal(e.ram("mus_on"), 0, "then back to the song before: none");
});

test("game over and the end have their songs", () => {
  const p = musicP();
  p.start = { map: 0, x: 8, y: 8, dir: "down" };
  p.maps[0].events.push({ x: 8, y: 9, pages: [{ trigger: "talk", char: 1, script: [{ op: "gameover" }] }] });
  p.maps[0].events.push({ x: 9, y: 8, pages: [{ trigger: "talk", char: 1, script: [{ op: "theend", text: "Bye" }] }] });
  const e = play(p);
  e.press("a", 2, 90);
  assert.equal(e.ram("mus_cur"), 5);
  const f = play(p);
  f.press("right", 2, 20); f.press("a", 2, 90);
  assert.equal(f.ram("mus_cur"), 6);
});

test("song steps: deleting a song fixes them; a missing song can't export", () => {
  const p = musicP();
  p.maps[0].events.push({ x: 8, y: 9, pages: [{ trigger: "talk", char: 1, script: [{ op: "song", song: 6 }, { op: "fanfare", song: 7 }, { op: "song", song: 3 }] }] });
  const script = p.maps[0].events.at(-1).pages[0].script;
  removeSong(p, 3);
  assert.deepEqual(script.map((c) => c.song), [5, 6, null]);
  assert.equal(p.music.levelup, null);
  buildRom(p, engineBytes());
  script[1].song = 30;
  assert.throws(() => buildRom(p, engineBytes()), /play fanfare.*doesn't exist/);
});

// ---- step 4: sound effects ----
import { SFX, sfxBytes } from "../src/core/sfx.js";
const fx = (key) => SFX.findIndex((s) => s.key === key);
const ctrl = (f) => (f.d << 6) | 0x30 | f.v;
// every sound chip write, as "addr=value" strings, from now on
function tap(e) {
  const ws = [];
  const write = e.nes.papu.writeReg.bind(e.nes.papu);
  e.nes.papu.writeReg = (a, v) => { ws.push(`${a.toString(16)}=${v.toString(16)}`); write(a, v); };
  return ws;
}
// the writes `ws` hold, in order (others may come between)
const hasRun = (ws, want) => { let i = 0; for (const w of ws) if (w === want[i]) i++; return i === want.length; };

test("the music bank holds the sound effects; a sound step needs a real sound", () => {
  const p = bare();
  const bank = musicBank(p, (m) => { throw new Error(m); });
  SFX.forEach((s, k) => {
    const at = bank[0x68 + k] | (bank[0x78 + k] << 8);
    assert.deepEqual(bank.slice(at - 0x8000, at - 0x8000 + sfxBytes(s).length), sfxBytes(s), s.key);
  });
  for (let k = SFX.length; k < 16; k++) assert.equal(bank[0x78 + k], 0, "no effect");
  assert.ok(SFX.length <= 16);
  p.maps[0].events.push({ x: 8, y: 9, pages: [{ trigger: "talk", char: 1, script: [{ op: "sfx", sfx: fx("door") }] }] });
  buildRom(p, engineBytes());
  p.maps[0].events.at(-1).pages[0].script[0].sfx = 99;
  assert.throws(() => buildRom(p, engineBytes()), /play sound effect.*doesn't exist/);
});

test("a sound effect borrows pulse 2, then the song gets it back, unchanged", () => {
  const doc = demoSong("fx", 5, 120);
  const p = bare();
  p.songs = [imported(doc)];
  p.maps[0].song = 0;
  p.start = { map: 0, x: 8, y: 8, dir: "down" };
  p.maps[0].events.push({ x: 8, y: 9, pages: [{ trigger: "talk", char: 1, script: [{ op: "sfx", sfx: fx("coin") }] }] });
  const e = recorder(buildRom(p, engineBytes()).rom);
  const go = newGame(e);
  e.frames(60);
  const mark = e.log.length;
  e.press("a", 2, 300);
  const coin = SFX[fx("coin")].frames;
  const start = e.log.findIndex((ws, f) => f >= mark && ws.some(([a, v]) => a === 0x4004 && v === ctrl(coin[0])));
  assert.ok(start > 0, "the effect started");
  for (let i = 0; i < coin.length; i++) {
    const w = e.log[start + i].filter(([a]) => a === 0x4004 || a === 0x4006).map(([a, v]) => `${a.toString(16)}=${v}`);
    assert.deepEqual(w, [`4004=${ctrl(coin[i])}`, `4006=${coin[i].t & 255}`], `effect frame ${i}`);
  }
  // the other channels never stopped; after the effect, everything is as in nes-tracker
  const f0 = firstNote(e.log, go);
  const mine = states([], e.log).slice(f0);
  const theirs = states(...Object.values(trackerWrites(doc, mine.length)));
  let after = 0;
  const regs = (s, skip) => s.split(" | ")[0].split(" ").filter((_, i) => !skip.includes(REGS[i])).join(" ");
  for (let f = 0; f < mine.length; f++) {
    const during = f + f0 >= start && f + f0 <= start + coin.length;
    if (during) assert.equal(regs(mine[f], [0x4004, 0x4006, 0x4007]), regs(theirs[f], [0x4004, 0x4006, 0x4007]), `frame ${f}`);
    else if (f + f0 > start + coin.length) { assert.equal(regs(mine[f], []), regs(theirs[f], []), `frame ${f} (after)`); after++; }
  }
  assert.ok(after > 200);
});

test("a noise effect borrows the noise channel", () => {
  const p = bare();
  p.songs = [imported(demoSong())];
  p.maps[0].song = 0;
  p.start = { map: 0, x: 8, y: 8, dir: "down" };
  p.maps[0].events.push({ x: 8, y: 9, pages: [{ trigger: "talk", char: 1, script: [{ op: "sfx", sfx: fx("hit") }] }] });
  const e = play(p);
  const ws = tap(e);
  e.press("a", 2, 40);
  const hit = SFX[fx("hit")].frames.flatMap((f) => [`400c=${(0x30 | f.v).toString(16)}`, `400e=${f.p.toString(16)}`]);
  assert.ok(hasRun(ws, hit), "every frame of the effect");
  assert.equal(e.ram("sfx_on", 1), 0, "it ended");
});

test("menus, walking into someone, and battles make their sounds", () => {
  const p = musicP();
  const tone = (key, i = 0) => `4004=${ctrl(SFX[fx(key)].frames[i]).toString(16)}`;
  const e = play(p);
  let ws = tap(e);
  e.press("start", 2, 30);
  assert.ok(ws.includes(tone("confirm")), "the menu opens");
  ws.length = 0;
  e.press("down", 2, 20);
  assert.ok(ws.includes(tone("cursor")), "the cursor moves");
  e.press("b", 2, 30);
  e.press("b", 2, 30);
  ws.length = 0;
  e.hold("down", 50);                                      // the soldier is in the way
  assert.ok(ws.filter((w) => w === tone("bump")).length >= 2, "bump, again while held");
  // a fight: the party hits; the enemy hits back
  const f = play(musicP());
  ws = tap(f);
  f.press("a", 2, 120); f.press("a", 2, 60);
  assert.equal(f.ram("bt_on"), 1);
  for (let i = 0; i < 60 && f.ram("bt_on"); i++) f.press("a", 2, 20);
  const noise = (key) => `400e=${SFX[fx(key)].frames[0].p.toString(16)}`;
  assert.ok(ws.includes(tone("confirm")), "FIGHT picked");
  assert.ok(ws.includes(noise("hit")) || ws.includes(tone("miss")), "the party's hit");
});

// ---- step 5: the sample game's songs ----
import { readFileSync } from "node:fs";
const SAMPLE = ["title", "village", "field", "battle", "victory", "levelup", "inn"];
const sampleFile = (n) => JSON.parse(readFileSync(new URL(`../art/starter/songs/${n}.json`, import.meta.url), "utf8"));

test("the sample's songs are its nes-tracker files, and each plays as in nes-tracker", () => {
  assert.equal(STARTER.songs.length, SAMPLE.length);
  SAMPLE.forEach((n, k) => {
    const doc = sampleFile(n);
    assert.equal(doc.format, "nestracker-v2");
    assert.deepEqual(readSong(JSON.stringify(doc)), STARTER.songs[k], n);
    const back = JSON.parse(songFile(STARTER.songs[k]));        // "save file" gives the same song back
    assert.deepEqual(readSong(JSON.stringify(back)), STARTER.songs[k]);
    assert.deepEqual(["p1", "p2", "noise"].map((c) => back.chans[c].shape), ["p1", "p2", "noise"].map((c) => doc.chans[c].shape));
    const p = bare();
    p.songs = [STARTER.songs[k]];
    p.maps[0].song = 0;
    const e = recorder(buildRom(p, engineBytes()).rom);
    const go = newGame(e);
    e.frames(700);
    const f0 = firstNote(e.log, go);
    const mine = states([], e.log).slice(f0);
    const theirs = states(...Object.values(trackerWrites(doc, mine.length)));
    for (let f = 0; f < mine.length; f++) assert.equal(mine[f], theirs[f], `${n}, frame ${f}`);
  });
});

test("the sample plays its songs: title, village (and its houses), field, battle", () => {
  const e = new Emu(buildRom(STARTER, engineBytes()).rom, { title: true });
  e.frames(60);
  assert.equal(e.ram("mus_cur"), 0, "title");
  for (let i = 0; i < 300 && !(e.ram("mn_n") && !e.ram("fade_lv")); i++) e.frames(1);
  e.frames(2);
  e.press("a", 2, 60);
  assert.equal(e.ram("map_id"), 0);
  assert.equal(e.ram("mus_cur"), 1, "village");
  assert.deepEqual(STARTER.maps.map((m) => m.song), [1, 1, 2, 1, null]);
  assert.deepEqual(STARTER.music, { title: 0, battle: 3, victory: 4, levelup: 5, inn: 6 });
});
