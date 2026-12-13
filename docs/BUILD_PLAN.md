# Build plan: from v0 to a full RPG maker

How we get from today's v0 to everything in `docs/PLAN.md`. This file is the
working plan. `PLAN.md` describes how the system works. `DECISIONS.md` holds
the settled choices this plan follows. Don't reopen those here.

Last updated: December 7, 2026.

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

- Landscape iPad and laptop first: two columns, canvas left, controls
  right. Touch and mouse both work. Phones still work, but aren't the focus.
- No AI in the tool. PNG import and similar use plain math.
- Logic is **pages with conditions**, not nested if/else.
- **One battle style:** Dragon Quest first-person. One fixed set of stats,
  fixed menus.
- **Always 3 party members**, each one of up to 8 classes. All 3 show on
  the map and follow the leader, like DQ2-4.
- **Undo covers drawing only** (map painting and pixel art).
- **Up to 2 big or 4 small enemies** on screen in a battle.
- **Games can be as big as the original Dragon Quest** (world size and
  number of places). Everything else has a firm limit (below).
- **Vehicles** (ship, airship) are designed into the engine early, even
  though they ship late.
- **Graphics live in the app.** nesprite's look and tools get rebuilt here
  as tabs, not imported. NES rules and budgets are enforced while you draw.
- **Music lives outside the app.** Songs are made in nes-tracker and imported
  as-is from its save file. The engine uses nes-tracker's own driver.

## Game size limits

These limits keep the tool simple and every game buildable, while leaving
room for a game the size of the original Dragon Quest. For comparison, DQ1
has a world of about 120x120 tiles, about 30 maps counting every town,
castle floor and cave level, 40 monsters, 10 spells, and level 30 as the top.

The editor enforces every limit as you work, so a game can never fail to
export because something is too big.

**World**

| thing | limit | DQ1 for comparison |
|---|---|---|
| maps | 64 | about 30 |
| overworld size | up to 128 x 128 tiles | about 120 x 120 |
| town, castle, dungeon size | up to 64 x 64 tiles | most are under 32 x 32 |
| people + events per map | 32 | |
| pages per event | 8 | |
| steps per page | 32 | |
| map tiles (16x16) | 64 | |
| unique 8x8 pieces across map tiles | 128 | about the same |
| characters (looks for people and the party) | 32 in the game | |
| character looks on one map | 8: the 3 party members + 5 others | |

**Party and battles**

| thing | limit |
|---|---|
| party members | always 3 |
| classes | 8 |
| top level | 30 |
| HP and MP | 999 |
| other stats | 255 |
| gold and XP | 65,535 |
| spells | 32 in the game |
| enemy types | 64 |
| enemy groups | 64 |
| enemies in one battle | 2 big or 4 small |
| enemy picture size | small up to 48 x 48 pixels, big up to 80 x 80 |
| battle zones on an overworld | 16 kinds, each listing up to 8 enemy groups |

**Items and logic**

| thing | limit |
|---|---|
| items, including weapons and armor | 64 |
| items each party member carries | 8 |
| equipment slots | 4: weapon, armor, shield, helmet |
| items one shop sells | 8 |
| switches | 128 (each chest uses one automatically) |
| variables (numbers) | 16 |
| common events | 32 |

**Sound and saving**

| thing | limit |
|---|---|
| songs | 16 |
| sound effects | built-in set of about 16 |
| save slots | 3 |

### Why some limits are what they are

- **Enemies on screen.** During a battle, the enemy pictures replace the map
  art in video memory, which has room for 128 8x8 pieces. One big enemy
  (80x80) uses up to 100. So a group's pictures must fit that budget.
  Copies of the same enemy cost nothing extra, and blank areas are free.
  The editor shows a meter for each group. Each enemy type in a group needs
  its own palette, so a group can mix up to 3 different enemy types.
- **8 looks per map.** The NES has room in video memory for 8 walking
  characters at once. The party walks in a line, so 3 of those are always
  the party, leaving 5 for townspeople and others (several people can share
  one look, like a row of guards). The game stores up to 32 looks, and loads
  the ones each map needs when you enter it.
