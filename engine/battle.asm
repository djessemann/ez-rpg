; =====================================================================
; battle.asm — Dragon Quest-style first-person battles. Included at the
; end of engine.asm (same fixed bank). Layout of the battle screen, in
; tiles (nametable 0, scroll 0,0):
;   rows 2-7    three status boxes (name, HP, MP, level)
;   rows 8-19   the enemy picture, centred (palette 1)
;   rows 20-27  the message box (the same spot as the map's text box, so
;               put_char and wait_button work unchanged with the camera
;               at 0,0)
; The enemy's pieces replace the map art in BG tiles $80-$FF; the map art
; is loaded back afterwards. See docs/DATA_FORMAT.md, "Battles".
; =====================================================================

.segment "BSS"
pm_hpl:    .res 3       ; party: HP, max HP, MP, max MP (16-bit, lo/hi)
pm_hph:    .res 3
pm_mhpl:   .res 3
pm_mhph:   .res 3
pm_mpl:    .res 3
pm_mph:    .res 3
pm_mmpl:   .res 3
pm_mmph:   .res 3
pm_str:    .res 3
pm_agi:    .res 3
pm_def:    .res 3
pm_lv:     .res 3
pm_xpl:    .res 3
pm_xph:    .res 3
gold:      .res 2
en_rec:    .res 32      ; the enemy's record (HP counts down here)
bt_cmd:    .res 3       ; each member's choice: 0 fight, 1 run
bt_ord:    .res 4       ; who acts, in turn order: 0-2 members, 3 the enemy
bt_spd:    .res 4
bt_buf:    .res 28      ; the message being built, 0-ended
bb_i:      .res 1
bn_l:      .res 1
bn_h:      .res 1
bn_dig:    .res 1
bn_any:    .res 1
rb_n:      .res 1
rb_r:      .res 1
rng:       .res 2
bt_k:      .res 1       ; member being worked on
bt_who:    .res 1       ; turn: who acts
bt_tgt:    .res 1
bt_dmg:    .res 1
bt_sel:    .res 1
bt_save:   .res 6       ; map scroll and mask, restored after
bt_lay:    .res 3       ; far ptr to the picture's layout
bt_r0:     .res 1       ; picture's top row and left column on screen
bt_c0:     .res 1
bt_m:      .res 1       ; status box being drawn, and its column
bt_c:      .res 1
bb_t:      .res 1
bb_pad:    .res 1
bt_on:     .res 1       ; 1 while a battle is on (tests and playtest tools read it)

EN_HPL  = en_rec+0
EN_HPH  = en_rec+1
EN_ATK  = en_rec+2
EN_DEF  = en_rec+3
EN_AGI  = en_rec+4
EN_XPL  = en_rec+5
EN_XPH  = en_rec+6
EN_GL   = en_rec+7
EN_GH   = en_rec+8
EN_W    = en_rec+9
EN_H    = en_rec+10
EN_PAL  = en_rec+11     ; 3 colors
EN_PIC  = en_rec+14     ; far ptr
EN_NAME = en_rec+17     ; 9 bytes

.segment "CODE"

; Party stats from the header (level 1 starting stats). Called at reset.
party_init:
  lda #0
  jsr bankswitch
  ldx #0
  ldy #0
@m:
  lda H_STATS,y
  sta pm_hpl,x
  sta pm_mhpl,x
  lda H_STATS+1,y
  sta pm_hph,x
  sta pm_mhph,x
  lda H_STATS+2,y
  sta pm_mpl,x
  sta pm_mmpl,x
  lda H_STATS+3,y
  sta pm_mph,x
  sta pm_mmph,x
  lda H_STATS+4,y
  sta pm_str,x
  lda H_STATS+5,y
  sta pm_agi,x
  lda H_STATS+6,y
  sta pm_def,x
  lda H_STATS+7,y
  sta pm_lv,x
  tya
  clc
  adc #8
  tay
  inx
  cpx #3
  bne @m
  lda #$A5
  sta rng
  rts

; script step: start battle (enemy number)
op_battle:
  jsr close_box
  jsr sc_fetch
  jsr battle
  jmp run_script

