// Builds src/core/starter.js (the sample project every new game starts from)
// from the text-grid art in art/starter/. Run: node tools/build_starter.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { readSong } from "../src/core/music.js";

const root = new URL("..", import.meta.url).pathname;
const read = (f) => readFileSync(root + f, "utf8");
const norm = (row) => row.replace(/\./g, "0");

// ---- tiles ----
const tiles = [];
let cur = null;
for (const raw of read("art/starter/tiles.txt").split("\n")) {
  const line = raw.split("#")[0].trim();
  if (!line) continue;
  if (line.startsWith("tile ")) {
    // tile NAME PALETTE walk|solid [ship] [land]: ship = the ship can sail
    // on it, land = the airship can land on it
    const [, name, pal, solid, ...more] = line.split(/\s+/);
    cur = { name, pal: +pal, solid: solid === "solid", ship: more.includes("ship"), land: more.includes("land"), rows: [] };
    tiles.push(cur);
  } else cur.rows.push(norm(line));
}
for (const t of tiles) {
  if (t.rows.length !== 16 || t.rows.some((r) => r.length !== 16)) throw new Error(`tile ${t.name} is not 16x16`);
  t.px = t.rows.join("");
  delete t.rows;
}

// ---- characters ----
function frames(file) {
  const out = {};
  let name = null;
  for (const raw of read(file).split("\n")) {
    const line = raw.split("#")[0].trim();
    if (!line || line.startsWith("palette")) continue;
    if (line.startsWith("frame ")) { name = line.split(/\s+/)[1]; out[name] = []; }
    else out[name].push(norm(line));
  }
  return out;
}
const mirror = (rows) => rows.map((r) => [...r].reverse().join(""));
const join = (rows) => rows.join("");

function character(name, pal, f) {
  return {
    name, pal,
    frames: {
      down: [join(f.down_0), join(mirror(f.down_0))],
      up: [join(f.up_0), join(mirror(f.up_0))],
      left: [join(mirror(f.right_0)), join(mirror(f.right_1))],
      right: [join(f.right_0), join(f.right_1)],
    },
  };
}

const hero = frames("art/starter/hero.txt");
const soldier = frames("art/starter/soldier.txt");
const mage = frames("art/starter/mage.txt");
const toadcap = frames("art/starter/toadcap.txt").toadcap;
const batling = frames("art/starter/batling.txt").batling;
const ogre = frames("art/starter/ogre.txt").ogre;
const chest = frames("art/starter/chest.txt");
const ship = frames("art/starter/ship.txt");
const airship = frames("art/starter/airship.txt");
// a vehicle: every frame drawn (the second one bobs), left mirrors right
const vehicle = (name, pal, f) => ({
  name, pal,
  frames: {
    down: [join(f.down_0), join(f.down_1)],
    up: [join(f.up_0), join(f.up_1)],
    left: [join(mirror(f.right_0)), join(mirror(f.right_1))],
    right: [join(f.right_0), join(f.right_1)],
  },
});
// a thing that looks the same from every side (chests)
const still = (name, pal, rows) => {
  const f = [join(rows), join(rows)];
  return { name, pal, frames: { down: f, up: f, left: f, right: f } };
};

// villager: same body, black hair instead of the helmet
const hairRows = { down_0: 4, up_0: 8, right_0: 4, right_1: 4 };
const villager = {};
for (const [k, rows] of Object.entries(hero))
  villager[k] = rows.map((r, y) => (y < hairRows[k] ? r.replace(/2/g, "1") : r));

// elder: long robe over the legs
const robe = ["...1122222211...", "...1222222221...", "...1222222221...", "...1111111111..."].map(norm);
const elder = {};
for (const [k, rows] of Object.entries(hero)) elder[k] = [...rows.slice(0, 12), ...robe];

