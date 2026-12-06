# Build plan: from v0 to a full RPG maker

How we get from today's v0 to everything in `docs/PLAN.md`. This file is the
working plan. `PLAN.md` describes how the system works. `DECISIONS.md` holds
the settled choices this plan follows. Don't reopen those here.

Last updated: December 6, 2026.

## Where we are

v0 is live at https://djessemann.github.io/ez-rpg/. You can make one-screen
maps, people, signs, doors, switches and event pages, draw art, play it on
the page, and export a working ROM. All 6 tests pass.

Room to grow:

- The engine code uses about 2.4KB of its 16KB bank. Lots of room, but
  battles, menus and the music driver will eat most of it (see "Risks").
- Game data has 15 banks (about 240KB). The sample game uses a tiny slice.

## Settled choices this plan follows

From `DECISIONS.md`, in short:

- iPhone and iPad first. Every screen must work by touch at 375px.
- No AI in the tool. PNG import and similar use plain math.
- Logic is **pages with conditions**, not nested if/else.
- **One battle style:** Dragon Quest first-person. Party of up to 4, one
  fixed set of stats, fixed menus.
- **Vehicles** (ship, airship) are designed into the engine early, even
  though they ship late.
- **Graphics live in the app.** nesprite's look and tools get rebuilt here
  as tabs, not imported. NES rules and budgets are enforced while you draw.
- **Music lives outside the app.** Songs are made in nes-tracker and imported
  as-is from its save file. The engine uses nes-tracker's own driver.

## How each phase ships

Every phase follows the same loop, so the live site always works:

1. Write the engine change, the exporter change, and the data format doc
   change together (they must match).
2. Bump the project version, and teach `normalize()` to upgrade old projects
   so nobody's saved work breaks.
3. Add the new feature to the starter game so it's tested and so new users
   see it.
4. Add tests: export the starter, play it in the emulator, check the new
   behavior.