; ---------------------------------------------------------------------
; A = enemy number. Returns after a win or running away. A loss goes to
; the game-over screen and restarts the game.
battle:
  pha
  lda frame             ; mix the frame count into the random numbers
  eor rng+1
  sta rng+1
  ora rng
  bne :+
  inc rng
:
  lda #1
  sta bt_on
  lda #0
  jsr fade_to
  jsr ppu_off
  pla
  jsr bt_load
  ; the map's scroll, camera and mask, back after the battle
  lda sc_x
  sta bt_save
  lda sc_y
  sta bt_save+1
  lda sc_ctrl
  sta bt_save+2
  lda cam_tx
  sta bt_save+3
  lda cam_ty
  sta bt_save+4
  lda map_mask
  sta bt_save+5
  lda #0
  sta sc_x
  sta sc_y
  sta cam_tx
  sta cam_ty
  lda #CTRL_VAL
  sta sc_ctrl
  lda #MASK_ON
  sta map_mask
  lda #$FF              ; no sprites in battle
  ldx #0
:
  sta oam,x
  inx
  bne :-
  jsr bt_screen
  jsr bt_palettes
  jsr ppu_on
  ldx #0
:
  jsr bt_status
  jsr wait_frame
  ldx bt_m
  inx
  cpx #3
  bne :-
  lda #1
  jsr fade_to
  lda #0
  sta t_row
  jsr bb_clear
  jsr bb_enemy
  lda #<s_appears
  ldx #>s_appears
  jsr bb_str
  jsr bt_say

@round:
  jsr bt_commands
  lda bt_cmd            ; run? (the menu stops asking once someone runs)
  ora bt_cmd+1
  ora bt_cmd+2
  beq @fight
  jsr bb_clear
  jsr bb_party
  lda #<s_runs
  ldx #>s_runs
  jsr bb_str
  jsr bt_say
  lda #192              ; 3 in 4 tries work
  jsr rand_below
  cmp #48
  bcc @blocked
  jmp bt_end
@blocked:
  jsr bb_clear
  lda #<s_blocked
  ldx #>s_blocked
  jsr bb_str
  jsr bt_say
  jsr bt_enemy_turn
  bcc @round
  jmp bt_lose
@fight:
  jsr bt_order
  lda #0
  sta bt_k
@turn:
  ldx bt_k
  lda bt_ord,x
  sta bt_who
  cmp #3
  beq @en
  tax
  jsr alive
  beq @next
  jsr bt_attack
  bcc @next
  jmp bt_win
@en:
  jsr bt_enemy_turn
  bcc @next
  jmp bt_lose
@next:
  inc bt_k
  lda bt_k
  cmp #4
  bne @turn
  jmp @round

; X = member -> Z set if they're down (0 HP)
alive:
  lda pm_hpl,x
  ora pm_hph,x
  rts

; Each member still standing picks FIGHT or RUN.
bt_commands:
  lda #0
  sta bt_cmd
  sta bt_cmd+1
  sta bt_cmd+2
  sta bt_k
@m:
  ldx bt_k
  jsr alive
  bne :+
  jmp @next
:
  jsr bt_clear
  jsr bb_clear
  ldx bt_k
  jsr bb_name
  jsr bt_line
  lda #1
  sta t_row
  lda #2
  sta t_col
  lda #<s_fight
  ldx #>s_fight
  jsr put_rom
  lda #2
  sta t_row
  lda #2
  sta t_col
  lda #<s_run
  ldx #>s_run
  jsr put_rom
  lda #0
  sta bt_sel
@draw:                  ; cursor next to the choice, space next to the other
  lda #1
  sta t_row
  lda #0
  sta t_col
  lda bt_sel
  bne :+
  lda #T_CURSOR
  bne :++
:
  lda #T_SPACE
:
  jsr put_char
  lda #2
  sta t_row
  lda #0
  sta t_col
  lda bt_sel
  beq :+
  lda #T_CURSOR
  bne :++
:
  lda #T_SPACE
:
  jsr put_char
@wait:
  jsr wait_frame
  jsr read_pad
  lda pad_new
  and #$0C              ; up or down
  beq :+
  lda bt_sel
  eor #1
  sta bt_sel
  jmp @draw