const chars = [
  character("hero", 0, hero),
  character("villager", 1, villager),
  character("elder", 2, elder),
  character("sister", 3, villager),
  character("soldier", 1, soldier),
  character("mage", 3, mage),
  still("chest", 1, chest.closed),
  still("open chest", 1, chest.open),
  character("hermit", 2, mage),
  vehicle("ship", 1, ship),
  vehicle("airship", 0, airship),
];

// ---- maps ----
const T = Object.fromEntries(tiles.map((t, i) => [t.name, i]));
const key = { "#": T.void, ".": T.grass, T: T.tree, W: T.water, "=": T.path, B: T.wall, F: T.floor, D: T.door, R: T.roof };
const grid = (rows) => rows.join("").split("").map((c) => {
  if (!(c in key)) throw new Error("bad map char " + c);
  return key[c];
});

const village = grid([
  "TTTTTTTTTTTTTTTT",
  "T..............T",
  "T.....RRRR.....T",
  "T.....RRRR.....T",
  "T.....BBDB.....T",
  "T.......=......T",
  "T.......=......T",
  "T==============T",
  "T.......=......T",
  "T.WWW...=......T",
  "T.WWW...=...T..T",
  "T.......=..RRR.T",       // the shed (locked: the OLD KEY opens it)
  "T..T....=..BDB.T",
  "T.......=......T",
  "TTTTTTTT=TTTTTTT",
]);
const house = grid([
  "################",
  "################",
  "####BBBBBBBB####",
  "####BFFFFFFB####",
  "####BFFFFFFB####",
  "####BFFFFFFB####",
  "####BFFFFFFB####",
  "####BFFFFFFB####",
  "####BBBDBBBB####",
  "################",
  "################",
  "################",
  "################",
  "################",
  "################",
]);

const shed = grid([
  "################",
  "################",
  "################",
  "################",
  "#####BBBBBB#####",
  "#####BFFFFB#####",
  "#####BFFFFB#####",
  "#####BFFFFB#####",
  "#####BBDBBB#####",
  "################",
  "################",
  "################",
  "################",
  "################",
  "################",
]);

// the title screen's picture: the village gate at the top, the woods and
// the lake below. The name box covers rows 4-5 (middle), the menu rows
// 8-9 and the saved games list rows 10-12, so the scenery sits around them.
const titlePic = grid([
  "TTTTTTTTTTTTTTTT",
  "TT.T..RRRR..T.TT",
  "T.....RRRR.....T",
  "T..T..BBDB..T..T",
  "TT......=.....TT",
  "T.......=......T",
  "T.T.....=....T.T",
  "TT......=.....TT",
  "T.......=......T",
  "T.T.....=....T.T",
  "TT......=.....TT",
  "T.......=......T",
  "T..WWW..=..WWW.T",
  "TWWWWWW.=.WWWWWT",
  "TTWWWWW.=.WWWWTT",
]);

// field: a bigger map that scrolls. 48 x 40, drawn with code.
const FW = 48, FH = 40;
const field = new Array(FW * FH).fill(T.grass);
const fset = (x, y, t) => { if (x >= 0 && y >= 0 && x < FW && y < FH) field[y * FW + x] = t; };
const fget = (x, y) => field[y * FW + x];
let seed = 7;
const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
for (let x = 0; x < FW; x++) { fset(x, 0, T.tree); fset(x, FH - 1, T.tree); }
for (let y = 0; y < FH; y++) { fset(0, y, T.tree); fset(FW - 1, y, T.tree); }
// lake and a pond
for (let y = 0; y < FH; y++)
  for (let x = 0; x < FW; x++) {
    if (((x - 12) / 7) ** 2 + ((y - 29) / 4.5) ** 2 < 1) fset(x, y, T.water);
    if (((x - 38) / 3) ** 2 + ((y - 9) / 2) ** 2 < 1) fset(x, y, T.water);
  }
