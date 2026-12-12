// export.js — turns a project into a playable .nes file.
//
// The engine ROM (engine/engine.nes) is the same for every game. This file
// packs the project into data and writes it into the engine's empty banks.
// The byte layout is documented in docs/DATA_FORMAT.md. If you change one,
// change the other, and engine/engine.asm.
//
// Pure functions, no DOM: runs in the browser and in node (tests).

import { FONT_HEX } from "./font.js";
import { musicBank, MUSIC_BANK, SONGS } from "./music.js";
import { SFX } from "./sfx.js";

export const LIMITS = {
  mapW: 16,           // smallest map: one screen
  mapH: 15,
  maxMapW: 128,       // biggest map (the original Dragon Quest world is about 120x120)
  maxMapH: 128,
  tiles: 64,          // map tiles (16x16) per project
  pieces: 128,        // unique 8x8 pieces across all map tiles
  chars: 32,          // character looks
  commons: 32,        // common events
  commonDepth: 4,     // common events inside common events (engine SC_DEEP)
  classes: 8,
  name: 8,            // party member and enemy names
  title: 24,          // the game's name on the title screen
  hp: 999,            // HP and MP
  level: 30,          // top level
  spells: 32,
  classSpells: 6,     // spells one class learns
  power: 255,         // a spell's strength
  zones: 16,          // kinds of battle zone
  zoneGroups: 8,      // enemy groups one zone can send
  zoneBlock: 8,       // zones are painted in squares of 8x8 map tiles
  xp: 65535,          // most XP a member can have
  stat: 255,          // strength, agility, defense, attack
  reward: 9999,       // XP and gold one enemy gives
  items: 64,
  carry: 8,           // items one party member carries
  gold: 65535,
  shop: 8,            // items one shop sells
  price: 65535,
  enemies: 64,
  groups: 64,         // enemy groups (who you fight together)
  groupWidth: 4,      // room in a battle: a small enemy takes 1, a big one 2
  groupKinds: 3,      // different enemies in one group (one color set each)
  smallEnemy: 48,     // enemy picture sizes, px (square)
  bigEnemy: 80,
  looksPerMap: 5,     // looks one map can use (3 more slots are kept for the party)
  events: 32,         // per map
  pages: 8,           // per event
  switches: 128,
  variables: 16,      // numbers 0-255 ("counters" in the editor)
  steps: 32,          // steps per page
  path: 16,           // steps in one "move person" path
  maps: 64,
  songs: SONGS,
  textCols: 26,
  textLines: 3,
};

export const DIRS = ["down", "up", "left", "right"];
const OP = { end: 0, text: 1, warp: 2, swon: 3, swoff: 4, vset: 5, vadd: 6, vsub: 7, ask: 8, wait: 9, fade: 10, move: 11, battle: 12,
  give: 13, take: 14, gold: 15, shop: 16, inn: 17, save: 18, theend: 19, gameover: 20, song: 21, fanfare: 22, sfx: 23, common: 24 };
const BANKS = 15;
const CODE_BANK = 14;            // the engine's second bank: menu code, then the item table
// item kinds -> the byte the engine reads
export const ITEM_KINDS = ["key", "hp", "mp", "weapon", "armor", "shield", "helmet"];
export const isGear = (it) => ITEM_KINDS.indexOf(it?.kind) >= 3;
// can a class wear this piece of gear? (`cant` lists the classes that can't)
export const canWear = (it, cls) => !(it.cant ?? []).includes(cls);
const BANK_SIZE = 0x4000;
const BANK_DATA = 0x3fe0;        // last 32 bytes hold the reset stub
const PIECE_BASE = 0x80;          // first BG tile slot for map art
const ROW_CHUNK = 4096;           // map rows are packed into chunks this big
const LOOK_SLOT0 = 3;             // sprite slots 0-2: party, 3-7: the map's looks

// The characters people on a map look like, in order of first use (any page).
// The ship and airship, each placed on one map. The ROM gets them as extra
// events at the end of that map's list (trigger 2: nothing starts them), so
// they show (and appear by switch) like anyone else.
export const VEHICLES = ["ship", "airship"];
export function vehicleEvents(p, mi) {
  const out = [];
  for (const kind of VEHICLES) {
    const v = p?.vehicles?.[kind];
    if (!v || v.map !== mi) continue;
    out.push({ kind, x: v.x, y: v.y, pages: [{ trigger: "vehicle", char: v.char, cond: v.sw != null ? { sw: v.sw, on: true } : null, script: [] }] });
  }
  return out;
}

// The character looks a map uses (its people, and any vehicle on it when p
// is given).
export function mapLooks(m, p = null) {
  const looks = [];
  const vehicles = p ? vehicleEvents(p, p.maps.indexOf(m)) : [];
  for (const ev of [...(m.events ?? []), ...vehicles])
    for (const pg of ev.pages ?? [])
      if (pg.char != null && !looks.includes(pg.char)) looks.push(pg.char);
  return looks;
}

// ---------- levels ----------

export const STAT_KEYS = ["hp", "mp", "str", "agi", "def"];
const statMax = (k) => (k === "hp" || k === "mp" ? LIMITS.hp : LIMITS.stat);
const statMin = (k) => (k === "hp" ? 1 : 0);

// A class's stats at a level: straight steps from its level 1 stats to its
// level 30 stats (c.top). They never go down.
export function classStats(c, level) {
  const out = {};
  for (const k of STAT_KEYS) {
    const a = clampN(c[k], statMin(k), statMax(k));
    const b = Math.max(a, clampN(c.top?.[k] ?? a, statMin(k), statMax(k)));
    out[k] = Math.round(a + ((b - a) * (level - 1)) / (LIMITS.level - 1));
  }
  return out;
}

// XP needed to be at each level (index 0 = level 1 = 0 XP). Level 2 needs
// p.leveling.first, level 30 p.leveling.last; in between it rises along a
// curve (power 2.2) that gets steeper, close to Dragon Quest's shape.
export function xpTable(p) {
  const first = clampN(p.leveling?.first ?? 10, 1, LIMITS.xp);
  const last = Math.max(first + LIMITS.level, clampN(p.leveling?.last ?? 30000, 1, LIMITS.xp));
  const t = [0];
  for (let l = 2; l <= LIMITS.level; l++)
    t.push(Math.max(t[l - 2] + 1, Math.min(LIMITS.xp, Math.round(first + (last - first) * Math.pow((l - 2) / (LIMITS.level - 2), 2.2)))));
  t[LIMITS.level - 1] = Math.min(LIMITS.xp, Math.max(t[LIMITS.level - 1], t[LIMITS.level - 2] + 1));
  return t;
}

