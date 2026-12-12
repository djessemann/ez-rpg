; =====================================================================
; ez-rpg engine v1 — ca65
;
; One prebuilt engine for every game. All game content is DATA that the
; web app packs into PRG banks 0-14. This file only ever reads that data.
; The data format is documented in docs/DATA_FORMAT.md — keep them in sync.
;
; Mapper: MMC1 (SNROM). 16KB switchable bank at $8000, engine fixed at $C000.
;
; Scrolling: maps are up to 128x128 metatiles (16x16 px). Nametables use
; horizontal mirroring, so the two screens are stacked: 256 x 480 px.
; - Vertically there's room for 60 tile rows and only 31 are ever visible,
;   so new rows are written off-screen. Clean.
; - Horizontally the 32 tile columns wrap. The one column shared by the left
;   and right edge is hidden by masking the left 8 px (only on maps wider
;   than one screen).
; Map rows are stored compressed in ROM. Rows in view are unpacked into a
; ring of 32 rows x 128 cells in cartridge RAM ($6000), so any visible cell
; can be read directly.
; =====================================================================

PPUCTRL   = $2000
PPUMASK   = $2001
PPUSTATUS = $2002
OAMADDR   = $2003
PPUSCROLL = $2005
PPUADDR   = $2006
PPUDATA   = $2007
OAMDMA    = $4014
JOY1      = $4016

CTRL_VAL  = %10001000   ; NMI on, BG tiles $0000, sprite tiles $1000
MASK_ON   = %00011110   ; show BG + sprites, incl. left column (one-screen-wide maps)
MASK_CLIP = %00011000   ; hide the left 8 px (scrolling maps: hides the seam)

RING      = $6000       ; cartridge RAM: 32 unpacked map rows x 128 cells

HDR       = $8000       ; game header, at the start of data bank 0
H_MAPCOUNT = HDR+5
H_STARTMAP = HDR+6
H_STARTX   = HDR+7
H_STARTY   = HDR+8
H_STARTDIR = HDR+9
H_BGCHR    = HDR+10     ; far ptr: bank, lo, hi
H_SPRCHR   = HDR+13     ; far ptr: the leader's tiles (512 bytes)
H_METATILE = HDR+16
H_MAPTABLE = HDR+19
H_SPRPAL   = HDR+22     ; 16 bytes
H_CHARPAL  = HDR+38     ; 8 bytes: party palettes (leader, 2nd, 3rd), rest 0
H_NAME     = HDR+46     ; party names, 3 x 9 bytes (up to 8 characters, 0-ended)
H_PARTY1   = HDR+73     ; far ptr: 2nd party member's tiles (512 bytes)
H_PARTY2   = HDR+76     ; far ptr: 3rd party member's tiles
H_STATS    = HDR+79     ; party starting stats, 3 x 8 bytes
H_ENEMIES  = HDR+103    ; far ptr: enemy table (32 bytes each)
H_ENCOUNT  = HDR+106    ; number of enemies
H_GROUPS   = HDR+107    ; far ptr: enemy groups (5 bytes each)
H_NGROUPS  = HDR+110    ; number of groups
H_LEVELS   = HDR+111    ; far ptr: XP per level, then each class's stats per level
H_XP       = HDR+114    ; starting XP, 3 x 16-bit
H_CLASS    = HDR+120    ; each member's class
H_SPELLS   = HDR+123    ; far ptr: spell table (12 bytes each), then classes' spell lists
H_ZONES    = HDR+127    ; far ptr: battle zones, then each map's zone setting
H_ITEMS    = HDR+130    ; far ptr: item table (16 bytes each)
H_NITEMS   = HDR+133    ; number of items
H_GOLD     = HDR+134    ; starting gold (16-bit)
H_INV      = HDR+136    ; starting items, 3 x 8 (item + 1, 0 = none)
H_TITLE    = HDR+160    ; the game's name, up to 24 characters, 0-ended
H_LOSE     = HDR+185    ; after losing: 0 back to the last save, 1 wake up at
                        ; the save spot with half the gold
H_TPIC     = HDR+186    ; title picture: map + 1 (its top-left screen), 0 none
H_TNAME    = HDR+187    ; 1: don't show the game's name on the title screen
H_COMMON   = HDR+188    ; far ptr to the common events table (3 bytes each)
H_VEH      = HDR+192    ; vehicles: ship, airship, 4 bytes each: map + 1
                        ; (0 = none), its event number on that map, start x, y

; map record (see docs/DATA_FORMAT.md)
M_W       = 0
M_H       = 1
M_PAL     = 2           ; 16 bytes
M_FLAGS   = 18
M_EVCOUNT = 19
M_LOOKS   = 20          ; look count, then 5 x (far ptr to 512 bytes of tiles, palette)
M_ROWS    = 41          ; h far pointers to compressed rows, then events

; Character slots in sprite pattern table $1000: 8 slots of 32 tiles.
; 0 = hero (1-2 kept for the party), 3-7 = the current map's looks.
LOOK_SLOT0 = 3
MAX_LOOKS  = 5

MAX_EV    = 32
BOX_TOP   = 20          ; text box: screen tile rows 20-27
BOX_BOT   = 27

; script opcodes (see docs/DATA_FORMAT.md)
OP_END    = 0
OP_TEXT   = 1
OP_WARP   = 2
OP_SWON   = 3
OP_SWOFF  = 4
OP_VSET   = 5
OP_VADD   = 6
OP_VSUB   = 7
OP_ASK    = 8
OP_WAIT   = 9
OP_FADE   = 10
OP_MOVE   = 11
OP_BATTLE = 12
OP_GIVE   = 13
OP_TAKE   = 14
OP_GOLD   = 15
OP_SHOP   = 16
OP_INN    = 17
OP_SAVE   = 18
OP_THEEND = 19
OP_GAMEOVER = 20
OP_SONG   = 21
OP_FANFARE = 22
OP_COMMON = 24
OP_COUNT  = 25
SC_DEEP   = 4           ; common events can run common events this deep
PAGE_SIZE = 10          ; switch, value, variable, at least, trigger, slot, script ptr, item

; text control codes
TC_END    = $00
TC_LINE   = $0A
TC_PAGE   = $0C
T_ARROW   = $7F
T_CURSOR  = $09         ; menu cursor (pointing right)
T_SPACE   = $20

.segment "HEADER"
  .byte "NES", $1A
  .byte 16              ; 16 x 16KB PRG = 256KB
  .byte 0               ; CHR-RAM
  .byte $12             ; mapper 1 (MMC1), battery-backed RAM
  .byte $00
  .byte 0,0,0,0,0,0,0,0

.segment "ZEROPAGE"
tmp0:      .res 1
tmp1:      .res 1
tmp2:      .res 1
tmp3:      .res 1
tmp4:      .res 1
tmp5:      .res 1
ptr:       .res 2
src:       .res 2
rp:        .res 2       ; pointer into the row ring
nmi_ready: .res 1
ppu_dark:  .res 1       ; 1 while the screen is off (see ppu_off)
mask_val:  .res 1
map_mask:  .res 1
frame:     .res 1
pad:       .res 1
pad_prev:  .res 1
pad_new:   .res 1
cur_bank:  .res 1
vb_idx:    .res 1
px:        .res 1       ; hero, in metatiles
py:        .res 1
pdir:      .res 1
moving:    .res 1
step:      .res 1
anim:      .res 1
sc_bank:   .res 1
sc_ptr:    .res 2
tx_bank:   .res 1
tx_ptr:    .res 2
box_open:  .res 1
t_row:     .res 1
t_col:     .res 1
ev_count:  .res 1
map_id:    .res 1
map_bank:  .res 1
map_ptr:   .res 2
map_w:     .res 1       ; metatiles
map_h:     .res 1
max_cx:    .res 2       ; largest camera position, px
max_cy:    .res 2
hx:        .res 2       ; hero position in the world, px
hy:        .res 2
cam_x:     .res 2       ; camera (top-left of the screen), px
cam_y:     .res 2
cam_tx:    .res 1       ; camera in tiles (8 px)
cam_ty:    .res 1
col_lo:    .res 1       ; world tile columns in the nametable
col_hi:    .res 1
row_lo:    .res 1       ; world tile rows in the nametable
row_hi:    .res 1
sc_x:      .res 1       ; scroll for the next frame
sc_y:      .res 1
sc_ctrl:   .res 1
nsc_x:     .res 1       ; scroll the NMI applies
nsc_y:     .res 1
nsc_ctrl:  .res 1
sx:        .res 2       ; sprite screen position (signed)
sy:        .res 2
spr_tile:  .res 1
spr_attr:  .res 1
t_ntr:     .res 1       ; nt_addr results
t_base:    .res 1
gc_y:      .res 1
d_my:      .res 1
d_bank:    .res 1
d_n:       .res 1
d_t:       .res 1
br_r:      .res 1
br_my:     .res 1
br_rh:     .res 1
br_c:      .res 1
qc_c:      .res 1
qc_mx:     .res 1
qc_my:     .res 1
qc_ch:     .res 1
qc_r:      .res 1
qc_n:      .res 1
q_mx:      .res 1
q_my:      .res 1
q_pal:     .res 1
q_idx:     .res 1
q_tmp:     .res 1
q_end:     .res 1
bx_r:      .res 1
bx_style:  .res 1
bx_my:     .res 1
bx_mode:   .res 1
bx_n:      .res 1
bot_r:     .res 1
rr:        .res 1
dm_x:      .res 1
dm_q:      .res 1
sw_mask:   .res 1
sw_x:      .res 1
w_map:     .res 1
w_x:       .res 1
w_y:       .res 1
lk_n:      .res 1
lk_i:      .res 1
lk_bank:   .res 1
move_mode: .res 1       ; how the hero moves: 0 on foot, 1 ship, 2 airship
t_nowait:  .res 1       ; 1: show_text doesn't wait for a button at the end;
                        ; 2: same, and prints 8 letters a frame (no typing)
wn_r0:     .res 1       ; window: screen tile rows and columns, inclusive
wn_r1:     .res 1
wn_c0:     .res 1
wn_c1:     .res 1
wn_r:      .res 1
wn_mode:   .res 1
wa_my:     .res 1
wa_my1:    .res 1
wa_mx1:    .res 1
qs_c:      .res 1
qs_n:      .res 1
qs_k:      .res 1
pt_r:      .res 1
pt_c:      .res 1
wp_i:      .res 1
mn_n:      .res 1       ; menu: number of choices, current choice, B cancels?
mn_sel:    .res 1
mn_cancel: .res 1
ask_sw:    .res 1
cur_ev:    .res 1       ; the event whose script is running
fade_lv:   .res 1       ; 0 = normal colors ... 4 = black
wt_n:      .res 1
mv_ev:     .res 1       ; person being moved by a script, $FF = none
mv_ox:     .res 1       ; their offset while walking, px (signed)
mv_oy:     .res 1
mv_n:      .res 1
mv_dir:    .res 1
mv_k:      .res 1

.segment "OAM"
oam:       .res 256

