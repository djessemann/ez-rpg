# ROM data format (v4)

What `src/core/export.js` writes into PRG banks 0-14 and what
`engine/engine.asm` reads. Change all three together.

## Banks

- Banks 0-14: data, mapped at `$8000`. Usable: `$8000-$BFDF` (16352 bytes).
- The last 32 bytes of every data bank are a copy of the engine's reset stub
  and vectors (from the end of bank 15), so the console boots no matter which
  bank MMC1 maps at power-on.
- Bank 15: engine code, fixed at `$C000`.
- A **far pointer** is 3 bytes: bank, address lo, address hi. Every object
  (a map, a script, a text) sits entirely inside one bank.

## Header (bank 0, `$8000`)

| offset | size | meaning |
|---|---|---|
| 0 | 4 | `"EZRP"` |
| 4 | 1 | format version (5) |
| 5 | 1 | map count |
| 6 | 1 | start map |
| 7 | 1 | start x |
| 8 | 1 | start y |
| 9 | 1 | start direction (0 down, 1 up, 2 left, 3 right) |
| 10 | 3 | far ptr: background tiles (4096 bytes, CHR $0000) |
| 13 | 3 | far ptr: the party leader's tiles (512 bytes, slot 0) |
| 16 | 3 | far ptr: tile table |
| 19 | 3 | far ptr: map table |
| 22 | 16 | character palettes (4 x 4 NES colors) |
| 38 | 8 | bytes 38-40: palette numbers (0-3) of party members 1-3; the rest are 0 |
| 46 | 27 | party names, 9 bytes each: up to 8 ASCII characters, 0-ended |
| 73 | 3 | far ptr: 2nd party member's tiles (slot 1) |
| 76 | 3 | far ptr: 3rd party member's tiles (slot 2) |

## Background tiles (pattern table 0)

| tiles | use |
|---|---|
| `$00` | blank |
| `$01-$08` | text box border: TL, top, TR, left, right, BL, bottom, BR |
| `$09` | menu cursor (points right) |
| `$20-$7E` | font, ASCII (color 3) |
| `$7F` | "more text" arrow |
| `$80-$FF` | map art: 8x8 pieces, deduplicated across map tiles |

## Character tiles (pattern table 1)

Each character used anywhere in the game is stored once as 512 bytes: 32
tiles, direction (down, up, left, right) `* 8`, step (0, 1) `* 4`, then the
four 8x8 quarters TL, TR, BL, BR. Up to 32 characters. The party's looks
come from their classes.

Pattern table 1 holds 8 **slots** of 32 tiles (slot `s` at `$1000 + s *
$200`):

| slot | holds |
|---|---|
| 0 | the party leader, loaded at power-on |
| 1-2 | the 2nd and 3rd party members, loaded at power-on |
| 3-7 | the current map's looks, loaded when the map loads |

`char_pal` (8 bytes of RAM) holds each slot's palette number.

**The party on the map** (engine only, no data): `fl_x/fl_y/fl_dir` hold the
2nd and 3rd members' tiles. When the leader starts a step, each follower
steps onto the tile of the one ahead (`party_start`); they arrive with the
leader (`party_end`). After a map loads they stand stacked on the leader
and a stacked follower isn't drawn. Followers never block anyone.

