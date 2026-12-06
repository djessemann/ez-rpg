# Build plan: from v0 to a full RPG maker

How we get from today's v0 to everything in `docs/PLAN.md`. This file is the
working plan. `PLAN.md` stays the description of how the system works.

Last updated: December 2026.

## Where we are

v0 is live at https://djessemann.github.io/ez-rpg/. You can make one-screen
maps, people, signs, doors, switches and event pages, draw art, play it on
the page, and export a working ROM. All 6 tests pass.

Room to grow:

- The engine code uses about 2.4KB of its 16KB bank. Lots of room, but
  battles, menus and music will eat most of it (see "Risks").
- Game data has 15 banks (about 240KB). The sample game uses a tiny slice.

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

Each phase below should take one to three working sessions.

## Recommended order

This is a little different from the order in `PLAN.md`. The reason: battles,
shops, inns and menus all need the same two building blocks (menu windows
and yes/no choices). Building those first makes every later phase smaller.
Saving moves up because once games have battles and levels, players need to
save.

| # | phase | what you can make after it |
|---|---|---|
| 1 | Scrolling maps | big overworlds, towns bigger than one screen |
| 2 | Menus, choices, and logic | yes/no questions, if/else, variables, a pause menu |
| 3 | Battles | random fights, enemies, XP, gold, level ups |
| 4 | Items and money | shops, inns, chests, equipment, keys |
| 5 | Saving, title, and endings | a full game you can start, save, lose, and win |
| 6 | Music and sound | songs from nes-tracker, fanfares, sound effects |
| 7 | Better art tools | nesprite's tools, PNG import |
| 8 | Polish | undo, balance tools, ships, common events |

One exception: **undo** in the editor is cheap and saves real pain. It could
be slipped in early, between any two phases.

---

## Phase 1: Scrolling maps

**Goal:** maps bigger than one screen, up to 64x64 tiles, with smooth
scrolling.

Editor:
- Map size setting when making or editing a map.
- Map view that pans (drag with two fingers or use scroll bars) and zooms.
- A "this is an overworld" setting (used later for random battles and
  ships).

Engine:
- Scroll the screen as the hero walks, drawing new rows and columns of tiles
  off-screen just before they come into view.
- Handle NES color limits at the edge of the screen (the color grid is
  coarser than the tiles; hide it with the usual 8-pixel edge mask).
- People and events keep working anywhere on the big map.

