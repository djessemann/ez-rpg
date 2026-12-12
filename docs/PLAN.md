# ez-rpg plan

A web app for making Dragon Quest-style NES RPGs without code. It outputs a
real `.nes` ROM. There's no AI inside the tool.

## How it works

1. **One engine for every game.** `engine/engine.asm` is a 6502 RPG engine,
   assembled once into `engine/engine.nes`. Its code lives in the fixed bank.
   Banks 0-14 are left empty.
2. **The editor makes data, not code.** Maps, tiles, characters, events and
   text are stored as a JSON project.
3. **Export packs the data into the empty banks.** `src/core/export.js` turns
   the project into bytes (format: `docs/DATA_FORMAT.md`) and writes them into
   a copy of `engine.nes`. No assembler runs in the browser.
4. **Playtest runs the real ROM** in an emulator on the page (jsnes, vendored
   in `vendor/jsnes`), so what you test is exactly what you export.

Mapper: MMC1 (SNROM), 256KB PRG, 8KB CHR-RAM, 8KB battery RAM. This is the
same setup as Dragon Quest 2-4 and Final Fantasy, and leaves room for saves.

## Project format (JSON)

```
{
  format: "ez-rpg", version: 1, title,
  palettes: { bg: [4 x [4 NES colors]], spr: [4 x [4 NES colors]] },
  tiles:  [{ name, pal 0-3, solid, ship, land, px: "256 chars 0-3" }],  // 16x16 map tiles
  chars:  [{ name, pal 0-3, frames: { down|up|left|right: [px, px] } }],  // #0 = hero
  switches: ["name", ...],
  start: { map, x, y, dir },
  commons: [{ name, script: [steps] }],          // common events (up to 32)
  vehicles: { ship: null | { map, x, y, char, sw: null | switch }, airship: same },
  maps: [{ name, cells: [240 tile ids], events: [
    { x, y, pages: [{ cond?: { sw, on }, trigger: "talk"|"touch", char: id|null,
                      script: [ {op:"text", text} | {op:"warp", map, x, y} | {op:"switch", sw, on} ] }] }
  ]}]
}
```

Events work like RPG Maker's event pages: the last page whose condition is
true is the one that's active.

## v0 (done)

- Engine: single-screen 16x15 maps, hero walking tile by tile, solid tiles,
  people (block, face you when you talk), step-on triggers, signs, text boxes
  with typewriter text, word wrap and pages, doors between maps, 64 switches,
  event pages with switch conditions.
- Editor: map painting, people and events with pages and command lists,
  start position, tile and character pixel editors, palettes, playtest with
  touch controls and keyboard, export, save/load project files, autosave,
  space meters.
- Tests: the starter project is exported and played in an emulator
  (`npm test`), and a browser check clicks through every tab
  (`python3 tests/ui_check.py OUTDIR`).

## Done since v0

- Undo and redo for drawing (map painting, tiles, characters).
- Wide layout for landscape iPad and laptop: canvas left, controls right.

## Roadmap (in order)

The working build plan, with a suggested new order and details per phase,
is in `docs/BUILD_PLAN.md`. Settled choices and why: `docs/DECISIONS.md`.
The user guide is `docs/GUIDE.md`.

1. **Scrolling maps.** Done: maps up to 128x128 with smooth scrolling, 32
   characters with 5 looks per map.
2. **Battles.** Done: Dragon Quest-style first-person battles, random
   encounters per map zone, enemy groups, fight/spell/run, XP, gold, level
   ups. Editors for the party, classes and growth, enemies, groups, spells,
   zones.
3. **Items and money.** Done: items, equipment, shops, inns, chests, "give
   item" / "take item" / gold steps, pages that need an item, items in
   battle, and a menu (items, spells, equipment, status).
4. **Music.** Import songs from nes-tracker save files (`.json`) as-is. The
   engine adopts the tracker's driver (same note/envelope data, so songs sound
   identical), adds multiple songs per ROM, play-once fanfares, and sound
   effects that borrow a channel.
5. **Graphics editor upgrade.** Bring in nesprite's tools and layout. PNG
   import that snaps to NES colors (plain math, no AI).
6. **More event commands.** Choices (yes/no), if switch / else, variables,
   move NPC, fade, heal party, battle start, end game.
7. **Saving the game** with battery RAM (inn or king), title screen,
   game-over and ending.
8. **Polish.** Done: balance tools (XP curve graph, battle simulator),
   common events, ship and airship, undo, playtest test tools, the asset
   library, sprite flicker when more than 4 people stand in a row.

## Known limits in v0

- Maps up to 128x128 tiles, 64 maps.
- Up to 32 events per map, 32 characters (5 looks per map), 64 map tiles, 128 unique 8x8
  pieces across all map tiles.
- Text box always uses map palette 1 (backdrop color + its last color).
- More than 4 characters on one horizontal line take turns blinking.
- Up to 16 songs, from nes-tracker save files, plus the built-in sound effects.
