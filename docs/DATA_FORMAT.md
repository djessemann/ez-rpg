# ROM data format (v12)

What `src/core/export.js` writes into PRG banks 0-14 and what
`engine/engine.asm` (with `battle.asm`, `items.asm` and `saves.asm`) reads. Change all
of them together.

## Banks

- Banks 0-14: data, mapped at `$8000`. Usable: `$8000-$BFDF` (16352 bytes).
- Bank 14 starts with more engine code (the menus, segment `CODE2`). Its
  first 2 bytes are the address where its free space begins; the exporter
  puts the **item table** there first (always in bank 14, so the menu code
  can read it without switching banks), then other data like any bank.
  Menu code in bank 14 only calls fixed-bank routines that leave bank 14
  selected (see the top of `items.asm`).
- The last 32 bytes of every data bank are a copy of the engine's reset stub
  and vectors (from the end of bank 15), so the console boots no matter which
  bank MMC1 maps at power-on.
- Bank 13 always starts with the **music** (see "Music"); other data
  can follow it.
- Bank 15: engine code, fixed at `$C000`.
- A **far pointer** is 3 bytes: bank, address lo, address hi. Every object
  (a map, a script, a text) sits entirely inside one bank.

## Header (bank 0, `$8000`)

| offset | size | meaning |
|---|---|---|
| 0 | 4 | `"EZRP"` |
| 4 | 1 | format version (13) |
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
| 79 | 24 | party starting stats, 8 bytes each: HP (2), MP (2), strength, agility, defense, level (1) |
| 103 | 3 | far ptr: enemy table |
| 106 | 1 | number of enemies |
| 107 | 3 | far ptr: enemy group table |
| 110 | 1 | number of enemy groups |
| 111 | 3 | far ptr: levels table |
| 114 | 6 | each member's starting XP (16-bit) |
| 120 | 3 | each member's class |
| 123 | 3 | far ptr: spells |
| 126 | 1 | number of spells |
| 127 | 3 | far ptr: battle zones |
| 130 | 3 | far ptr: item table (always bank 14) |
| 133 | 1 | number of items |
| 134 | 2 | starting gold |
| 136 | 24 | starting items: 8 per member, item + 1 (0 = none), packed to the front |
| 160 | 25 | the game's name for the title screen: up to 24 ASCII characters, 0-ended |
| 185 | 1 | after losing: 0 GAME OVER and back to the last save, 1 wake up at the save spot with half the gold |
| 186 | 1 | title picture: map + 1 (0 = black) |
| 187 | 1 | title name: 0 show the game's name, 1 hide it |
| 188 | 3 | far ptr: the common events table (3-byte far ptr to each one's script), 0 if there are none |
| 191 | 1 | (unused, 0) |
| 192 | 4 | the ship: map + 1 (0 = none), its event number on that map, x, y |
| 196 | 4 | the airship: the same |

The header is 200 bytes.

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

**Blinking:** the NES shows 8 sprites on a line, and the later ones in OAM
drop out. `build_oam` always draws the leader first (the hero never
blinks). The others (2nd, 3rd, then the map's events: count M) are walked
in jumps of a step with no common factor with M, about 0.6 M
(`dr_st`, worked out again when M changes), starting one further along
each frame. People who stand together are usually next to each other in
the list; the jumps spread them out, so the one that drops out changes
every frame or two (5 side by side: each is off about 1 frame in 5).

**Hidden under boxes:** while the text box is open (`box_open`), sprite
quarters overlapping its rows (20-27) aren't drawn; while the yes/no
window is up (`yn_open`), neither are quarters over it. Opening and
closing them rebuilds OAM. During `run14` menus (`spr_hide`) and battles
(`bt_on`) `build_oam` draws nobody.

## Tile table

`count`, then per map tile 5 bytes: pieces TL, TR, BL, BR, and props
(bits 0-1 palette, bit 5 the ship can sail here, bit 6 the airship can
land here, bit 7 solid). `passable` takes the props, flips them with
`move_flip[move_mode]` and blocks if any `move_block[move_mode]` bit is
left: on foot (mode 0) bit 7 blocks; in the ship (mode 1) a missing bit 5
blocks; flying (mode 2) nothing blocks, and nobody stands in the way.
Max 64 map tiles.

## Ship and airship

`move_mode`: 0 on foot, 1 in the ship, 2 in the airship. Each vehicle is
one extra event on its map, after the map's own events (trigger 2: it never
runs a script). `veh_x`/`veh_y` (2 each, ship then airship) hold where it
waits; `load_map` sets `veh_ev` (its event number here, `$FF` if it isn't
on this map) from header 192-199, and `veh_fix` (after `eval_events`) moves
the event to `veh_x`/`veh_y`. Its page condition (a switch) still decides
if it's there; `veh_slot` keeps its sprite slot + 1 for drawing.

- On foot, stepping onto a shown vehicle (`veh_at`) sets `boarding`; at the
  end of the step `move_mode` is set and the vehicle event hides. The
  leader is drawn with the vehicle's look; followers hide.
- In the ship, a step that the ship can't take but feet can (walkable, nobody
  there) gets off first (`veh_off`): the ship stays where it was.