- **Flicker.** The NES can only show 4 characters side by side on one line.
  With the party in a line, walking past 2 townspeople in the same row hits
  that limit. So sprite flicker (people blink instead of vanishing) moves
  from phase 8 into phase 3.
- **Palette swaps.** An enemy can reuse another enemy's picture with
  different colors (like DQ's slime, she-slime and metal slime). This saves
  lots of space and drawing time.

### Will it all fit in the ROM?

A rough budget for a full DQ1-sized game, out of 240KB of data space:

| part | about |
|---|---|
| overworld (compressed) | 8KB |
| 40 other maps | 60KB |
| 64 enemy pictures (with some palette swaps) | 45KB |
| 32 characters | 16KB |
| map art, font, tables | 10KB |
| all the text | 40KB |
| 16 songs | 24KB |
| battle and music code moved out of the fixed bank | 32KB |
| **total** | **about 235KB** |

That's tight. Two ways to get room, in order:

1. **Compress text** with a word dictionary (DQ1 did this). This roughly
   halves text size. Plain math, done by the exporter.
2. **Double the ROM to 512KB** (the same MMC1 board family as DQ3 and DQ4).
   Only if we need it, and only with your OK, since it changes a decision.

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
5. Click through the editor at landscape iPad and laptop sizes (and check
   a phone still works), and look at screenshots.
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
| 0 | Undo and redo for drawing (done) | fix drawing mistakes |
| 1 | Scrolling maps (+ vehicle groundwork) (done) | big overworlds, towns bigger than one screen |
| 2 | Menus, choices, and variables (done) | yes/no questions, numbers, a pause menu |
| 3 | Battles and the party (done) | random fights, enemies, a party of 3, classes, levels |
| 4 | Items and money (done) | shops, inns, chests, equipment, keys |
| 5 | Saving, title, and endings (done) | a full game you can start, save, lose, and win |
| 6 | Music import (done) | nes-tracker songs, fanfares, sound effects |
| 7 | nesprite tools in the art tab (done) | full drawing tools, PNG import |
| 8 | Vehicles and polish (done) | ships, airships, common events, asset library |

Can be slipped in between any two phases:

- **Playtest debug tools:** done in phase 8 (play tab, test tools).
  ("Max stats" is done, in phase 3.)

---

## Phase 0: Undo and redo for drawing (done)

**Goal:** undo and redo for drawing only: map painting and pixel art. Other
changes (settings, adds, deletes) aren't undoable, to keep it simple and
never confusing. Deletes already ask "are you sure?"

- Undo and redo buttons under every drawing canvas: map paint, map tiles,
  characters.
- Keyboard: Ctrl/Cmd+Z, and Shift+Ctrl/Cmd+Z or Ctrl+Y.
- One step per stroke or fill, plus the mirror and copy buttons on
  characters.
- Undo jumps to where the change was made, so you always see what it did.
- Keeps the last 100 steps. Opening a file, starting a new project, or
  deleting a map tile clears the history.
- No engine or ROM changes. Code: `src/core/history.js`.

---

## Phase 1: Scrolling maps (+ vehicle groundwork) (done)

**Goal:** maps bigger than one screen, with smooth scrolling, up to 128x128
tiles. Lay the groundwork for vehicles now so they're easy later.

### 1a: Scrolling (done)

- Any map can be 16x15 up to 128x128. The screen scrolls as the hero walks,
  drawing new rows and columns just before they come into view. The left 8
  pixels are masked on wide maps to hide the seam (normal on the NES).
- Map rows are stored compressed (runs of the same tile), and identical rows
  are stored once. Rows near the camera are unpacked into cartridge RAM.
- People, events, text boxes and doors work anywhere on a big map.
- Up to 64 maps and 32 people + events per map.
- Editor: size setting (grow or cut, with checks), a map view that scrolls,
  zoom buttons, fit, two-finger pan and pinch on iPad, Ctrl/Cmd + wheel on a
  laptop, and the cell under the mouse.
- Starter project: the village now opens onto a 48x40 field with a hut.
- Old one-screen projects load as 16x15 maps.
- Tests walk a 128x128 map and compare every pixel against a fresh start at
  the same spot, plus a long random walk.

### 1b: Character looks (done)

- The game holds up to 32 characters. Each map can use 5 different looks;
  3 more slots are kept for the party. The engine loads a map's looks when
  you enter it.
- The editor counts the looks a map uses and won't let you pick a 6th. The
  art tab shows which maps use each character.
- Movement asks "how is the hero moving" (on foot today), so ships and
  airships slot in later.

Moved out of phase 1, so nobody sees a setting that does nothing yet:
- **Map type** (town/inside or overworld) arrives in phase 3 with random
  battles. The map record has a flags byte saved for it.
- **Who can cross a tile** (walk, ship, airship can land) arrives in phase 8
  with vehicles. Two bits are saved for it in the tile data.

Done when: a 128x128 overworld scrolls smoothly in the emulator, doors
still work, and old one-screen projects still load and play. (Met by 1a.)

---

## Phase 2: Menus, choices, and variables (done)

**Goal:** the shared building blocks for everything after this, without
giving up the "pages, not if/else" rule.

Editor:
- Switches go from 64 to 128.
- New step: **ask yes/no**. The answer turns a switch on or off. What
  happens next is handled by pages, the same way as everything else.
  (Shops and inns in phase 4 have their own built-in yes/no.)
- **Variables** (up to 16 numbers): steps to set, add and subtract. Pages
  can use them as conditions: "when variable is at least N."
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

What the starter game shows now:
- Village kid: a counter goes up each talk; the second and third talks say
  something new, and the third tells you about the Start menu.
- Field: a person asks "Do you like it?" and answers differently for yes
  and no on later talks.
- House: the sister walks a few steps, then talks again.
- Start opens the pause menu (status) anywhere on a map.

---

## Phase 3: Battles and the party (done)

**Goal:** Dragon Quest-style first-person battles with a party of 3.

Editor (a new **database** section):
- **Map type** per map: town/inside or overworld. Overworlds (and
  dungeons) get random battles.
- **Classes** (up to 8): name, map look, starting stats, stat growth per
  level (to level 30), spells learned by level, and which equipment they
  can use. Stats are one fixed set (HP, MP, strength, agility, defense, and
  so on).
- **Party** (always 3): each member's name, class and starting level.
- **Enemies** (up to 64): picture (small or big), palette, stats, XP and
  gold given, and which spells they use. An enemy can reuse another's
  picture with new colors.
- **Enemy groups** (up to 64): up to 4 small or 2 big enemies, with a live
  meter for the battle art budget.
- **Spells** (up to 32): name, MP cost, effect (damage, heal, and a few
  others), target (one enemy, all enemies, one ally, the whole party).
- Battle zones: paint zones on the overworld (up to 16 kinds), each with up
  to 8 enemy groups and how often fights happen. Other maps pick one zone.
- Event step: **start battle** (for bosses).
- Balance tools: XP curve graph and a damage preview.

Engine:
- The party walks in a line behind the leader, like DQ2-4.
- Sprite flicker, so people blink instead of vanishing when more than 4
  stand side by side (needed now that the party takes 3 of the 4).
- Random encounters, by zone.
- Battle screen: enemy pictures, a status box for the 3 party members, a
  message box, and a fixed menu (fight, spell, item, run) for each member.
- Damage math, turn order by agility, enemy turns, win/lose, XP, gold,
  level-up messages.
- Losing goes to a game-over screen (finished in phase 5).

Data format:
- Enemy pictures get their own space and load into video memory for battle,
  then the map art loads back after.
- Tables for classes, growth, party, enemies, groups, zones, and spells.

Done when: you can walk the starter overworld, fight a group of small
enemies and a big one, win, level up all 3 members, cast a spell, and lose.

This is the biggest phase. Split it: (a) the party fights one enemy and
wins, (b) groups, spells, zones, level ups, running away.

Progress:
- Step 1 (done): classes (name, look) and the party of 3 (name, class) in a
  new **party** tab. The party walks in a line behind the leader; crowded
  rows blink. The sample has a hero, a soldier and a mage.
- Step 2 (done): the first battle. Classes get starting stats; a new
  **enemies** tab (picture, colors, stats, XP, gold); the **start battle**
  step. FIGHT or RUN, turn order by agility, enemy attacks, win (XP, gold),
  lose (game over, restart). The sample has a TOADCAP practice fight in the
  village. That finishes part (a).
- Step 3 (done): enemy groups. Up to 4 small or 2 big enemies of up to 3
  kinds, each kind in its own colors; groups in the enemies tab; "start
  battle" picks a group; pick which enemy to hit; letters for repeats;
  long messages wrap. Battle memory moved to cartridge RAM. The sample's
  practice fight is two TOADCAPs.
- Step 4 (done): level ups. Classes get level 30 stats (levels between
  step evenly); party members get a starting level; one XP curve for the
  game, set by the XP for level 2 and level 30, with a graph in the party
  tab. After a win: "ARIN reaches level 2!" and what went up.
- Step 5 (done): spells. Up to 32 (damage or heal, one or all, power, MP);
  classes learn up to 6 by level; enemies can cast one sometimes, often or
  mostly. The battle menu is FIGHT / SPELL / RUN. The sample's hero learns
  HEAL at level 2; the mage starts with SPARK and learns BLAZE and MEND ALL.
  Casting outside battle waits for the pause menu work.
- Step 6 (done): battle zones and random battles. Up to 16 zones in the
  enemies tab (name, how often, up to 8 groups); the map tab's **battles**
  tool turns random battles off, uses one zone for the whole map, or paints
  zones by area in squares of 8x8 tiles (with undo). The sample's field has
  a meadow (TOADCAPs, BATLINGs) and wilds (BATLINGs, the OGRE); the village
  and house have none. New sample monsters: BATLING (small) and OGRE (big).
- Step 7 (done): the **max stats** test tool in the play tab: level 30,
  top stats and spells, full HP and MP, written straight into the running
  game. That finishes phase 3.

---

## Phase 4: Items and money (done)

Editor:
- Database: up to 64 **items** (healing, key items) and **equipment**
  (weapon, armor, shield, helmet, with stat boosts and which classes can use
  it).
- Each party member carries up to 8 items. A shop sells up to 8.
- Event steps: **give item**, **take item**, **give gold**, **open shop**
  (pick what it sells), **inn** (pick the price).
- Pages can use "when the party has item X" as a condition.
- **Chest:** a quick event type that gives an item or gold once and stays
  open. It uses a switch automatically, so you don't have to set one up.

Engine:
- Inventory, gold, equipment slots per party member.
- Pause menu gets items and equipment screens.
- Shop and inn screens, built on the phase 2 menu window.

Done when: the starter game has a shop, an inn, a chest, and a door that
needs a key item.

Steps (Dec 7):
- Step 1 (done): items and gold. An **items** tab (heals HP, heals MP, key
  item; power, price), starting gold and starting items; steps **give
  item**, **take item**, **gold**; "when the party has" on pages; **+ chest**
  (two pages and its own switch); the pause menu gets **ITEM** (use, give,
  drop) and a full **STATUS** screen. The menus moved into a second engine
  bank (bank 14) to make room. The sample house has a chest.
- Step 2 (done): equipment. Item kinds weapon, armor, shield, helmet;
  "who can wear it" per class. The pause menu gets **EQUIP**; status shows
  attack and defense with gear; battles use them. The sample party starts
  with a club, leather and a staff, and there's a buckler and iron cap for
  shops. Also fixed: a nameless "goes up by" line after level-ups.
- Step 3 (done): shops and inns, as two new steps. **+ shop** lists up to
  8 items: BUY (who carries it, "Wear it now?" for gear), SELL (half
  price, not key items), LEAVE. **+ inn** has a price; staying heals
  everyone fully, even someone who's down. Menu prompts now print at once
  so quick presses aren't lost.
- Step 4 (done): items in battle and healing spells outside battle. The
  battle menu is FIGHT / SPELL / RUN / ITEM; ITEM lists healing items
  with how many. The pause menu gets **SPELL** for healing spells (one
  member or everyone). Also: menus no longer leave an old cursor behind.
- Step 5 (done): the sample game. A shop (7 items) and an inn (6 gold) in
  the village; the OLD KEY in a chest in the field; a locked shed in the
  village (step-on door: sent back without the key, opens with it) with a
  SWORD in a chest inside. Invisible events don't block walking, so the
  locked door uses "move person" to step the hero back.

---

## Phase 5: Saving, title, and endings (done)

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

Steps (Dec 7):
- Step 1 (done): saving and a title screen. A **save game** step ("Save in
  which log?", 3 logs, B skips). Logs live in the cartridge's battery RAM
  with a checksum. Power-on shows the game's name with CONTINUE (when
  something is saved) and NEW GAME; CONTINUE lists the logs (leader's name
  and level). The playtest keeps saves in the browser, with **erase
  saves**. Game over now goes back to the title screen.
- Step 2 (done): what happens after losing, a game tab setting. **Wake
  up, lose half the gold** (the default, like Dragon Quest): full HP and
  MP at the save spot or the start, half the gold, everything else kept.
  **Game over, back to the last save**: GAME OVER, then the last save (or
  the title screen). Also: people no longer show through the text box,
  the hero never blinks, and blinking is spread out between people.
- Step 3 (done): a **the end** step (ending text typed in the middle of a
  black screen, a page at a time, then THE END, then the title screen) and
  a **game over** step (GAME OVER, then the last save or the title
  screen).
- Step 4 (done): a title picture. In the game tab, pick a map (or make a
  new one-screen map) to show behind the title; the name sits in a box, or
  can be hidden. On that map, the map tab outlines where the name, menu
  and saved games list go.
- Step 5 (done): the sample game gets a journal keeper who saves, a title
  picture, and a hermit at the end of the field's east road: a fight you
  can't run from (a new **running away: not allowed** setting on battle
  steps), then the ending.