:
  lda pad_new
  and #$80
  beq @wait
  ldx bt_k
  lda bt_sel
  sta bt_cmd,x
  bne @done             ; running: the others don't need to choose
@next:
  inc bt_k
  lda bt_k
  cmp #3
  beq @done
  jmp @m
@done:
  jmp bt_clear

; Turn order: everyone's agility/2 plus a random part up to agility/2,
; fastest first. Members who are down still get a place (and skip it).
bt_order:
  ldx #0
@s:
  stx bt_k
  cpx #3
  bne :+
  lda EN_AGI
  jmp :++
:
  lda pm_agi,x
:
  lsr a
  sta bt_dmg
  clc
  adc #1
  jsr rand_below
  clc
  adc bt_dmg
  ldx bt_k
  sta bt_spd,x
  txa
  sta bt_ord,x
  inx
  cpx #4
  bne @s
  ; sort (4 entries: a few passes of swaps)
  ldy #3
@pass:
  ldx #0
@cmp:
  lda bt_spd,x
  cmp bt_spd+1,x
  bcs @ok
  pha
  lda bt_spd+1,x
  sta bt_spd,x
  pla
  sta bt_spd+1,x
  lda bt_ord,x
  pha
  lda bt_ord+1,x
  sta bt_ord,x
  pla
  sta bt_ord+1,x
@ok:
  inx
  cpx #3
  bne @cmp
  dey
  bne @pass
  rts

; Member bt_who attacks the enemy. C set if the enemy is defeated.
bt_attack:
  jsr bb_clear
  ldx bt_who
  jsr bb_name
  lda #<s_attacks
  ldx #>s_attacks
  jsr bb_str
  jsr bt_say
  ldx bt_who
  lda pm_str,x
  ldx EN_DEF
  jsr calc_dmg
  sta bt_dmg
  jsr bb_clear
  lda bt_dmg
  bne :+
  lda #<s_miss
  ldx #>s_miss
  jsr bb_str
  jsr bt_say
  clc
  rts
:
  jsr bb_enemy
  lda #<s_takes
  ldx #>s_takes
  jsr bb_str
  jsr bb_dmg
  jsr bt_say
  lda EN_HPL
  sec
  sbc bt_dmg
  sta EN_HPL
  lda EN_HPH
  sbc #0
  sta EN_HPH
  bcc @dead
  ora EN_HPL
  beq @dead
  clc
  rts
@dead:
  lda #0
  sta EN_HPL
  sta EN_HPH
  sec
  rts

; The enemy attacks someone still standing. C set if everyone is down.
bt_enemy_turn:
@pick:
  lda #3
  jsr rand_below
  tax
  jsr alive
  beq @pick
  stx bt_tgt
  jsr bb_clear
  jsr bb_enemy
  lda #<s_attacks
  ldx #>s_attacks
  jsr bb_str
  jsr bt_say
  ldx bt_tgt
  lda pm_def,x
  tax
  lda EN_ATK
  jsr calc_dmg
  sta bt_dmg
  jsr bb_clear
  ldx bt_tgt
  jsr bb_name
  lda bt_dmg
  bne :+
  lda #<s_dodges
  ldx #>s_dodges
  jsr bb_str
  jsr bt_say
  clc
  rts
:
  lda #<s_takes
  ldx #>s_takes
  jsr bb_str
  jsr bb_dmg
  jsr bt_say
  ldx bt_tgt
  lda pm_hpl,x
  sec
  sbc bt_dmg
  sta pm_hpl,x
  lda pm_hph,x
  sbc #0
  sta pm_hph,x
  bcs :+
  lda #0
  sta pm_hpl,x
  sta pm_hph,x
:
  jsr bt_status
  jsr wait_frame
  ldx bt_tgt
  jsr alive
  bne @ok
  jsr bb_clear
  ldx bt_tgt
  jsr bb_name
  lda #<s_falls
  ldx #>s_falls
  jsr bb_str
  jsr bt_say
  ldx #0                ; everyone down?
  jsr alive
  bne @ok
  inx
  jsr alive
  bne @ok
  inx
  jsr alive
  bne @ok
  sec
  rts
@ok:
  clc
  rts