.segment "BSS"
vram_buf:  .res 160
rowbuf:    .res 32      ; one tile row, in nametable column order
mt_tl:     .res 64      ; keep these four together: mt_tl + quarter*64
mt_tr:     .res 64
mt_bl:     .res 64
mt_br:     .res 64
mt_prop:   .res 64      ; bits 0-1 palette, bit 7 solid (bits 5-6 reserved: ship, airship)
attr_shadow: .res 128   ; both attribute tables, as written to the PPU
ev_x:      .res MAX_EV
ev_y:      .res MAX_EV
ev_trig:   .res MAX_EV  ; 0 talk, 1 touch, $FF inactive
ev_spr:    .res MAX_EV  ; character id, $FF none
ev_dir:    .res MAX_EV
ev_sb:     .res MAX_EV  ; script far ptr
ev_slo:    .res MAX_EV
ev_shi:    .res MAX_EV
ev_rlo:    .res MAX_EV  ; event record ptr (in map_bank)
ev_rhi:    .res MAX_EV
switches:  .res 16      ; 128 on/off switches
vars:      .res 16      ; 16 variables, 0-255
char_pal:  .res 8
pal_ram:   .res 32      ; the map's colors before fading
fl_x:      .res 2       ; the 2nd and 3rd party members, walking behind
fl_y:      .res 2
fl_dir:    .res 2
fl_mdir:   .res 2       ; direction of their current step, $FF = standing
dr_n:      .res 1       ; build_oam: people to draw, current, first, drawn
dr_i:      .res 1
dr_rot:    .res 1
dr_cnt:    .res 1
dr_k:      .res 1
dr_sn:     .res 1       ; build_oam: dr_n the step was worked out for
dr_m:      .res 1       ; people who take turns (all but the leader)
dr_left:   .res 1
dr_st:     .res 1       ; how far the turn jumps each frame
spr_hide:  .res 1       ; 1: menus are up (run14), build_oam shows nobody
yn_open:   .res 1       ; 1: the yes/no window is up, people under it are hidden
veh_x:     .res 2       ; where the ship (0) and airship (1) are, on their map
veh_y:     .res 2       ;   (saved: veh_x and veh_y must stay together)
veh_ev:    .res 2       ; their event number on this map, $FF = not on it
veh_slot:  .res 2       ; their look's sprite slot here, $FF = not there yet
boarding:  .res 1       ; walking onto a vehicle: its move_mode, else 0
dbg_flags: .res 1       ; playtest tools only (0 in a real game): bit 0 walk
                        ; through anything, bit 1 no random battles, bit 7
                        ; check the pages again (a switch was flipped)
dbg_map:   .res 1       ; playtest "go to": map + 1 (0 = nothing asked), x, y
dbg_x:     .res 1
dbg_y:     .res 1
sc_depth:  .res 1       ; how many common events deep the script is
sc_stb:    .res SC_DEEP ; where to go back to after each: bank, lo, hi
sc_stl:    .res SC_DEEP
sc_sth:    .res SC_DEEP

.segment "CODE"

; ---------------------------------------------------------------------
; reset
; ---------------------------------------------------------------------
RESET:
  sei
  cld
  ldx #$40
  stx $4017
  ldx #$FF
  txs
  inx
  stx PPUCTRL
  stx PPUMASK
  stx $4010
  stx $4015
  bit PPUSTATUS
@v1:
  bit PPUSTATUS
  bpl @v1

  lda #0
  tax
@clr:
  sta $00,x
  sta $0100,x
  sta $0300,x
  sta $0400,x
  sta $0500,x
  sta $0600,x
  sta $0700,x
  inx
  bne @clr
  lda #$FF
@oam:
  sta oam,x
  inx
  bne @oam

  jsr mmc1_init
  jsr music_init
  lda #$70              ; cartridge work RAM ($7000-$77FF) starts clear
  sta ptr+1             ; (the saves above it are kept)
  lda #0
  sta ptr
  tay
@wr:
  sta (ptr),y
  iny
  bne @wr
  inc ptr+1
  ldx ptr+1
  cpx #$78
  bne @wr
  jsr music_tables      ; (switches banks)

@v2:
  bit PPUSTATUS
  bpl @v2

  lda #0
  jsr bankswitch
  ldx #0
@cp:
  lda H_CHARPAL,x
  sta char_pal,x
  inx
  cpx #8
  bne @cp

  jsr load_chr
  jsr load_metatiles
  jsr party_init
  jsr items_init
  jsr veh_init
  lda #$FF
  sta mv_ev

  ; the title screen: a black screen, or the picture (a map's top-left
  ; screen, nobody on it); the game's name -> bt_buf; then title14 puts
  ; the name and CONTINUE / NEW GAME on it
  jsr blank_screen
  lda #0
  jsr bankswitch
  lda H_MAPCOUNT
  sta sv_maps
  lda H_TNAME
  sta tl_hide
  lda H_TPIC
  sta tl_pic
  beq :+
  sec
  sbc #1
  ldx #0
  stx px
  stx py
  stx pdir
  jsr load_map
  lda #MASK_ON          ; (a wide map would hide the left column)
  sta map_mask
:
  lda #0
  jsr bankswitch
  ldx #24
:
  lda H_TITLE,x
  sta bt_buf,x
  dex
  bpl :-
  ldx #SL_TITLE
  jsr music_slot
  lda #CODE_BANK
  jsr bankswitch
  jsr title14           ; A = 1 if a log was loaded
  beq @new
  jsr go_saved          ; continue where the log was saved
  jmp @go
@new:
  jsr go_start
@go:
  jsr show_map

main_loop:
  jsr wait_frame
  jsr read_pad
  jsr update_player
  jsr update_camera
  jsr update_scroll
  jsr build_oam
  jmp main_loop

; PPU off: load the map map_id with the party at px, py. If that spot is
; off the map (a log from before the game changed), the start instead.
go_saved:
  lda map_id
  jsr load_map
  lda px
  cmp map_w
  bcs go_start
  lda py
  cmp map_h
  bcs go_start
  rts
; PPU off: the party at the game's start
go_start:
  lda #0
  jsr bankswitch
  lda H_STARTX
  sta px
  lda H_STARTY
  sta py
  lda H_STARTDIR
  sta pdir
  lda H_STARTMAP
  jmp load_map
; after go_saved / go_start: people, PPU on, fade in
show_map:
  jsr build_oam
  jsr ppu_on
  lda #1
  jmp fade_to