// chance of a fight per step, out of 256: rarely 1 in 32, sometimes 1 in
// 16, often 1 in 8
export const ZONE_RATES = { 1: 8, 2: 16, 3: 32 };
export const zoneBlocks = (m) => [Math.ceil((m.w ?? LIMITS.mapW) / LIMITS.zoneBlock), Math.ceil((m.h ?? LIMITS.mapH) / LIMITS.zoneBlock)];

// a spell's kind byte: bit 0 all (else one), bit 1 the caster's own side,
// bit 2 heals. Damage always hits the other side, healing your own.
export const spellKind = (sp) => (sp.target === "all" ? 1 : 0) | (sp.effect === "heal" ? 6 : 0);

// ---------- budgets (shown live in the editor) ----------

// Map tiles share one set of 8x8 pieces (the quarters of each tile). Counts
// them the same way buildRom stores them. `own` holds, per tile, how many of
// its pieces no other tile uses: the ones to reuse or drop first.
export function tileBudget(tiles) {
  const users = new Map();
  tiles.forEach((t, i) => {
    for (const [x, y] of [[0, 0], [8, 0], [0, 8], [8, 8]]) {
      const key = piece(t.px, 16, x, y).join("");
      if (!users.has(key)) users.set(key, new Set());
      users.get(key).add(i);
    }
  });
  const own = tiles.map(() => 0);
  for (const set of users.values()) if (set.size === 1) own[[...set][0]]++;
  return { used: users.size, max: LIMITS.pieces, own };
}

// The words for a map tile change that would go over the piece budget.
export function tileBudgetSays(tiles, b = tileBudget(tiles)) {
  const top = tiles.map((t, i) => [t.name, b.own[i]]).filter(([, n]) => n > 0)
    .sort((x, y) => y[1] - x[1]).slice(0, 3).map(([n, k]) => `${n} (${k})`);
  return `That would make ${b.used} different 8x8 pieces across your map tiles; the limit is ${b.max}. ` +
    "Reuse quarters: copy a quarter from another tile instead of drawing a new one, or delete tiles you don't use." +
    (top.length ? ` Tiles with the most pieces of their own: ${top.join(", ")}.` : "");
}

// An enemy's pieces, and the most pieces any of its groups uses together
// (a battle loads all of a group's kinds at once).
export function enemyBudget(p, ei) {
  const own = enemyPieces(p.enemies[ei]).tiles.length;
  let worst = own, worstGroup = -1;
  (p.groups ?? []).forEach((g, gi) => {
    const kinds = [...new Set(g.enemies)];
    if (!kinds.includes(ei) || kinds.some((id) => !p.enemies[id])) return;
    const n = kinds.reduce((a, id) => a + enemyPieces(p.enemies[id]).tiles.length, 0);
    if (n > worst || worstGroup < 0 && n >= worst) { worst = n; worstGroup = gi; }
  });
  return { own, worst, worstGroup, max: LIMITS.pieces };
}

export function enemyBudgetSays(b) {
  return `That would make group ${b.worstGroup + 1} use ${b.worst} different 8x8 pieces together; the limit is ${b.max}. ` +
    "Repeat more of the picture (identical 8x8 squares are stored once, empty ones are free), or take an enemy out of that group.";
}

// Room an enemy takes in a battle: 4 small or 2 big fit side by side.
export const enemyWidth = (e) => (e.size === "big" ? 2 : 1);

// What's wrong with a group, or null. A group is up to 4 enemies (by room)
// of up to 3 different kinds, whose pieces fit in 128 tiles together.
export function groupProblem(p, g) {
  const ids = g?.enemies ?? [];
  if (!ids.length) return "This group has no enemies.";
  if (ids.some((id) => !p.enemies[id])) return "This group uses an enemy that doesn't exist.";
  const room = ids.reduce((a, id) => a + enemyWidth(p.enemies[id]), 0);
  if (room > LIMITS.groupWidth) return "Too many enemies: a battle fits 4 small or 2 big ones.";
  const kinds = [...new Set(ids)];
  if (kinds.length > LIMITS.groupKinds) return `A group can have up to ${LIMITS.groupKinds} different enemies.`;
  const pieces = kinds.reduce((a, id) => a + enemyPieces(p.enemies[id]).tiles.length, 0);
  if (pieces > LIMITS.pieces) return `These enemies use ${pieces} different 8x8 pieces together; the limit is ${LIMITS.pieces}.`;
  return null;
}

export const enemySize = (e) => (e.size === "big" ? LIMITS.bigEnemy : LIMITS.smallEnemy);
export const blankEnemyArt = (size) => "0".repeat(size * size);

// An enemy picture as 8x8 pieces: blank pieces are free (they use the blank
// tile), identical pieces are stored once. Returns { tiles, layout } where
// layout holds a piece number (1-based) or 0 for blank, row by row.
export function enemyPieces(e) {
  const n = enemySize(e) / 8, tiles = [], keys = new Map(), layout = [];
  for (let ty = 0; ty < n; ty++)
    for (let tx = 0; tx < n; tx++) {
      const pc = piece(e.px, n * 8, tx * 8, ty * 8);
      if (pc.every((v) => v === 0)) { layout.push(0); continue; }
      const key = pc.join("");
      if (!keys.has(key)) { tiles.push(pc); keys.set(key, tiles.length); }
      layout.push(keys.get(key));
    }
  return { tiles, layout };
}

// ---------- tile helpers ----------

// px: string or array of 0-3 values, row-major, `w` wide. Returns 8x8 piece.
function piece(px, w, x0, y0) {
  const out = new Array(64);
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) out[y * 8 + x] = +px[(y0 + y) * w + x0 + x];
  return out;
}

function encodePiece(p) {
  const b = new Uint8Array(16);
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      const v = p[y * 8 + x];
      b[y] |= (v & 1) << (7 - x);
      b[y + 8] |= ((v >> 1) & 1) << (7 - x);
    }
  return b;
}