; A = attack, X = defense -> A = damage. Base = attack - defense/2; damage
; is a random amount from base/4 to base/2. A weak hit does 0 or 1.
calc_dmg:
  sta tmp0
  txa
  lsr a
  sta tmp1
  lda tmp0
  sec
  sbc tmp1
  bcc @weak
  beq @weak
  sta tmp0
  lsr a
  lsr a
  sta tmp1              ; low end
  lda tmp0
  lsr a
  sec
  sbc tmp1
  clc
  adc #1                ; how many amounts are possible
  jsr rand_below
  clc
  adc tmp1
  rts
@weak:
  lda #2
  jmp rand_below

; ---------------------------------------------------------------------
; win, lose, end

bt_win:
  jsr bb_clear
  jsr bb_enemy
  lda #<s_defeated
  ldx #>s_defeated
  jsr bb_str
  jsr bt_say
  ; the picture disappears, one row a frame
  ldx #0
@row:
  stx bt_k
  txa
  clc
  adc bt_r0
  ldy bt_c0
  jsr scr_addr
  lda EN_W
  jsr vb_header
  ldx EN_W
:
  lda #0
  jsr vb_byte
  dex
  bne :-
  jsr wait_frame
  ldx bt_k
  inx
  cpx EN_H
  bne @row
  ; XP for everyone still standing, gold for the party
  ldx #2
@xp:
  jsr alive
  beq :+
  lda pm_xpl,x
  clc
  adc EN_XPL
  sta pm_xpl,x
  lda pm_xph,x
  adc EN_XPH
  sta pm_xph,x
  bcc :+
  lda #$FF
  sta pm_xpl,x
  sta pm_xph,x
:
  dex
  bpl @xp
  lda gold
  clc
  adc EN_GL
  sta gold
  lda gold+1
  adc EN_GH
  sta gold+1
  bcc :+
  lda #$FF
  sta gold
  sta gold+1
:
  jsr bb_clear
  lda #<s_gets
  ldx #>s_gets
  jsr bb_str
  lda EN_XPL
  sta bn_l
  lda EN_XPH
  sta bn_h
  jsr bb_num
  lda #<s_xp
  ldx #>s_xp
  jsr bb_str
  jsr bt_say
  lda EN_GL
  ora EN_GH
  beq :+
  jsr bb_clear
  lda #<s_and
  ldx #>s_and
  jsr bb_str
  lda EN_GL
  sta bn_l
  lda EN_GH
  sta bn_h
  jsr bb_num
  lda #<s_gold
  ldx #>s_gold
  jsr bb_str
  jsr bt_say
:
  jsr wait_button
; back to the map, exactly as it was
bt_end:
  lda #0
  jsr fade_to
  jsr ppu_off
  lda bt_save
  sta sc_x
  lda bt_save+1
  sta sc_y
  lda bt_save+2
  sta sc_ctrl
  lda bt_save+3
  sta cam_tx
  lda bt_save+4
  sta cam_ty
  lda bt_save+5
  sta map_mask
  jsr load_chr
  lda map_bank
  jsr bankswitch
  jsr load_looks
  jsr load_palettes
  jsr draw_full
  jsr build_oam
  jsr ppu_on
  lda #0
  sta bt_on
  lda #1
  jmp fade_to

bt_lose:
  jsr bb_clear
  lda #<s_allfall
  ldx #>s_allfall
  jsr bb_str
  jsr bt_say
  jsr wait_button
  lda #0
  jsr fade_to
  jsr ppu_off
  jsr bt_cls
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
@w:
  jsr wait_frame
  jsr read_pad
  lda pad_new
  and #$90              ; A or Start
  beq @w
  jmp RESET

; ---------------------------------------------------------------------
; screen setup (PPU off)

; A = enemy number: its record -> en_rec, its pieces -> BG tiles $80+.
bt_load:
  sta tmp0
  lda #0
  sta tmp1
  ldx #5                ; x32
:
  asl tmp0
  rol tmp1
  dex
  bne :-
  lda #0
  jsr bankswitch
  lda H_ENEMIES+1
  clc
  adc tmp0
  sta ptr
  lda H_ENEMIES+2
  adc tmp1
  sta ptr+1
  lda H_ENEMIES
  jsr bankswitch
  ldy #31