// woods: clumps of trees
for (const [cx, cy, r] of [[8, 8, 4], [34, 26, 5], [42, 34, 4], [17, 14, 2.5], [40, 18, 3]])
  for (let y = Math.floor(cy - r); y <= cy + r; y++)
    for (let x = Math.floor(cx - r); x <= cx + r; x++)
      if (((x - cx) ** 2 + (y - cy) ** 2) < r * r * (0.6 + rand() * 0.5) && fget(x, y) === T.grass) fset(x, y, T.tree);
// a few lone trees
for (let i = 0; i < 40; i++) {
  const x = 2 + Math.floor(rand() * (FW - 4)), y = 2 + Math.floor(rand() * (FH - 4));
  if (fget(x, y) === T.grass) fset(x, y, T.tree);
}
// the village, seen from outside: a hut with a door
fset(23, 17, T.roof); fset(24, 17, T.roof); fset(25, 17, T.roof);
fset(23, 18, T.wall); fset(24, 18, T.door); fset(25, 18, T.wall);
// paths: south from the door, then east and west
for (let y = 19; y <= 33; y++) fset(24, y, T.path);
for (let x = 5; x <= 44; x++) fset(x, 23, T.path);
for (let y = 3; y <= 23; y++) fset(44, y, T.path);
// a clearing for the chest with the OLD KEY, west end of the path
for (const [x, y] of [[5, 24], [4, 24], [5, 25]]) fset(x, y, T.grass);
// the hermit's spot, north end of the east path
for (const [x, y] of [[44, 2], [43, 2], [45, 2]]) fset(x, y, T.grass);
// keep the paths walkable
for (let i = 0; i < field.length; i++) if (field[i] === T.tree && (
  [[24, 19, 33], [44, 3, 23]].some(([x, a, b]) => i % FW === x && i / FW >= a && i / FW <= b + 1) ||
  (Math.floor(i / FW) === 23 && i % FW >= 5 && i % FW <= 44))) field[i] = T.path;

// zone squares, 16 across (unused squares -1)
function zoneGrid(rows) {
  const g = new Array(256).fill(-1);
  rows.forEach((r, y) => r.forEach((z, x) => { g[y * 16 + x] = z; }));
  return g;
}
const off = () => ({ mode: "off", zone: 0, grid: new Array(256).fill(-1) });

