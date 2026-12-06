; =====================================================================
; ez-rpg engine v0 — ca65
;
; One prebuilt engine for every game. All game content is DATA that the
; web app packs into PRG banks 0-14. This file only ever reads that data.
; The data format is documented in docs/DATA_FORMAT.md — keep them in sync.
;
; Mapper: MMC1 (SNROM). 16KB switchable bank at $8000, engine fixed at $C000.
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
MASK_ON   = %00011110   ; show BG + sprites, incl. left column

HDR       = $8000       ; game header, at the start of data bank 0
H_MAPCOUNT = HDR+5
H_STARTMAP = HDR+6
H_STARTX   = HDR+7
H_STARTY   = HDR+8
H_STARTDIR = HDR+9
H_BGCHR    = HDR+10     ; far ptr: bank, lo, hi
H_SPRCHR   = HDR+13
H_METATILE = HDR+16
H_MAPTABLE = HDR+19
H_SPRPAL   = HDR+22     ; 16 bytes
H_CHARPAL  = HDR+38     ; 8 bytes

MAX_EV    = 15
BOX_TOP   = 20          ; text box: tile rows 20-27
BOX_BOT   = 27

; script opcodes (see docs/DATA_FORMAT.md)
OP_END    = 0
OP_TEXT   = 1
OP_WARP   = 2
OP_SWON   = 3
OP_SWOFF  = 4

; text control codes
TC_END    = $00
TC_LINE   = $0A
TC_PAGE   = $0C
T_ARROW   = $7F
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
ptr:       .res 2
nmi_ready: .res 1
mask_val:  .res 1
frame:     .res 1
pad:       .res 1
pad_prev:  .res 1
pad_new:   .res 1
cur_bank:  .res 1
vb_idx:    .res 1
px:        .res 1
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
rr:        .res 1
at_x:      .res 1
at_y:      .res 1
a_mx:      .res 1
a_my:      .res 1
a_acc:     .res 1
a_tmp:     .res 1
sw_mask:   .res 1
sw_x:      .res 1
w_map:     .res 1
w_x:       .res 1
w_y:       .res 1

.segment "OAM"
oam:       .res 256

.segment "BSS"
vram_buf:  .res 128
rowbuf:    .res 32
map_cells: .res 240     ; 16 x 15 metatile ids, index = y*16 + x
mt_tl:     .res 64
mt_tr:     .res 64
mt_bl:     .res 64
mt_br:     .res 64
mt_prop:   .res 64      ; bits 0-1 palette, bit 7 solid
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
switches:  .res 8       ; 64 on/off switches
char_pal:  .res 8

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

  lda #0
  jsr bankswitch
  lda H_STARTX
  sta px
  lda H_STARTY
  sta py
  lda H_STARTDIR
  sta pdir
  lda H_STARTMAP
  jsr load_map
  jsr build_oam
  jsr ppu_on

main_loop:
  jsr wait_frame
  jsr read_pad
  jsr update_player
  jsr build_oam
  jmp main_loop

; ---------------------------------------------------------------------
; NMI: OAM DMA, VRAM buffer flush, scroll. No game logic here.
; ---------------------------------------------------------------------
NMI:
  pha
  txa
  pha
  tya
  pha

  lda #0
  sta OAMADDR
  lda #>oam
  sta OAMDMA

  lda nmi_ready
  beq @skip
  jsr flush_vram
  lda mask_val
  sta PPUMASK
  lda #0
  sta nmi_ready
@skip:
  lda #0
  sta PPUSCROLL
  sta PPUSCROLL
  lda #CTRL_VAL
  sta PPUCTRL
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

; rendering + NMI off, safe to write VRAM directly afterwards
ppu_off:
  lda #0
  sta mask_val
  jsr wait_frame
  lda #(CTRL_VAL & $7F)
  sta PPUCTRL
  rts

ppu_on:
  lda #CTRL_VAL
  sta PPUCTRL
  lda #MASK_ON
  sta mask_val
  jmp wait_frame

; ---------------------------------------------------------------------
; MMC1
; ---------------------------------------------------------------------
mmc1_init:
  lda #$80
  sta $8000             ; reset shift register, PRG mode 3
  lda #$0E              ; vertical mirroring, fix last bank, 8KB CHR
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

; A = bank to map at $8000
bankswitch:
  sta cur_bank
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
; VRAM buffer: [len, hi, lo, data...] ... 0
; ---------------------------------------------------------------------
flush_vram:
  bit PPUSTATUS
  ldx #0
@next:
  lda vram_buf,x
  beq @done
  tay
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

; A = length, X = addr hi, Y = addr lo. Clobbers Y, tmp3.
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
  lda H_SPRCHR          ; PPU address continues at $1000
  jmp copy_chr4k