5. Click through the editor at phone width (375px) and look at screenshots.
6. Update `GUIDE.md` (how to use it) and `PLAN.md` (what's done).
7. Merge to main. The site updates by itself.

Each phase should take one to three working sessions.

## Recommended order

Battles, shops, inns and menus all need the same building block: a menu
window with a cursor. Building it first makes every later phase smaller.
Saving moves up because once games have battles and levels, players need to
save.

| # | phase | what you can make after it |
|---|---|---|
| 0 | Undo and redo | fix mistakes in the editor |
| 1 | Scrolling maps (+ vehicle groundwork) | big overworlds, towns bigger than one screen |
| 2 | Menus, choices, and variables | yes/no questions, numbers, a pause menu |
| 3 | Battles and the party | random fights, enemies, a party of 4, XP, levels |
| 4 | Items and money | shops, inns, chests, equipment, keys |
| 5 | Saving, title, and endings | a full game you can start, save, lose, and win |
| 6 | Music import | nes-tracker songs, fanfares, sound effects |
| 7 | nesprite tools in the art tab | full drawing tools, PNG import |
| 8 | Vehicles and polish | ships, airships, common events, asset library |

**Before phase 1: undo and redo** in the editor. Approved to go first.

Can be slipped in between any two phases:

- **Playtest debug tools:** start on any map, flip switches while playing.
  ("Max stats" gets added once battles exist.)

---

## Phase 0: Undo and redo

**Goal:** undo and redo for every change in the editor.

- Undo and redo buttons in the header, always visible, big enough to tap.
- Keyboard: Ctrl/Cmd+Z and Shift+Ctrl/Cmd+Z.
- One undo step per finished action: a whole paint stroke, one pixel-editor
  stroke, one setting change, one added or deleted thing.
- Keeps the last 100 or so steps. Opening a file or starting a new project
  clears the history.
- No engine or ROM changes.

Done when: you can paint a stroke, delete an event, change a palette, and
undo and redo each one, at phone width.

---

## Phase 1: Scrolling maps (+ vehicle groundwork)

**Goal:** maps bigger than one screen, up to 64x64 tiles, with smooth
scrolling. Lay the groundwork for vehicles now so they're easy later.

Editor:
- Map size setting when making or editing a map.
- Map view that pans and zooms by touch.
- A map type setting: **town/inside** or **overworld** (overworlds get
  random battles and vehicles later).
- Tile setting grows from "walkable / solid" to a short list of who can
  cross it: walk, ship, airship can land. Only "walk" does anything yet.

Engine:
- Scroll the screen as the hero walks, drawing new rows and columns just
  before they come into view.
- Hide NES color-grid glitches at the screen edge (the usual 8-pixel mask).
- People and events work anywhere on a big map.
- Movement code checks "how is the player moving" (on foot today), so ships
  and airships slot in later without a rewrite.

Data format:
- Real map width and height (today always 16 x 15).
- More events per map (big maps need more than 15).
- Tile crossing flags (walk, ship, airship land).

Done when: a 64x64 overworld scrolls smoothly in the emulator, doors still
work, and old one-screen projects still load and play.

Biggest risk: scrolling is the hardest single piece of NES code in this
plan. Do it first, while the engine is small and easy to test.

---

## Phase 2: Menus, choices, and variables

**Goal:** the shared building blocks for everything after this, without
giving up the "pages, not if/else" rule.

Editor:
- New step: **ask yes/no**. The answer turns a switch on or off. What
  happens next is handled by pages, the same way as everything else.
  (Shops and inns in phase 4 have their own built-in yes/no.)
- **Variables** (numbers): steps to set, add and subtract. Pages can use
  them as conditions: "when variable is at least N."
- A page can check a switch and a variable at the same time.
- New steps: **move person** (walk a set path), **wait**, **fade out / fade
  in**.

Engine:
- A reusable menu window: a box with choices and a cursor. Battles, shops,
  inns and the pause menu all reuse it.
- A pause menu on Start (just "status" for now; items come in phase 4).

Done when: the starter game has a person who asks a yes/no question and
reacts differently afterward, a counter that changes what someone says, and
a pause menu that opens and closes.

---

## Phase 3: Battles and the party

**Goal:** Dragon Quest-style first-person battles with a party of up to 4.

Editor (a new **database** section):
- **Party members** (up to 4): name, sprite, starting stats, stat growth per
  level, spells learned by level. Stats are one fixed set (HP, MP, strength,
  agility, defense, and so on). Nobody picks their own stats.
- **Enemies:** picture, stats, XP and gold given.
- **Enemy groups:** which enemies show up together.
- **Spells:** name, MP cost, effect (damage, heal), target.
- Map setting: which groups appear and how often (zones on overworlds).
- Event steps: **start battle** (for bosses), **add / remove party member**.
- Balance tools: XP curve graph and a damage preview.

Engine:
- Random encounters on overworlds and in dungeons.
- Battle screen: enemy picture, message box, fixed menu (fight, spell, item,
  run) per party member.
- Damage math, turn order, enemy turns, win/lose, XP, gold, level-up
  messages.
- Party follows the leader on the map (or only the leader shows, like DQ;
  decide at the start of this phase).
- Losing goes to a game-over screen (finished in phase 5).

Data format:
- Enemy art gets its own space (enemy pictures are bigger than people).
- Tables for party members, growth, enemies, groups, and spells.

Done when: you can walk the starter overworld, fight, win, level up, add a
second party member, and lose.

This is the biggest phase. Split it: (a) one hero fights one enemy and wins,
(b) the party, spells, groups, zones, level ups, running away.

Also add the playtest debug tool **max stats** here.

---

## Phase 4: Items and money

Editor:
- Database: **items** (healing, key items) and **equipment** (weapon, armor,
  shield, helmet, with stat boosts and who can wear it).
- Event steps: **give item**, **take item**, **give gold**, **open shop**
  (pick what it sells), **inn** (pick the price).
- Pages can use "when the party has item X" as a condition.
- **Chest:** a quick event type that gives an item once and stays open.

Engine:
- Inventory, gold, equipment slots per party member.
- Pause menu gets items and equipment screens.
- Shop and inn screens, built on the phase 2 menu window.

Done when: the starter game has a shop, an inn, a chest, and a door that
needs a key item.

---

## Phase 5: Saving, title, and endings

Editor:
- Title screen: arrange tiles, plus the game name.
- Event steps: **save game** (for the king or a save point), **game over**,
  **the end**.
- Ending text screen.
- Setting for what happens after losing: back to the last save, or back to
  the king with half your gold (like Dragon Quest).

Engine:
- Save to the cartridge's battery memory (3 save slots, like Dragon Quest).
- Title screen with "continue" and "new game".
- Game-over screen.

Done when: you can start, save, turn the emulator off and on, continue, and
finish the game.

---

## Phase 6: Music import

**No music editing in ez-rpg.** You make songs in nes-tracker and import its
save file as-is. Nothing changes in nes-tracker.

Editor:
- **Import song** button that takes a nes-tracker save file (`.json`,
  format "nestracker-v2").
- **Song slots:** pick a song for title, town, overworld, dungeon, battle,
  victory, level up, inn, and so on. Each map can pick its own song.
- **Preview:** play a song or sound effect right in the editor.
- **Preset songs** so a new project has music before you make any.
- **Built-in sound effects** (menu beep, hit, door, stairs, and so on).
- Event steps: **play song**, **play fanfare**, **play sound effect**.

How it works under the hood:
- Convert songs with the same logic as nes-tracker's `compileSong()` (copied
  from its `src/apu.js`), so they sound identical in the game.