function fromRows(rows) {   // ["...3....", ...] -> 64 values
  return rows.join("").split("").map((c) => (c === "." ? 0 : +c));
}

const BOX = {
  1: ["........", "........", ".....333", "....3...", "...3....", "...3....", "...3....", "...3...."],
  2: ["........", "........", "33333333", "........", "........", "........", "........", "........"],
  3: ["........", "........", "333.....", "...3....", "....3...", "....3...", "....3...", "....3..."],
  4: ["...3....", "...3....", "...3....", "...3....", "...3....", "...3....", "...3....", "...3...."],
  5: ["....3...", "....3...", "....3...", "....3...", "....3...", "....3...", "....3...", "....3..."],
  6: ["...3....", "...3....", "...3....", "...3....", "....3...", ".....333", "........", "........"],
  7: ["........", "........", "........", "........", "........", "33333333", "........", "........"],
  8: ["....3...", "....3...", "....3...", "....3...", "...3....", "333.....", "........", "........"],
  9: [".3......", ".33.....", ".333....", ".3333...", ".333....", ".33.....", ".3......", "........"],   // menu cursor
  0x7f: ["........", "........", ".333333.", "..3333..", "...33...", "........", "........", "........"],
};

function fontPiece(code) {
  const hex = FONT_HEX[code - 0x20];
  const out = [];
  for (let y = 0; y < 8; y++) {
    const row = parseInt(hex.substr(y * 2, 2), 16);
    for (let x = 0; x < 8; x++) out.push(row & (0x80 >> x) ? 3 : 0);
  }
  return out;
}

// ---------- text ----------

// Splits text into pages of 3 lines x 26 columns, word-wrapped.
// A blank line starts a new page. Returns bytes: ASCII, 0x0A new line,
// 0x0C new page (waits for a button), 0x00 end.
export function textPages(str) {
  const pages = [[]];
  const last = () => pages[pages.length - 1];
  const pushLine = (l) => { if (last().length === LIMITS.textLines) pages.push([]); last().push(l); };
  const clean = String(str ?? "").replace(/\r/g, "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
  for (const para of clean.split("\n")) {
    if (para.trim() === "") { if (last().length) pages.push([]); continue; }
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      let w = word;
      while (w.length > LIMITS.textCols) {          // very long word: hard break
        if (line) { pushLine(line); line = ""; }
        pushLine(w.slice(0, LIMITS.textCols));
        w = w.slice(LIMITS.textCols);
      }
      if (!line) line = w;
      else if (line.length + 1 + w.length <= LIMITS.textCols) line += " " + w;
      else { pushLine(line); line = w; }
    }
    if (line) pushLine(line);
  }
  return pages.filter((pg) => pg.length);
}

export function encodeText(str, center = false) {
  const out = [];
  textPages(str).map((pg) => (center ? pg.map((l) => " ".repeat((LIMITS.textCols - l.length) >> 1) + l) : pg)).forEach((pg, pi) => {
    if (pi) out.push(0x0c);
    pg.forEach((line, li) => {
      if (li) out.push(0x0a);
      for (const ch of line) {
        const c = ch.charCodeAt(0);
        out.push(c >= 0x20 && c <= 0x7e ? c : 0x3f);
      }
    });
  });
  out.push(0);
  return out;
}

// The ending's text: the same pages and lines, each line centered (the
// engine types it on a blank screen).
export const encodeEnding = (str) => encodeText(str, true);

// ---------- map rows ----------

// One map row -> bytes: 0 then the cells (raw), or 1 then (count, cell)
// runs, whichever is shorter.
export function encodeRow(cells) {
  const runs = [1];
  for (let i = 0; i < cells.length;) {
    let n = 1;
    while (i + n < cells.length && cells[i + n] === cells[i] && n < 255) n++;
    runs.push(n, cells[i]);
    i += n;
  }
  return runs.length < cells.length + 1 ? runs : [0, ...cells];
}

// ---------- packing ----------
// A blob is a run of bytes placed in one bank. refs patch 3-byte far
// pointers (bank, lo, hi) to other blobs once everything is placed; `add`
// points that many bytes into the target.

function blob(name, bytes, refs = []) { return { name, bytes, refs }; }

// `used` says how much of each bank is taken already (the engine's code in
// its second bank). A blob with `pin` must go in that bank; those go first.
function pack(blobs, used) {
  const order = [...blobs.filter((b) => b.pin != null), ...blobs.filter((b) => b.pin == null)];
  for (const b of order) {
    if (b.bytes.length > BANK_DATA) throw new Error(`${b.name} is too big for one bank (${b.bytes.length} bytes)`);
    let bank = b.pin ?? used.findIndex((u) => u + b.bytes.length <= BANK_DATA);
    if (b.pin != null && used[bank] + b.bytes.length > BANK_DATA) throw new Error(`The ${b.name} list is too big.`);
    if (bank < 0) throw new Error("The game is too big: all ROM banks are full.");
    b.bank = bank;
    b.addr = 0x8000 + used[bank];
    used[bank] += b.bytes.length;
  }
  for (const b of blobs)
    for (const r of b.refs) {
      const t = r.target, addr = t.addr + (r.add ?? 0);
      b.bytes[r.offset] = t.bank;
      b.bytes[r.offset + 1] = addr & 0xff;
      b.bytes[r.offset + 2] = addr >> 8;
    }
  return used;
}

// ---------- main ----------