:
  lda (ptr),y
  sta en_rec,y
  dey
  bpl :-
  lda EN_PIC+1
  sta ptr
  lda EN_PIC+2
  sta ptr+1
  lda EN_PIC
  jsr bankswitch
  ldy #0
  lda (ptr),y           ; piece count
  tax
  inc ptr
  bne :+
  inc ptr+1
:
  bit PPUSTATUS
  lda #$08
  sta PPUADDR
  lda #$00
  sta PPUADDR
  cpx #0
  beq @lay
@t:
  ldy #0
:
  lda (ptr),y
  sta PPUDATA
  iny
  cpy #16
  bne :-
  lda ptr
  clc
  adc #16
  sta ptr
  bcc :+
  inc ptr+1
:
  dex
  bne @t
@lay:
  lda EN_PIC
  sta bt_lay
  lda ptr
  sta bt_lay+1
  lda ptr+1
  sta bt_lay+2
  ; centred: column (32 - w) / 2, row 8 + (12 - h) / 2
  lda #32
  sec
  sbc EN_W
  lsr a
  sta bt_c0
  lda #12
  sec
  sbc EN_H
  lsr a
  clc
  adc #8
  sta bt_r0
  rts

; nametable 0 blank, attributes 0
bt_cls:
  bit PPUSTATUS
  lda #$20
  sta PPUADDR
  lda #$00
  sta PPUADDR
  ldx #4
  ldy #0
  lda #0
:
  sta PPUDATA
  iny
  bne :-
  dex
  bne :-
  rts