---

## Phase 6: Music import (done)

**No music editing in ez-rpg.** You make songs in nes-tracker and import its
save file as-is. Nothing changes in nes-tracker.

Editor:
- **Import song** button that takes a nes-tracker save file (`.json`,
  format "nestracker-v2"). Up to 16 songs per game.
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

Steps (Dec 8):
- Step 1 (done): songs in the game. A **music** tab imports nes-tracker save
  files (list, rename, delete). The title screen and each map pick a
  song. The engine gets nes-tracker's driver, extended to hold many songs
  (one bank, patterns stored once), and keeps playing while the screen is
  dark. The playtest has sound. Test: an imported song plays the same
  notes and volumes, frame by frame, as nes-tracker's player.
- Step 2 (done): listening in the editor: play and stop for each song, using
  nes-tracker's own sound code.
- Step 3 (done): battle music and fanfares: song slots for battle, victory, level
  up, the inn, game over and the ending; play-once songs that go back to
  the map's song; **play song** and **play fanfare** steps.
- Step 4 (done): sound effects: a built-in set (menu, hit, door, stairs, chest
  and so on) that borrows a channel for a moment; a **play sound effect**
  step.
- Step 5 (done): preset songs for the sample game (title, village, field,
  battle, victory, level up, inn), also kept as nes-tracker files.