export function buildRom(project, engine) {
  const problems = [];
  const fail = (msg) => { throw new Error(msg); };
  const p = project;
  if (engine.length !== 16 + 16 * BANK_SIZE) fail("Engine ROM has the wrong size.");

  if (!p.tiles?.length) fail("The project has no map tiles.");
  if (p.tiles.length > LIMITS.tiles) fail(`Too many map tiles: ${p.tiles.length} of ${LIMITS.tiles}.`);
  if (!p.chars?.length) fail("The project needs at least one character.");
  if (p.chars.length > LIMITS.chars) fail(`Too many characters: ${p.chars.length} of ${LIMITS.chars}.`);
  if (!p.classes?.length) fail("The project needs at least one class.");
  if (p.classes.length > LIMITS.classes) fail(`Too many classes: ${p.classes.length} of ${LIMITS.classes}.`);
  for (const c of p.classes) if (!p.chars[c.char]) fail(`The class "${c.name}" has no look. Pick one in the party tab.`);
  if (p.party?.length !== 3) fail("The party needs exactly 3 members.");
  p.party.forEach((m, k) => { if (!p.classes[m.cls]) fail(`Party member ${k + 1} has no class. Pick one in the party tab.`); });
  const memberChar = (k) => p.classes[p.party[k].cls].char;
  const enemies = p.enemies ?? [];
  if (enemies.length > LIMITS.enemies) fail(`Too many enemies: ${enemies.length} of ${LIMITS.enemies}.`);
  if (!p.maps?.length) fail("The project has no maps.");
  if (p.maps.length > LIMITS.maps) fail(`Too many maps: ${p.maps.length} of ${LIMITS.maps}.`);

  // BG pattern table: fixed system tiles + deduplicated pieces of map tiles
  const bg = new Uint8Array(4096);
  const put = (table, slot, px) => table.set(encodePiece(px), slot * 16);
  for (const [slot, rows] of Object.entries(BOX)) put(bg, +slot, fromRows(rows));
  for (let c = 0x20; c <= 0x7e; c++) put(bg, c, fontPiece(c));
  const pieceSlots = new Map();
  const slotFor = (px) => {
    const key = px.join("");
    if (!pieceSlots.has(key)) {
      const slot = PIECE_BASE + pieceSlots.size;
      if (slot > 0xff) fail(`Map tiles use too many unique 8x8 pieces (limit ${LIMITS.pieces}). Reuse more art between tiles.`);
      pieceSlots.set(key, slot);
      put(bg, slot, px);
    }
    return pieceSlots.get(key);
  };
  const mt = [p.tiles.length];
  for (const t of p.tiles) {
    const q = [piece(t.px, 16, 0, 0), piece(t.px, 16, 8, 0), piece(t.px, 16, 0, 8), piece(t.px, 16, 8, 8)];
    mt.push(...q.map(slotFor), (t.pal & 3) | (t.ship ? 0x20 : 0) | (t.land ? 0x40 : 0) | (t.solid ? 0x80 : 0));
  }

  const blobs = [];
  const header = blob("header", new Array(200).fill(0));
  const vehHeader = [];       // [vehicle, map + 1, event number, x, y] -> header 192-199
  blobs.push(header);
  const bgBlob = blob("background tiles", Array.from(bg));
  const mtBlob = blob("tile table", mt);
  blobs.push(bgBlob, mtBlob);

  // Each character used anywhere: 32 tiles (512 bytes), dir*8 + step*4 +
  // quarter. The engine copies them into a sprite slot when a map loads.
  const charBlobs = new Map();
  const charBlob = (c) => {
    if (charBlobs.has(c)) return charBlobs.get(c);
    const ch = p.chars[c], spr = new Uint8Array(512);
    DIRS.forEach((d, di) => {
      for (let f = 0; f < 2; f++) {
        const px = ch.frames?.[d]?.[f] ?? ch.frames?.[d]?.[0];
        if (!px) fail(`Character "${ch.name}" is missing its ${d} frame.`);
        const base = di * 8 + f * 4;
        put(spr, base, piece(px, 16, 0, 0));
        put(spr, base + 1, piece(px, 16, 8, 0));
        put(spr, base + 2, piece(px, 16, 0, 8));
        put(spr, base + 3, piece(px, 16, 8, 8));
      }
    });
    const b = blob(`character "${ch.name}"`, Array.from(spr));
    blobs.push(b);
    charBlobs.set(c, b);
    return b;
  };
  const partyBlobs = [0, 1, 2].map((k) => charBlob(memberChar(k)));

  const bgPal = (p.palettes?.bg ?? []).flat();
  const sprPal = (p.palettes?.spr ?? []).flat();
  if (bgPal.length !== 16 || sprPal.length !== 16) fail("Palettes must be 4 background + 4 character palettes of 4 colors.");

  // maps, events, scripts, text
  // Map rows are compressed and stored in shared chunks (identical rows are
  // stored once). The map record holds a far pointer to each row.
  const rowChunks = [];
  const rowSeen = new Map();
  const placeRow = (enc) => {
    const key = enc.join(",");
    if (rowSeen.has(key)) return rowSeen.get(key);
    let chunk = rowChunks[rowChunks.length - 1];
    if (!chunk || chunk.bytes.length + enc.length > ROW_CHUNK) {
      chunk = blob(`map rows ${rowChunks.length + 1}`, []);
      rowChunks.push(chunk);
    }
    const at = { chunk, add: chunk.bytes.length };
    chunk.bytes.push(...enc);
    rowSeen.set(key, at);
    return at;
  };

  const mapBlobs = p.maps.map((m, mi) => {
    const where = `Map "${m.name}"`;
    const w = m.w ?? LIMITS.mapW, h = m.h ?? LIMITS.mapH;
    if (w < LIMITS.mapW || h < LIMITS.mapH || w > LIMITS.maxMapW || h > LIMITS.maxMapH)
      fail(`${where} is ${w}x${h}. Maps can be ${LIMITS.mapW}x${LIMITS.mapH} up to ${LIMITS.maxMapW}x${LIMITS.maxMapH}.`);
    if (m.cells.length !== w * h) fail(`${where} has the wrong size.`);
    const vehicles = vehicleEvents(p, mi);
    const events = [...(m.events ?? []), ...vehicles];
    if (events.length > LIMITS.events) fail(`${where} has ${events.length} people and events${vehicles.length ? " (counting the ship and airship)" : ""}; the limit is ${LIMITS.events}.`);
    vehicles.forEach((v, k) => {
      const vi = VEHICLES.indexOf(v.kind);
      if (v.x < 0 || v.y < 0 || v.x >= w || v.y >= h) fail(`The ${v.kind} is off its map (${m.name}).`);
      if (v.pages[0].char == null) fail(`The ${v.kind} needs a look (map tab, ship + airship).`);
      if ((m.events ?? []).some((ev) => ev.x === v.x && ev.y === v.y)) fail(`The ${v.kind} is on top of someone at ${v.x}, ${v.y} (${m.name}).`);
      vehHeader.push([vi, mi + 1, events.length - vehicles.length + k, v.x, v.y]);
    });
    const bytes = [w, h, ...(m.palettes ?? p.palettes.bg).flat(), 0, events.length];
    const refs = [];
    // character looks this map uses -> sprite slots 3-7
    const looks = mapLooks({ events });
    for (const c of looks) if (c < 1 || c >= p.chars.length) fail(`${where}: someone there uses a character that doesn't exist.`);
    if (looks.length > LIMITS.looksPerMap)
      fail(`${where} uses ${looks.length} different character looks; the limit is ${LIMITS.looksPerMap} per map. Let some people share a look.`);
    bytes.push(looks.length);
    for (let i = 0; i < LIMITS.looksPerMap; i++) {
      if (i < looks.length) refs.push({ offset: bytes.length, target: charBlob(looks[i]) });
      bytes.push(0, 0, 0, i < looks.length ? p.chars[looks[i]].pal & 3 : 0);
    }
    for (const c of m.cells) if (c < 0 || c >= p.tiles.length) fail(`${where} uses a tile that doesn't exist.`);
    for (let y = 0; y < h; y++) {
      const at = placeRow(encodeRow(m.cells.slice(y * w, y * w + w)));
      refs.push({ offset: bytes.length, target: at.chunk, add: at.add });
      bytes.push(0, 0, 0);
    }
    events.forEach((ev) => {
      const ew = `${where}, event at ${ev.x},${ev.y}`;
      if (ev.x < 0 || ev.x >= w || ev.y < 0 || ev.y >= h) fail(`${ew} is off the map.`);
      const pages = ev.pages ?? [];
      if (!pages.length) fail(`${ew} has no pages.`);
      if (pages.length > LIMITS.pages) fail(`${ew} has more than ${LIMITS.pages} pages.`);
      bytes.push(ev.x, ev.y, pages.length);
      pages.forEach((pg, pi) => {
        const sw = pg.cond ? pg.cond.sw : 0xff;
        if (pg.cond && (sw < 0 || sw >= LIMITS.switches)) fail(`${ew}: switch ${sw} doesn't exist.`);
        const vr = pg.vcond ? pg.vcond.v : 0xff;
        if (pg.vcond && (vr < 0 || vr >= LIMITS.variables)) fail(`${ew}: counter ${vr + 1} doesn't exist.`);
        const atLeast = pg.vcond ? Math.max(0, Math.min(255, pg.vcond.min | 0)) : 0;
        const slot = pg.char == null ? 0xff : LOOK_SLOT0 + looks.indexOf(pg.char);
        bytes.push(sw, pg.cond?.on === false ? 0 : 1, vr, atLeast, pg.trigger === "touch" ? 1 : pg.trigger === "vehicle" ? 2 : 0, slot);
        const script = compileScript(pg.script ?? [], p, `${ew}, page ${pi + 1}`, blobs, fail, events.length);
        refs.push({ offset: bytes.length, target: script });
        bytes.push(0, 0, 0);
        const it = pg.icond ? pg.icond.item : 0xff;
        if (pg.icond && !p.items?.[it]) fail(`${ew}: the item it checks for doesn't exist.`);
        bytes.push(it);
      });
    });
    return blob(`map ${mi}`, bytes, refs);
  });
  blobs.push(...rowChunks);
  blobs.push(...mapBlobs);
  const mapTable = blob("map table", new Array(p.maps.length * 3).fill(0),
    mapBlobs.map((b, i) => ({ offset: i * 3, target: b })));
  blobs.push(mapTable);

  for (const kind of VEHICLES) {
    const v = p.vehicles?.[kind];
    if (!v) continue;
    if (!p.maps[v.map]) fail(`The ${kind} is on a map that doesn't exist.`);
    if (v.sw != null && (v.sw < 0 || v.sw >= LIMITS.switches)) fail(`The ${kind} appears with a switch that doesn't exist.`);
  }
  const s = p.start ?? { map: 0, x: 0, y: 0, dir: "down" };
  if (!p.maps[s.map]) fail("The start position is on a map that doesn't exist.");
  if (s.x < 0 || s.y < 0 || s.x >= (p.maps[s.map].w ?? LIMITS.mapW) || s.y >= (p.maps[s.map].h ?? LIMITS.mapH)) fail("The start position is off the map.");
  const h = header.bytes;
  const xpNeed = xpTable(p);
  for (const [vi, ...rest] of vehHeader) h.splice(192 + vi * 4, 4, ...rest);
  h.splice(0, 10, 0x45, 0x5a, 0x52, 0x50, 13, p.maps.length, s.map, s.x, s.y, Math.max(0, DIRS.indexOf(s.dir)));
  header.refs.push({ offset: 10, target: bgBlob }, { offset: 13, target: partyBlobs[0] },
    { offset: 16, target: mtBlob }, { offset: 19, target: mapTable },
    { offset: 73, target: partyBlobs[1] }, { offset: 76, target: partyBlobs[2] });
  for (let i = 0; i < 16; i++) h[22 + i] = sprPal[i];
  // after losing: 0 back to the last save, 1 wake up with half the gold
  h[185] = p.afterLosing === "save" ? 0 : 1;
  // the title screen: picture (map + 1, 0 = none), 1 = hide the name
  if (p.titleMap != null && !p.maps[p.titleMap]) fail("The title picture is a map that doesn't exist. Pick another in the game tab.");
  h[186] = p.titleMap == null ? 0 : p.titleMap + 1;
  h[187] = p.titleName === false ? 1 : 0;
  // the game's name for the title screen (up to 24 characters, 0-ended)
  [...String(p.title ?? "").trim().slice(0, LIMITS.title)].forEach((ch, i) => {
    const c = ch.charCodeAt(0); h[160 + i] = c >= 0x20 && c < 0x7f ? c : 0x20;
  });
  // party: palettes, then names (up to 8 characters, 0-ended, 9 bytes each)
  p.party.forEach((m, k) => {
    h[38 + k] = p.chars[memberChar(k)].pal & 3;
    const name = asciiName(m.name || `member ${k + 1}`);
    name.forEach((c, i) => { h[46 + k * 9 + i] = c; });
    // starting stats at their starting level: HP, MP (16-bit), strength,
    // agility, defense, level; then starting XP and class
    const lv = clampN(m.level ?? 1, 1, LIMITS.level), st = classStats(p.classes[m.cls], lv), o = 79 + k * 8;
    h.splice(o, 8, st.hp & 255, st.hp >> 8, st.mp & 255, st.mp >> 8, st.str, st.agi, st.def, lv);
    const xp = xpNeed[lv - 1];
    h[114 + k * 2] = xp & 255; h[115 + k * 2] = xp >> 8;
    h[120 + k] = m.cls;
  });

  // items: 16 bytes each [kind, power, price 16-bit, classes that can't
  // wear it (bit = class), 0, 0, name x9].
  // The table always goes in the engine's second bank (the menus there
  // read it without switching banks).
  const items = p.items ?? [];
  if (items.length > LIMITS.items) fail(`Too many items: ${items.length} of ${LIMITS.items}.`);
  const itBytes = [];
  items.forEach((it, i) => {
    const kind = ITEM_KINDS.indexOf(it.kind);
    if (kind < 0) fail(`The item "${it.name}" is an unknown kind.`);
    const price = clampN(it.price, 0, LIMITS.price), name = asciiName(it.name || `item ${i + 1}`);
    const cant = (it.cant ?? []).reduce((m, c) => m | (c >= 0 && c < 8 ? 1 << c : 0), 0);
    itBytes.push(kind, clampN(it.power, 0, LIMITS.power), price & 255, price >> 8, cant, 0, 0, ...name, ...new Array(9 - name.length).fill(0));
  });
  const itBlob = blob("items", itBytes.length ? itBytes : [0]);
  itBlob.pin = CODE_BANK;
  blobs.push(itBlob);
  header.refs.push({ offset: 130, target: itBlob });

  // common events: step lists any script can run (header 188)
  const commons = p.commons ?? [];
  if (commons.length > LIMITS.commons) fail(`There are ${commons.length} common events; the limit is ${LIMITS.commons}.`);
  checkCommons(commons, fail);
  if (commons.length) {
    const scripts = commons.map((ce) => compileScript(ce.script ?? [], p, `The common event "${ce.name}"`, blobs, fail));
    const ceTable = blob("common events", new Array(commons.length * 3).fill(0), scripts.map((t, i) => ({ offset: i * 3, target: t })));
    blobs.push(ceTable);
    header.refs.push({ offset: 188, target: ceTable });
  }
  h[133] = items.length;
  const gold = clampN(p.gold ?? 0, 0, LIMITS.gold);
  h[134] = gold & 255; h[135] = gold >> 8;
  // starting items: 8 per member, item + 1 (0 = none). Gear they start
  // with is worn (bit 7): the first piece of each kind their class can wear.
  p.party.forEach((m, k) => {
    const carry = m.items ?? [], worn = new Set();
    if (carry.length > LIMITS.carry) fail(`${m.name || `Member ${k + 1}`} starts with more than ${LIMITS.carry} items.`);
    carry.forEach((id, s) => {
      const it = items[id];
      if (!it) fail(`${m.name || `Member ${k + 1}`} starts with an item that doesn't exist.`);
      const wear = isGear(it) && canWear(it, m.cls) && !worn.has(it.kind);
      if (wear) worn.add(it.kind);
      h[136 + k * 8 + s] = (id + 1) | (wear ? 0x80 : 0);
    });
  });

  // levels: XP needed for levels 1-30 (16-bit each), then each class's
  // stats at levels 1-30 (7 bytes a level: HP, MP 16-bit, str, agi, def)
  const lvBytes = xpNeed.flatMap((x) => [x & 255, x >> 8]);
  for (const c of p.classes)
    for (let l = 1; l <= LIMITS.level; l++) {
      const st = classStats(c, l);
      lvBytes.push(st.hp & 255, st.hp >> 8, st.mp & 255, st.mp >> 8, st.str, st.agi, st.def);
    }
  const lvBlob = blob("levels", lvBytes);
  blobs.push(lvBlob);
  header.refs.push({ offset: 111, target: lvBlob });

  // spells: 32 records of 12 bytes (MP, kind, power, name x9), then each
  // class's list of 6 [spell + 1 (0 = none), level learned]
  const spells = p.spells ?? [];
  if (spells.length > LIMITS.spells) fail(`Too many spells: ${spells.length} of ${LIMITS.spells}.`);
  const spBytes = new Array(LIMITS.spells * 12 + LIMITS.classes * 12).fill(0);
  spells.forEach((sp, i) => {
    spBytes.splice(i * 12, 3, clampN(sp.mp, 0, LIMITS.stat), spellKind(sp), clampN(sp.power, 0, LIMITS.power));
    asciiName(sp.name || `spell ${i + 1}`).forEach((ch, k) => { spBytes[i * 12 + 3 + k] = ch; });
  });
  p.classes.forEach((c, ci) => {
    const list = c.spells ?? [];
    if (list.length > LIMITS.classSpells) fail(`The class "${c.name}" learns more than ${LIMITS.classSpells} spells.`);
    list.forEach((ls, k) => {
      if (!spells[ls.spell]) fail(`The class "${c.name}" learns a spell that doesn't exist.`);
      const o = LIMITS.spells * 12 + ci * 12 + k * 2;
      spBytes[o] = ls.spell + 1; spBytes[o + 1] = clampN(ls.level, 1, LIMITS.level);
    });
  });
  const spBlob = blob("spells", spBytes);
  blobs.push(spBlob);
  // music: always the start of its own bank (the engine reads its tables at $8000)
  const muBytes = musicBank(p, fail);
  if (muBytes.length > BANK_DATA) fail(`The songs take too much room: ${muBytes.length} of ${BANK_DATA} bytes. Remove a song, or use fewer different parts.`);
  const muBlob = blob("music", muBytes);
  muBlob.pin = MUSIC_BANK;
  blobs.push(muBlob);
  header.refs.push({ offset: 123, target: spBlob });
  h[126] = spells.length;

  // enemies: a 32-byte record each, and a picture blob each
  const enemyTable = blob("enemy table", new Array(Math.max(1, enemies.length) * 32).fill(0));
  enemies.forEach((e, i) => {
    const size = enemySize(e);
    if ((e.px ?? "").length !== size * size) fail(`The enemy "${e.name}" has a broken picture.`);
    const { tiles, layout } = enemyPieces(e);
    if (tiles.length > LIMITS.pieces) fail(`The enemy "${e.name}" uses ${tiles.length} different 8x8 pieces; the limit is ${LIMITS.pieces}.`);
    const pic = blob(`enemy "${e.name}" picture`, [tiles.length, ...tiles.flatMap((t) => Array.from(encodePiece(t))), ...layout]);
    blobs.push(pic);
    const o = i * 32, r = enemyTable.bytes, hp = clampN(e.hp, 1, LIMITS.hp);
    const xp = clampN(e.xp, 0, LIMITS.reward), gold = clampN(e.gold, 0, LIMITS.reward);
    r.splice(o, 14, hp & 255, hp >> 8, clampN(e.atk, 0, LIMITS.stat), clampN(e.def, 0, LIMITS.stat), clampN(e.agi, 0, LIMITS.stat),
      xp & 255, xp >> 8, gold & 255, gold >> 8, size / 8, size / 8, ...[0, 1, 2].map((k) => (e.pal?.[k] ?? 0x30) & 0x3f));
    enemyTable.refs.push({ offset: o + 14, target: pic });
    asciiName(e.name || `enemy ${i + 1}`).forEach((ch, k) => { r[o + 17 + k] = ch; });
    // its spell (+1, 0 = none) and how often it casts, in 4 turns
    if (e.spell != null && e.spell >= 0) {
      if (!(p.spells ?? [])[e.spell]) fail(`The enemy "${e.name}" casts a spell that doesn't exist.`);
      r[o + 26] = e.spell + 1; r[o + 27] = clampN(e.often ?? 1, 1, 3);
    }
  });
  blobs.push(enemyTable);
  header.refs.push({ offset: 103, target: enemyTable });
  h[106] = enemies.length;

  // groups: [count, enemy numbers x4] each
  const groups = p.groups ?? [];
  if (groups.length > LIMITS.groups) fail(`Too many enemy groups: ${groups.length} of ${LIMITS.groups}.`);
  const groupTable = blob("group table", new Array(Math.max(1, groups.length) * 5).fill(0));
  groups.forEach((g, i) => {
    const bad = groupProblem(p, g);
    if (bad) fail(`Enemy group ${i + 1}: ${bad}`);
    groupTable.bytes.splice(i * 5, 1 + g.enemies.length, g.enemies.length, ...g.enemies);
  });
  blobs.push(groupTable);
  header.refs.push({ offset: 107, target: groupTable });
  h[110] = groups.length;

  // battle zones: 16 x [chance per step, group count, 8 groups], then per
  // map [kind, a, b, c]: kind 0 no random battles, 1 one zone (a), 2 zones
  // painted in 8x8-tile squares (a,b,c = far ptr to one byte per square,
  // zone + 1 or 0, row by row)
  const zones = p.zones ?? [];
  if (zones.length > LIMITS.zones) fail(`Too many battle zones: ${zones.length} of ${LIMITS.zones}.`);
  const znBytes = new Array(LIMITS.zones * 10 + p.maps.length * 4).fill(0);
  const znRefs = [];
  zones.forEach((z, i) => {
    const gs = z.groups ?? [];
    if (gs.length > LIMITS.zoneGroups) fail(`Battle zone "${z.name}" has more than ${LIMITS.zoneGroups} enemy groups.`);
    if (gs.some((g) => !groups[g])) fail(`Battle zone "${z.name}" uses an enemy group that doesn't exist.`);
    znBytes.splice(i * 10, 2 + gs.length, ZONE_RATES[z.rate] ?? 16, gs.length, ...gs);
  });
  p.maps.forEach((m, mi) => {
    const b = m.battles ?? { mode: "off" }, o = LIMITS.zones * 10 + mi * 4;
    const zoneOk = (z) => z == null || z < 0 || zones[z];
    if (b.mode === "map") {
      if (!zones[b.zone]) fail(`Map "${m.name}" uses a battle zone that doesn't exist.`);
      znBytes[o] = 1; znBytes[o + 1] = b.zone;
    } else if (b.mode === "area") {
      const [bw, bh] = zoneBlocks(m), grid = [];
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
        const z = b.grid?.[y * 16 + x] ?? -1;
        if (!zoneOk(z)) fail(`Map "${m.name}" uses a battle zone that doesn't exist.`);
        grid.push(z >= 0 ? z + 1 : 0);
      }
      const gb = blob(`map ${mi} zones`, grid);
      blobs.push(gb);
      znBytes[o] = 2;
      znRefs.push({ offset: o + 1, target: gb });
    }
  });
  const znBlob = blob("battle zones", znBytes, znRefs);
  blobs.push(znBlob);
  header.refs.push({ offset: 127, target: znBlob });

  // the engine's second bank starts with the address its free space starts at
  const cb = 16 + CODE_BANK * BANK_SIZE, codeLen = (engine[cb] | (engine[cb + 1] << 8)) - 0x8000;
  if (codeLen < 2 || codeLen > BANK_DATA) fail("Engine ROM is broken (second bank).");
  const start = new Array(BANKS).fill(0);
  start[CODE_BANK] = codeLen;
  const used = pack(blobs, start.slice());
  if (muBlob.addr !== 0x8000) fail("Engine ROM is broken (music bank).");

  // write into a copy of the engine ROM
  const rom = new Uint8Array(engine);
  const fixed = 16 + 15 * BANK_SIZE;
  const stub = engine.slice(fixed + BANK_SIZE - 32, fixed + BANK_SIZE);
  for (let bank = 0; bank < BANKS; bank++) {
    const base = 16 + bank * BANK_SIZE;
    rom.fill(0xff, base + start[bank], base + BANK_SIZE);
    rom.set(stub, base + BANK_SIZE - 32);
  }
  for (const b of blobs) rom.set(b.bytes, 16 + b.bank * BANK_SIZE + (b.addr - 0x8000));

  const total = used.reduce((a, b) => a + b, 0) - codeLen;
  return {
    rom,
    report: {
      bytesUsed: total,
      bytesFree: BANKS * BANK_DATA - codeLen - total,
      pieces: pieceSlots.size,
      piecesMax: LIMITS.pieces,
      problems,
    },
  };
}

