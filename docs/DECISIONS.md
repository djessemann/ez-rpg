# Decisions and why

Background from the planning conversation (Dec 6, 2026), so future sessions
don't reopen settled questions. Architecture and roadmap: `docs/PLAN.md`.
Build order and phase details: `docs/BUILD_PLAN.md`.

## The product

- An RPG Maker-style tool, simplified, for Dragon Quest / Final Fantasy-style
  NES RPGs. Covers graphics, maps, events and logic, and needs no coding.
- Web app that outputs `.nes` ROMs. **No AI inside the tool, ever.** Things
  like PNG import use plain algorithms, not models.
- ~~Owner works mostly on iPhone and iPad, so touch and narrow screens come
  first.~~ Changed Dec 6: the UI focuses on **landscape iPad and laptop**.
  Two columns on wide screens (canvas left, controls right). Phones still
  work in one column, but aren't the focus. Touch and mouse both matter.

## Engine approach

- One prebuilt 6502 engine plus data packed by the web app. The browser never
  assembles code. This is what makes "outputs ROMs with no code" possible.
- Mapper: MMC1 SNROM (256KB PRG, CHR-RAM, battery RAM), the same setup as
  DQ2-4 and FF1. Battery RAM is reserved for in-game saves later.
- **Second engine bank (Dec 7):** the fixed bank (16KB) was filling up, so
  bank 14 also holds engine code: the menus (pause menu, items, status;
  later equipment, shops, inns). The item table always goes in bank 14 next
  to that code. Battle code stays in the fixed bank. Music will need room
  of its own later (phase 6).
- Events are RPG Maker-style **pages** with switch conditions (last true page
  wins) instead of nested if/else. That's easier to use and simpler for the engine.

## Simplifications (on purpose)

- **One battle style only: Dragon Quest first-person.** Final Fantasy
  side-view needs far more sprite budget and art. Don't add it.
- **Party is always 3 members**, each one of up to 8 classes. One fixed set
  of stats, fixed menus. (Changed Dec 6 from "up to 4".)
- **All 3 party members show on the map and follow the leader**, like DQ2-4.
  This uses 3 of the 8 character looks per map and 3 of the 4 sprites the
  NES can show side by side, so the engine needs sprite flicker.
- **Battles show at most 2 big or 4 small enemies.**
- Plan vehicles (ship, airship) early in the engine even if they ship late.

## Size and limits (Dec 6, later the same day)

- A game must be able to be **as big as the original Dragon Quest** in world
  size and number of places: overworld up to 128x128 tiles, up to 64 maps.
- Everything else gets a firm, reasonable limit, to keep the tool simple and
  every game buildable. The full table is in `docs/BUILD_PLAN.md` under
  "Game size limits". Change limits there, and note why here.

## Editor

- **Undo covers drawing only** (map painting and pixel art), not settings,
  adds or deletes. Simple and never confusing; deletes already confirm.

## Graphics

- Built **into** the app, not imported. Tiles are tied to collision,
  palettes, and per-map tile budgets, so they belong in the same tool.
- Reuse the **look and tools of the owner's nesprite app**
  (https://djessemann.github.io/nesprite/, repo djessemann/nesprite), rebuilt
  as tabs here. v0 has basic pixel editors. The full nesprite toolset is a
  roadmap item.
- Budget meters and NES rules are enforced live, so the user can't draw
  something that won't export.

## Music

- **Music stays outside the app**, made in the owner's tracker
  (djessemann/nes-tracker, https://djessemann.github.io/nes-tracker/).
- **Import the tracker's song save file (`.json`, format "nestracker-v2")
  as-is. No tracker changes are needed.** Inspected Dec 6: the format is
  simple (bpm, 16-step patterns, order, per-channel tone/shape/volume) and
  has no effects, so conversion is exact.
- Convert with the same logic as the tracker's `compileSong()` (copy it from
  `src/apu.js` in nes-tracker) so songs sound identical in-game.
- The engine adopts the **tracker's own 6502 driver** (from its
  `src/export6502.js`), extended for: many songs per ROM sharing one driver,
  play-once songs (fanfares), and sound effects that borrow a channel.
- **Don't import the tracker's code export (song.txt).** Every file includes
  its own copy of the driver with the same label names, so two songs would
  clash. Its intended use is still people writing their own assembly games.
- Considered and dropped: a custom JSON "game maker export" in the tracker,
  and FamiTracker text import with the FamiStudio driver. Both are
  unnecessary because the tracker's save files already work. FamiTracker
  import would only be worth it later for songs made by other people.
- Keep in the RPG maker: song slots (title, town, battle, victory...), preset
  songs, built-in sound effects, and preview playback.

## Extra capabilities planned (from "what am I missing?")

In-page playtest with debug tools (start on any map, flip switches, max stats),
budget meters, PNG import, balance tools (XP curve, damage preview, battle
simulator), battery saves, a starter project and asset library, project files
with autosave, reusable "common events", vehicles.

## Process

- The repo is the site (no build step), deployed by GitHub Pages from `main`.
- Work arrives as branches and PRs. v0 is PR #1 (branch `v0-foundation`).
- ROM files the owner downloads are named starting with `6502` when Claude
  delivers them directly.