- The engine uses nes-tracker's own 6502 driver (from its
  `src/export6502.js`), extended for: many songs sharing one driver,
  play-once songs (fanfares) that return to the map song, and sound effects
  that briefly borrow a channel.
- Don't use nes-tracker's code export (`song.txt`). Each one carries its own
  copy of the driver, so two songs would clash.

Needs: the nes-tracker repo attached to the session, to copy the converter
and driver.

Done when: the starter game has title, town, overworld and battle music, a
level-up fanfare, and sound effects, and a song imported from nes-tracker
sounds the same in the game as in the tracker.

---

## Phase 7: nesprite tools in the art tab

**Graphics stay in ez-rpg.** v0's art tab is a basic pixel editor that only
borrows nesprite's look. This phase rebuilds nesprite's actual tools here,
as tabs.

- Bring over nesprite's drawing tools and layout (rebuilt, not linked).
- Enemy art editor (from phase 3) gets the same tools.
- **PNG import** that snaps to NES colors and palettes with plain math.
- Live budget meters and NES rules while drawing (pieces used, palettes,
  per-map tile budgets), so nothing you draw can fail to export.

Needs: the nesprite repo attached to the session, to read its tools.

---

## Phase 8: Vehicles and polish

- **Ship and airship:** board, sail or fly, land. The groundwork from phase 1
  makes this mostly editor work plus a few engine additions.
- **Common events:** one list of steps you can run from many places.
- **Battle simulator:** "how many fights to reach level 10?"
- **Starter asset library:** ready-made tiles, characters, enemies and songs
  to start from.
- Sprite flicker so more than 4 people in a row show up (blinking) instead
  of vanishing.
- Playtest debug tools, if they weren't slipped in earlier.

---

## Risks and how we handle them

- **Engine space.** Battles, menus and the music driver could fill the 16KB
  code bank. Plan: move big, self-contained parts (battle code, music
  driver) into their own swappable banks and keep always-needed code in the
  fixed bank. Decide at the start of phase 3, before it's urgent.
- **Breaking saved projects.** Every format change gets a version bump and
  an upgrade step in `normalize()`. Tests load an old v0 project file to
  make sure it still works.
- **Phone and tablet use.** Big maps and database screens are harder by
  touch. Every phase gets checked at 375px wide.
- **Sibling repos.** Music (phase 6) and art tools (phase 7) need nes-tracker
  and nesprite attached to the session. Add them before those phases.

## Open questions

1. Playtest debug tools: slip them in early, or leave them for the end?
2. On the map, does the whole party walk in a line behind the leader (DQ2-4),
   or does only the leader show? Decide at the start of phase 3.

Settled Dec 6: the order above is approved, and undo goes first.