const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(+v || 0)));
const asciiName = (s) => [...String(s).slice(0, LIMITS.name)].map((ch) => { const c = ch.charCodeAt(0); return c >= 0x20 && c < 0x7f ? c : 0x20; });

// Common events can run each other, but never themselves (that would never
// end), and only LIMITS.commonDepth deep.
function checkCommons(commons, fail) {
  const depth = [], busy = new Set();
  const d = (i) => {
    if (busy.has(i)) fail(`The common event "${commons[i].name}" runs itself, straight or through other common events. That would never end.`);
    if (depth[i] != null) return depth[i];
    busy.add(i);
    let m = 0;
    for (const c of commons[i].script ?? []) if (c.op === "common" && commons[c.ev]) m = Math.max(m, d(c.ev));
    busy.delete(i);
    return (depth[i] = m + 1);
  };
  commons.forEach((ce, i) => {
    if (d(i) > LIMITS.commonDepth) fail(`The common event "${ce.name}" runs common events inside common events ${d(i)} deep; the limit is ${LIMITS.commonDepth}.`);
  });
}

function compileScript(cmds, p, where, blobs, fail, evCount = 0) {
  const bytes = [];
  const refs = [];
  if (cmds.length > LIMITS.steps) fail(`${where} has ${cmds.length} steps; the limit is ${LIMITS.steps}.`);
  for (const c of cmds) {
    if (c.op === "text") {
      const t = blob(`${where} text`, encodeText(c.text));
      blobs.push(t);
      bytes.push(OP.text);
      refs.push({ offset: bytes.length, target: t });
      bytes.push(0, 0, 0);
    } else if (c.op === "warp") {
      const to = p.maps[c.map];
      if (!to) fail(`${where}: "go to map" points at a map that doesn't exist.`);
      if (c.x < 0 || c.x >= (to.w ?? LIMITS.mapW) || c.y < 0 || c.y >= (to.h ?? LIMITS.mapH)) fail(`${where}: "go to map" position is off the map.`);
      bytes.push(OP.warp, c.map, c.x, c.y);
    } else if (c.op === "switch") {
      if (c.sw < 0 || c.sw >= LIMITS.switches) fail(`${where}: switch ${c.sw} doesn't exist.`);
      bytes.push(c.on ? OP.swon : OP.swoff, c.sw);
    } else if (c.op === "ask") {
      if (c.sw < 0 || c.sw >= LIMITS.switches) fail(`${where}: switch ${c.sw} doesn't exist.`);
      const t = blob(`${where} question`, encodeText(c.text ?? ""));
      blobs.push(t);
      bytes.push(OP.ask);
      refs.push({ offset: bytes.length, target: t });
      bytes.push(0, 0, 0, c.sw);
    } else if (c.op === "wait") {
      bytes.push(OP.wait, Math.max(1, Math.min(255, c.tenths | 0)));
    } else if (c.op === "fade") {
      bytes.push(OP.fade, c.dir === "in" ? 1 : 0);
    } else if (c.op === "move") {
      const path = c.path ?? [];
      if (path.length > LIMITS.path) fail(`${where}: a path can have ${LIMITS.path} steps.`);
      let who;
      if (c.who === "hero") who = 0xff;
      else if (c.who === "self" || c.who == null) who = 0xfe;
      else if (c.who >= 0 && c.who < evCount) who = c.who;
      else fail(`${where}: "move person" moves someone who isn't on this map.`);
      bytes.push(OP.move, who, path.length, ...path.map((d) => Math.max(0, DIRS.indexOf(d))));
    } else if (c.op === "battle") {
      if (!p.groups?.[c.group]) fail(`${where}: "start battle" uses an enemy group that doesn't exist.`);
      bytes.push(OP.battle, c.group | (c.run === false ? 0x80 : 0));   // bit 7: no running away
    } else if (c.op === "give" || c.op === "take") {
      if (!p.items?.[c.item]) fail(`${where}: "${c.op} item" uses an item that doesn't exist.`);
      bytes.push(OP[c.op], c.item);
    } else if (c.op === "gold") {
      const n = clampN(c.n, 0, LIMITS.gold);
      bytes.push(OP.gold, c.mode === "take" ? 1 : 0, n & 255, n >> 8);
    } else if (c.op === "shop") {
      const items = c.items ?? [];
      if (!items.length) fail(`${where}: a shop needs at least one item to sell.`);
      if (items.length > LIMITS.shop) fail(`${where}: a shop can sell up to ${LIMITS.shop} items.`);
      for (const id of items) if (!p.items?.[id]) fail(`${where}: a shop sells an item that doesn't exist.`);
      bytes.push(OP.shop, items.length, ...items);
    } else if (c.op === "save") {
      bytes.push(OP.save);
    } else if (c.op === "gameover") {
      bytes.push(OP.gameover);
    } else if (c.op === "song" || c.op === "fanfare") {
      const k = c.song ?? null;
      if (k != null && !p.songs?.[k]) fail(`${where}: "${c.op === "song" ? "play song" : "play fanfare"}" uses a song that doesn't exist.`);
      if (k == null && c.op === "fanfare") fail(`${where}: "play fanfare" has no song picked.`);
      bytes.push(OP[c.op], k ?? 0xff);
    } else if (c.op === "sfx") {
      if (!Number.isInteger(c.sfx) || !SFX[c.sfx]) fail(`${where}: "play sound effect" uses a sound that doesn't exist.`);
      bytes.push(OP.sfx, c.sfx);
    } else if (c.op === "theend") {
      const t = blob(`${where} ending`, encodeEnding(c.text ?? ""));
      blobs.push(t);
      bytes.push(OP.theend);
      refs.push({ offset: bytes.length, target: t });
      bytes.push(0, 0, 0);
    } else if (c.op === "common") {
      if (!p.commons?.[c.ev]) fail(`${where}: "run common event" uses one that doesn't exist.`);
      bytes.push(OP.common, c.ev);
    } else if (c.op === "inn") {
      const n = clampN(c.price, 0, LIMITS.gold);
      bytes.push(OP.inn, n & 255, n >> 8);
    } else if (c.op === "var") {
      if (c.v < 0 || c.v >= LIMITS.variables) fail(`${where}: counter ${c.v + 1} doesn't exist.`);
      const op = { set: OP.vset, add: OP.vadd, sub: OP.vsub }[c.mode];
      if (op == null) fail(`${where}: unknown counter change "${c.mode}".`);
      bytes.push(op, c.v, Math.max(0, Math.min(255, c.n | 0)));
    } else {
      fail(`${where}: unknown command "${c.op}".`);
    }
  }
  bytes.push(OP.end);
  const b = blob(`${where} script`, bytes, refs);
  blobs.push(b);
  return b;
}