bt_screen:
  jsr bt_cls
  ; rows 8-19 use palette 1 (the enemy's colors)
  bit PPUSTATUS
  lda #$23
  sta PPUADDR
  lda #$D0
  sta PPUADDR
  lda #$55
  ldx #24
:
  sta PPUDATA
  dex
  bne :-
  ; three status boxes, rows 2-7, and the message box, rows 20-27
  lda #1
  sta tmp2
@sb:
  lda #2
  sta tmp3
  lda #10
  sta tmp4
  jsr bt_box
  lda tmp2
  clc
  adc #10
  sta tmp2
  cmp #31
  bne @sb
  lda #1
  sta tmp2
  lda #20
  sta tmp3
  lda #30
  sta tmp4
  jsr bt_box
  ; the picture
  lda bt_lay
  jsr bankswitch
  lda bt_lay+1
  sta ptr
  lda bt_lay+2
  sta ptr+1
  lda bt_r0
  sta tmp3
  ldx EN_H
@pr:
  lda tmp3
  ldy bt_c0
  jsr ppu_rc
  ldy #0
:
  lda (ptr),y
  sta PPUDATA
  iny
  cpy EN_W
  bne :-
  tya
  clc
  adc ptr
  sta ptr
  bcc :+
  inc ptr+1
:
  inc tmp3
  dex
  bne @pr
  lda #0
  jmp bankswitch

; box at column tmp2, top row tmp3, width tmp4, 6 rows (status) or 8
; (message box: when the top row is 20)
bt_box:
  lda tmp3
  ldy tmp2
  jsr ppu_rc
  lda #1
  ldx #2
  ldy #3
  jsr bt_brow
  lda #6                ; rows inside
  ldx tmp3
  cpx #20
  bne :+
  lda #8
:
  sec
  sbc #2
  sta tmp5
  ldx tmp3
@m:
  inx
  txa
  pha
  ldy tmp2
  jsr ppu_rc
  lda #4
  ldx #0
  ldy #5
  jsr bt_brow
  pla
  tax
  dec tmp5
  bne @m
  inx
  txa
  ldy tmp2
  jsr ppu_rc
  lda #6
  ldx #7
  ldy #8
; A = left tile, X = middle tile, Y = right tile; width tmp4
bt_brow:
  sta PPUDATA
  stx tmp0
  ldx tmp4
  dex
  dex
  lda tmp0
:
  sta PPUDATA
  dex
  bne :-
  sty PPUDATA
  rts

; A = row, Y = column of nametable 0 -> PPUADDR
ppu_rc:
  pha
  lsr a
  lsr a
  lsr a
  ora #$20
  bit PPUSTATUS
  sta PPUADDR
  pla
  and #7
  asl a
  asl a
  asl a
  asl a
  asl a
  sty tmp0
  ora tmp0
  sta PPUADDR
  rts

; palette 0: windows (black, grays, white); palette 1: the enemy
bt_palettes:
  ldx #15
:
  lda bt_pal,x
  sta pal_ram,x
  dex
  bpl :-
  lda EN_PAL
  sta pal_ram+5
  lda EN_PAL+1
  sta pal_ram+6
  lda EN_PAL+2
  sta pal_ram+7
  jmp pal_write

; ---------------------------------------------------------------------
; status boxes (PPU on, through the VRAM buffer)

; X = member: name, HP, MP and level in their box
bt_status:
  stx bt_m
  txa
  asl a
  sta tmp2
  asl a
  asl a
  clc
  adc tmp2
  adc #2                ; column = member*10 + 2
  sta bt_c
  jsr bb_clear
  ldx bt_m
  jsr bb_name
  lda #3
  jsr bt_qline
  ldx bt_m
  lda pm_hpl,x
  sta bn_l
  lda pm_hph,x
  sta bn_h
  lda #<s_hp
  ldx #>s_hp
  jsr bt_stat
  lda #4
  jsr bt_qline
  ldx bt_m
  lda pm_mpl,x
  sta bn_l
  lda pm_mph,x
  sta bn_h
  lda #<s_mp
  ldx #>s_mp
  jsr bt_stat
  lda #5
  jsr bt_qline
  ldx bt_m
  lda pm_lv,x
  sta bn_l
  lda #0
  sta bn_h
  lda #<s_lv
  ldx #>s_lv
  jsr bt_stat
  lda #6
; A = row: queue bt_buf, padded to 8, at column bt_c
bt_qline:
  pha
:
  lda bb_i
  cmp #8
  bcs :+
  lda #T_SPACE
  jsr bb_chr
  jmp :-
:
  pla
  ldy bt_c
  jsr scr_addr
  lda #8
  jsr vb_header
  ldx #0
:
  lda bt_buf,x
  jsr vb_byte
  inx
  cpx #8
  bne :-
  rts

; label (A/X) then 3 spaces then bn_l/h right-aligned in 3
bt_stat:
  pha
  txa
  pha
  jsr bb_clear
  pla
  tax
  pla
  jsr bb_str
  lda #T_SPACE
  jsr bb_chr
  jsr bb_chr
  jsr bb_chr
  jmp bb_num3

; ---------------------------------------------------------------------
; message box

; clear the 3 text lines
bt_clear:
  lda #0
  sta tmp2
@l:
  lda tmp2
  asl a
  clc
  adc #21
  ldy #3
  jsr scr_addr
  lda #26
  jsr vb_header
  ldx #26
:
  lda #T_SPACE
  jsr vb_byte
  dex
  bne :-
  inc tmp2
  lda tmp2
  cmp #3
  bne @l
  lda #0
  sta t_row
  sta t_col
  jmp wait_frame

; print bt_buf on the next line (clearing the box when it's full), then
; pause a moment (shorter while A is held)
bt_say:
  lda t_row
  cmp #3
  bcc :+
  jsr bt_clear
:
  jsr bt_line
  ldx #24
  lda pad
  and #$80
  beq :+
  ldx #6
:
  jsr wait_frame
  dex
  bne :-
  rts

; print bt_buf at t_row, letter by letter; next line
bt_line:
  lda #0
  sta t_col
  sta bt_sel
@c:
  ldx bt_sel
  lda bt_buf,x
  beq @d
  jsr put_char
  jsr wait_frame
  inc bt_sel
  bne @c
@d:
  inc t_row
  rts

; A/X = 0-ended string (fixed bank): print at t_row, t_col
put_rom:
  sta src
  stx src+1
  ldy #0
:
  lda (src),y
  beq :+
  sty bb_t
  jsr put_char
  ldy bb_t
  iny
  bne :-
:
  rts

; ---------------------------------------------------------------------
; building messages in bt_buf

bb_clear:
  lda #0
  sta bb_i
  sta bt_buf
  rts

; A = letter. Keeps X.
bb_chr:
  ldy bb_i
  cpy #26
  bcs :+
  sta bt_buf,y
  iny
  sty bb_i
  pha
  lda #0
  sta bt_buf,y
  pla
:
  rts

; A/X = 0-ended string in the fixed bank
bb_str:
  sta src
  stx src+1
  ldy #0
@l:
  lda (src),y
  beq @d
  sty bb_t
  jsr bb_chr
  ldy bb_t
  iny
  bne @l
@d:
  rts

; X = member: their name (header, bank 0)
bb_name:
  lda #0
  jsr bankswitch
  txa
  asl a
  asl a
  asl a
  sta tmp0
  txa
  clc
  adc tmp0              ; x9
  tax
  ldy #9
:
  lda H_NAME,x
  beq :+
  sty tmp1
  jsr bb_chr
  ldy tmp1
  inx
  dey
  bne :-
:
  rts

bb_enemy:
  ldx #0
:
  lda EN_NAME,x
  beq :+
  jsr bb_chr
  inx
  cpx #8
  bne :-
:
  rts

; "the party" = the leader's name and friends
bb_party:
  lda #<s_party
  ldx #>s_party
  jmp bb_str

; bt_dmg as a number, then " damage."
bb_dmg:
  lda bt_dmg
  sta bn_l
  lda #0
  sta bn_h
  jsr bb_num
  lda #<s_damage
  ldx #>s_damage
  jmp bb_str

; bn_l/bn_h as a number, no leading zeros
bb_num:
  lda #0
  sta bb_pad
  ldx #0
  beq bn_go
; ... right-aligned in 3 places (up to 999)
bb_num3:
  lda #1
  sta bb_pad
  ldx #2
bn_go:
  lda #0
  sta bn_any
@d:
  lda #0
  sta bn_dig
@s:
  lda bn_l
  sec
  sbc pow_lo,x
  tay
  lda bn_h
  sbc pow_hi,x
  bcc @nd
  sta bn_h
  sty bn_l
  inc bn_dig
  bne @s
@nd:
  lda bn_dig
  bne @put
  lda bn_any
  bne @put
  cpx #4
  beq @put
  lda bb_pad
  beq @skip
  lda #T_SPACE
  jsr bb_chr
  jmp @skip
@put:
  lda bn_dig
  ora #$30
  jsr bb_chr
  inc bn_any
@skip:
  inx
  cpx #5
  bne @d
  rts

; ---------------------------------------------------------------------
; random numbers

; A = n (1-255) -> A = a random number 0..n-1. Clobbers X.
rand_below:
  sta rb_n
  jsr rand8
  sta rb_r
  lda #0
  ldx #8
  lsr rb_r
@l:
  bcc :+
  clc
  adc rb_n
:
  ror a
  ror rb_r
  dex
  bne @l
  rts

; 16-bit Galois LFSR -> A. Clobbers X.
rand8:
  lda rng
  ldx #8
@l:
  asl a
  rol rng+1
  bcc :+
  eor #$39
:
  dex
  bne @l
  sta rng
  rts

.segment "RODATA"
bt_pal:     .byte $0F,$00,$10,$30, $0F,$0F,$0F,$0F, $0F,$00,$10,$30, $0F,$00,$10,$30
pow_lo:     .byte <10000, <1000, <100, <10, <1
pow_hi:     .byte >10000, >1000, >100, >10, >1
s_appears:  .byte " appears!",0
s_attacks:  .byte " attacks!",0
s_takes:    .byte " takes ",0
s_damage:   .byte " damage.",0
s_miss:     .byte "A miss! No damage.",0
s_dodges:   .byte " dodges!",0
s_falls:    .byte " falls.",0
s_defeated: .byte " is defeated!",0
s_gets:     .byte "The party gets ",0
s_xp:       .byte " XP.",0
s_and:      .byte "And ",0
s_gold:     .byte " gold.",0
s_party:    .byte "The party",0
s_runs:     .byte " runs away...",0
s_blocked:  .byte "But it can't get away!",0
s_allfall:  .byte "Everyone has fallen...",0
s_gameover: .byte "GAME OVER",0
s_fight:    .byte "FIGHT",0
s_run:      .byte "RUN",0
s_hp:       .byte "HP",0
s_mp:       .byte "MP",0
s_lv:       .byte "LV",0