const SONGS = ["title", "village", "field", "battle", "victory", "levelup", "inn"];
const project = {
  format: "ez-rpg",
  version: 16,
  vehicles: { ship: null, airship: null },
  title: "my rpg",
  afterLosing: "gold",
  titleMap: 4,
  titleName: true,
  // songs: nes-tracker files made by tools/build_songs.mjs
  songs: SONGS.map((n) => readSong(readFileSync(root + `art/starter/songs/${n}.json`, "utf8"))),
  music: { title: 0, battle: 3, victory: 4, levelup: 5, inn: 6 },
  palettes: {
    bg: [[0x0f, 0x00, 0x10, 0x30], [0x0f, 0x09, 0x1a, 0x29], [0x0f, 0x01, 0x11, 0x21], [0x0f, 0x07, 0x17, 0x37]],
    spr: [[0x0f, 0x0f, 0x12, 0x37], [0x0f, 0x0f, 0x16, 0x37], [0x0f, 0x0f, 0x00, 0x37], [0x0f, 0x0f, 0x14, 0x37]],
  },
  tiles,
  chars,
  classes: [
    { name: "hero", char: 0, hp: 24, mp: 4, str: 12, agi: 8, def: 8, top: { hp: 240, mp: 90, str: 140, agi: 90, def: 100 },
      spells: [{ spell: 0, level: 2 }] },
    { name: "soldier", char: 4, hp: 30, mp: 0, str: 14, agi: 5, def: 10, top: { hp: 320, mp: 0, str: 170, agi: 60, def: 140 }, spells: [] },
    { name: "mage", char: 5, hp: 16, mp: 12, str: 6, agi: 10, def: 4, top: { hp: 160, mp: 250, str: 60, agi: 120, def: 60 },
      spells: [{ spell: 1, level: 1 }, { spell: 2, level: 4 }, { spell: 3, level: 6 }] },
  ],
  enemies: [
    { name: "TOADCAP", size: "small", px: join(toadcap), pal: [0x06, 0x16, 0x37], hp: 14, atk: 11, def: 4, agi: 6, xp: 4, gold: 5, spell: -1, often: 1 },
    { name: "BATLING", size: "small", px: join(batling), pal: [0x03, 0x13, 0x30], hp: 9, atk: 10, def: 2, agi: 14, xp: 3, gold: 2, spell: -1, often: 1 },
    { name: "OGRE", size: "big", px: join(ogre), pal: [0x0a, 0x1a, 0x39], hp: 70, atk: 22, def: 12, agi: 4, xp: 40, gold: 30, spell: -1, often: 1 },
  ],
  spells: [
    { name: "HEAL", mp: 3, effect: "heal", target: "one", power: 14 },
    { name: "SPARK", mp: 2, effect: "damage", target: "one", power: 10 },
    { name: "BLAZE", mp: 5, effect: "damage", target: "all", power: 12 },
    { name: "MEND ALL", mp: 8, effect: "heal", target: "all", power: 16 },
  ],
  groups: [
    { enemies: [0, 0] },        // the practice fight in the village
    { enemies: [1, 1] },
    { enemies: [0, 1] },
    { enemies: [1, 1, 1] },
    { enemies: [2] },
    { enemies: [2, 1, 1] },
  ],
  // field: gentle meadow fights near the village, tougher ones (with the
  // OGRE) in the east and the south. Squares are 8x8 tiles.
  zones: [
    { name: "meadow", rate: 2, groups: [1, 2] },
    { name: "wilds", rate: 3, groups: [3, 4, 5] },
  ],
  items: [
    { name: "HERB", kind: "hp", power: 25, price: 8 },
    { name: "MANA NUT", kind: "mp", power: 12, price: 20 },
    { name: "OLD KEY", kind: "key", power: 0, price: 0 },
    { name: "CLUB", kind: "weapon", power: 4, price: 30 },
    { name: "STAFF", kind: "weapon", power: 3, price: 25, cant: [0, 1] },
    { name: "LEATHER", kind: "armor", power: 4, price: 40 },
    { name: "BUCKLER", kind: "shield", power: 3, price: 35, cant: [2] },
    { name: "IRON CAP", kind: "helmet", power: 2, price: 30, cant: [2] },
    { name: "SWORD", kind: "weapon", power: 10, price: 150, cant: [2] },
  ].map((it) => ({ cant: [], ...it })),
  gold: 30,
  party: [{ name: "ARIN", cls: 0, level: 1, items: [0, 3] }, { name: "BRUNO", cls: 1, level: 1, items: [5] }, { name: "CORA", cls: 2, level: 1, items: [4] }],
  leveling: { first: 8, last: 20000 },
  switches: ["talked to elder", "answered the field question", "likes the field", "house chest opened",
    "shed unlocked", "shed chest opened", "field chest opened"],
  variables: ["times talked to the kid"],
  start: { map: 0, x: 8, y: 8, dir: "down" },
  maps: [
    {
      name: "village",
      w: 16, h: 15,
      cells: village,
      battles: off(),
      events: [
        { x: 8, y: 4, pages: [{ trigger: "touch", char: null, script: [{ op: "sfx", sfx: 3 }, { op: "warp", map: 1, x: 7, y: 7 }] }] },
        { x: 8, y: 14, pages: [{ trigger: "touch", char: null, script: [{ op: "warp", map: 2, x: 24, y: 19 }] }] },
        {
          x: 4, y: 6,
          pages: [{ trigger: "talk", char: 1, script: [{ op: "text", text: "The house up north belongs to my sister. She loves visitors!" }] }],
        },
        {
          // a practice battle
          x: 5, y: 12,
          pages: [{ trigger: "talk", char: 4, script: [
            { op: "text", text: "Want to practice? Here come my pet TOADCAPS!" },
            { op: "battle", group: 0 },
            { op: "text", text: "Good fight! Come back any time." }] }],
        },
        {
          x: 11, y: 5,
          pages: [
            {
              trigger: "talk", char: 2,
              script: [
                { op: "text", text: "Welcome, traveler! Everything in this village was made without writing a single line of code.\nTalk to me again!" },
                { op: "switch", sw: 0, on: true },
              ],
            },
            {
              cond: { sw: 0, on: true }, trigger: "talk", char: 2,
              script: [{ op: "text", text: "See? I remembered you. That's a switch at work." }],
            },
          ],
        },
        {
          // a counter changes what the kid says
          x: 12, y: 9,
          pages: [
            { trigger: "talk", char: 1, script: [
              { op: "text", text: "Talk to me three times and I'll tell you a secret!" },
              { op: "var", v: 0, mode: "add", n: 1 }] },
            { vcond: { v: 0, min: 1 }, trigger: "talk", char: 1, script: [
              { op: "text", text: "That's twice! One more time..." },
              { op: "var", v: 0, mode: "add", n: 1 }] },
            { vcond: { v: 0, min: 2 }, trigger: "talk", char: 1, script: [
              { op: "text", text: "The secret: press start to open the menu!" }] },
          ],
        },
        {
          // a shop
          x: 3, y: 2,
          pages: [{ trigger: "talk", char: 1, script: [
            { op: "text", text: "Welcome! Herbs and gear for the road." },
            { op: "shop", items: [0, 1, 3, 4, 5, 6, 7] },
            { op: "text", text: "Come again!" }] }],
        },
        {
          // an inn
          x: 14, y: 6,
          pages: [{ trigger: "talk", char: 2, script: [
            { op: "text", text: "Tired? Rest at my inn." },
            { op: "inn", price: 6 },
            { op: "text", text: "Good morning! Safe travels." }] }],
        },
        {
          // a locked door: stepping on it without the key sends you back;
          // the OLD KEY opens it (and is used up)
          x: 12, y: 12,
          pages: [
            { trigger: "touch", char: null, script: [
              { op: "text", text: "The shed is locked. They say the key was lost out in the field." },
              { op: "move", who: "hero", path: ["down"] }] },
            { icond: { item: 2 }, trigger: "touch", char: null, script: [
              { op: "text", text: "The OLD KEY opens the door!" },
              { op: "take", item: 2 },
              { op: "switch", sw: 4, on: true },
              { op: "sfx", sfx: 3 },
              { op: "warp", map: 3, x: 7, y: 7 }] },
            { cond: { sw: 4, on: true }, trigger: "touch", char: null, script: [{ op: "sfx", sfx: 3 }, { op: "warp", map: 3, x: 7, y: 7 }] },
          ],
        },
        {
          // saving the game
          x: 14, y: 3,
          pages: [{ trigger: "talk", char: 1, script: [
            { op: "text", text: "I keep the village journal. Shall I write down your journey?" },
            { op: "save" },
            { op: "text", text: "A hermit waits where the east road ends. Rest and get strong before you go!" }] }],
        },
      ],
    },
    {
      name: "house",
      w: 16, h: 15,
      cells: house,
      battles: off(),
      events: [
        { x: 7, y: 8, pages: [{ trigger: "touch", char: null, script: [{ op: "sfx", sfx: 3 }, { op: "warp", map: 0, x: 8, y: 5 }] }] },
        { x: 9, y: 4, pages: [{ trigger: "talk", char: 3, script: [
          { op: "text", text: "Oh, hello! Let me tidy up a bit." },
          { op: "move", who: "self", path: ["left", "left", "right", "right"] },
          { op: "text", text: "There. Make yourself at home." }] }] },
        {
          // a chest: gives its item once, then stays open
          x: 5, y: 3,
          pages: [
            { trigger: "talk", char: 6, script: [{ op: "sfx", sfx: 5 }, { op: "give", item: 1 }, { op: "switch", sw: 3, on: true }] },
            { cond: { sw: 3, on: true }, trigger: "talk", char: 7, script: [{ op: "text", text: "It's empty." }] },
          ],
        },
      ],
    },
    {
      name: "field",
      w: FW, h: FH,
      cells: field,
      battles: { mode: "area", zone: 0, grid: zoneGrid([
        [0, 0, 0, 0, 0, 1],
        [0, 0, 0, 0, 0, 1],
        [0, 0, 0, -1, 0, 1],      // no fights by the village door
        [0, 0, 0, 0, 1, 1],
        [1, 1, 1, 1, 1, 1],
      ]) },
      events: [
        { x: 24, y: 18, pages: [{ trigger: "touch", char: null, script: [{ op: "warp", map: 0, x: 8, y: 13 }] }] },
        { x: 25, y: 22, pages: [{ trigger: "talk", char: null, script: [{ op: "text", text: "North: the village.\nEast and west: the wide world. Bigger maps scroll as you walk." }] }] },
        {
          // the chest with the OLD KEY
          x: 5, y: 24,
          pages: [
            { trigger: "talk", char: 6, script: [{ op: "sfx", sfx: 5 }, { op: "give", item: 2 }, { op: "switch", sw: 6, on: true }] },
            { cond: { sw: 6, on: true }, trigger: "talk", char: 7, script: [{ op: "text", text: "It's empty." }] },
          ],
        },
        {
          // yes/no: each answer leads to a different page
          x: 30, y: 24,
          pages: [
            { trigger: "talk", char: 1, script: [
              { op: "ask", text: "This field is bigger than the screen. Do you like it?", sw: 2 },
              { op: "switch", sw: 1, on: true }] },
            { cond: { sw: 1, on: true }, trigger: "talk", char: 1, script: [
              { op: "text", text: "Oh. Well, keep exploring. It grows on you!" }] },
            { cond: { sw: 2, on: true }, trigger: "talk", char: 1, script: [
              { op: "text", text: "Me too! Bigger maps scroll as you walk." }] },
          ],
        },
        {
          // the last fight (no running away), then the ending
          x: 44, y: 2,
          pages: [{ trigger: "talk", char: 8, script: [
            { op: "text", text: "So you made it all the way out here. Show me what you've got!" },
            { op: "battle", group: 4, run: false },
            { op: "text", text: "Well fought! The wide world is yours to explore." },
            { op: "theend", text: "ARIN, BRUNO and CORA set off into the wide world.\n\nThanks for playing!" }] }],
        },
      ],
    },
    {
      name: "shed",
      w: 16, h: 15,
      cells: shed,
      battles: off(),
      events: [
        { x: 7, y: 8, pages: [{ trigger: "touch", char: null, script: [{ op: "sfx", sfx: 3 }, { op: "warp", map: 0, x: 12, y: 13 }] }] },
        {
          x: 8, y: 5,
          pages: [
            { trigger: "talk", char: 6, script: [{ op: "sfx", sfx: 5 }, { op: "give", item: 8 }, { op: "switch", sw: 5, on: true }] },
            { cond: { sw: 5, on: true }, trigger: "talk", char: 7, script: [{ op: "text", text: "It's empty." }] },
          ],
        },
      ],
    },
    {
      // shown behind the title screen (titleMap); nobody stands on it
      name: "title picture",
      w: 16, h: 15,
      cells: titlePic,
      battles: off(),
      events: [],
    },
  ],
};

// each map's song: village, house and shed share the village song (it keeps
// playing through their doors); the field has its own
const MAP_SONG = { village: 1, house: 1, field: 2, shed: 1 };
for (const m of project.maps) m.song = MAP_SONG[m.name] ?? null;

writeFileSync(root + "src/core/starter.js",
  "// Generated by tools/build_starter.mjs from art/starter/. Don't edit by hand.\n" +
  "export const STARTER = " + JSON.stringify(project) + ";\n");
console.log(`starter: ${tiles.length} tiles, ${chars.length} characters, ${project.maps.length} maps`);