- Flying, A lands (`veh_land`) if the tile has bit 6 and feet could stand
  there; otherwise the bump sound. Step-on events don't run while flying.
- A warp or "after losing" leaves the vehicle where it is (`veh_leave`):
  vehicles never change maps.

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

**Event:** x, y, page count, then per page 10 bytes:

| byte | meaning |
|---|---|
| 0 | condition switch (0-127), `$FF` = none |
| 1 | value the switch must have (0 off, 1 on) |
| 2 | condition variable (0-15), `$FF` = none |
| 3 | the variable must be at least this |
| 4 | trigger: 0 talk (press A facing it), 1 touch (step on it), 2 vehicle (never starts) |
| 5 | sprite slot (3-7), `$FF` = invisible |
| 6-8 | far ptr: script |
| 9 | condition item (the party has it, anyone carrying it), `$FF` = none |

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
| `$0C` | 2 | start battle: enemy group number, bit 7 set = no running away (`bt_norun`: RUN then says "There's no escape!" and the enemies act). Returns after a win or running away; a loss goes as "After losing" says |
| `$0D` | 2 | give item: to the first member with room, shows "ARIN gets HERB."; if no one has room, shows "No room for HERB." and the script ends |
| `$0E` | 2 | take item: from the first slot holding it; if no one has it, the script ends (silently) |
| `$0F` | 4 | gold: 0 give / 1 take, amount (16-bit). Giving shows "The party gets N gold." (stops at 65535); taking is silent, and ends the script if there isn't enough |
| `$10` | 2+n | shop: count n (1-8), then n items. BUY / SELL / LEAVE; the script goes on when they leave (see "Shops and inns") |
| `$12` | 1 | save game: "Save in which log?" over the 3 logs (window 36); A saves ("Saved in log 2."), B doesn't. The script goes on either way (see "Saves") |
| `$13` | 4 | the end: far ptr to the ending text (lines already centered by the exporter). Fades to black, types it on rows 11, 13, 15 (a new page waits for A/B and clears), then THE END (row 14) until A or Start, then the title screen |
| `$14` | 1 | game over: fades to black, GAME OVER until A or Start, then the last save (as after losing with setting 0), or the title screen |
| `$15` | 2 | play song: song number (`$FF` = quiet), over and over until the next map |
| `$16` | 2 | play fanfare: song number. Plays it once, waits for it to end (`wait_music`), then the song asked for before it (`mus_loop`) starts again |
| `$17` | 2 | play sound effect: effect number (see "Sound effects"). Doesn't wait |
| `$18` | 2 | run common event: its number. Runs that script, then comes back to the next step. Up to 4 deep (`sc_depth`, return points in `sc_stb`/`sc_stl`/`sc_sth`); the exporter refuses deeper chains and common events that run themselves |
| `$11` | 3 | inn: price (16-bit). "A night is N gold. Will you stay?" Yes and enough gold: pay, fade out, everyone to full HP and MP (even if down), fade in, go on. No, B, or too little gold ("You need more gold."): the script ends |