---

## Phase 7: nesprite tools in the art tab (done)

**Graphics stay in ez-rpg.** v0's art tab is a basic pixel editor that only
borrows nesprite's look. This phase rebuilds nesprite's actual tools here,
as tabs.

- Bring over nesprite's drawing tools and layout (rebuilt, not linked).
- Enemy art editor (from phase 3) gets the same tools.
- **PNG import** that snaps to NES colors and palettes with plain math.
- Live budget meters and NES rules while drawing (pieces used, palettes,
  per-map tile budgets), so nothing you draw can fail to export.

Needs: the nesprite repo attached to the session, to read its tools.

Done when: map tiles, characters and enemy pictures are drawn with
nesprite's tools, a PNG can be brought in, and the budget meters stop any
drawing that wouldn't export.

Steps (Dec 9):
- Step 1 (done): the drawing tools. One pixel editor for map tiles, characters
  and enemy pictures, rebuilt from nesprite: **pencil**, **eraser**,
  **fill**, **lasso** (outline pixels, drag to move them), **flip ↔** and
  **flip ↕**, **clear**, a **grid** on/off, and nesprite's keys (B, E, G,
  L). Fast strokes leave no gaps. Every tool records undo steps.
- Step 2 (done): colors and dialogs like nesprite: its NES color picker (a gray
  column and 12 hues, dark to pale, with no repeated blacks) wherever a
  color is picked (palettes, enemy colors), and in-app boxes for "are you
  sure?" and messages instead of the browser's pop-ups, in every tab.
