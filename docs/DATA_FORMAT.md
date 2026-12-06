# ROM data format (v3)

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
| 4 | 1 | format version (3) |
| 5 | 1 | map count |
| 6 | 1 | start map |
| 7 | 1 | start x |
| 8 | 1 | start y |
| 9 | 1 | start direction (0 down, 1 up, 2 left, 3 right) |
| 10 | 3 | far ptr: background tiles (4096 bytes, CHR $0000) |
| 13 | 3 | far ptr: the hero's tiles (512 bytes) |
| 16 | 3 | far ptr: tile table |
| 19 | 3 | far ptr: map table |
| 22 | 16 | character palettes (4 x 4 NES colors) |
| 38 | 8 | byte 38: the hero's palette number (0-3); the rest are 0 |

## Background tiles (pattern table 0)

| tiles | use |
|---|---|
| `$00` | blank |
| `$01-$08` | text box border: TL, top, TR, left, right, BL, bottom, BR |
| `$20-$7E` | font, ASCII (color 3) |
| `$7F` | "more text" arrow |
| `$80-$FF` | map art: 8x8 pieces, deduplicated across map tiles |

## Character tiles (pattern table 1)

Each character used anywhere in the game is stored once as 512 bytes: 32
tiles, direction (down, up, left, right) `* 8`, step (0, 1) `* 4`, then the
four 8x8 quarters TL, TR, BL, BR. Up to 32 characters; character 0 is the
hero.

Pattern table 1 holds 8 **slots** of 32 tiles (slot `s` at `$1000 + s *
$200`):

| slot | holds |
|---|---|
| 0 | the hero, loaded at power-on |
| 1-2 | kept for the other two party members (phase 3) |
| 3-7 | the current map's looks, loaded when the map loads |

`char_pal` (8 bytes of RAM) holds each slot's palette number.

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

**Event:** x, y, page count, then per page 7 bytes:

| byte | meaning |
|---|---|
| 0 | condition switch, `$FF` = always |
| 1 | value the switch must have (0 off, 1 on) |
| 2 | trigger: 0 talk (press A facing it), 1 touch (step on it) |
| 3 | sprite slot (3-7), `$FF` = invisible |
| 4-6 | far ptr: script |

The active page is the **last** page whose condition holds. Visible events
block movement; invisible ones don't.

## Scripts

| opcode | bytes | meaning |
|---|---|---|
| `$00` | 1 | end (closes the text box) |
| `$01` | 4 | show text: far ptr to text |
| `$02` | 4 | go to map: map, x, y |
| `$03` | 2 | switch on: number |
| `$04` | 2 | switch off: number |

## Text

ASCII `$20-$7E`. `$0A` new line, `$0C` new page (waits for A/B, clears the
box), `$00` end (waits for A/B). Lines are 26 characters, 3 lines per page.
The exporter does the word wrapping.