; A = bank, ptr = source. Copies 4KB to PPUDATA.
copy_chr4k:
  jsr bankswitch
  ldx #16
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
load_map:
  sta map_id
  lda #0
  jsr bankswitch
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
  ldy #18
  lda (map_ptr),y
  cmp #MAX_EV+1
  bcc :+
  lda #MAX_EV
:
  sta ev_count

  lda map_ptr
  clc
  adc #19
  sta ptr
  lda map_ptr+1
  adc #0
  sta ptr+1
  ldy #0
@c:
  lda (ptr),y
  sta map_cells,y
  iny
  cpy #240
  bne @c

  lda ptr
  clc
  adc #240
  sta ptr
  bcc :+
  inc ptr+1
:
  ldx #0
@e:
  cpx ev_count
  beq @edone
  lda ptr
  sta ev_rlo,x
  lda ptr+1
  sta ev_rhi,x
  lda #0
  sta ev_dir,x
  ldy #2
  lda (ptr),y           ; page count
  sta tmp1
  asl a
  asl a
  asl a
  sec
  sbc tmp1              ; x7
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
  jmp draw_full

load_palettes:
  bit PPUSTATUS
  lda #$3F
  sta PPUADDR
  lda #$00
  sta PPUADDR
  lda map_bank
  jsr bankswitch
  ldy #2
@b:
  lda (map_ptr),y
  sta PPUDATA
  iny
  cpy #18
  bne @b
  lda #0
  jsr bankswitch
  ldx #0
@s:
  lda H_SPRPAL,x
  sta PPUDATA
  inx
  cpx #16
  bne @s
  lda #0
  sta PPUADDR
  sta PPUADDR
  rts

; pick the active page of every event (last page whose condition holds)
eval_events:
  lda map_bank
  jsr bankswitch
  ldx #0
@e:
  cpx ev_count
  bne :+
  rts
:
  lda ev_rlo,x
  sta ptr
  lda ev_rhi,x
  sta ptr+1
  ldy #0
  lda (ptr),y
  sta ev_x,x
  iny
  lda (ptr),y
  sta ev_y,x
  iny
  lda (ptr),y
  sta tmp1              ; pages left
  lda #$FF
  sta ev_trig,x
  sta ev_spr,x
  iny                   ; Y = first page
@p:
  lda tmp1
  beq @next
  lda (ptr),y           ; condition switch, $FF = always
  cmp #$FF
  beq @take
  sty tmp2
  jsr test_switch
  ldy tmp2
  iny
  cmp (ptr),y           ; wanted value
  bne @no
  dey
  jmp @take
@no:
  dey
  tya
  clc
  adc #7
  tay
  jmp @cont
@take:
  iny
  iny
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
  iny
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
; nametable drawing
; ---------------------------------------------------------------------
; tmp2 = tile row 0-29 -> rowbuf[32]. Clobbers tmp0, tmp1, X, Y.
build_row:
  lda tmp2
  lsr a
  asl a
  asl a
  asl a
  asl a
  sta tmp0
  lda tmp2
  and #1
  sta tmp1
  ldx #0
@c:
  txa
  lsr a
  clc
  adc tmp0
  tay
  lda map_cells,y
  tay
  txa
  and #1
  bne @right
  lda tmp1
  bne @bl
  lda mt_tl,y
  jmp @st
@bl:
  lda mt_bl,y
  jmp @st
@right:
  lda tmp1
  bne @br
  lda mt_tr,y
  jmp @st
@br:
  lda mt_br,y
@st:
  sta rowbuf,x
  inx
  cpx #32
  bne @c
  rts

; tmp2 = tile row -> X = addr hi, Y = addr lo (column 0)
row_addr:
  lda tmp2
  lsr a
  lsr a
  lsr a
  clc
  adc #$20
  tax
  lda tmp2
  and #7
  asl a
  asl a
  asl a
  asl a
  asl a
  tay
  rts

; at_x, at_y -> A = attribute byte
attr_byte:
  lda #0
  sta a_acc
  lda at_y
  asl a
  sta a_my
  lda at_x
  asl a
  sta a_mx
  ldx a_mx              ; bottom right
  inx
  ldy a_my
  iny
  jsr pal_acc
  ldx a_mx              ; bottom left
  ldy a_my
  iny
  jsr pal_acc
  ldx a_mx              ; top right
  inx
  ldy a_my
  jsr pal_acc
  ldx a_mx              ; top left
  ldy a_my
  jsr pal_acc
  lda a_acc
  rts

pal_acc:                ; X = mx, Y = my
  asl a_acc
  asl a_acc
  cpy #15
  bcs @z
  stx a_tmp
  tya
  asl a
  asl a
  asl a
  asl a
  clc
  adc a_tmp
  tay
  lda map_cells,y
  tay
  lda mt_prop,y
  and #3
  ora a_acc
  sta a_acc
@z:
  rts

; whole screen, PPU off
draw_full:
  bit PPUSTATUS
  lda #$20
  sta PPUADDR
  lda #$00
  sta PPUADDR
  sta tmp2
@row:
  jsr build_row
  ldx #0
@c:
  lda rowbuf,x
  sta PPUDATA
  inx
  cpx #32
  bne @c
  inc tmp2
  lda tmp2
  cmp #30
  bne @row
  lda #0
  sta at_y
@ay:
  lda #0
  sta at_x
@ax:
  jsr attr_byte
  sta PPUDATA
  inc at_x
  lda at_x
  cmp #8
  bne @ax
  inc at_y
  lda at_y
  cmp #8
  bne @ay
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

  ; hero: x = px*16 + dx*step
  ldx pdir
  lda px
  asl a
  asl a
  asl a
  asl a
  sta tmp0
  lda py
  asl a
  asl a
  asl a
  asl a
  sta tmp1
  lda moving
  beq @still
  lda dir_dx,x
  beq @nx
  bmi @negx
  lda tmp0
  clc
  adc step
  sta tmp0
  jmp @nx
@negx:
  lda tmp0
  sec
  sbc step
  sta tmp0
@nx:
  lda dir_dy,x
  beq @still
  bmi @negy
  lda tmp1
  clc
  adc step
  sta tmp1
  jmp @still
@negy:
  lda tmp1
  sec
  sbc step
  sta tmp1
@still:
  txa
  asl a
  ora anim
  asl a
  asl a
  sta tmp2              ; (dir*2 + anim) * 4, character 0
  lda char_pal
  sta tmp3
  ldy #0
  jsr draw_meta

  ldx #0
@npc:
  cpx ev_count
  beq @hide
  lda ev_spr,x
  cmp #$FF
  beq @skip
  stx sw_x              ; free here; draw_meta keeps X anyway
  tax
  lda char_pal,x
  sta tmp3
  txa
  asl a
  asl a
  asl a
  asl a
  asl a
  sta tmp2              ; character * 32
  ldx sw_x
  lda ev_dir,x
  asl a
  ora anim
  asl a
  asl a
  clc
  adc tmp2
  sta tmp2
  lda ev_x,x
  asl a
  asl a
  asl a
  asl a
  sta tmp0
  lda ev_y,x
  asl a
  asl a
  asl a
  asl a
  sta tmp1
  jsr draw_meta
@skip:
  inx
  jmp @npc
@hide:
  lda #$FF
@h:
  cpy #0
  beq @done
  sta oam,y
  iny
  iny
  iny
  iny
  jmp @h
@done:
  rts

; Y = OAM offset, tmp0 = x, tmp1 = y, tmp2 = first tile, tmp3 = attr
; 16x16 from 4 tiles: TL, TR, BL, BR. Returns Y += 16. Keeps X.
draw_meta:
  lda tmp1
  sec
  sbc #1
  sta oam,y
  sta oam+4,y
  clc
  adc #8
  sta oam+8,y
  sta oam+12,y
  lda tmp2
  sta oam+1,y
  clc
  adc #1
  sta oam+5,y
  adc #1
  sta oam+9,y
  adc #1
  sta oam+13,y
  lda tmp3
  sta oam+2,y
  sta oam+6,y
  sta oam+10,y
  sta oam+14,y
  lda tmp0
  sta oam+3,y
  sta oam+11,y
  clc
  adc #8
  sta oam+7,y
  sta oam+15,y
  tya
  clc
  adc #16
  tay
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
  ldx pdir
  lda px
  clc
  adc dir_dx,x
  sta px
  lda py
  clc
  adc dir_dy,x
  sta py
  jmp check_touch
@r:
  rts
@idle:
  lda pad_new
  and #$80
  beq @dpad
  jmp try_talk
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
  jsr passable
  bcs @blocked
  lda #1
  sta moving
  lda #0
  sta step
@blocked:
  rts

; tmp0, tmp1 = tile. C clear = can walk there.
passable:
  lda tmp0
  cmp #16
  bcs @no
  lda tmp1
  cmp #15
  bcs @no
  asl a
  asl a
  asl a
  asl a
  clc
  adc tmp0
  tay
  lda map_cells,y
  tay
  lda mt_prop,y
  bmi @no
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

; tmp0, tmp1 = tile, tmp2 = trigger -> X = event, C set if found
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
  rts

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