; ---------------------------------------------------------------------
; NMI: OAM DMA, VRAM buffer flush, scroll. No game logic here.
; The scroll set by the main loop is only picked up together with the
; VRAM writes that go with it, so a late frame never shows a half seam.
; ---------------------------------------------------------------------
NMI:
  pha
  txa
  pha
  tya
  pha

  lda ppu_dark          ; screen off: the main code may be writing to the
  beq :+                ; PPU, so leave it alone; just the music (and let
  lda #0                ; wait_frame go on)
  sta nmi_ready
  beq @music
:

  lda #0
  sta OAMADDR
  lda #>oam
  sta OAMDMA

  lda nmi_ready
  beq @skip
  jsr flush_vram
  lda mask_val
  sta PPUMASK
  lda sc_x
  sta nsc_x
  lda sc_y
  sta nsc_y
  lda sc_ctrl
  sta nsc_ctrl
  lda #0
  sta nmi_ready
@skip:
  bit PPUSTATUS
  lda nsc_ctrl
  sta PPUCTRL
  lda nsc_x
  sta PPUSCROLL
  lda nsc_y
  sta PPUSCROLL
@music:
  jsr music_nmi
  inc frame

  pla
  tay
  pla
  tax
  pla
IRQ:
  rti

wait_frame:
  lda #1
  sta nmi_ready
@w:
  lda nmi_ready
  bne @w
  rts

; rendering off, safe to write VRAM directly afterwards. The NMI stays on
; for the music but doesn't touch the PPU (ppu_dark).
ppu_off:
  lda #0
  sta mask_val
  jsr wait_frame
  lda #1
  sta ppu_dark
  lda #CTRL_VAL         ; +1 per byte
  sta PPUCTRL
  rts

ppu_on:
  lda sc_x
  sta nsc_x
  lda sc_y
  sta nsc_y
  lda sc_ctrl
  sta nsc_ctrl
  sta PPUCTRL
  lda map_mask
  sta mask_val
  lda #0
  sta ppu_dark
  jmp wait_frame

; ---------------------------------------------------------------------
; MMC1
; ---------------------------------------------------------------------
mmc1_init:
  lda #$80
  sta $8000             ; reset shift register, PRG mode 3
  lda #$0F              ; horizontal mirroring, fix last bank, 8KB CHR
  jsr mmc1_ctrl
  lda #0                ; CHR bank regs = 0 (also keeps PRG-RAM enabled on SNROM)
  jsr mmc1_chr0
  lda #0
  jsr mmc1_chr1
  lda #0
  jmp bankswitch

mmc1_ctrl:
  sta $8000
  lsr
  sta $8000
  lsr
  sta $8000
  lsr
  sta $8000
  lsr
  sta $8000
  rts

mmc1_chr0:
  sta $A000
  lsr
  sta $A000
  lsr
  sta $A000
  lsr
  sta $A000
  lsr
  sta $A000
  rts

mmc1_chr1:
  sta $C000
  lsr
  sta $C000
  lsr
  sta $C000
  lsr
  sta $C000
  lsr
  sta $C000
  rts

; A = bank to map at $8000. bs_busy tells the NMI (which maps the music
; bank in and back out) not to touch the mapper halfway through.
bankswitch:
  inc bs_busy
  sta cur_bank
  jsr mmc1_prg
  dec bs_busy
  rts

; A = bank, written straight to the mapper (cur_bank isn't changed)
mmc1_prg:
  sta $E000
  lsr
  sta $E000
  lsr
  sta $E000
  lsr
  sta $E000
  lsr
  sta $E000
  rts

; ---------------------------------------------------------------------
; VRAM buffer: [len, hi, lo, data...] ... 0. len bit 7 = write down a
; column (+32) instead of across a row (+1).
; ---------------------------------------------------------------------
flush_vram:
  bit PPUSTATUS
  ldx #0
@next:
  lda vram_buf,x
  beq @done
  bmi @down
  tay
  lda #(CTRL_VAL & $7F)  ; +1 per byte (NMI bit off while flushing)
  bne @addr
@down:
  and #$7F
  tay
  lda #((CTRL_VAL & $7F) | 4)  ; +32 per byte: a column
@addr:
  sta PPUCTRL
  inx
  lda vram_buf,x
  sta PPUADDR
  inx
  lda vram_buf,x
  sta PPUADDR
  inx
@copy:
  lda vram_buf,x
  sta PPUDATA
  inx
  dey
  bne @copy
  beq @next
@done:
  lda #0
  sta vram_buf
  sta vb_idx
  rts

; A = length (bit 7: column), X = addr hi, Y = addr lo. Clobbers Y, tmp3.
vb_header:
  sty tmp3
  ldy vb_idx
  sta vram_buf,y
  iny
  txa
  sta vram_buf,y
  iny
  lda tmp3
  sta vram_buf,y
  iny
  sty vb_idx
  rts

; A = data byte. Clobbers Y. Keeps the buffer terminated.
vb_byte:
  ldy vb_idx
  sta vram_buf,y
  iny
  sty vb_idx
  lda #0
  sta vram_buf,y
  rts

; ---------------------------------------------------------------------
; controller
; ---------------------------------------------------------------------
read_pad:
  lda pad
  sta pad_prev
  lda #1
  sta JOY1
  sta pad
  lsr a
  sta JOY1
@l:
  lda JOY1
  lsr a
  rol pad
  bcc @l
  lda pad_prev
  eor #$FF
  and pad
  sta pad_new
  rts

; ---------------------------------------------------------------------
; data loading
; ---------------------------------------------------------------------
load_chr:
  lda #0
  jsr bankswitch
  bit PPUSTATUS
  lda #$00
  sta PPUADDR
  sta PPUADDR
  lda H_BGCHR+1
  sta ptr
  lda H_BGCHR+2
  sta ptr+1
  lda H_BGCHR
  jsr copy_chr4k

  lda #0
  jsr bankswitch
  lda H_SPRCHR+1
  sta ptr
  lda H_SPRCHR+2
  sta ptr+1
  lda H_SPRCHR          ; PPU address continues at $1000: leader in slot 0
  ldx #2
  jsr copy_pages
  lda #0                ; then the 2nd and 3rd members in slots 1 and 2
  jsr bankswitch
  lda H_PARTY1+1
  sta ptr
  lda H_PARTY1+2
  sta ptr+1
  lda H_PARTY1
  ldx #2
  jsr copy_pages
  lda #0
  jsr bankswitch
  lda H_PARTY2+1
  sta ptr
  lda H_PARTY2+2
  sta ptr+1
  lda H_PARTY2
  ldx #2
  jmp copy_pages

; A = bank, ptr = source. Copies 4KB to PPUDATA.
copy_chr4k:
  ldx #16
; A = bank, ptr = source, X = number of 256-byte pages to copy to PPUDATA.
copy_pages:
  jsr bankswitch
  ldy #0
@l:
  lda (ptr),y
  sta PPUDATA
  iny
  bne @l
  inc ptr+1
  dex
  bne @l
  rts

load_metatiles:
  lda #0
  jsr bankswitch
  lda H_METATILE+1
  sta ptr
  lda H_METATILE+2
  sta ptr+1
  lda H_METATILE
  jsr bankswitch
  ldy #0
  lda (ptr),y
  sta tmp1
  inc ptr
  bne :+
  inc ptr+1
:
  ldx #0
@l:
  cpx tmp1
  beq @done
  ldy #0
  lda (ptr),y
  sta mt_tl,x
  iny
  lda (ptr),y
  sta mt_tr,x
  iny
  lda (ptr),y
  sta mt_bl,x
  iny
  lda (ptr),y
  sta mt_br,x
  iny
  lda (ptr),y
  sta mt_prop,x
  lda ptr
  clc
  adc #5
  sta ptr
  bcc :+
  inc ptr+1
:
  inx
  bne @l
@done:
  rts
; A = map id. PPU must be off (ppu_off) or not yet on.
; Reads the map record, sets up events, then draws the screen around the hero
; (px, py must already be set).
load_map:
  sta map_id
  lda #0
  jsr bankswitch
  ldx #1                ; the vehicles on this map: their event numbers
@vh:
  txa
  asl a
  asl a
  tay
  lda H_VEH,y           ; map + 1
  sec
  sbc #1
  cmp map_id
  beq :+
  lda #$FF
  bne :++
:
  lda H_VEH+1,y
:
  sta veh_ev,x
  dex
  bpl @vh
  lda H_MAPTABLE+1
  sta ptr
  lda H_MAPTABLE+2
  sta ptr+1
  lda H_MAPTABLE
  sta tmp0
  lda map_id
  asl a
  clc
  adc map_id
  clc
  adc ptr
  sta ptr
  bcc :+
  inc ptr+1
:
  lda tmp0
  jsr bankswitch
  ldy #0
  lda (ptr),y
  sta map_bank
  iny
  lda (ptr),y
  sta map_ptr
  iny
  lda (ptr),y
  sta map_ptr+1

  lda map_bank
  jsr bankswitch
  ldy #M_W
  lda (map_ptr),y
  sta map_w
  ldy #M_H
  lda (map_ptr),y
  sta map_h
  jsr load_looks
  jsr party_place
  jsr zone_load         ; this map's random battles (switches banks)
  jsr map_music         ; and its song
  lda map_bank
  jsr bankswitch

  ; max camera = (size - screen) * 16
  lda map_w
  sec
  sbc #16
  sta max_cx
  lda #0
  sta max_cx+1
  lda map_h
  sec
  sbc #15
  sta max_cy
  lda #0
  sta max_cy+1
  ldx #4
:
  asl max_cx
  rol max_cx+1
  asl max_cy
  rol max_cy+1
  dex
  bne :-

  ; one screen wide: show the left column; wider: hide the seam
  lda #MASK_ON
  ldx map_w
  cpx #17
  bcc :+
  lda #MASK_CLIP
:
  sta map_mask

  ldy #M_EVCOUNT
  lda (map_ptr),y
  cmp #MAX_EV+1
  bcc :+
  lda #MAX_EV
:
  sta ev_count

  ; events start after the row table: map_ptr + M_ROWS + h*3
  lda map_h
  sta tmp0
  lda #0
  sta tmp1
  asl tmp0
  rol tmp1
  lda tmp0
  clc
  adc map_h
  sta tmp0
  lda tmp1
  adc #0
  sta tmp1
  lda map_ptr
  clc
  adc #M_ROWS
  sta ptr
  lda map_ptr+1
  adc #0
  sta ptr+1
  lda ptr
  clc
  adc tmp0
  sta ptr
  lda ptr+1
  adc tmp1
  sta ptr+1

  ldx #0
@e:
  cpx ev_count
  beq @edone
  lda ptr
  sta ev_rlo,x
  lda ptr+1
  sta ev_rhi,x
  ldy #0                ; position: read once per map (scripts can move people)
  lda (ptr),y
  sta ev_x,x
  iny
  lda (ptr),y
  sta ev_y,x
  lda #0
  sta ev_dir,x
  ldy #2
  lda (ptr),y           ; page count
  asl a
  sta tmp1
  asl a
  asl a
  clc
  adc tmp1              ; x10 (PAGE_SIZE)
  clc
  adc #3
  clc
  adc ptr
  sta ptr
  bcc :+
  inc ptr+1
:
  inx
  bne @e
@edone:
  jsr eval_events
  jsr load_palettes
  jsr update_camera
  jmp draw_full

; The map's character looks -> sprite slots 3-7 (tiles and palette).
; PPU must be off. Map bank is selected on entry and on exit.
load_looks:
  ldy #M_LOOKS
  lda (map_ptr),y
  cmp #MAX_LOOKS+1
  bcc :+
  lda #MAX_LOOKS
:
  sta lk_n
  lda #0
  sta lk_i
@l:
  lda lk_i
  cmp lk_n
  beq @done
  asl a
  asl a
  clc
  adc #M_LOOKS+1
  tay
  lda (map_ptr),y
  sta lk_bank
  iny
  lda (map_ptr),y
  sta ptr
  iny
  lda (map_ptr),y
  sta ptr+1
  iny
  lda (map_ptr),y
  ldx lk_i
  sta char_pal+LOOK_SLOT0,x
  txa                   ; PPU $1000 + slot * $200
  clc
  adc #LOOK_SLOT0
  asl a
  clc
  adc #$10
  bit PPUSTATUS
  sta PPUADDR
  lda #0
  sta PPUADDR
  lda lk_bank
  ldx #2
  jsr copy_pages
  lda map_bank
  jsr bankswitch
  inc lk_i
  bne @l
@done:
  rts

; ---------------------------------------------------------------------
; camera
; ---------------------------------------------------------------------
; Hero position in px -> camera, clamped to the map. Sets the scroll the
; next NMI will use.
update_camera:
  lda px
  sta hx
  lda py
  sta hy
  lda #0
  sta hx+1
  sta hy+1
  ldx #4
:
  asl hx
  rol hx+1
  asl hy
  rol hy+1
  dex
  bne :-
  lda moving
  beq @cam
  ldx pdir
  lda dir_dx,x
  beq @ny
  bmi @lx
  lda hx
  clc
  adc step
  sta hx
  bcc @ny
  inc hx+1
  bne @ny
@lx:
  lda hx
  sec
  sbc step
  sta hx
  bcs @ny
  dec hx+1
@ny:
  lda dir_dy,x
  beq @cam
  bmi @uy
  lda hy
  clc
  adc step
  sta hy
  bcc @cam
  inc hy+1
  bne @cam
@uy:
  lda hy
  sec
  sbc step
  sta hy
  bcs @cam
  dec hy+1
@cam:
  ; cam_x = clamp(hx - 7*16, 0, max_cx)
  lda hx
  sec
  sbc #112
  sta cam_x
  lda hx+1
  sbc #0
  sta cam_x+1
  bpl :+
  lda #0
  sta cam_x
  sta cam_x+1
:
  lda max_cx
  cmp cam_x
  lda max_cx+1
  sbc cam_x+1
  bcs :+
  lda max_cx
  sta cam_x
  lda max_cx+1
  sta cam_x+1
:
  ; cam_y = clamp(hy - 7*16, 0, max_cy)
  lda hy
  sec
  sbc #112
  sta cam_y
  lda hy+1
  sbc #0
  sta cam_y+1
  bpl :+
  lda #0
  sta cam_y
  sta cam_y+1
:
  lda max_cy
  cmp cam_y
  lda max_cy+1
  sbc cam_y+1
  bcs :+
  lda max_cy
  sta cam_y
  lda max_cy+1
  sta cam_y+1
:
  ; in tiles
  lda cam_x+1
  sta tmp0
  lda cam_x
  lsr tmp0
  ror a
  lsr tmp0
  ror a
  lsr tmp0
  ror a
  sta cam_tx
  lda cam_y+1
  sta tmp0
  lda cam_y
  lsr tmp0
  ror a
  lsr tmp0
  ror a
  lsr tmp0
  ror a
  sta cam_ty
  ; scroll registers: x wraps at 256, y at 480 (two stacked screens)
  lda cam_x
  sta sc_x
  lda cam_y
  sta tmp0
  lda cam_y+1
  sta tmp1
@m:
  lda tmp0
  cmp #$E0
  lda tmp1
  sbc #$01
  bcc @m2               ; < 480
  lda tmp0
  sbc #$E0
  sta tmp0
  lda tmp1
  sbc #$01
  sta tmp1
  jmp @m
@m2:
  ldx #CTRL_VAL
  lda tmp1
  bne @bot
  lda tmp0
  cmp #240
  bcc @top
@bot:
  lda tmp0
  sec
  sbc #240
  sta tmp0
  ldx #(CTRL_VAL | 2)   ; bottom screen ($2800)
@top:
  lda tmp0
  sta sc_y
  stx sc_ctrl
  rts

; Keep the nametable one step ahead of the camera: write the tile row or
; column about to come into view. At most one per frame (2 px per frame).
update_scroll:
  ; bottom visible tile row = (cam_y + 239) / 8
  lda cam_y
  clc
  adc #239
  sta bot_r
  lda cam_y+1
  adc #0
  lsr a
  ror bot_r
  lsr a
  ror bot_r
  lsr a
  ror bot_r
  ; moving down?
  lda bot_r
  cmp row_hi
  beq @nodown
  bcc @nodown
  inc row_hi
  lda row_hi
  and #1
  bne :+
  lda row_hi            ; top half of a new metatile row: unpack it
  lsr a
  jsr decode_row
:
  lda row_hi
  jsr queue_row
  lda cam_ty
  cmp row_lo
  beq :+
  bcc :+
  inc row_lo
:
  rts
@nodown:
  ; moving up?
  lda cam_ty
  cmp row_lo
  bcs @noup
  dec row_lo
  lda row_lo
  and #1
  beq :+
  lda row_lo            ; bottom half of a new metatile row: unpack it
  lsr a
  jsr decode_row
:
  lda row_lo
  jsr queue_row
  lda bot_r
  cmp row_hi
  bcs :+
  dec row_hi
:
  rts
@noup:
  ; right edge column = (cam_x + 255) / 8
  lda cam_x
  clc
  adc #255
  sta tmp4
  lda cam_x+1
  adc #0
  lsr a
  ror tmp4
  lsr a
  ror tmp4
  lsr a
  ror tmp4
  lda tmp4
  cmp col_hi
  beq @noright
  bcc @noright
  inc col_hi
  inc col_lo
  lda col_hi
  jmp queue_col
@noright:
  ; the leftmost column is masked, so the left edge needs cam_tx + 1
  ldx cam_tx
  inx
  cpx col_lo
  bcs @noleft
  dec col_lo
  dec col_hi
  lda col_lo
  jmp queue_col
@noleft:
  rts

; ---------------------------------------------------------------------
; map rows
; ---------------------------------------------------------------------
; A = metatile row. Unpacks it from ROM into the ring at RING + (row&31)*128.
; Row data: 0 then w cell ids (raw), or 1 then (count, id) pairs (runs).
decode_row:
  sta d_my
  lda map_bank
  jsr bankswitch
  lda d_my              ; tmp1:tmp0 = row * 3
  asl a
  sta tmp0
  lda #0
  rol a
  sta tmp1
  lda tmp0
  clc
  adc d_my
  sta tmp0
  lda tmp1
  adc #0
  sta tmp1
  lda tmp0
  clc
  adc map_ptr
  sta src
  lda tmp1
  adc map_ptr+1
  sta src+1
  ldy #M_ROWS
  lda (src),y
  sta d_bank
  iny
  lda (src),y
  pha
  iny
  lda (src),y
  sta src+1
  pla
  sta src
  jsr ring_ptr_d
  lda d_bank
  jsr bankswitch
  ldy #0
  lda (src),y
  inc src
  bne :+
  inc src+1
:
  cmp #0
  bne @runs
  ldy #0
@raw:
  lda (src),y
  sta (rp),y
  iny
  cpy map_w
  bne @raw
  rts
@runs:
  ldx #0                ; cells done
@run:
  ldy #0
  lda (src),y
  sta d_n
  iny
  lda (src),y
  sta d_t
  lda src
  clc
  adc #2
  sta src
  bcc :+
  inc src+1
:
  txa
  tay
  lda d_t
@fill:
  sta (rp),y
  iny
  dec d_n
  bne @fill
  tya
  tax
  cpx map_w
  bcc @run
  rts

; rp = ring row for metatile row d_my
ring_ptr_d:
  lda d_my
  and #31
  lsr a
  ora #>RING
  sta rp+1
  lda #0
  ror a                 ; carry = row & 1 -> bit 7
  sta rp
  rts

; X = metatile column, Y = metatile row (must be unpacked) -> A = cell id.
; Keeps X and Y.
get_cell:
  sty gc_y
  tya
  and #31
  lsr a
  ora #>RING
  sta rp+1
  lda #0
  ror a
  sta rp
  txa
  tay
  lda (rp),y
  ldy gc_y
  rts

; ---------------------------------------------------------------------
; nametable addressing
; ---------------------------------------------------------------------
; A = tile row 0-255 -> A = row mod 60 (60 tile rows in the two screens)
mod60:
  cmp #60
  bcc :+
  sbc #60
  bcs mod60
:
  rts

; A = world tile row, Y = nametable column 0-31 -> X = addr hi, Y = addr lo.
; Also t_ntr = row within its screen (0-29), t_base = $20 top or $28 bottom.
nt_addr:
  sty tmp5
  jsr mod60
  ldx #$20
  cmp #30
  bcc :+
  sbc #30
  ldx #$28
:
  sta t_ntr
  stx t_base
  lsr a
  lsr a
  lsr a
  clc
  adc t_base
  tax
  lda t_ntr
  and #7
  asl a
  asl a
  asl a
  asl a
  asl a
  ora tmp5
  tay
  rts

; Set the palette of one metatile in attr_shadow.
; q_mx, q_my = metatile, q_pal = 0-3 -> q_idx = shadow byte index (0-127:
; 0-63 top screen, 64-127 bottom screen).
set_quad:
  lda q_my
  asl a                 ; tile row of its top half
  jsr mod60
  ldx #0
  cmp #30
  bcc :+
  sbc #30
  ldx #64
:
  stx q_idx
  sta q_tmp             ; row within the screen (even)
  lsr a
  lsr a
  asl a
  asl a
  asl a                 ; (row / 4) * 8
  clc
  adc q_idx
  sta q_idx
  lda q_mx
  and #15
  lsr a                 ; column / 4, columns are (mx*2) & 31
  clc
  adc q_idx
  sta q_idx
  lda q_tmp
  and #2                ; bottom half of the 32x32 area?
  sta q_tmp
  lda q_mx
  and #1                ; right half?
  ora q_tmp
  tay                   ; quadrant 0-3
  ldx q_idx
  lda attr_shadow,x
  and quad_clear,y
  sta q_tmp
  tya
  asl a
  asl a
  ora q_pal
  tay
  lda pal_quad,y
  ora q_tmp
  sta attr_shadow,x
  rts

; X = shadow index -> queue that one attribute byte
queue_attr_byte:
  stx q_tmp
  ldy #$23
  txa
  and #64
  beq :+
  ldy #$2B
:
  txa
  and #63
  ora #$C0
  sta tmp4
  tya
  tax
  ldy tmp4
  lda #1
  jsr vb_header
  ldx q_tmp
  lda attr_shadow,x
  jmp vb_byte

; X = any shadow index in a row -> queue the whole row of 8 bytes
queue_attr_row:
  txa
  and #$F8
  sta q_tmp
  ldy #$23
  and #64
  beq :+
  ldy #$2B
:
  lda q_tmp
  and #63
  ora #$C0
  sta tmp4
  tya
  tax
  ldy tmp4
  lda #8
  jsr vb_header
  ldx q_tmp
  lda #8
  sta tmp4
:
  lda attr_shadow,x
  jsr vb_byte
  inx
  dec tmp4
  bne :-
  rts

; A = metatile row (unpacked). Sets the palettes of its loaded metatiles
; (col_lo..col_hi) in attr_shadow, palette from the map or, if bx_mode is
; 0, palette 0 (under the text box). Leaves q_idx in that attribute row.
attr_for_row:
  sta q_my
  lda cam_tx            ; the 16 metatile columns in view (camera is aligned)
  lsr a
  sta q_mx
  clc
  adc #15
  sta q_end
@l:
  lda bx_mode
  beq :+
  ldx q_mx
  ldy q_my
  jsr get_cell
  tay
  lda mt_prop,y
  and #3
:
  sta q_pal
  jsr set_quad
  lda q_mx
  cmp q_end
  beq :+
  inc q_mx
  bne @l
:
  rts

; ---------------------------------------------------------------------
; drawing the map
; ---------------------------------------------------------------------
; A = world tile row -> rowbuf[32], in nametable column order, for the
; loaded columns col_lo..col_hi.
build_row:
  sta br_r
  lsr a
  sta br_my
  lda br_r
  and #1
  beq :+
  lda #$80              ; bottom half: quarters 2-3
:
  sta br_rh
  ldx col_lo
@c:
  stx br_c
  txa
  lsr a
  tax
  ldy br_my
  jsr get_cell
  sta tmp0
  lda br_c
  and #1
  beq :+
  lda #$40              ; right half
:
  ora br_rh
  ora tmp0
  tay
  lda mt_tl,y           ; mt_tl + quarter*64 + cell
  pha
  lda br_c
  and #31
  tay
  pla
  sta rowbuf,y
  ldx br_c
  cpx col_hi
  beq :+
  inx
  jmp @c
:
  rts

; A = world tile row -> queue it, and its attribute row
queue_row:
  pha
  jsr build_row
  pla
  ldy #0
  jsr nt_addr
  lda #32
  jsr vb_header
  ldx #0
:
  lda rowbuf,x
  jsr vb_byte
  inx
  cpx #32
  bne :-
  lda #1
  sta bx_mode
  lda br_my
  jsr attr_for_row
  ldx q_idx
  jmp queue_attr_row

; A = world tile column -> queue it (rows row_lo..row_hi), and the
; attribute bytes of its metatiles
queue_col:
  sta qc_c
  lsr a
  sta qc_mx
  lda qc_c
  and #1
  beq :+
  lda #$40
:
  sta qc_ch
  lda row_lo
  sta qc_r
@seg:                   ; one run down a screen; a new one where it wraps
  lda qc_c
  and #31
  tay
  lda qc_r
  jsr nt_addr
  stx tmp1
  sty tmp2
  lda row_hi            ; n = min(rows left, rows left in this screen)
  sec
  sbc qc_r
  clc
  adc #1
  sta qc_n
  lda #30
  sec
  sbc t_ntr
  cmp qc_n
  bcs :+
  sta qc_n
:
  lda qc_n
  ora #$80
  ldx tmp1
  ldy tmp2
  jsr vb_header
@t:
  ldx qc_mx
  lda qc_r
  lsr a
  tay
  jsr get_cell
  sta tmp0
  lda qc_r
  and #1
  beq :+
  lda #$80
:
  ora qc_ch
  ora tmp0
  tay
  lda mt_tl,y
  jsr vb_byte
  inc qc_r
  dec qc_n
  bne @t
  lda qc_r
  sec
  sbc #1
  cmp row_hi
  bne @seg
  ; attributes, one byte per metatile row
  lda row_lo
  lsr a
  sta qc_my
@a:
  lda qc_mx
  sta q_mx
  lda qc_my
  sta q_my
  ldx qc_mx
  ldy qc_my
  jsr get_cell
  tay
  lda mt_prop,y
  and #3
  sta q_pal
  jsr set_quad
  ldx q_idx
  jsr queue_attr_byte
  lda row_hi
  lsr a
  cmp qc_my
  beq :+
  inc qc_my
  bne @a
:
  rts

; Whole screen around the camera, PPU off.
draw_full:
  lda cam_tx
  sta col_lo
  clc
  adc #31
  sta col_hi
  lda cam_ty
  sta row_lo
  clc
  adc #29
  sta row_hi
  ; unpack the 15 metatile rows on screen
  lda cam_ty
  lsr a
  sta bx_n
  ldx #15
:
  txa
  pha
  lda bx_n
  jsr decode_row
  inc bx_n
  pla
  tax
  dex
  bne :-
  ; tiles
  lda row_lo
  sta bx_r
@row:
  lda bx_r
  jsr build_row
  lda bx_r
  ldy #0
  jsr nt_addr
  bit PPUSTATUS
  stx PPUADDR
  sty PPUADDR
  ldx #0
:
  lda rowbuf,x
  sta PPUDATA
  inx
  cpx #32
  bne :-
  lda bx_r
  cmp row_hi
  beq :+
  inc bx_r
  bne @row
:
  ; attributes
  ldx #0
  lda #0
:
  sta attr_shadow,x
  inx
  cpx #128
  bne :-
  lda #1
  sta bx_mode
  lda row_lo
  lsr a
  sta bx_my
@ar:
  lda bx_my
  jsr attr_for_row
  lda row_hi
  lsr a
  cmp bx_my
  beq :+
  inc bx_my
  bne @ar
:
  bit PPUSTATUS
  lda #$23
  sta PPUADDR
  lda #$C0
  sta PPUADDR
  ldx #0
:
  lda attr_shadow,x
  sta PPUDATA
  inx
  cpx #64
  bne :-
  lda #$2B
  sta PPUADDR
  lda #$C0
  sta PPUADDR
:
  lda attr_shadow,x
  sta PPUDATA
  inx
  cpx #128
  bne :-
  rts

load_palettes:
  lda map_bank
  jsr bankswitch
  ldy #2
  ldx #0
@b:
  lda (map_ptr),y
  sta pal_ram,x
  iny
  inx
  cpx #16
  bne @b
  lda #0
  jsr bankswitch
  ldx #0
@s:
  lda H_SPRPAL,x
  sta pal_ram+16,x
  inx
  cpx #16
  bne @s
; pal_ram -> PPU (faded). PPU must be off.
pal_write:
  bit PPUSTATUS
  lda #$3F
  sta PPUADDR
  lda #$00
  sta PPUADDR
  ldx #0
@w:
  jsr pal_fade_x
  sta PPUDATA
  inx
  cpx #32
  bne @w
  lda #0
  sta PPUADDR
  sta PPUADDR
  rts

; A = color pal_ram,x darkened fade_lv steps (each step: one brightness
; row down; below the darkest row is black). Keeps X.
pal_fade_x:
  lda pal_ram,x
  ldy fade_lv
  beq @r
  sta tmp4
  and #$0F
  cmp #$0D              ; $xD-$xF are black already
  bcs @black
  lda tmp4
@d:
  sec
  sbc #$10
  bcc @black
  dey
  bne @d
  rts
@black:
  lda #$0F
@r:
  rts

; all 32 colors, faded, -> VRAM buffer
pal_queue:
  ldx #$3F
  ldy #$00
  lda #32
  jsr vb_header
  ldx #0
:
  jsr pal_fade_x
  jsr vb_byte
  inx
  cpx #32
  bne :-
  rts

; pick the active page of every event (last page whose condition holds)
eval_events:
  lda map_bank
  jsr bankswitch
  ldx #0
@e:
  cpx ev_count
  bne :+
  jmp veh_fix
:
  lda ev_rlo,x
  sta ptr
  lda ev_rhi,x
  sta ptr+1
  ldy #2
  lda (ptr),y
  sta tmp1              ; pages left
  lda #$FF
  sta ev_trig,x
  sta ev_spr,x
  iny                   ; Y = first page
@p:
  lda tmp1
  beq @next
  sty tmp2              ; start of this page
  lda (ptr),y           ; condition switch, $FF = none
  cmp #$FF
  beq @var
  jsr test_switch
  ldy tmp2
  iny
  cmp (ptr),y           ; wanted value
  bne @no
@var:
  ldy tmp2
  iny
  iny
  lda (ptr),y           ; condition variable, $FF = none
  cmp #$FF
  beq @item
  stx tmp3
  tax
  lda vars,x
  ldx tmp3
  iny
  cmp (ptr),y           ; variable >= wanted?
  bcc @no
@item:
  lda tmp2
  clc
  adc #9
  tay
  lda (ptr),y           ; condition item (the party has it), $FF = none
  cmp #$FF
  beq @take
  stx tmp3
  jsr inv_find
  ldx tmp3
  bcs @no
@take:
  lda tmp2
  clc
  adc #4
  tay
  lda (ptr),y
  sta ev_trig,x
  iny
  lda (ptr),y
  sta ev_spr,x
  iny
  lda (ptr),y
  sta ev_sb,x
  iny
  lda (ptr),y
  sta ev_slo,x
  iny
  lda (ptr),y
  sta ev_shi,x
@no:
  lda tmp2
  clc
  adc #PAGE_SIZE
  tay
@cont:
  dec tmp1
  jmp @p
@next:
  inx
  jmp @e

; ---------------------------------------------------------------------
; switches. A = switch number. Preserve X.
; ---------------------------------------------------------------------
sw_prep:                ; -> X = byte index, sw_mask = bit
  stx sw_x
  pha
  and #7
  tax
  lda bitmask,x
  sta sw_mask
  pla
  lsr a
  lsr a
  lsr a
  tax
  rts

test_switch:            ; -> A = 0 or 1
  jsr sw_prep
  lda switches,x
  and sw_mask
  beq :+
  lda #1
:
  ldx sw_x
  rts

switch_on:
  jsr sw_prep
  lda switches,x
  ora sw_mask
  sta switches,x
  ldx sw_x
  rts

switch_off:
  jsr sw_prep
  lda sw_mask
  eor #$FF
  and switches,x
  sta switches,x
  ldx sw_x
  rts

; ---------------------------------------------------------------------
; sprites
; ---------------------------------------------------------------------
build_oam:
  lda frame
  lsr a
  lsr a
  lsr a
  lsr a
  and #1
  sta anim
  lda spr_hide          ; menus or a battle on screen: nobody
  ora bt_on
  beq :+
  lda #$FF
  ldy #0
  jmp @h
:
  ; People: 0 the leader, 1-2 the party, 3+ the map's events. The NES
  ; shows 8 sprites on a line (4 people side by side). The leader always
  ; goes first, so the hero never blinks. The others take turns going
  ; first: when too many stand side by side, the one drawn last on that
  ; line drops out. The list is walked in jumps of about 0.6 of its length
  ; (a step with no common factor with the count, so everyone comes up),
  ; starting one further along each frame. People who stand together are
  ; usually next to each other in the list; the jumps spread them out, so
  ; the one dropping out changes every frame or two: a quick shimmer
  ; instead of one person blinking off for a while.
  lda #0
  sta dr_cnt
  tay
  tax
  jsr draw_ent
  lda ev_count
  clc
  adc #3
  sta dr_n
  cmp dr_sn
  beq @step
  sta dr_sn             ; new count: work out the step again
  sec
  sbc #1
  sta dr_m
  sta tmp0
  asl a
  asl a
  clc
  adc tmp0              ; x5
  lsr a
  lsr a
  lsr a                 ; /8
  clc
  adc #1
  sta dr_st
@gcd:
  lda dr_st
  sta tmp0
  lda dr_m
  sta tmp1
@gl:
  lda tmp0
  cmp tmp1
  beq @gd
  bcc @lt
  sbc tmp1
  sta tmp0
  jmp @gl
@lt:
  lda tmp1
  sec
  sbc tmp0
  sta tmp1
  jmp @gl
@gd:
  cmp #1
  beq @step
  inc dr_st
  bne @gcd
@step:
  inc dr_rot            ; first: 1 .. count, one further each frame
  lda dr_rot
  cmp dr_n
  bcs :+
  cmp #1
  bcs :++
:
  lda #1
  sta dr_rot
:
  sta dr_i
  lda dr_m
  sta dr_left           ; people left to draw
@ent:
  ldx dr_i
  jsr draw_ent
  lda dr_cnt
  cmp #16               ; all 64 sprites used
  beq @done
  lda dr_i              ; next = 1 + (this - 1 + step) mod count
  clc
  adc dr_st
@md:
  cmp dr_n
  bcc :+
  sbc dr_m
  jmp @md
:
  sta dr_i
  dec dr_left
  bne @ent
  lda #$FF              ; hide the rest
@h:
  sta oam,y
  iny
  iny
  iny
  iny
  bne @h
@done:
  rts

; X = person (0 leader, 1-2 party, 3+ event), Y = OAM offset.
draw_ent:
  cpx #3
  bcc :+
  jmp @npc
:
  cpx #0
  bne @fol
  ; leader: screen = world - camera
  lda hx
  sta sx
  lda hx+1
  sta sx+1
  lda hy
  sta sy
  lda hy+1
  sta sy+1
  jsr to_screen
  lda pdir
  asl a
  ora anim
  asl a
  asl a
  sta spr_tile          ; (dir*2 + anim) * 4, slot 0
  lda char_pal
  sta spr_attr
  ldx move_mode         ; in a vehicle: drawn as it (its look's slot)
  beq @ld
  lda veh_slot-1,x
  tax
  lda char_pal,x
  sta spr_attr
  txa
  asl a
  asl a
  asl a
  asl a
  asl a
  ora spr_tile
  sta spr_tile
@ld:
  jmp dr_meta
@fol:
  dex
  stx dr_k
  jsr fl_hidden
  bcc :+
  rts
:
  ldx dr_k
  lda fl_x,x
  sta sx
  lda fl_y,x
  sta sy
  jsr tile_px
  ldx dr_k
  lda moving
  beq @fs
  lda fl_mdir,x
  bmi @fs
  tax
  lda dir_dx,x
  jsr dstep
  ldx #0
  jsr add_off
  ldx dr_k
  lda fl_mdir,x
  tax
  lda dir_dy,x
  jsr dstep
  ldx #2
  jsr add_off
@fs:
  jsr to_screen
  jsr onscreen
  bcc :+
  rts
:
  ldx dr_k
  lda fl_dir,x
  asl a
  ora anim
  asl a
  asl a
  ora fl_slot,x         ; slot (k+1) * 32
  sta spr_tile
  lda char_pal+1,x
  sta spr_attr
  jmp dr_meta
@npc:
  txa
  sec
  sbc #3
  tax
  stx dm_x
  lda ev_spr,x
  cmp #$FF
  bne :+
  rts
:
  tax
  lda char_pal,x
  sta spr_attr
  txa
  asl a
  asl a
  asl a
  asl a
  asl a
  sta spr_tile          ; character slot * 32
  ldx dm_x
  lda ev_dir,x
  asl a
  ora anim
  asl a
  asl a
  clc
  adc spr_tile
  sta spr_tile
  lda ev_x,x
  sta sx
  lda ev_y,x
  sta sy
  jsr tile_px
  ldx dm_x
  cpx mv_ev             ; walking in a script: add the step offset
  bne @nooff
  lda mv_ox
  ldx #0
  jsr add_off
  lda mv_oy
  ldx #2
  jsr add_off
@nooff:
  jsr to_screen
  jsr onscreen
  bcc dr_meta
  rts
dr_meta:
  inc dr_cnt
  jmp draw_meta

; sx, sy = tile numbers (low bytes) -> pixels (16-bit)
tile_px:
  lda #0
  sta sx+1
  sta sy+1
  ldx #4
:
  asl sx
  rol sx+1
  asl sy
  rol sy+1
  dex
  bne :-
  rts

; A = signed offset, X = 0 (sx) or 2 (sy): adds it
add_off:
  pha
  clc
  adc sx,x
  sta sx,x
  pla
  bmi @neg
  bcc @r
  inc sx+1,x
@r:
  rts
@neg:
  bcs @r
  dec sx+1,x
  rts

; A = -1, 0 or 1 -> A times step
dstep:
  cmp #0
  beq @r
  bmi @n
  lda step
@r:
  rts
@n:
  lda #0
  sec
  sbc step
  rts

; sx, sy: world -> screen
to_screen:
  lda sx
  sec
  sbc cam_x
  sta sx
  lda sx+1
  sbc cam_x+1
  sta sx+1
  lda sy
  sec
  sbc cam_y
  sta sy
  lda sy+1
  sbc cam_y+1
  sta sy+1
  rts

; C clear if a 16x16 person at sx, sy shows at all: x -15..255, y -15..239
onscreen:
  lda sx+1
  beq @xok
  cmp #$FF
  bne @no
  lda sx
  cmp #$F1
  bcc @no
@xok:
  lda sy+1
  beq @ylo
  cmp #$FF
  bne @no
  lda sy
  cmp #$F1
  bcc @no
  clc
  rts
@ylo:
  lda sy
  cmp #240
  bcs @no
  clc
  rts
@no:
  sec
  rts

; X = party follower (0 = 2nd member, 1 = 3rd). C set when they stand on
; the same tile as the one ahead of them and neither is walking (after a
; door, the party starts stacked on the leader): then only the front one
; is drawn.
fl_hidden:
  lda move_mode         ; in a vehicle: the party is aboard
  beq :+
  sec
  rts
:
  lda moving
  beq :+
  lda fl_mdir,x
  bpl @show             ; walking a step
:
  cpx #0
  bne @f2
  lda moving
  bne @show
  lda px
  cmp fl_x
  bne @show
  lda py
  cmp fl_y
  bne @show
  sec
  rts
@f2:
  lda moving
  beq :+
  lda fl_mdir
  bpl @show
:
  lda fl_x
  cmp fl_x+1
  bne @show
  lda fl_y
  cmp fl_y+1
  bne @show
  sec
  rts
@show:
  clc
  rts

; The leader starts a step from px, py: each follower steps onto the tile
; of the one ahead of them.
party_start:
  ldx #1
  lda fl_x
  sta tmp0
  lda fl_y
  sta tmp1
  jsr fl_aim
  ldx #0
  lda px
  sta tmp0
  lda py
  sta tmp1
; X = follower, tmp0/tmp1 = tile to step onto (next to them, or their own)
fl_aim:
  lda tmp0
  cmp fl_x,x
  beq @y
  lda #3                ; right
  bcs @set
  lda #2                ; left
  bne @set
@y:
  lda tmp1
  cmp fl_y,x
  beq @stay
  lda #0                ; down
  bcs @set
  lda #1                ; up
@set:
  sta fl_mdir,x
  sta fl_dir,x
  rts
@stay:
  lda #$FF
  sta fl_mdir,x
  rts

; The step is over: followers arrive.
party_end:
  ldx #1
@l:
  ldy fl_mdir,x
  bmi @n
  lda fl_x,x
  clc
  adc dir_dx,y
  sta fl_x,x
  lda fl_y,x
  clc
  adc dir_dy,y
  sta fl_y,x
  lda #$FF
  sta fl_mdir,x
@n:
  dex
  bpl @l
  rts

; After a map loads: the party stands stacked on the leader.
party_place:
  ldx #1
:
  lda px
  sta fl_x,x
  lda py
  sta fl_y,x
  lda pdir
  sta fl_dir,x
  lda #$FF
  sta fl_mdir,x
  dex
  bpl :-
  rts

; Y = OAM offset, sx/sy = screen position (signed, 16-bit), spr_tile =
; first of 4 tiles (TL, TR, BL, BR), spr_attr. Quarters off the screen are
; hidden. Returns Y += 16. Keeps X.
draw_meta:
  lda #0
  sta dm_q
@q:
  lda dm_q
  and #1
  asl a
  asl a
  asl a
  clc
  adc sx
  sta tmp0
  lda sx+1
  adc #0
  bne @off
  lda dm_q
  and #2
  asl a
  asl a
  clc
  adc sy
  sta tmp1
  lda sy+1
  adc #0
  bne @off
  lda tmp1
  cmp #240
  bcs @off
  lda box_open          ; nobody shows through the text box (rows 20-27)
  beq :+
  lda tmp1
  cmp #BOX_TOP*8-7
  bcc :+
  cmp #(BOX_BOT+1)*8
  bcc @off
:
  lda yn_open           ; ... or the yes/no window (rows 14-17, cols 22-29)
  beq :+
  lda tmp1
  cmp #14*8-7
  bcc :+
  cmp #18*8
  bcs :+
  lda tmp0
  cmp #22*8-7
  bcc :+
  cmp #30*8
  bcc @off
:
  lda tmp1
  sec
  sbc #1
  sta oam,y
  lda spr_tile
  clc
  adc dm_q
  sta oam+1,y
  lda spr_attr
  sta oam+2,y
  lda tmp0
  sta oam+3,y
  jmp @n
@off:
  lda #$FF
  sta oam,y
@n:
  iny
  iny
  iny
  iny
  inc dm_q
  lda dm_q
  cmp #4
  bne @q
  rts

; ---------------------------------------------------------------------
; player
; ---------------------------------------------------------------------
update_player:
  lda moving
  beq @idle
  lda step
  clc
  adc #2
  sta step
  cmp #16
  bne @r
  lda #0
  sta step
  sta moving
  jsr party_end
  ldx pdir
  lda px
  clc
  adc dir_dx,x
  sta px
  lda py
  clc
  adc dir_dy,x
  sta py
  lda boarding          ; stepped onto a vehicle: now in it
  beq :+
  sta move_mode
  lda #0
  sta boarding
  jmp eval_events       ; (hides it: the hero is drawn as it)
:
  lda move_mode         ; flying: no events, no battles
  cmp #2
  beq @r
  jmp check_touch
@r:
  rts
@idle:
  lda dbg_map           ; the playtest asked to jump somewhere
  beq :+
  sec
  sbc #1
  sta w_map
  lda dbg_x
  sta w_x
  lda dbg_y
  sta w_y
  lda #0
  sta dbg_map
  jsr do_warp
  jmp eval_events
:
  lda dbg_flags
  bpl :+
  and #$7F
  sta dbg_flags
  jmp eval_events
:
  lda pad_new
  and #$80
  beq :+
  lda move_mode
  cmp #2
  bne @talk
  jmp veh_land
@talk:
  jmp try_talk
:
  lda pad_new
  and #$10              ; Start
  beq @dpad
  lda #SFX_CONFIRM
  jsr sfx_play
  jmp pause_menu
@dpad:
  lda pad
  ldx #1
  and #$08
  bne @go
  lda pad
  ldx #0
  and #$04
  bne @go
  lda pad
  ldx #2
  and #$02
  bne @go
  lda pad
  ldx #3
  and #$01
  bne @go
  rts
@go:
  stx pdir
  lda px
  clc
  adc dir_dx,x
  sta tmp0
  lda py
  clc
  adc dir_dy,x
  sta tmp1
  lda move_mode
  bne @veh
  jsr veh_at            ; on foot: a vehicle there? walk on to board it
  bcc @foot
  inx
  stx boarding
  bne @move
@foot:
  jsr passable
  bcs @blocked
  bcc @move
@veh:
  jsr passable
  bcc @move
  lda move_mode         ; the ship can't go on: is it land you can walk on?
  cmp #1
  bne @blocked
  lda #0
  sta move_mode
  jsr passable
  lda #1
  sta move_mode
  bcs @blocked
  jsr veh_off           ; get off: the ship stays, the party walks on
@move:
  lda #1
  sta moving
  lda #0
  sta step
  jmp party_start
@blocked:
  lda sfx_on            ; bump, unless the last bump (or another sound)
  ora sfx_q             ; is still going: holding against a wall repeats it
  bne :+
  lda #SFX_BUMP
  jmp sfx_play
:
  rts
; tmp0, tmp1 = metatile. C clear = can walk there.
passable:
  lda tmp0
  cmp map_w
  bcs @no
  lda tmp1
  cmp map_h
  bcs @no
  lda dbg_flags         ; playtest: walk through anything
  lsr a
  bcs @yes
  ldx tmp0
  ldy tmp1
  jsr get_cell
  tay
  lda mt_prop,y
  ldx move_mode
  eor move_flip,x       ; (the ship needs bit 5: flip it, then it blocks)
  and move_block,x      ; tile props that stop this way of moving
  bne @no
  cpx #2                ; the airship flies over people too
  beq @yes
  ldx #0
@e:
  cpx ev_count
  beq @yes
  lda ev_spr,x
  cmp #$FF
  beq @n
  lda ev_x,x
  cmp tmp0
  bne @n
  lda ev_y,x
  cmp tmp1
  bne @n
  sec
  rts
@n:
  inx
  bne @e
@yes:
  clc
  rts
@no:
  sec
  rts

; ---------------------------------------------------------------------
; vehicles (ship = 0, airship = 1; move_mode is vehicle + 1). Each is an
; event the web app adds to its map (trigger 2: nothing starts it), shown
; by its page like anyone else (so a switch can make it appear). Its spot
; lives in veh_x/veh_y (saved) and is put back after every eval_events.
; ---------------------------------------------------------------------
veh_init:               ; new game: where the header puts them, on foot
  lda #0
  jsr bankswitch
  ldx #1
:
  txa
  asl a
  asl a
  tay
  lda H_VEH+2,y
  sta veh_x,x
  lda H_VEH+3,y
  sta veh_y,x
  dex
  bpl :-
  lda #0
  sta move_mode
  sta boarding
  rts

; after eval_events: put the vehicles on this map in their spots; the one
; the hero is in is hidden (the hero is drawn as it)
veh_fix:
  ldy #1
@v:
  ldx veh_ev,y
  bmi @n
  lda veh_x,y
  sta ev_x,x
  lda veh_y,y
  sta ev_y,x
  lda ev_spr,x
  sta veh_slot,y        ; $FF: its switch isn't on, it isn't here yet
  iny
  cpy move_mode
  bne :+
  lda #$FF
  sta ev_spr,x
:
  dey
@n:
  dey
  bpl @v
  rts

; on foot, tmp0/tmp1 = the tile ahead. C set (X = vehicle) if a vehicle
; you can board is there.
veh_at:
  ldx #1
@l:
  ldy veh_ev,x
  bmi @n
  lda ev_spr,y
  cmp #$FF
  beq @n
  lda ev_x,y
  cmp tmp0
  bne @n
  lda ev_y,y
  cmp tmp1
  bne @n
  sec
  rts
@n:
  dex
  bpl @l
  clc
  rts

; leave the vehicle where the hero is (no redraw)
veh_leave:
  ldx move_mode
  beq @r
  lda px
  sta veh_x-1,x
  lda py
  sta veh_y-1,x
  lda #0
  sta move_mode
@r:
  rts

; get off: the vehicle shows again, the party comes out of it
veh_off:
  jsr veh_leave
  jsr eval_events
  jmp party_place

; A while flying: land here if the tile allows it and nobody's there
veh_land:
  ldx px
  ldy py
  jsr get_cell
  tay
  lda mt_prop,y
  and #$40              ; "the airship can land here"
  beq @no
  lda px
  sta tmp0
  lda py
  sta tmp1
  lda #0
  sta move_mode
  jsr passable          ; on-foot rules: walkable, nobody there
  lda #2
  sta move_mode
  bcs @no
  jmp veh_off
@no:
  lda #SFX_BUMP
  jmp sfx_play

find_event:
  ldx #0
@l:
  cpx ev_count
  beq @no
  lda ev_trig,x
  cmp tmp2
  bne @n
  lda ev_x,x
  cmp tmp0
  bne @n
  lda ev_y,x
  cmp tmp1
  bne @n
  sec
  rts
@n:
  inx
  bne @l
@no:
  clc
  rts

check_touch:
  lda px
  sta tmp0
  lda py
  sta tmp1
  lda #1
  sta tmp2
  jsr find_event
  bcs start_event
  jmp encounter         ; no event here: maybe a random battle

try_talk:
  ldx pdir
  lda px
  clc
  adc dir_dx,x
  sta tmp0
  lda py
  clc
  adc dir_dy,x
  sta tmp1
  lda #0
  sta tmp2
  jsr find_event
  bcc @r
  lda pdir
  eor #1                ; face the hero
  sta ev_dir,x
  jmp start_event
@r:
  rts

; X = event index
start_event:
  stx cur_ev
  lda #0
  sta sc_depth
  lda ev_sb,x
  sta sc_bank
  lda ev_slo,x
  sta sc_ptr
  lda ev_shi,x
  sta sc_ptr+1
  jsr build_oam
  jmp run_script

; ---------------------------------------------------------------------
; event scripts
; ---------------------------------------------------------------------
sc_fetch:
  lda sc_bank
  jsr bankswitch
  ldy #0
  lda (sc_ptr),y
  inc sc_ptr
  bne :+
  inc sc_ptr+1
:
  rts

; Runs the script at sc_bank:sc_ptr one step at a time. Each step's code
; ends by jumping back to run_script.
run_script:
  jsr sc_fetch
  cmp #OP_COUNT
  bcc :+
  lda #OP_END
:
  asl a
  tax
  lda op_table+1,x
  pha
  lda op_table,x
  pha
  rts

; a step that gives up (no room, not enough gold...) ends the whole thing,
; even from inside a common event
sc_stop:
  lda #0
  sta sc_depth
op_end:
  ldx sc_depth          ; the end of a common event: back to the caller
  beq @all
  dex
  stx sc_depth
  lda sc_stb,x
  sta sc_bank
  lda sc_stl,x
  sta sc_ptr
  lda sc_sth,x
  sta sc_ptr+1
  jmp run_script
@all:
  jsr close_box
  lda fade_lv           ; a script never leaves the screen dark
  beq :+
  lda #1
  jsr fade_to
:
  jmp eval_events

; run common event N, then go on with this script
op_common:
  jsr sc_fetch
  ldx sc_depth
  cpx #SC_DEEP
  bcs @r                ; too deep (the exporter doesn't allow it): skip
  sta tmp0
  asl a
  adc tmp0              ; N * 3 (N < 32)
  sta tmp0
  lda sc_bank
  sta sc_stb,x
  lda sc_ptr
  sta sc_stl,x
  lda sc_ptr+1
  sta sc_sth,x
  inx
  stx sc_depth
  lda #0
  jsr bankswitch
  lda H_COMMON+1
  sta ptr
  lda H_COMMON+2
  sta ptr+1
  lda H_COMMON
  jsr bankswitch
  ldy tmp0
  lda (ptr),y
  sta sc_bank
  iny
  lda (ptr),y
  sta sc_ptr
  iny
  lda (ptr),y
  sta sc_ptr+1
@r:
  jmp run_script

op_text:
  jsr sc_fetch
  sta tx_bank
  jsr sc_fetch
  sta tx_ptr
  jsr sc_fetch
  sta tx_ptr+1
  jsr show_text
  jmp run_script

op_warp:
  jsr sc_fetch
  sta w_map
  jsr sc_fetch
  sta w_x
  jsr sc_fetch
  sta w_y
  jsr close_box
  jsr do_warp
  jmp run_script

op_swon:
  jsr sc_fetch
  jsr switch_on
  jmp run_script

op_swoff:
  jsr sc_fetch
  jsr switch_off
  jmp run_script

; variable steps: variable number, then a value 0-255
op_vset:
  jsr var_args
  sta vars,x
  jmp run_script

op_vadd:                ; stops at 255
  jsr var_args
  clc
  adc vars,x
  bcc :+
  lda #$FF
:
  sta vars,x
  jmp run_script

op_vsub:                ; stops at 0
  jsr var_args
  sta tmp4
  lda vars,x
  sec
  sbc tmp4
  bcs :+
  lda #0
:
  sta vars,x
  jmp run_script

; ask yes/no: text far ptr, switch. Yes turns the switch on; no (or B)
; turns it off.
op_ask:
  jsr sc_fetch
  sta tx_bank
  jsr sc_fetch
  sta tx_ptr
  jsr sc_fetch
  sta tx_ptr+1
  jsr sc_fetch
  sta ask_sw
  lda #1
  sta t_nowait
  jsr show_text
  lda #0
  sta t_nowait
  jsr yes_no
  beq @yes
  lda ask_sw
  jsr switch_off
  jmp run_script
@yes:
  lda ask_sw
  jsr switch_on
  jmp run_script

; the yes/no window: A = 0 yes (Z set), 1 no, $FF B. Doesn't switch banks.
yes_no:
  lda #1
  sta yn_open
  jsr build_oam
  ldx #WIN_YESNO
  jsr win_open
  lda #<str_yes
  ldx #>str_yes
  ldy #0
  jsr win_item
  lda #<str_no
  ldx #>str_no
  ldy #1
  jsr win_item
  lda #2
  sta mn_n
  lda #1
  sta mn_cancel
  jsr menu_run
  pha
  jsr win_close
  lda #0
  sta yn_open
  jsr build_oam
  pla
  rts

; wait: tenths of a second (people keep stepping in place)
op_wait:
  jsr sc_fetch
  sta wt_n
@l:
  lda wt_n
  beq @d
  lda #6
  sta mv_k
:
  jsr build_oam
  jsr wait_frame
  dec mv_k
  bne :-
  dec wt_n
  jmp @l
@d:
  jmp run_script

; fade: 0 = out to black, 1 = back in
op_fade:
  jsr sc_fetch
  jsr fade_to
  jmp run_script

; A = 0 fade out, 1 fade in. 4 steps, 4 frames each.
fade_to:
  cmp #0                ; (sc_fetch's flags don't match A)
  bne @in
@out:
  lda fade_lv
  cmp #4
  beq @r
  inc fade_lv
  jsr @show
  jmp @out
@in:
  lda fade_lv
  beq @r
  dec fade_lv
  jsr @show
  jmp @in
@show:
  jsr pal_queue
  ldx #4
:
  jsr wait_frame
  dex
  bne :-
@r:
  rts

; move: who ($FF hero, $FE the person running this, else event number),
; step count, then one direction per step (0 down, 1 up, 2 left, 3 right).
; Walks through anything; stops at the map edge. People stay where they
; end up until the map is loaded again.
op_move:
  jsr close_box
  jsr sc_fetch
  cmp #$FE
  bne :+
  lda cur_ev
:
  sta mv_ev
  jsr sc_fetch
  sta mv_n
@step:
  lda mv_n
  bne :+
  jmp @done
:
  dec mv_n
  jsr sc_fetch
  and #3
  sta mv_dir
  tay
  lda mv_ev
  cmp #$FF
  beq @hero
  cmp ev_count
  bcs @step             ; no such person
  tax
  tya
  sta ev_dir,x
  lda ev_x,x
  clc
  adc dir_dx,y
  cmp map_w
  bcs @step
  lda ev_y,x
  clc
  adc dir_dy,y
  cmp map_h
  bcs @step
  lda #0
  sta mv_k
@nf:
  lda mv_k
  clc
  adc #2
  sta mv_k
  ldy mv_dir
  lda dir_dx,y
  jsr scale_k
  sta mv_ox
  ldy mv_dir
  lda dir_dy,y
  jsr scale_k
  sta mv_oy
  jsr build_oam
  jsr wait_frame
  lda mv_k
  cmp #16
  bne @nf
  ldx mv_ev
  ldy mv_dir
  lda ev_x,x
  clc
  adc dir_dx,y
  sta ev_x,x
  lda ev_y,x
  clc
  adc dir_dy,y
  sta ev_y,x
  lda #0
  sta mv_ox
  sta mv_oy
  jmp @step
@hskip:
  jmp @step
@hero:
  sty pdir
  lda px
  clc
  adc dir_dx,y
  cmp map_w
  bcs @hskip
  lda py
  clc
  adc dir_dy,y
  cmp map_h
  bcs @hskip
  lda #1
  sta moving
  lda #0
  sta step
  jsr party_start
@hf:
  lda step
  clc
  adc #2
  sta step
  jsr update_camera
  jsr update_scroll
  jsr build_oam
  jsr wait_frame
  lda step
  cmp #16
  bne @hf
  jsr party_end
  ldy pdir
  lda px
  clc
  adc dir_dx,y
  sta px
  lda py
  clc
  adc dir_dy,y
  sta py
  lda #0
  sta moving
  sta step
  jsr update_camera
  jmp @step
@done:
  lda #$FF
  sta mv_ev
  jmp run_script

; A = -1, 0 or 1 -> A times mv_k
scale_k:
  beq @r
  bmi @n
  lda mv_k
  rts
@n:
  lda #0
  sec
  sbc mv_k
@r:
  rts

var_args:               ; -> X = variable (0-15), A = value
  jsr sc_fetch
  and #15
  sta tmp3
  jsr sc_fetch
  ldx tmp3
  rts

do_warp:
  jsr veh_leave         ; a vehicle stays where the hero was
  jsr ppu_off
  lda w_x
  sta px
  lda w_y
  sta py
  lda #0
  sta moving
  sta step
  lda w_map
  jsr load_map
  jsr build_oam
  jmp ppu_on

; ---------------------------------------------------------------------
; text box
; ---------------------------------------------------------------------
show_text:
  lda box_open
  bne @clear
  jsr open_box
  jmp @start
@clear:
  jsr clear_box
@start:
  lda #0
  sta t_row
  sta t_col
@loop:
  lda tx_bank
  jsr bankswitch
  ldy #0
  lda (tx_ptr),y
  inc tx_ptr
  bne :+
  inc tx_ptr+1
:
  cmp #TC_END
  beq @done
  cmp #TC_LINE
  beq @nl
  cmp #TC_PAGE
  beq @page
  jsr put_char
  lda t_nowait          ; 2: a frame only every 8 letters
  cmp #2
  bne :+
  lda t_col
  and #7
  bne @loop
:
  jsr wait_frame
  jmp @loop
@nl:
  inc t_row
  lda #0
  sta t_col
  lda t_row
  cmp #3
  bne @loop
@page:
  jsr wait_button
  jsr clear_box
  lda #0
  sta t_row
  sta t_col
  jmp @loop
@done:
  lda t_nowait
  bne :+
  jmp wait_button
:
  rts
; A = character
put_char:
  ldx t_col
  cpx #26
  bcs @skip
  pha
  lda t_col
  clc
  adc #3
  tay
  lda t_row
  asl a
  clc
  adc #21
  jsr scr_addr
  lda #1
  jsr vb_header
  pla
  jsr vb_byte
  inc t_col
@skip:
  rts

; A = screen tile row, Y = screen tile column -> X = addr hi, Y = addr lo
scr_addr:
  pha
  tya
  clc
  adc cam_tx
  and #31
  tay
  pla
  clc
  adc cam_ty
  jmp nt_addr

; blink an arrow until A or B is pressed
wait_button:
@l:
  lda frame
  and #$10
  beq @off
  lda #T_ARROW
  bne @put
@off:
  lda #T_SPACE
@put:
  jsr put_arrow
  jsr wait_frame
  jsr read_pad
  lda pad_new
  and #$C0
  beq @l
  lda #T_SPACE
  jsr put_arrow
  jmp wait_frame

; A = tile for the "more" arrow spot (screen row 26, column 28)
put_arrow:
  pha
  lda #26
  ldy #28
  jsr scr_addr
  lda #1
  jsr vb_header
  pla
  jmp vb_byte

; A = screen tile row, X = style: 0 just the map, 1 top border, 2 middle,
; 3 bottom border. Rebuilds the whole row from the map, draws the box part
; over screen columns 1-30, and queues it.
box_row:
  stx bx_style
  clc
  adc cam_ty
  sta bx_r
  jsr build_row
  ldx bx_style
  beq @q
  lda box_l-1,x
  ldy #1
  jsr bx_put
  ldy #2
@m:
  sty bx_n
  ldx bx_style
  lda box_m-1,x
  jsr bx_put
  ldy bx_n
  iny
  cpy #30
  bne @m
  ldx bx_style
  lda box_r-1,x
  ldy #30
  jsr bx_put
@q:
  lda bx_r
  ldy #0
  jsr nt_addr
  lda #32
  jsr vb_header
  ldx #0
:
  lda rowbuf,x
  jsr vb_byte
  inx
  cpx #32
  bne :-
  jmp wait_frame

; A = tile, Y = screen column -> rowbuf
bx_put:
  pha
  tya
  clc
  adc cam_tx
  and #31
  tay
  pla
  sta rowbuf,y
  rts

; A = 0: palette 0 under the box. A = 1: the map's palettes again.
box_attr:
  sta bx_mode
  lda cam_ty
  lsr a
  clc
  adc #10               ; screen rows 20-27 = metatile rows 10-13
  sta bx_my
  lda #4
  sta bx_n
:
  lda bx_my
  jsr attr_for_row
  ldx q_idx
  jsr queue_attr_row
  inc bx_my
  dec bx_n
  bne :-
  jmp wait_frame

open_box:
  lda #1                ; people under the box go first
  sta box_open
  jsr build_oam
  lda #BOX_TOP
  ldx #1
  jsr box_row
  lda #BOX_TOP+1
  sta rr
:
  lda rr
  ldx #2
  jsr box_row
  inc rr
  lda rr
  cmp #BOX_BOT
  bne :-
  lda #BOX_BOT
  ldx #3
  jsr box_row
  lda #0
  jsr box_attr
  lda #1
  sta box_open
  rts

clear_box:
  lda #BOX_TOP+1
  sta rr
:
  lda rr
  ldx #2
  jsr box_row
  inc rr
  lda rr
  cmp #BOX_BOT
  bne :-
  rts

close_box:
  lda box_open
  bne :+
  rts
:
  lda #BOX_TOP
  sta rr
:
  lda rr
  ldx #0
  jsr box_row
  inc rr
  lda rr
  cmp #BOX_BOT+1
  bne :-
  lda #1
  jsr box_attr
  lda #0
  sta box_open
  jmp build_oam         ; people under it come back

; ---------------------------------------------------------------------
; windows and menus
; A window is a bordered box over part of the screen. Opening it remembers
; nothing: closing it rebuilds those tiles and palettes from the map. Its
; corners must sit on 16-pixel boundaries (r0, c0 even; r1, c1 odd) so the
; palette change under it covers exactly the box. Battles, shops, inns and
; the pause menu all use these.
; ---------------------------------------------------------------------
; X = window id (WIN_*) -> wn_r0..wn_c1, then draw it
win_open:
  jsr win_set
  lda #1
  bne win_draw
; X = window id -> wn_r0..wn_c1 (doesn't draw)
win_set:
  lda win_tbl,x
  sta wn_r0
  lda win_tbl+1,x
  sta wn_r1
  lda win_tbl+2,x
  sta wn_c0
  lda win_tbl+3,x
  sta wn_c1
  rts
win_close:
  lda #0
; A = 1: draw the box, 0: put the map back
win_draw:
  sta wn_mode
  lda wn_r0
  sta wn_r
@row:
  lda wn_r
  clc
  adc cam_ty
  jsr build_row
  lda wn_mode
  beq @q
  ldx #2                ; middle
  lda wn_r
  cmp wn_r0
  bne :+
  ldx #1                ; top
:
  cmp wn_r1
  bne :+
  ldx #3                ; bottom
:
  stx bx_style
  lda box_l-1,x
  ldy wn_c0
  jsr bx_put
  ldy wn_c0
  iny
@m:
  sty bx_n
  cpy wn_c1
  beq @rb
  ldx bx_style
  lda box_m-1,x
  jsr bx_put
  ldy bx_n
  iny
  bne @m
@rb:
  ldx bx_style
  lda box_r-1,x
  ldy wn_c1
  jsr bx_put
@q:
  jsr queue_seg
  jsr wait_frame
  lda wn_r
  inc wn_r
  cmp wn_r1
  bne @row
  lda wn_mode
  eor #1
  jmp win_attr

; rowbuf columns under the window (screen columns wn_c0..wn_c1) -> VRAM,
; for screen row wn_r. Splits in two where the nametable wraps.
queue_seg:
  lda cam_tx
  clc
  adc wn_c0
  and #31
  sta qs_c
  lda wn_c1
  sec
  sbc wn_c0
  clc
  adc #1
  sta qs_n
@part:
  lda #32
  sec
  sbc qs_c              ; room before the wrap
  cmp qs_n
  bcc :+
  lda qs_n
:
  sta qs_k
  lda qs_n
  sec
  sbc qs_k
  sta qs_n
  lda wn_r
  clc
  adc cam_ty
  ldy qs_c
  jsr nt_addr
  lda qs_k
  jsr vb_header
  ldx qs_c
@b:
  lda rowbuf,x
  jsr vb_byte
  inx
  dec qs_k
  bne @b
  lda #0
  sta qs_c
  lda qs_n
  bne @part
  rts

; A = 0: palette 0 under the window, 1: the map's palettes again
win_attr:
  sta bx_mode
  lda cam_ty
  clc
  adc wn_r0
  lsr a
  sta wa_my
  lda cam_ty
  clc
  adc wn_r1
  lsr a
  sta wa_my1
@r:
  lda cam_tx
  clc
  adc wn_c0
  lsr a
  sta q_mx
  lda cam_tx
  clc
  adc wn_c1
  lsr a
  sta wa_mx1
@c:
  lda wa_my
  sta q_my
  lda bx_mode
  beq :+
  ldx q_mx
  ldy q_my
  jsr get_cell
  tay
  lda mt_prop,y
  and #3
:
  sta q_pal
  jsr set_quad
  lda q_mx
  cmp wa_mx1
  beq :+
  inc q_mx
  bne @c
:
  ldx q_idx
  jsr queue_attr_row
  lda wa_my
  cmp wa_my1
  beq :+
  inc wa_my
  bne @r
:
  jmp wait_frame

; A = tile, pt_r / pt_c = screen row / column
put_tile:
  pha
  lda pt_r
  ldy pt_c
  jsr scr_addr
  lda #1
  jsr vb_header
  pla
  jmp vb_byte

; A/X = address of a 0-ended string (fixed bank), Y = choice number:
; prints it on that choice's row of the open window.
win_item:
  sta src
  stx src+1
  tya
  clc
  adc wn_r0
  adc #1
  sta pt_r
  lda wn_c0
  clc
  adc #2
  sta pt_c
  lda #0
  sta wp_i
@l:
  ldy wp_i
  lda (src),y
  beq @d
  jsr put_tile
  inc pt_c
  inc wp_i
  bne @l
@d:
  jmp wait_frame

; The choices are on the window's rows, starting one below the top border.
; mn_n = how many, mn_cancel = 1 if B backs out.
; Returns A = choice (0..mn_n-1), or $FF if backed out.
menu_run:
  lda #0
  sta mn_sel
menu_go:                ; (enter here to keep the cursor where mn_sel is)
  lda mn_sel            ; wipe cursors an earlier menu here left behind
  pha
  ldx mn_n
@clr:
  dex
  stx mn_sel
  jsr mn_off
  ldx mn_sel
  bne @clr
  pla
  sta mn_sel
  jsr mn_on
@wait:
  jsr wait_frame
  jsr read_pad
  lda pad_new
  and #$80              ; A
  bne @pick
  lda pad_new
  and #$50              ; B or Start
  beq :+
  lda mn_cancel
  bne @back
:
  lda pad_new
  and #$04              ; down
  bne @down
  lda pad_new
  and #$08              ; up
  beq @wait
  jsr mn_off
  dec mn_sel
  bpl @moved
  ldx mn_n
  dex
  stx mn_sel
  jmp @moved
@down:
  jsr mn_off
  inc mn_sel
  lda mn_sel
  cmp mn_n
  bcc @moved
  lda #0
  sta mn_sel
@moved:
  lda #SFX_CURSOR
  jsr sfx_play
  jsr mn_on
  jmp @wait
@pick:
  lda #SFX_CONFIRM
  jsr sfx_play
  lda mn_sel
  rts
@back:
  lda #$FF
  rts

; wait until A or B is pressed (nothing blinks)
wait_ab:
  jsr wait_frame
  jsr read_pad
  lda pad_new
  and #$C0
  beq wait_ab
  rts

mn_on:
  lda #T_CURSOR
  bne mn_put
mn_off:
  lda #T_SPACE
mn_put:
  pha
  lda wn_r0
  clc
  adc #1
  adc mn_sel
  sta pt_r
  lda wn_c0
  clc
  adc #1
  sta pt_c
  pla
  jmp put_tile

; ---------------------------------------------------------------------
.segment "RODATA"
; windows: top row, bottom row, left column, right column (screen tiles)
WIN_YESNO  = 0
WIN_PAUSE  = 4
WIN_STATUS = 8
win_tbl:  .byte 14, 17, 22, 29    ; yes/no, just above the text box
          .byte 2, 7, 2, 11       ; pause menu
          .byte 2, 15, 2, 29      ; status: the whole party
          .byte 2, 7, 12, 23      ; whose (3 names)
          .byte 8, 17, 12, 25     ; a member's items (8)
          .byte 8, 13, 2, 11      ; use / give / drop
          .byte 8, 11, 2, 11      ; shop: the party's gold
          .byte 2, 11, 12, 29     ; shop: what's for sale (8)
          .byte 12, 17, 2, 11     ; shop: whose (3 names)
          .byte 2, 7, 2, 27       ; save: the 3 logs
          .byte 16, 19, 10, 21    ; title: CONTINUE / NEW GAME
          .byte 20, 25, 2, 29     ; title: the 3 logs
str_yes:  .byte "YES", 0
str_no:   .byte "NO", 0
op_table: .word op_end-1, op_text-1, op_warp-1, op_swon-1, op_swoff-1
          .word op_vset-1, op_vadd-1, op_vsub-1, op_ask-1
          .word op_wait-1, op_fade-1, op_move-1, op_battle-1
          .word op_give-1, op_take-1, op_gold-1, op_shop-1, op_inn-1
          .word op_save-1, op_theend-1, op_gameover-1
          .word op_song-1, op_fanfare-1, op_sfx-1, op_common-1
dir_dx:   .byte 0, 0, $FF, 1      ; down, up, left, right
dir_dy:   .byte 1, $FF, 0, 0
bitmask:  .byte $01,$02,$04,$08,$10,$20,$40,$80
move_block: .byte $80, $20, $00   ; on foot: solid (bit 7); ship: not sea; airship: nothing
move_flip:  .byte $00, $20, $00   ; ship: bit 5 is "can sail", so flip it first
fl_slot:   .byte $20, $40
quad_clear: .byte $FC, $F3, $CF, $3F
pal_quad: .byte 0, 1, 2, 3, 0, 4, 8, 12, 0, 16, 32, 48, 0, 64, 128, 192
box_l:    .byte 1, 4, 6           ; top, middle, bottom
box_m:    .byte 2, T_SPACE, 7
box_r:    .byte 3, 5, 8

; Same 32 bytes are copied to the end of every data bank by the web app,
; so a reset lands here whatever bank happens to be mapped at $C000.
.segment "STUB"
reset_stub:
  sei
  ldx #$FF
  stx $8000             ; MMC1 reset -> PRG mode 3, this bank fixed at $C000
  jmp RESET

.segment "VECTORS"
  .word NMI, reset_stub, IRQ

CODE_BANK = 14          ; the second engine bank (menus), see items.asm
.segment "CODE2"
  .word code2_end       ; where bank 14's free space starts (the web app reads this)

.include "battle.asm"
.include "items.asm"
.include "saves.asm"
.include "music.asm"

.segment "CODE2"
code2_end:
