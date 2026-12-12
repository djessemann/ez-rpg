; =====================================================================
; saves.asm — the title screen and saving to the cartridge's battery RAM
; (3 logs, like Dragon Quest's adventure logs). Included at the end of
; engine.asm, after items.asm. See docs/DATA_FORMAT.md, "Saves".
;
; A log is 128 bytes at $7800 + log x 128:
;   0-2  "EZ", 1 (format)   3  checksum of the data
;   4-   map, x, y, facing, the party block (pm_hpl .. gold), the items,
;        the switches, the counters (sv_lo/sv_hi/sv_len below)
; The title screen and the "save game" step are in bank 14; op_save (the
; script step) is in the fixed bank and goes there through run14.
; =====================================================================

.segment "BSS"
sv_cur:    .res 1       ; the log being played: 0 none, else log + 1
sv_maps:   .res 1       ; how many maps the game has (a log on a map past
                        ; that is from an older version of the game)

.segment "BWRAM"
sv_k:      .res 1
sv_t:      .res 1
sv_dir:    .res 1
tl_n:      .res 1       ; title menu: 2 with CONTINUE, 1 without
tl_mode:   .res 1
tl_c:      .res 1
tl_pic:    .res 1       ; title picture: map + 1, 0 none (from the header)
tl_hide:   .res 1       ; 1: no name on the title screen
tl_len:    .res 1       ; the name's length

SV_BASE = $7800
SV_DATA = 4
SV_VER  = 2
SV_PARTY = gold + 2 - pm_hpl
SV_VEH  = SV_DATA + 1 + 3 + SV_PARTY + 24 + 16 + 16
SV_END  = SV_VEH + 1 + 4
SV_LV   = SV_DATA + 4 + (pm_lv - pm_hpl)    ; the leader's level
.assert SV_END <= 128, error, "a save log is over 128 bytes"
.assert move_mode >= SV_VEH, error, "sv_copy: a zero-page entry must sit at or above its offset"
.assert veh_y = veh_x + 2, error, "veh_x and veh_y must sit together"
.assert py = px + 1 && pdir = px + 2, error, "px, py, pdir must sit together"

.segment "CODE"

; save game: pick a log and write the game to it (B: don't save)
op_save:
  lda #<save14
  ldx #>save14
  jsr run14
  jmp run_script

; ---------------------------------------------------------------------
; PPU off: a black screen to write on (nametable 0, scroll 0, no people,
; the window colors, faded out). The title, GAME OVER and the ending use
; it. Doesn't switch banks.
blank_screen:
  lda #0
  sta sc_x
  sta sc_y
  sta cam_tx
  sta cam_ty
  lda #CTRL_VAL
  sta sc_ctrl
  lda #MASK_ON
  sta map_mask
  lda #$FF
  ldx #0
:
  sta oam,x
  inx
  bne :-
  jsr bt_cls
  ldx #15
:
  lda bt_pal,x
  sta pal_ram,x
  lda #$0F
  sta pal_ram+16,x
  dex
  bpl :-
  lda #4
  sta fade_lv
  jmp pal_write

; faded out, PPU off: GAME OVER until A or Start, then back to the last
; save (lose_save). From losing a battle or the "game over" step.
game_over:
  ldx #SL_GAMEOVER
  jsr music_slot
  jsr blank_screen
  lda #14
  ldy #11
  jsr ppu_rc
  ldx #0
:
  lda s_gameover,x
  beq :+
  sta PPUDATA
  inx
  bne :-
:
  jsr ppu_on
  lda #1
  jsr fade_to
  jsr wait_as
  lda #0
  jsr fade_to
  jsr ppu_off
  jmp lose_save

; wait for A or Start
wait_as:
  jsr wait_frame
  jsr read_pad
  lda pad_new
  and #$90
  beq wait_as
  rts

; the "game over" step
op_gameover:
  jsr close_box
  lda #0
  jsr fade_to
  jsr ppu_off
  jmp game_over

; the "the end" step (text far ptr): fade to black, type the ending page
; by page (3 lines on rows 11, 13, 15; the exporter centers each line),
; then THE END until A or Start, then the title screen.
op_theend:
  jsr sc_fetch
  sta tx_bank
  jsr sc_fetch
  sta tx_ptr
  jsr sc_fetch
  sta tx_ptr+1
  ldx #SL_THEEND
  jsr music_slot
  jsr close_box
  lda #0
  jsr fade_to
  jsr ppu_off
  jsr blank_screen
  jsr ppu_on
  lda #1
  jsr fade_to
  jsr end_clear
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
  jsr end_char
  jmp @loop
@nl:
  inc t_row
  lda #0
  sta t_col
  jmp @loop
@page:
  jsr wait_button
  jsr end_clear
  jmp @loop
@done:
  jsr wait_button
  jsr end_clear
  lda #<s_theend
  ldx #>s_theend
  jsr bb_cs
  lda #14
  sta pt_r
  lda #12
  sta pt_c
  jsr pr_buf
  jsr wait_frame
  jsr wait_as
  lda #0
  jsr fade_to
  jmp RESET

; A = letter at row 11 + 2 x t_row, column 3 + t_col (a frame per letter,
; spaces are free)
end_char:
  pha
  lda t_row
  asl a
  adc #11
  pha
  lda t_col
  clc
  adc #3
  tay
  pla
  jsr scr_addr
  lda #1
  jsr vb_header
  pla
  pha
  jsr vb_byte
  inc t_col
  pla
  cmp #' '
  beq :+
  jmp wait_frame
:
  rts

; blank the ending's 3 rows; back to the first line
end_clear:
  lda #11
  sta pt_r
@r:
  jsr bb_clear
  ldx #26
  lda #' '
:
  jsr bb_chr
  dex
  bne :-
  lda #3
  sta pt_c
  jsr pr_buf
  jsr wait_frame
  inc pt_r
  inc pt_r
  lda pt_r
  cmp #17
  bne @r
  lda #0
  sta t_row
  sta t_col
  rts

; ---------------------------------------------------------------------
; after losing a battle (from bt_lose, faded out, PPU off). Whatever was
; running (a script, the battle) is dropped: the stack starts over and it
; ends in main_loop.

; GAME OVER was shown: load the log being played, or the title screen if
; there isn't one
lose_save:
  ldx #$FF
  txs
  jsr lose_reset
  ldx sv_cur
  beq @title
  dex
  lda #CODE_BANK
  jsr bankswitch
  jsr sv_ok
  bne @title
  jsr sv_load
  jsr go_saved
  jsr show_map
  jmp main_loop
@title:
  jmp RESET

; wake up at the save spot (where the log being played was saved, or the
; start) with everyone's HP and MP full and half the gold. Everything else
; (levels, items, switches) is kept.
lose_gold:
  ldx #$FF
  txs
  jsr lose_reset
  jsr heal_all
  lda gold
  ora gold+1
  sta sv_t              ; 0: no gold to lose, so no line about it
  lsr gold+1
  ror gold
  ldx sv_cur
  beq @start
  dex
  lda #CODE_BANK
  jsr bankswitch
  jsr sv_ok
  bne @start
  ldy #SV_DATA          ; map, x, y, facing
  lda (ptr),y
  sta map_id
  iny
  lda (ptr),y
  sta px
  iny
  lda (ptr),y
  sta py
  iny
  lda (ptr),y
  sta pdir
  jsr go_saved
  jmp @show
@start:
  jsr go_start
@show:
  jsr show_map
  lda #<s_wake          ; "The party wakes up. / Half the gold is gone."
  ldx #>s_wake
  jsr bb_cs
  lda sv_t
  beq :+
  jsr bb_nl
  lda #<s_halfgold
  ldx #>s_halfgold
  jsr bb_str
:
  jsr say_buf
  lda map_bank
  jsr bankswitch
  jsr close_box
  jmp main_loop

; what a battle or a script left behind. Also loads the map's tiles back
; over the enemies' (PPU off).
lose_reset:
  jsr veh_leave         ; lost in a vehicle: it stays where the battle was
  lda #0
  sta bt_on
  sta box_open
  sta yn_open
  sta spr_hide
  sta moving
  sta step
  sta t_nowait
  lda #$FF
  sta mv_ev
  jmp load_chr

; everyone's HP and MP full, even someone who's down
heal_all:
  ldx #14               ; (the MP arrays sit 12 bytes after the HP ones)
@l:
  lda pm_mhpl,x
  sta pm_hpl,x
  lda pm_mhph,x
  sta pm_hph,x
  dex
  cpx #11
  bne :+
  ldx #2
:
  txa
  bpl @l
  rts

.segment "CODE2"

; ---------------------------------------------------------------------
; the logs

; X = log -> ptr = where it's kept. Keeps X.
sv_addr:
  lda #0
  sta ptr
  txa
  lsr a
  ror ptr
  clc
  adc #>SV_BASE
  sta ptr+1
  rts

; ptr = log -> A = checksum of its data
sv_sum:
  lda #$A5
  ldy #SV_DATA
:
  clc
  adc (ptr),y
  iny
  cpy #SV_END
  bne :-
  rts

; X = log -> Z set if it holds a game (ptr = the log). Keeps X.
sv_ok:
  jsr sv_addr
  ldy #0
  lda (ptr),y
  cmp #'E'
  bne @r
  iny
  lda (ptr),y
  cmp #'Z'
  bne @r
  iny
  lda (ptr),y
  cmp #SV_VER
  bne @r
  ldy #SV_DATA          ; its map must exist
  lda (ptr),y
  cmp sv_maps
  bcs @no
  jsr sv_sum
  ldy #3
  cmp (ptr),y
@r:
  rts
@no:
  lda #1                ; Z clear
  rts

; A = 0: the game -> the log at ptr, 1: the log -> the game
sv_copy:
  sta sv_dir
  ldy #SV_DATA
  ldx #0
@part:
  sty tmp0              ; src = address - Y, so (src),y and (ptr),y
  lda sv_lo,x           ; step together
  sec
  sbc tmp0
  sta src
  lda sv_hi,x
  sbc #0
  sta src+1
  lda sv_len,x
  sta tmp1
@b:
  lda sv_dir
  bne @rd
  lda (src),y
  sta (ptr),y
  jmp @n
@rd:
  lda (ptr),y
  sta (src),y
@n:
  iny
  dec tmp1
  bne @b
  inx
  cpx #8
  bne @part
  rts

; X = log: save the game there and play on in it
sv_save:
  stx sv_k
  inx
  stx sv_cur
  ldx sv_k
  jsr sv_addr
  ldy #0                ; not a game until it's all written
  tya
  sta (ptr),y
  jsr sv_copy
  jsr sv_sum
  ldy #3
  sta (ptr),y
  ldy #2
  lda #SV_VER
  sta (ptr),y
  dey
  lda #'Z'
  sta (ptr),y
  dey
  lda #'E'
  sta (ptr),y
  rts

; X = log: load it
sv_load:
  stx sv_k
  inx
  stx sv_cur
  ldx sv_k
  jsr sv_addr
  lda #1
  jmp sv_copy

; A = length: spaces on the end of bt_buf until it's that long
sv_pad:
  sta sv_t
@l:
  lda bb_i
  cmp sv_t
  bcs @d
  lda #' '
  jsr bb_chr
  jmp @l
@d:
  rts

; X = log -> bt_buf += "LOG 1  ARIN     LV 3" or "LOG 1  EMPTY"
log_text:
  stx sv_k
  lda #<s_log
  ldx #>s_log
  jsr bb_str
  lda sv_k
  clc
  adc #'1'
  jsr bb_chr
  lda #' '
  jsr bb_chr
  jsr bb_chr
  ldx sv_k
  jsr sv_ok
  beq :+
  lda #<s_empty
  ldx #>s_empty
  jmp bb_str
:
  ldx #0
  jsr bb_name
  lda #17
  jsr sv_pad
  lda #<st_l1           ; "LV "
  ldx #>st_l1
  jsr bb_str
  ldx sv_k
  jsr sv_addr
  ldy #SV_LV
  lda (ptr),y
  sta bn_l
  lda #0
  sta bn_h
  jmp bb_num

; the 3 logs, one per row of the window at wn_r0 / wn_c0
log_lines:
  lda #0
  sta sv_k
@l:
  jsr bb_clear
  ldx sv_k
  jsr log_text
  lda sv_k
  clc
  adc wn_r0
  adc #1
  sta pt_r
  lda wn_c0
  clc
  adc #2
  sta pt_c
  jsr pr_buf
  jsr wait_frame
  inc sv_k
  lda sv_k
  cmp #3
  bne @l
  rts

; -> X = the first empty log (0 if they're all used)
sv_free:
  ldx #0
:
  jsr sv_ok
  bne @r
  inx
  cpx #3
  bne :-
  ldx #0
@r:
  rts

; ---------------------------------------------------------------------
; the "save game" step: "Save in which log?" over the 3 logs

save14:
  lda #<s_whichlog
  ldx #>s_whichlog
  jsr prompt
  ldx #WIN_LOGS
  jsr win_open
  jsr log_lines
  ldx #WIN_LOGS
  jsr win_set
  ldy sv_cur            ; the cursor starts on the log being played,
  dey                   ; or the first empty one
  bpl :+
  jsr sv_free
  txa
  tay
:
  lda #3
  jsr menu_keep
  pha
  jsr win_close
  pla
  cmp #$FF
  beq @r
  tax
  jsr sv_save
  lda #<s_saved         ; "Saved in log 2."
  ldx #>s_saved
  jsr bb_cs
  lda sv_cur
  clc
  adc #'0'
  jsr bb_chr
  jsr bb_dot
  jmp say_buf
@r:
  rts

; ---------------------------------------------------------------------
; the title screen. Entered from RESET with the PPU off, the game's name
; in bt_buf and the start-up done. Fades out at the end and leaves the
; PPU off. Returns A = 1 (Z clear) if a log was loaded, 0 for a new game.

title14:
  lda #0
  sta sv_cur
  ldx #0                ; the name's length
:
  lda bt_buf,x
  beq :+
  inx
  cpx #24
  bne :-
:
  stx tl_len
  lda tl_hide           ; no name: hidden, or none
  bne @on
  lda tl_len
  beq @on
  lda tl_pic            ; over a picture: in a box, once the PPU is on
  bne @on
  lda tl_len            ; on black: centered on row 10
  eor #$FF
  sec
  adc #32
  lsr a
  tay
  lda #10
  jsr ppu_rc
  ldx #0
:
  cpx tl_len
  beq @on
  lda bt_buf,x
  sta PPUDATA
  inx
  bne :-
@on:
  jsr ppu_on
  lda tl_pic
  beq :+
  lda tl_hide
  bne :+
  lda tl_len
  beq :+
  jsr tl_name
:

  lda #1                ; CONTINUE only if a log holds a game
  sta tl_n
  ldx #2
@any:
  jsr sv_ok
  bne :+
  lda #2
  sta tl_n
:
  dex
  bpl @any
  ldx #WIN_TMENU
  jsr tl_open
  ldy #0
  lda tl_n
  cmp #2
  bne :+
  lda #<s_cont
  ldx #>s_cont
  jsr win_item
  ldy #1
:
  lda #<s_newg
  ldx #>s_newg
  jsr win_item
  lda #1
  jsr fade_to
  lda #0
  sta mn_sel

@menu:
  ldx #WIN_TMENU
  jsr win_set
  lda tl_n
  sta mn_n
  lda #0
  sta mn_cancel
  jsr menu_go
  ldx tl_n
  dex
  stx tmp0
  cmp tmp0
  bne @logs
  lda #0                ; NEW GAME
  beq @leave

@logs:                  ; CONTINUE: which log?
  ldx #WIN_TLOGS
  jsr tl_open
  jsr log_lines
  ldx #0                ; the cursor starts on the first one used
:
  jsr sv_ok
  beq :+
  inx
  cpx #2
  bne :-
:
  txa
  tay
@pick:
  lda #3
  jsr menu_keep
  cmp #$FF
  beq @back
  tax
  jsr sv_ok
  beq :+
  ldy mn_sel            ; an empty log: pick again
  jmp @pick
:
  jsr sv_load
  lda #1
  bne @leave
@back:
  jsr tl_close
  lda #0
  sta mn_sel
  beq @menu

@leave:
  pha
  lda #0
  jsr fade_to
  jsr ppu_off
  pla
  rts

; X = window: open it on the title screen. Over a picture it's a normal
; window (closing it puts the picture back); on black, tl_box.
tl_open:
  lda tl_pic
  beq :+
  jmp win_open
:
  jsr win_set
  lda #1
  jmp tl_box
; close the window at wn_r0..wn_c1
tl_close:
  lda tl_pic
  beq :+
  jmp win_close
:
  lda #0
  jmp tl_box

; the name in a box over the picture: rows 8-11, the name on row 9, as
; wide as the name + 4, rounded up to 4 so the box's corners sit on the
; 16-pixel palette grid (see win_open)
tl_name:
  lda #8
  sta wn_r0
  lda #11
  sta wn_r1
  lda tl_len
  clc
  adc #7
  and #$FC
  sta tl_c              ; width
  eor #$FF
  sec
  adc #32
  lsr a
  sta wn_c0
  clc
  adc tl_c
  sec
  sbc #1
  sta wn_c1
  lda #1
  jsr win_draw
  lda #9
  sta pt_r
  lda tl_len
  eor #$FF
  sec
  adc #32
  lsr a
  sta pt_c
  jsr pr_buf
  jmp wait_frame

; A = 1: draw a box at wn_r0..wn_r1 x wn_c0..wn_c1 (no map behind it, so
; not win_open), 0: blank it out. PPU on.
tl_box:
  sta tl_mode
  lda wn_r0
  sta wn_r
@row:
  jsr bb_clear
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
  lda wn_c0
  sta tl_c
@col:
  lda tl_mode
  beq @sp
  lda tl_c
  cmp wn_c0
  beq @l
  cmp wn_c1
  beq @r
  lda box_m-1,x
  bne @put
@l:
  lda box_l-1,x
  bne @put
@r:
  lda box_r-1,x
  bne @put
@sp:
  lda #T_SPACE
@put:
  jsr bb_chr
  lda tl_c
  inc tl_c
  cmp wn_c1
  bne @col
  lda wn_r
  sta pt_r
  lda wn_c0
  sta pt_c
  jsr pr_buf
  jsr wait_frame
  lda wn_r
  inc wn_r
  cmp wn_r1
  bne @row
  rts

sv_lo:  .byte <map_id, <px, <pm_hpl, <inv, <switches, <vars, <move_mode, <veh_x
sv_hi:  .byte >map_id, >px, >pm_hpl, >inv, >switches, >vars, >move_mode, >veh_x
sv_len: .byte 1, 3, SV_PARTY, 24, 16, 16, 1, 4
s_log:   .byte "LOG ",0
s_empty: .byte "EMPTY",0
s_cont:  .byte "CONTINUE",0
s_newg:  .byte "NEW GAME",0
s_whichlog: .byte "Save in which log?",0
s_saved: .byte "Saved in log ",0

.segment "RODATA"
s_wake:     .byte "The party wakes up.",0
s_halfgold: .byte "Half the gold is gone.",0
s_theend:   .byte "THE END",0