Fading darkens every color one brightness row per step (`$x0-$xC` minus
`$10`, black below that), so the level (`fade_lv`) also applies to the
palettes a "go to map" loads. When a script ends faded, the engine fades
back in.

Event positions are read when a map loads, not when pages are checked, so
people a script moved stay put until the map loads again.

The engine runs steps through `op_table`, one entry per opcode.

**Playtest tools** (the web app pokes RAM; a real game leaves it 0):
`dbg_flags` bit 0 makes `passable` say yes inside the map, bit 1 stops
`encounter`, bit 7 asks for `eval_events` (a switch was flipped). `dbg_map`
(map + 1, then `dbg_x`, `dbg_y`) asks for a warp. Both requests are taken in
`update_player` when the hero stands still and nothing else runs.

The end of a common event (`$00`) goes back to the script that ran it. A
step that gives up (give item with no room, take item nobody has, not
enough gold, saying no to the inn) jumps to `sc_stop`, which ends the whole
script, common events and all.

**Switches and variables:** 128 switches (16 bytes of RAM, `switches`) and
16 variables of one byte each (`vars`, 0-255). The editor calls variables
"counters". All start at 0.

## Battles

**Enemy table:** 32 bytes per enemy: HP (2), attack, defense, agility, XP
given (2), gold given (2), picture width and height in tiles (6 or 10), 3
colors (palette entries 1-3; entry 0 is black), far ptr to the picture (3),
name (9: up to 8 ASCII characters, 0-ended), spell + 1 (0 = none), how
often it casts (1-3 turns in 4), 4 unused.

**Picture:** a piece count n, then n 8x8 pieces (16 bytes each, NES tile
format), then the layout: width x height bytes, row by row, each a piece
number counting from 1 (`$00` for blank). Blank pieces cost nothing and
identical pieces are stored once.

**Spells:** 32 records of 12 bytes: MP cost, kind, power, name (9). Kind:
bit 0 all (else one), bit 1 the caster's own side, bit 2 heals; the editor
only makes damage-the-other-side (0, 1) and heal-your-side (6, 7). Then for
each of 8 classes, 6 pairs [spell + 1 (0 = none), level learned]: class c's
list starts at byte 384 + 12c. A cast does power minus a random part up to
power/4; defense doesn't count. Healing stops at max HP and does nothing to
someone who is down. Enemies never run out of MP; their damage spells hit
the party (one random member or everyone), their healing spells heal the
caster or all its side.

**Group table:** 5 bytes per group: how many enemies (1-4), then up to 4
enemy numbers. Rules (checked by the exporter): small enemies take 1 room,
big ones 2, at most 4 room; at most 3 different enemies; their pieces fit in
128 tiles together.

**Battle zones:** 16 records of 10 bytes: chance of a battle per step out
of 256 (rarely 8, sometimes 16, often 32), how many groups (0-8), then up
to 8 group numbers. Then 4 bytes per map: kind, a, b, c. Kind 0: no random
battles. Kind 1: the whole map is zone a. Kind 2: zones painted by area;
a/b/c is a far ptr to one byte per square of 8x8 map tiles, row by row,
ceil(width/8) squares wide and ceil(height/8) tall, each zone + 1 or 0 for
none. `load_map` copies the map's 4 bytes into `zn_kind`/`zn_a`/`zn_b`/
`zn_c` (and the row width into `zn_bw`). After each step that lands on no
event (`check_touch`), `encounter` finds the square's zone, rolls the
chance, and starts a battle with one of the zone's groups at random. A
zone with no groups never starts one.

**Loading a battle:** the engine finds the group's different enemies
("kinds", up to 3) and copies each kind's pieces over the map art, one kind
after another from BG tile `$80`. A layout piece number p of a kind shows
tile `base + p`, where base is `$7F` for the first kind and grows by each
kind's piece count. The map art is loaded back afterwards. Battle working
memory lives in cartridge RAM at `$7000-$77FF` (`$6000-$6FFF` is the map
row ring; `$7800-$7FFF` is kept for saves).

**Party in RAM:** HP, max HP, MP, max MP (16-bit), strength, agility,
defense, level, XP (16-bit), class per member, and the party's gold
(16-bit). Set from the header at power-on (the exporter works out the
stats for each member's starting level); HP and MP carry from battle to
battle.

**Levels table:** XP needed to be at levels 1-30 (30 x 16-bit; level 1 is
0), then for each class its stats at levels 1-30, 7 bytes a level: max HP,
max MP (16-bit), strength, agility, defense. Class c starts at byte
60 + c x 210. The exporter fills it in: stats step evenly from the class's
level 1 numbers to its level 30 numbers (never going down); XP follows
first + (last - first) x ((level - 2) / 28)^2.2 from the editor's "XP for
level 2" and "XP for level 30", always at least 1 more than the level
before. After a win, each member still standing levels up while their XP
reaches the next level's: the new row's max HP and MP replace the old,
current HP and MP go up by the same amount, and "ARIN reaches level 2!" is
followed by a line for each stat that went up.

**Battle screen** (nametable 0, scroll 0,0, no sprites): three status boxes
on rows 2-7 (name, HP, MP, level), the enemies side by side in rows 8-19,
bottoms on row 19, 2 columns apart, starting on an even column so each lines
up with the 16x16 color grid (BG palettes 1-3 = black + each kind's 3
colors, set per 2-column strip), the message box on rows 20-27 (BG palette
0 = black, grays, white). When a kind appears more than once its enemies get
letters ("TOADCAP A", "TOADCAP B"). Messages longer than a line wrap at a
space. Messages use the map text box's `put_char`
and `wait_button` with the camera set to 0,0.

**Rules:** each member still standing picks FIGHT, SPELL, RUN or ITEM (a
2x2 grid). ITEM lists the healing items they carry, each kind once with how
many (up to 6 kinds), then asks who for; on their turn they use one ("ARIN
uses HERB.", then the healing, or "But nothing happens." for someone down,
who keeps the item). The ITEM code is in bank 14 (`bt_items14`,
`bt_use14`); battle code is all in the fixed bank, so it calls it by just
switching to bank 14. FIGHT then
asks which enemy (skipped when one is left; B goes back). SPELL lists the
spells their class has learned by their level, with MP costs (up to 6, in
2 columns), then asks who for when the spell is for one. Not enough MP
says so and goes back to the list. RUN tries for the
whole party at once (3 in 4 work); if it fails, only the enemies act. Turn
order: agility/2 plus a random part up to agility/2, fastest first. Damage:
base = attack - defense/2; a random amount from base/4 to base/2; a base of
0 or less does 0 or 1. Members use strength as attack; if their target is
already down they hit the first enemy still standing. Each enemy hits a
random member still standing, or, if it has a spell, casts it 1-3 turns in
4. A defeated enemy's picture is erased. Winning
(all enemies down) gives every member still standing the whole group's XP
and the party its gold. Losing ("All have fallen.") does what header byte
185 says (see "After losing"). `bt_on` is 1 during a battle. Code: `engine/battle.asm`.

## Items

**Item table** (always in bank 14): 16 bytes per item: kind (0 key item,
1 heals HP, 2 heals MP, 3 weapon, 4 armor, 5 shield, 6 helmet), power,
price (16-bit), can't-wear mask (bit = class; set means that class can't
wear it), 2 unused, name (9: up to 8 ASCII characters, 0-ended).

**In RAM:** `inv`, 24 bytes: 8 per member, item + 1 (0 = empty), always
packed to the front (dropping one moves the later ones up). Bit 7 means
worn. `gold` is 16-bit. Both start from the header; the exporter marks
starting gear worn (the first piece of each kind the member's class can
wear).

**Gear:** a member wears at most one piece of each kind. `eq_calc` sums
`pm_atk` (strength + weapon) and `pm_dfn` (defense + armor, shield,
helmet), each capped at 255. It runs when a battle starts, on the status
screen and on the equip screen; battle damage reads these, not the raw
stats.