run_script:
@loop:
  jsr sc_fetch
  cmp #OP_TEXT
  beq @text
  cmp #OP_WARP
  beq @warp
  cmp #OP_SWON
  beq @son
  cmp #OP_SWOFF
  beq @soff
  ; OP_END or unknown
  jsr close_box
  jmp eval_events
@text:
  jsr sc_fetch
  sta tx_bank
  jsr sc_fetch
  sta tx_ptr
  jsr sc_fetch
  sta tx_ptr+1
  jsr show_text
  jmp @loop
@warp:
  jsr sc_fetch
  sta w_map
  jsr sc_fetch
  sta w_x
  jsr sc_fetch
  sta w_y
  jsr close_box
  jsr do_warp
  jmp @loop
@son:
  jsr sc_fetch
  jsr switch_on
  jmp @loop
@soff:
  jsr sc_fetch
  jsr switch_off
  jmp @loop

do_warp:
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
  jmp wait_button

; A = character
put_char:
  ldx t_col
  cpx #26
  bcs @skip
  pha
  ldx t_row
  lda text_lo,x
  clc
  adc t_col
  tay
  lda text_hi,x
  tax
  lda #1
  jsr vb_header
  pla
  jsr vb_byte
  inc t_col
@skip:
  rts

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
  pha
  lda #1
  ldx #$23
  ldy #$5C              ; row 26, col 28
  jsr vb_header
  pla
  jsr vb_byte
  jsr wait_frame
  jsr read_pad
  lda pad_new
  and #$C0
  beq @l
  lda #1
  ldx #$23
  ldy #$5C
  jsr vb_header
  lda #T_SPACE
  jsr vb_byte
  jmp wait_frame

open_box:
  lda #BOX_TOP
  sta rr
@row:
  lda rr
  sta tmp2
  jsr row_addr
  iny                   ; column 1
  lda #30
  jsr vb_header
  lda rr
  cmp #BOX_TOP
  bne @n1
  lda #1
  ldx #2
  ldy #3
  jmp @emit
@n1:
  cmp #BOX_BOT
  bne @n2
  lda #6
  ldx #7
  ldy #8
  jmp @emit
@n2:
  lda #4
  ldx #T_SPACE
  ldy #5
@emit:
  jsr emit_row3
  jsr wait_frame
  inc rr
  lda rr
  cmp #BOX_BOT+1
  bne @row
  lda #16               ; attribute rows 5-6 -> palette 0
  ldx #$23
  ldy #$E8
  jsr vb_header
  ldx #16
@a:
  lda #0
  jsr vb_byte
  dex
  bne @a
  jsr wait_frame
  lda #1
  sta box_open
  rts

; A = left tile, X = middle tile (x28), Y = right tile
emit_row3:
  stx tmp0
  sty tmp1
  jsr vb_byte
  ldx #28
@m:
  lda tmp0
  jsr vb_byte
  dex
  bne @m
  lda tmp1
  jmp vb_byte

clear_box:
  lda #BOX_TOP+1
  sta rr
@row:
  lda rr
  sta tmp2
  jsr row_addr
  iny
  iny                   ; column 2
  lda #28
  jsr vb_header
  ldx #28
@c:
  lda #T_SPACE
  jsr vb_byte
  dex
  bne @c
  jsr wait_frame
  inc rr
  lda rr
  cmp #BOX_BOT
  bne @row
  rts

close_box:
  lda box_open
  bne :+
  rts
:
  lda #BOX_TOP
  sta rr
@row:
  lda rr
  sta tmp2
  jsr build_row
  jsr row_addr
  lda #32
  jsr vb_header
  ldx #0
@c:
  lda rowbuf,x
  jsr vb_byte
  inx
  cpx #32
  bne @c
  jsr wait_frame
  inc rr
  lda rr
  cmp #BOX_BOT+1
  bne @row
  lda #16
  ldx #$23
  ldy #$E8
  jsr vb_header
  lda #5
  sta at_y
@ay:
  lda #0
  sta at_x
@ax:
  jsr attr_byte
  jsr vb_byte
  inc at_x
  lda at_x
  cmp #8
  bne @ax
  inc at_y
  lda at_y
  cmp #7
  bne @ay
  jsr wait_frame
  lda #0
  sta box_open
  rts

; ---------------------------------------------------------------------
.segment "RODATA"
dir_dx:   .byte 0, 0, $FF, 1      ; down, up, left, right
dir_dy:   .byte 1, $FF, 0, 0
bitmask:  .byte $01,$02,$04,$08,$10,$20,$40,$80
text_lo:  .byte $A3, $E3, $23     ; rows 21, 23, 25 at column 3
text_hi:  .byte $22, $22, $23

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