- Step 3 (done): characters: a moving preview of the walk in all 4 directions
  (like nesprite's animation preview), frame pictures to pick from, and
  copy or mirror one frame into another.
- Step 4 (done): PNG import for a tile, a character frame or an enemy picture.
  Art drawn bigger than 1 pixel per pixel is shrunk back; each pixel snaps
  to the nearest color of the palette (or, for an enemy, the 3 NES colors
  that fit best are picked for it). A preview shows the result before it
  replaces anything. A tile sheet PNG can also be cut into many tiles at
  once, skipping repeats.
- Step 5 (done): live budgets while drawing: map tile pieces (of 128) and enemy
  picture pieces (of 128) shown next to the canvas and updated after each
  stroke. A stroke or import that would go over is undone, with a message
  that says what to reuse. Buttons that would pass a limit are greyed out.

---

## Phase 8: Vehicles and polish (done)

Steps, in order:

1. **Tile crossing + ship + airship.** Done. Tiles get "ship can sail" and
   "airship can land" next to walkable / solid. One ship and one airship
   per game, each on one map, with a look and an optional switch (map tab,
   "ship + airship"). Walk on to board; the ship sails sea tiles and you step
   onto land to get off; the airship flies over everything and lands with A
   where allowed. Saves remember it. The sample game has ship and airship
   looks.
2. **Common events** (up to 32): done. Named lists of steps (map tab,
   people + events, "common events"), run from any script with the step
   "run common event". They can run each other, 4 deep.
3. **Playtest debug tools:** done (play tab, test tools): walk through
   walls, no random battles, go to any map and spot, flip switches (and
   watch them), heal, add gold.
4. **Battle simulator:** done (enemies tab, each zone's "try it"): win
   rate at a level, and battles to reach level N. Tested against the
   engine.
5. **Starter asset library:** done. A **library** button in the art tab
   (map tiles, characters), the enemies tab and the music tab adds copies
   of ready-made things: 17 map tiles, 5 people, 3 enemies with stats, and
   4 songs (castle, cave, boss, shrine). Copies take the game's closest
   palette and respect the limits. Art lives in `art/library/`, built into
   `src/core/library.js` by `node tools/build_library.mjs`.

---

## Ideas for a future update

Not planned yet. Picked from after phase 8; choose one to start phase 9.

1. **Status effects and better spells:** sleep, poison, stopping spells,
   and stat ups and downs that last a few turns. Enemies can have more
   than one spell. (The first pick: the biggest gap from real Dragon Quest
   battles.)
2. **A fuller sample game:** rebuild the starter project to show off
   everything (ship, airship, library art, common events, a boss and an
   ending), so it works as a playable tutorial.
3. **Easier first steps:** a short guided tour in the editor for someone
   opening it for the first time.
4. **Fixes from real use:** whatever gets in the way while building games
   on the iPad.

---

## Risks and how we handle them

- **ROM space.** A full DQ1-sized game is close to the 240KB limit. See
  "Will it all fit in the ROM?" above: text compression first, a bigger ROM
  only if needed.
- **Engine space.** Battles, menus and the music driver could fill the 16KB
  code bank. Plan: move big, self-contained parts (battle code, music
  driver) into their own swappable banks and keep always-needed code in the
  fixed bank. Decide at the start of phase 3, before it's urgent.
- **Breaking saved projects.** Every format change gets a version bump and
  an upgrade step in `normalize()`. Tests load an old v0 project file to
  make sure it still works.
- **Touch on iPad.** Big maps and database screens need finger-sized
  controls. Every phase gets checked at landscape iPad and laptop sizes.
- **Sibling repos.** Music (phase 6) and art tools (phase 7) need nes-tracker
  and nesprite attached to the session. Add them before those phases.

## Open questions

1. Playtest debug tools: slip them in early, or leave them for the end?
2. Who picks the party's classes: you, when making the game (like DQ2), or
   the player, at "new game" (like DQ3)? Could be a setting. Decide before
   phase 3.

Settled Dec 6: the order above is approved; undo went first and covers
drawing only; the party is always 3 and walks in a line behind the leader;
the limits above are set.