**Using items** (pause menu, ITEM): a healing item heals power minus a
random part up to power/4, up to the max, and is used up. It does nothing
to someone who is down (and isn't used up then). Key items can't be used
or dropped. Messages are built in `bt_buf` and shown in the text box.

**Equipping** (pause menu, EQUIP): pick a member; the list shows only
their gear, worn pieces marked E. A on a worn piece takes it off. A on
another puts it on and takes off what they wore of the same kind, unless
their class can't wear it ("BRUNO can't use STAFF."). Attack and defense
show in the text box, printed at once (`t_nowait` 2: no typing).

**SPELL** (pause menu): a caster who's up, then the healing spells they
know (kind bits 1 and 2 set) in the items window with MP costs, "ARIN has 7
MP." under it. Not enough MP: "Not enough MP." A spell for one asks "Cast
it on whom?"; for everyone it heals each member who's up ("Everyone
recovers HP."). The spell table can be in any bank, so bank 14 code calls
`known14` and `sp_load14`, which switch back to bank 14 afterwards.

A menu wipes old cursors in its window when it starts (`menu_go`).

**Pause menu** windows (screen tiles): menu 2-7 x 2-11 (ITEM, SPELL,
EQUIP, STATUS; the cursor stays on the last choice while the menu is open);
whose 2-7 x 12-23; a member's items 8-17 x 12-25; USE / GIVE / DROP 8-13
x 2-11; status 2-15 x 2-29. None of the windows that are open together
overlap, so closing one puts the map back without hurting the others.
Sprites are hidden while the menu is open (they'd draw over the windows).
Prompts under a menu ("Give it to whom?") print at once (`t_nowait` 2), so
the menu answers right away.

## Shops and inns

Both run in bank 14 through `run14` (A/X = the routine): it hides the
sprites, switches to bank 14, runs it, rebuilds the sprites and switches
back to the map's bank. The inn enters at `run14_go` instead, which keeps
the sprites up (its only window is yes/no).

**Shop** (`op_shop` copies the items to `sh_items`, `sh_n`): the gold
window (8-11 x 2-11) and BUY / SELL / LEAVE (the pause menu window, 2-7 x
2-11). B or LEAVE ends it.
- BUY: the list (2-11 x 12-29), "CLUB        30" per row. Too little gold:
  "You need more gold." Then "Who will carry it?" (3 names, 12-17 x 2-11).
  Full: "BRUNO can't carry any more." Otherwise pay, "BRUNO gets CLUB.",
  and for gear their class can wear, "Wear it now?" (yes puts it on with
  `eq_wear`, like EQUIP). Back to the list, cursor kept.
- SELL: whose item (12-17 x 2-11), then their items in the buy list's
  place. Key items and items worth 0: "I can't buy that." Otherwise "I'll
  pay N gold for / your CLUB." (half the price, rounded down), yes/no.

**Inn:** see `$11` above. It closes the text box before fading.

## Saves and the title screen

The cartridge has 8KB of battery RAM. `$6000-$6FFF` is the map row ring and
`$7000-$77FF` working memory (cleared at power-on); `$7800-$7FFF` keeps the
saves. There are 3 logs of 128 bytes at `$7800`, `$7880`, `$7900`:

| offset | size | meaning |
|---|---|---|
| 0 | 3 | `"EZ"`, 2 (save format; logs of other formats are empty) |
| 3 | 1 | checksum: `$A5` plus bytes 4-115, added up with carry (see `sv_sum`) |
| 4 | 1 | map |
| 5 | 3 | x, y, facing |
| 8 | 47 | the party: HP, max HP, MP, max MP (16-bit, as 3 lo then 3 hi bytes each), strength, agility, defense, level, XP lo, XP hi, class (3 each), then gold (2) |
| 55 | 24 | the items (`inv`) |
| 79 | 16 | the switches |
| 95 | 16 | the counters |
| 111 | 1 | `move_mode` (on foot, ship, airship) |
| 112 | 4 | `veh_x` (2), `veh_y` (2): where the vehicles wait |

The copy order is the table `sv_lo`/`sv_hi`/`sv_len` in `saves.asm`; the
party block is the engine's RAM from `pm_hpl` to `gold`, in that order. A
log counts only if the marker, the checksum and the map (less than the map
count) all check out. Saving clears the marker first and writes it last.

**After losing** (`lose_save` / `lose_gold` in `saves.asm`): whatever was
running (the battle, a script) is dropped: the stack starts over, the map's
tiles are loaded back and it ends in `main_loop`.
- 0: GAME OVER (A or Start), then the log being played (`sv_cur`) is
  loaded as if picked on the title screen. No log: the title screen.
- 1: no GAME OVER. Everyone's HP and MP go to full (even someone who's
  down), the gold is halved (rounded down), and the party appears where the
  log being played was saved (map, x, y, facing from the log), or at the
  start if there isn't one. Then "The party wakes up." and, if they had
  gold, "Half the gold is gone." Levels, items, switches and counters stay.

The title screen, GAME OVER and the ending all start from `blank_screen`:
nametable 0 cleared, scroll 0, no sprites, the window colors, faded out.

**Title screen** (`title14`, bank 14, run at power-on and after game over with no log):
the game's name centered on row 10, then a menu at rows 16-19, columns
10-21 (window 40): CONTINUE (only if a log counts) and NEW GAME. CONTINUE
lists the 3 logs in window 44 (rows 20-25, columns 2-29; text at column 4:
"LOG 1  ARIN      LV 3" or "LOG 2  EMPTY"); A on a used log loads it, B
goes back.

With a title picture (header 186), RESET loads that map at 0,0 first
(`load_map`, no people drawn: `spr_hide`), so its top-left screen shows.
The name then sits in a window at rows 8-11, `(len+7)&~3` columns wide,
centered, text on row 9 (header 187 = 1 leaves it out). `tl_open` and
`tl_close` open and close the menu and log windows with `win_open` /
`win_close` (which put the map back) when there's a picture, or just draw
and blank them (`tl_box`) on black. A loaded log puts the party
where it was saved (if that spot is off its map, at the start instead).
The log being played (`sv_cur`, log + 1) is where the save step's cursor
starts; otherwise it starts on the first empty log.

The playtest keeps `$7800-$797F` in the browser (`localStorage`
"ez-rpg-saves-v1"); exported ROMs set the iNES battery flag, so emulators
keep a `.sav` file.

## Music

Songs come from nes-tracker save files and play through nes-tracker's own
6502 driver, extended (`engine/music.asm`). The note data and envelopes
are made by nes-tracker's `compileSong()` and note period functions
(`src/core/apu.js`, copied unchanged), so the sound chip gets exactly the
writes nes-tracker's NES export makes. `tests/music.test.mjs` checks this
frame by frame against nes-tracker's driver.

The music bank (13) starts at `$8000`:

| offset | size | what |
|---|---|---|
| `$00` | 8 | slot songs ($FF = none): 0 title screen, 1 battle, 2 victory, 3 level up, 4 inn, 5 game over, 6 the end, 7 unused |
| `$08` | 16 | song addresses, low bytes |
| `$18` | 16 | song addresses, high bytes |
| `$28` | 64 | each map's song ($FF = none) |
| `$68` | 16 | sound effect addresses, low bytes |
| `$78` | 16 | sound effect addresses, high bytes (0 = no such effect) |

Then the sound effects, then the songs. A song:

| offset | size | what |
|---|---|---|
| 0 | 1 | frames per step |
| 1 | 2 | pulse 1, pulse 2: duty bits `<< 6` \| `$30` |
| 3 | 1 | (unused, 0) |
| 4 | 1 | rows (1-255): one per entry in the song's order |
| 5 | 48 | envelopes, 16 bytes each: pulse 1, pulse 2, noise (volume per frame from note start, already scaled by the channel volume) |
| 53 | 8 per row | pointers to the row's 16-step blocks: pulse 1, pulse 2, triangle, noise |

Blocks are nes-tracker's step tables cut into patterns: pulse and
triangle 3 bytes a step (period lo, period hi or `$FF` = nothing new,
length in steps), noise 2 bytes (period index or `$FF`, length). Blocks
that are the same are stored once, across all songs.

At power-on `music_tables` copies the slot songs and map songs into
cartridge RAM (`mus_slots`, `mus_maps`), so code in any bank can read them.

**Playing.** `music_song` (A = song, `$FF` = silence) asks for a song to
play over and over; the NMI starts it next frame, unless it's the one
already asked for (so a map with the same song keeps it going).
`music_fanfare` (A = song, X = the song after it) asks for one to play
once; at its end the driver starts the "back" song from the top.
`wait_music` waits while a fanfare plays.

Where songs start: `load_map` (the map's), power-on (title screen),
`battle` (the battle song; none set: the map's keeps playing), `bt_win`
(victory fanfare, then quiet), each level up (its fanfare, after waiting
for the one before), `bt_end` (the map's again), the inn (its fanfare
while the screen is dark, then back), `game_over` and `op_theend` (their
songs; none set: quiet). The NMI calls `music_nmi` every
frame: it maps bank 13 in, plays one frame (more if it owes some) and maps
`cur_bank` back. `bankswitch` raises `bs_busy` while it writes the mapper;
an NMI that lands then skips the music and plays two frames next time.
`ppu_off` leaves the NMI on (`ppu_dark`): it then skips the PPU work and
only plays music, so songs keep going while the screen is dark.

## Sound effects

A built-in set, made in `src/core/sfx.js` and packed into the music bank
by the exporter (the engine has no sound data of its own). An effect:

| size | what |
|---|---|
| 1 | channel: 0 pulse 2, 1 noise |
| 3 or 2 per frame | pulse: `$4004` value (duty `<< 6` \| `$30` \| volume), period lo, period hi. Noise: `$400C` value (`$30` \| volume), period index |
| 1 | 0: the end (a frame never starts with 0, since `$30` is always set) |

Numbers (`SFX_*` in `music.asm`, same order as `SFX` in sfx.js; only ever
add to the end): 0 menu move, 1 menu pick, 2 bump, 3 door, 4 stairs,
5 chest, 6 hit, 7 hurt, 8 miss, 9 spell, 10 heal, 11 enemy defeated,
12 run away, 13 coins.

`sfx_play` (A = effect; keeps X and Y; any bank) queues it in `sfx_q` (two
places). Each NMI, `sfx_nmi` (before the song's frame) starts queued
effects and writes one frame of each playing one: an effect has its
channel (`sfx_on`), and a new one on the same channel replaces it. The
pulse period hi (`$4007`) is only written when it changes, so slides don't
click. While an effect has a channel the song still runs but doesn't write
that channel's registers; it keeps the period it would have written
(`mus_p2_lo`/`mus_p2_hi`, `mus_no_per`). When the effect ends, those go
back, and the song's next frame sets the volume: the song carries on as if
nothing happened (`tests/music.test.mjs` checks this frame by frame).

The engine plays these itself: menu move and menu pick in `menu_go` and
the battle menus (`grid_menu`), menu pick when Start opens the menu, bump
when walking is blocked (again once the last bump has ended, so holding
against a wall repeats it), hit, hurt, miss and enemy defeated in battle
messages, spell in `bb_casts`, heal in `bb_recovers` and items that heal,
run away, and coins when buying or selling. Door, stairs and chest only
play from a **play sound effect** step (new chests start with one).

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
| 4 | 2-7 | 2-11 | pause menu (Start) |
| 8 | 2-15 | 2-29 | status (the whole party) |
| 12 | 2-7 | 12-23 | whose items (3 names) |
| 16 | 8-17 | 12-25 | a member's items |
| 20 | 8-13 | 2-11 | use / give / drop |
| 24 | 8-11 | 2-11 | shop: the party's gold |
| 28 | 2-11 | 12-29 | shop: for sale; also a member's items when selling |
| 32 | 12-17 | 2-11 | shop: whose (3 names) |
| 36 | 2-7 | 2-27 | save game: the 3 logs |

(The window number is its offset in `win_tbl`.) In menus, B and Start both
back out when backing out is allowed.