Data format:
- Map width and height become real values (today they're always 16 and 15).
- Events per map goes up (big maps need more than 15).

Done when: a 64x64 overworld scrolls smoothly in the emulator, doors still
work, and old one-screen projects still load and play.

Biggest risk: scrolling is the hardest single piece of NES code in this
plan. Do it first, while the engine is small and easy to test.

---

## Phase 2: Menus, choices, and logic

**Goal:** the shared building blocks for everything after this.

Editor (new event steps):
- **ask yes/no** with a different list of steps for each answer.
- **if switch** on/off, with **else**.
- **variables** (numbers): set, add, subtract, and "if variable is..."
- **move person** (walk a set path), **wait**, **fade out / fade in**.
- **end game**.

Engine:
- A reusable menu window: a box with choices and a cursor. Battles, shops,
  inns and the pause menu all reuse it.
- A pause menu on Start (just "status" for now; items come in phase 4).
- Script steps that jump (needed for if/else and choices).

Done when: the starter game has a person who asks a yes/no question and
remembers a number, and the pause menu opens and closes.

---

## Phase 3: Battles

**Goal:** Dragon Quest-style first-person battles.

Editor:
- New **database** tab (or section) with:
  - **hero**: name, starting stats, how stats grow each level.
  - **enemies**: picture, HP, attack, defense, speed, XP and gold given.
  - **enemy groups**: which enemies show up together.
  - **spells**: name, MP cost, effect (damage, heal).
- Map setting: which enemy groups appear and how often. Overworld maps can
  have zones.
- Event step: **start battle** (for bosses).
- An XP curve preview so levels feel right.

Engine:
- Random encounters while walking.
- Battle screen: enemy picture, message box, menu (fight, spell, item, run).
- Damage math, enemy turns, win/lose, XP, gold, level-up messages.
- Losing goes to a game-over screen (fully built in phase 5).

Data format:
- Enemy art goes in its own space (enemy pictures are bigger than people).
- Tables for stats, enemies, groups, spells, and growth.

Done when: you can walk in the starter overworld, get into a fight, win,
level up, and lose.

Note: this is the biggest phase. Plan to split it in two: (a) fight and win
with one enemy, (b) spells, groups, zones, level ups, running away.

---

## Phase 4: Items and money

Editor:
- Database: **items** (heal, key items) and **equipment** (weapon, armor,
  shield, with stat boosts).
- Event steps: **give item**, **take item**, **if has item**, **give gold**,
  **open shop** (pick what it sells), **inn** (price).
- **Chest**: a quick event type that gives an item once and stays open.

Engine:
- Inventory, gold, equipment slots.
- Pause menu gets items and equipment screens.
- Shop and inn screens (built on the phase 2 menu window).

Done when: the starter game has a shop, an inn, a chest, and a door that
needs a key item.

---

## Phase 5: Saving, title, and endings

Editor:
- Title screen: draw it or pick a tile layout, plus the game name.
- Event steps: **save game** (for the king or a save point) and **game
  over** / **the end**.
- Ending text screen.

Engine:
- Save to the cartridge's battery memory (3 save slots, like Dragon Quest).
- Title screen with "continue" and "new game".
- Game-over screen and what happens after (back to last save, or lose half
  your gold like Dragon Quest; let the maker choose).

Done when: you can start, save, turn the emulator off and on, continue, and
finish the game.

---

## Phase 6: Music and sound

Editor:
- Import songs from nes-tracker save files, unchanged.
- Pick a song for each map, for battles, for the title, and for winning.
- Event step: **play song**, **play fanfare**, **play sound effect**.
- Sound effects: a small set built in, plus room to add more later.

Engine:
- Use nes-tracker's music player code, so songs sound exactly the same.
- Several songs per game, short fanfares that return to the map song, and
  sound effects that briefly borrow a channel.

Needs: access to the nes-tracker repo from these sessions (it isn't
attached yet).

Done when: the starter game has town, overworld, and battle music, and a
level-up fanfare.

---

## Phase 7: Better art tools

- Bring in nesprite's drawing tools and layout (same design system).
- PNG import that snaps colors to the nearest NES colors and palettes.
- Enemy art editor gets the same tools.

Needs: access to the nesprite repo from these sessions.

---

## Phase 8: Polish

- Undo and redo in the editor (unless done earlier).
- Battle simulator: "how many fights to reach level 10?"
- Common events: one list of steps you can run from many places.
- Ships and other vehicles.
- Sprite flicker so more than 4 people in a row show up (blinking) instead
  of vanishing.

---

## Risks and how we handle them

- **Engine space.** Battles, menus and music could fill the 16KB code bank.
  Plan: move big, self-contained parts (battle code, music player) into
  their own swappable banks and keep the always-needed code in the fixed
  bank. Decide this at the start of phase 3, before it becomes urgent.
- **Breaking saved projects.** Every format change gets a version bump and
  an upgrade step in `normalize()`. Tests load an old v0 project file to
  make sure it still works.
- **Phone usability.** Big maps and database screens are harder on a phone.
  Every phase gets checked at 375px wide with touch.
- **Sibling repos.** Music (phase 6) and art tools (phase 7) need nesprite
  and nes-tracker attached to the session. Add them before those phases.

## Decisions for you

1. Okay with the new order (menus and logic before battles; saving moved
   up)? Or keep the original order in `PLAN.md`?
2. Squeeze undo in early, or leave it for the end?
3. Battle style: strictly Dragon Quest 1 (one hero), or a party of up to 4
   like Dragon Quest 2-4? A party is more work in every later phase, so
   it's best decided before phase 3.