**Blinking:** `build_oam` draws people in a list (leader, 2nd, 3rd, then the
map's events) starting one further along each frame, so when more than 8
sprites share a line a different person drops out each frame.

## Tile table

`count`, then per map tile 5 bytes: pieces TL, TR, BL, BR, and props
(bits 0-1 palette, bit 7 solid; bits 5-6 reserved for ship and airship
crossing). The engine checks tile props against `move_block[move_mode]`;
on foot (mode 0) that's bit 7. Max 64 map tiles.

## Map table

`map count` far pointers to map records.

## Map record

| offset | size | meaning |
|---|---|---|
| 0 | 1 | width in map tiles (16-128) |
| 1 | 1 | height in map tiles (15-128) |
| 2 | 16 | background palettes (4 x 4 colors) |
| 18 | 1 | flags (0 for now; reserved for map type: town, world, dungeon) |
| 19 | 1 | event count (max 32) |
| 20 | 1 | look count (0-5) |
| 21 | 20 | 5 looks x 4 bytes: far ptr to a character's 512 bytes, palette number. Unused entries are 0. Look `i` goes in slot `3 + i`. |
| 41 | height x 3 | far pointer to each row |
| ... | ... | events |

## Map rows

Each row is compressed on its own, whichever way is shorter:

- `$00`, then `width` tile ids (raw), or
- `$01`, then (count, tile id) pairs until `width` cells are filled (runs).

Rows are packed into shared chunks of up to 4096 bytes. Identical rows, in
any map, are stored once and pointed to many times.

## How the engine scrolls

- Nametables use horizontal mirroring: the two screens are stacked, 256 x
  480 px. That gives 60 tile rows, so a new row is always written
  off-screen. The 32 tile columns wrap; the one column shared by the left
  and right edge is hidden by masking the left 8 px. This mask is on only
  for maps wider than 16.
- Rows near the camera are unpacked into a ring in cartridge RAM: row `r`
  lives at `$6000 + (r & 31) * 128`. Any visible cell can be read
  directly (drawing, walking, attributes).
- `attr_shadow` (128 bytes of RAM) mirrors both attribute tables, so a
  palette change for one metatile can update its byte without reading the
  PPU.
- VRAM buffer entries: length, address hi, address lo, data. If bit 7 of the
  length is set, it's a column write (PPU increment 32).
- Camera = hero - 112 px horizontally and vertically, clamped to the map.
  The NMI only takes a new scroll together with the VRAM writes for it.

**Event:** x, y, page count, then per page 9 bytes:

| byte | meaning |
|---|---|
| 0 | condition switch (0-127), `$FF` = none |
| 1 | value the switch must have (0 off, 1 on) |
| 2 | condition variable (0-15), `$FF` = none |
| 3 | the variable must be at least this |
| 4 | trigger: 0 talk (press A facing it), 1 touch (step on it) |
| 5 | sprite slot (3-7), `$FF` = invisible |
| 6-8 | far ptr: script |

The active page is the **last** page whose conditions all hold. Visible events
block movement; invisible ones don't.

## Scripts

| opcode | bytes | meaning |
|---|---|---|
| `$00` | 1 | end (closes the text box) |
| `$01` | 4 | show text: far ptr to text |
| `$02` | 4 | go to map: map, x, y |
| `$03` | 2 | switch on: number |
| `$04` | 2 | switch off: number |
| `$05` | 3 | set variable: number, value |
| `$06` | 3 | add to variable: number, amount (stops at 255) |
| `$07` | 3 | subtract from variable: number, amount (stops at 0) |
| `$08` | 5 | ask yes/no: far ptr to the question text, switch. Yes turns the switch on; no or B turns it off |
| `$09` | 2 | wait: tenths of a second (1-255) |
| `$0A` | 2 | fade: 0 out to black, 1 back in (4 steps of 4 frames) |
| `$0B` | 3+n | move: who (`$FF` hero, `$FE` the event running the script, else an event number on this map), step count n (max 16), then n directions (0 down, 1 up, 2 left, 3 right) |

Fading darkens every color one brightness row per step (`$x0-$xC` minus
`$10`, black below that), so the level (`fade_lv`) also applies to the
palettes a "go to map" loads. When a script ends faded, the engine fades
back in.

Event positions are read when a map loads, not when pages are checked, so
people a script moved stay put until the map loads again.

The engine runs steps through `op_table`, one entry per opcode.

**Switches and variables:** 128 switches (16 bytes of RAM, `switches`) and
16 variables of one byte each (`vars`, 0-255). The editor calls variables
"counters". All start at 0.

## Text

ASCII `$20-$7E`. `$0A` new line, `$0C` new page (waits for A/B, clears the
box), `$00` end (waits for A/B). Lines are 26 characters, 3 lines per page.
The exporter does the word wrapping.

## Windows and menus

A window is a bordered box over part of the screen, given in screen tiles
(top row, bottom row, left column, right column, inclusive) in `win_tbl`.
Corners sit on 16-pixel boundaries so the palette change under the box
covers exactly the box. Closing a window rebuilds those tiles and palettes
from the map, so nothing has to be saved while it's open. Window rows that
cross the nametable's wrap point are written in two parts.

A menu is a window whose rows (from one below the top border) are choices,
with the cursor (`$09`) in the first column inside the border. `menu_run`
returns the choice, or `$FF` if B backs out.

| window | rows | columns | used for |
|---|---|---|---|
| 0 | 14-17 | 22-29 | yes/no, just above the text box |
| 4 | 2-5 | 2-11 | pause menu (Start) |
| 8 | 2-7 | 14-29 | status |

(The window number is its offset in `win_tbl`.) In menus, B and Start both
back out when backing out is allowed.
