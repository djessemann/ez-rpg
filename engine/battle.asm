; =====================================================================
; battle.asm — Dragon Quest-style first-person battles. Included at the
; end of engine.asm (same fixed bank). Layout of the battle screen, in
; tiles (nametable 0, scroll 0,0):
;   rows 2-7    three status boxes (name, HP, MP, level)
;   rows 8-19   the enemies, side by side, standing on row 19
;   rows 20-27  the message box (the same spot as the map's text box, so
;               put_char and wait_button work unchanged with the camera
;               at 0,0)
; A battle is against a group: up to 4 enemies of up to 3 kinds. Each
; kind gets its own BG palette (1-3) and its pieces are loaded one kind
; after another into BG tiles $80-$FF; the map art is loaded back
; afterwards. See docs/DATA_FORMAT.md, "Battles".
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
pm_cls:    .res 3       ; class (for stats when leveling up)
gold:      .res 2
rng:       .res 2
zn_kind:   .res 1       ; this map's random battles: 0 none, 1 one zone, 2 painted
zn_a:      .res 1       ; ... the zone, or a far ptr to the painted squares
zn_b:      .res 1
zn_c:      .res 1
zn_bw:     .res 1       ; squares across (8 tiles each)
bt_on:     .res 1       ; 1 while a battle is on (tests and playtest tools read it)

; Working memory for battles, in cartridge RAM (see nes.cfg).
.segment "BWRAM"
en_rec:    .res 32      ; the enemy record being loaded
; each kind of enemy in the group (up to 3)
ty_id:     .res 3       ; enemy number
ty_hpl:    .res 3
ty_hph:    .res 3
ty_atk:    .res 3
ty_def:    .res 3
ty_agi:    .res 3
ty_xpl:    .res 3
ty_xph:    .res 3
ty_gl:     .res 3
ty_gh:     .res 3
ty_w:      .res 3       ; picture size in tiles
ty_h:      .res 3
ty_base:   .res 3       ; tile number of piece 0 (layout pieces are 1-based)
ty_lb:     .res 3       ; far pointer to the picture's layout: bank, lo, hi
ty_ll:     .res 3
ty_lh:     .res 3
ty_cnt:    .res 3       ; how many of this kind are in the group
ty_pal:    .res 9       ; 3 colors each
ty_name:   .res 27      ; 9 bytes each
; each enemy (up to 4)
in_type:   .res 4       ; which kind (0-2)
in_hpl:    .res 4       ; HP left
in_hph:    .res 4
in_col:    .res 4       ; picture's left column and top row on screen
in_row:    .res 4
in_let:    .res 4       ; letter after the name when a kind repeats, or 0
bt_nty:    .res 1       ; kinds
bt_nen:    .res 1       ; enemies
bt_tile:   .res 1
bt_cp:     .res 16      ; palette of each 2-column strip of the enemy area
bt_cmd:    .res 3       ; each member's choice: 0 fight, 1 spell, 2 run, 3 item
bt_tg:     .res 3       ; ... who they attack or cast on
bt_sp:     .res 3       ; ... and which spell (or item)
bt_run:    .res 1       ; someone picked RUN
bt_norun:  .res 1       ; 1: this battle can't be run from (a script's choice)
bt_sl:     .res 6       ; spell menu: the spells shown, and how many
bt_sn:     .res 1
bt_spl:    .res 1
bt_aj:     .res 1
gm_r:      .res 1       ; menu's first row
sp_rec:    .res 12      ; the spell being cast: MP, kind, power, name (9)
ty_spl:    .res 3       ; each kind's spell + 1 (0: none), and how often (in 4)
ty_sch:    .res 3
bt_tl:     .res 4       ; target menu: the enemy in each slot
bt_tn:     .res 1       ; ... and how many slots
bt_ord:    .res 7       ; who acts, in turn order: 0-2 members, 3+ enemies
bt_spd:    .res 7
bt_n:      .res 1       ; how many can act (3 + enemies)
bt_buf:    .res 56      ; the message being built, 0-ended
bt_brk:    .res 1       ; where its second line starts (0: one line)
bt_e1:     .res 1       ; ... and where its first line ends
bb_i:      .res 1
bn_l:      .res 1
bn_h:      .res 1
bn_dig:    .res 1
bn_any:    .res 1
rb_n:      .res 1
rb_r:      .res 1
bt_k:      .res 1       ; member or turn being worked on
bt_who:    .res 1       ; turn: who acts
bt_ei:     .res 1       ; enemy acting
bt_e:      .res 1
bt_tgt:    .res 1
bt_dmg:    .res 1
bt_sel:    .res 1
bt_i:      .res 1
bt_j:      .res 1
bt_save:   .res 6       ; map scroll and mask, restored after
bt_m:      .res 1       ; status box being drawn, and its column
bt_c:      .res 1
be_w:      .res 1       ; erasing a picture: width, column, row
be_c:      .res 1
be_r:      .res 1
bt_xpl:    .res 1       ; the group's XP and gold
bt_xph:    .res 1
bt_gdl:    .res 1
bt_gdh:    .res 1
bb_t:      .res 1
bb_pad:    .res 1
lu_k:      .res 1       ; leveling up: member, new stats (7), how much each went up
lu_new:    .res 7
lu_up:     .res 7

SP_MP   = sp_rec+0
SP_KIND = sp_rec+1      ; bit 0: all (else one); bit 1: own side; bit 2: heals
SP_POW  = sp_rec+2
SP_NAME = sp_rec+3
EN_PIC  = en_rec+14     ; far ptr to the picture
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
  lda H_CLASS,x
  sta pm_cls,x
  txa
  asl a
  sty tmp0
  tay
  lda H_XP,y
  sta pm_xpl,x
  lda H_XP+1,y
  sta pm_xph,x
  ldy tmp0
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

; script step: start battle (group number; bit 7 set = no running away)
op_battle:
  jsr close_box
  jsr sc_fetch
  ldx #0
  cmp #$80
  bcc :+
  inx
:
  stx bt_norun
  and #$7F
  jsr battle
  jmp run_script

; ---------------------------------------------------------------------
; random battles

; After load_map reads map_id and map_w: this map's zone setting -> zn_*
zone_load:
  jsr zn_base
  lda map_id
  asl a
  asl a
  clc
  adc #<160             ; after the 16 zones (10 bytes each)
  bcc :+
  inc ptr+1
:
  clc
  adc ptr
  sta ptr
  lda ptr+1
  adc #>160
  sta ptr+1
  ldy #3
:
  lda (ptr),y
  sta zn_kind,y
  dey
  bpl :-
  lda map_w
  clc
  adc #7
  lsr a
  lsr a
  lsr a
  sta zn_bw
  rts

; ptr -> the zone table, its bank switched in
zn_base:
  lda #0
  jsr bankswitch
  lda H_ZONES+1
  sta ptr
  lda H_ZONES+2
  sta ptr+1
  lda H_ZONES
  jmp bankswitch

; The leader finished a step onto px, py with no event there: in a zone,
; maybe a fight (the zone's chance per step), against one of its groups.
encounter:
  lda dbg_flags         ; playtest: no random battles
  and #2
  bne :+
  lda zn_kind
  bne :++
:
  rts
:
  cmp #1
  bne @grid
  lda zn_a
  jmp @zone
@grid:                  ; square (px/8, py/8): row * zn_bw + column
  lda zn_a
  jsr bankswitch
  lda zn_b
  sta ptr
  lda zn_c
  sta ptr+1
  lda py
  lsr a
  lsr a
  lsr a
  tax
  lda px
  lsr a
  lsr a
  lsr a
:
  dex
  bmi :+
  clc
  adc zn_bw
  jmp :-
:
  tay
  lda (ptr),y           ; zone + 1, or 0
  pha
  lda map_bank
  jsr bankswitch
  pla
  bne :+
  rts
:
  sec
  sbc #1
@zone:
  sta tmp0              ; zone * 10
  asl a
  asl a
  clc
  adc tmp0
  asl a
  sta tmp0
  jsr zn_base
  ldy tmp0
  iny
  lda (ptr),y           ; how many groups
  beq @no
  sta tmp1
  jsr rand8
  dey
  cmp (ptr),y           ; chance out of 256
  bcs @no
  lda tmp1
  jsr rand_below
  clc
  adc tmp0
  adc #2
  tay
  lda (ptr),y           ; the group
  pha
  lda #0                ; random battles can always be run from
  sta bt_norun
  lda map_bank
  jsr bankswitch
  pla
  jmp battle
@no:
  lda map_bank
  jmp bankswitch

; ---------------------------------------------------------------------
; A = group number. Returns after a win or running away. A loss goes to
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
  ldx #SL_BATTLE        ; the battle song (none: the map's keeps playing)
  jsr music_slot_keep
  lda #0
  jsr fade_to
  jsr ppu_off
  jsr eq_calc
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
  sta bt_k
:                       ; "X appears!" for each enemy
  jsr bb_clear
  ldx bt_k
  jsr bb_enemy
  lda #<s_appears
  ldx #>s_appears
  jsr bb_str
  jsr bt_say
  inc bt_k
  lda bt_k
  cmp bt_nen
  bne :-

@round:
  jsr bt_commands
  lda bt_run            ; run? (the menu stops asking once someone runs)
  beq @fight
  jsr bb_clear
  jsr bb_party
  lda #<s_runs
  ldx #>s_runs
  jsr bb_str
  lda #SFX_RUN
  jsr sfx_play
  jsr bt_say
  lda bt_norun
  beq :+
  jsr bb_clear
  lda #<s_noescape
  ldx #>s_noescape
  jsr bb_str
  jsr bt_say
  jmp @acts
:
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
@acts:
  jsr bt_enemies_act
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
  bcs @en
  tax
  jsr alive
  beq @next
  ldx bt_who
  lda bt_cmd,x
  bne @nf
  jsr bt_attack
  jmp @did
@nf:
  cmp #3
  bne @cast
  lda #CODE_BANK        ; ITEM (in bank 14); never ends the battle
  jsr bankswitch
  jsr bt_use14
  clc
  bcc @did
@cast:
  jsr bt_cast
@did:
  bcc @next
  jmp bt_win
@en:
  sbc #3                ; carry is set
  tax
  jsr en_alive
  beq @next
  jsr bt_enemy_turn
  bcc @next
  jmp bt_lose
@next:
  inc bt_k
  lda bt_k
  cmp bt_n
  bne @turn
  jmp @round

; X = member -> Z set if they're down (0 HP)
alive:
  lda pm_hpl,x
  ora pm_hph,x
  rts

; X = enemy -> Z set if it's defeated
en_alive:
  lda in_hpl,x
  ora in_hph,x
  rts

; Each member still standing picks FIGHT (and who to hit), SPELL (which
; one, and who for) or RUN.
bt_commands:
  lda #0
  sta bt_run
  sta bt_k
@m:
  ldx bt_k
  jsr alive
  beq @next
  jsr bt_menu
  ldx bt_k
  sta bt_cmd,x
  cmp #3
  beq @item
  cmp #2
  beq @run
  cmp #1
  beq @spell
  jsr bt_pick
  bcs @m                ; B: back to the menu
  ldx bt_k
  sta bt_tg,x
  jmp @next
@spell:
  jsr bt_spell_menu
  bcs @m
  bcc @next
@item:                  ; (in bank 14)
  lda #CODE_BANK
  jsr bankswitch
  jsr bt_items14
  bcs @m
@next:
  inc bt_k
  lda bt_k
  cmp #3
  bne @m
  jmp bt_clear
@run:                   ; running: the others don't need to choose
  lda #1
  sta bt_run
  jmp bt_clear

; member bt_k's name, then FIGHT / SPELL / RUN / ITEM -> A (0-3)
bt_menu:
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
  lda #14
  sta t_col
  lda #<s_spell
  ldx #>s_spell
  jsr put_rom
  lda #2
  sta t_row
  lda #2
  sta t_col
  lda #<s_run
  ldx #>s_run
  jsr put_rom
  lda #14
  sta t_col
  lda #<s_item
  ldx #>s_item
  jsr put_rom
  lda #1
  sta gm_r
  lda #4
  sta bt_tn
:
  jsr grid_menu
  bcs :-                ; B does nothing here
  rts

; A cursor over bt_tn slots in 2 columns (columns 0 and 12 of the box),
; from row gm_r down. The labels are already drawn. -> A = slot, C clear;
; C set if B was pressed.
grid_menu:
  lda #0
  sta bt_sel
@draw:
  lda #0
  sta bt_j
@cd:
  ldx bt_j
  jsr pk_pos
  lda #T_SPACE
  ldx bt_j
  cpx bt_sel
  bne :+
  lda #T_CURSOR
:
  jsr put_char
  inc bt_j
  lda bt_j
  cmp bt_tn
  bne @cd
@wait:
  jsr wait_frame
  jsr read_pad
  lda pad_new
  and #$40              ; B: back
  beq :+
  sec
  rts
:
  lda pad_new
  and #$80              ; A: this one
  beq :+
  lda #SFX_CONFIRM
  jsr sfx_play
  lda bt_sel
  clc
  rts
:
  lda pad_new
  and #$03              ; left or right
  beq :+
  lda bt_sel
  eor #1
  jmp @try
:
  lda pad_new
  and #$08              ; up
  beq :+
  lda bt_sel
  sec
  sbc #2
  bcc @wait
  bcs @try
:
  lda pad_new
  and #$04              ; down
  beq @wait
  lda bt_sel
  clc
  adc #2
@try:
  cmp bt_tn
  bcs @wait
  sta bt_sel
  lda #SFX_CURSOR
  jsr sfx_play
  jmp @draw

; X = menu slot -> t_row, t_col of its cursor
pk_pos:
  txa
  lsr a
  clc
  adc gm_r
  sta t_row
  txa
  and #1
  beq :+
  lda #12
:
  sta t_col
  rts

; Which enemy to attack -> A, C clear. C set if B was pressed. With one
; enemy left there's nothing to ask.
bt_pick:
  ldx #0
  ldy #0
@b:
  jsr en_alive
  beq :+
  txa
  sta bt_tl,y
  iny
:
  inx
  cpx bt_nen
  bne @b
  sty bt_tn
  cpy #1
  bne :+
  lda bt_tl
  clc
  rts
:
  lda #<s_which
  ldx #>s_which
  jsr bt_head
  lda #0                ; names in 2 columns
  sta bt_j
@nm:
  ldx bt_j
  jsr pk_pos
  inc t_col
  inc t_col
  jsr bb_clear
  ldx bt_j
  lda bt_tl,x
  tax
  jsr bb_enemy
  jsr bt_put
  inc bt_j
  lda bt_j
  cmp bt_tn
  bne @nm
  jsr grid_menu
  bcs :+
  tax
  lda bt_tl,x
:
  rts

; A/X = question: clear the box, ask it on the top line; menu from row 1
bt_head:
  pha
  txa
  pha
  jsr bt_clear
  jsr bb_clear
  pla
  tax
  pla
  jsr bb_str
  jsr bt_line
  lda #1
  sta gm_r
  rts

; Which member to cast on -> A, C clear (C set: B)
bt_pick_ally:
  lda #<s_whom
  ldx #>s_whom
  jsr bt_head
  lda #3
  sta bt_tn
  lda #0
  sta bt_j
:
  ldx bt_j
  jsr pk_pos
  inc t_col
  inc t_col
  jsr bb_clear
  ldx bt_j
  jsr bb_name
  jsr bt_put
  inc bt_j
  lda bt_j
  cmp #3
  bne :-
  jmp grid_menu

; Member bt_k picks a spell they know (and who it's for). C set: back.
bt_spell_menu:
  jsr known_spells
  lda bt_sn
  bne @list
  lda #<s_nospell
  ldx #>s_nospell
  jsr bt_note
  sec
  rts
@list:
  jsr bt_clear
  lda #0
  sta gm_r
  sta bt_j
@nm:                    ; "HEAL      3": name, then MP cost
  ldx bt_j
  lda bt_sl,x
  jsr sp_load
  ldx bt_j
  jsr pk_pos
  inc t_col
  jsr bb_clear
  jsr bb_spell
:
  lda bb_i
  cmp #8
  bcs :+
  lda #T_SPACE
  jsr bb_chr
  bne :-
:
  lda SP_MP
  sta bn_l
  lda #0
  sta bn_h
  jsr bb_num3
  jsr bt_put
  inc bt_j
  lda bt_j
  cmp bt_sn
  bne @nm
  lda bt_sn
  sta bt_tn
  jsr grid_menu
  bcc :+
  rts
:
  tax
  lda bt_sl,x
  sta bt_spl
  jsr sp_load
  ldx bt_k              ; enough MP?
  lda pm_mph,x
  bne @ok
  lda pm_mpl,x
  cmp SP_MP
  bcs @ok
  lda #<s_nomp
  ldx #>s_nomp
  jsr bt_note
  jmp @list
@ok:
  lda SP_KIND
  and #3
  beq @one              ; one enemy
  cmp #2
  beq @ally             ; one member
  lda #0                ; everyone: no question
  beq @set
@one:
  jsr bt_pick
  bcc @set
  jmp @list
@ally:
  jsr bt_pick_ally
  bcc @set
  jmp @list
@set:
  ldx bt_k
  sta bt_tg,x
  lda bt_spl
  sta bt_sp,x
  clc
  rts

; A/X = message: show it a moment on a clear box
bt_note:
  pha
  txa
  pha
  jsr bt_clear
  jsr bb_clear
  pla
  tax
  pla
  jsr bb_str
  jsr bt_line
  ldx #40
:
  jsr wait_frame
  dex
  bne :-
  rts

; the spells member bt_k knows at their level -> bt_sl, bt_sn
known_spells:
  jsr sp_base
  ldx bt_k
  ldy pm_cls,x
  lda twelve,y
  clc
  adc #<384
  adc ptr
  sta ptr
  lda #>384
  adc ptr+1
  sta ptr+1
  ldy #0
  sty bt_sn
@l:
  lda (ptr),y           ; spell number + 1, or 0
  beq @n
  sec
  sbc #1
  sta tmp0
  iny
  lda pm_lv,x           ; learned yet?
  cmp (ptr),y
  dey
  bcc @n
  lda tmp0
  sty tmp1
  ldy bt_sn
  sta bt_sl,y
  inc bt_sn
  ldy tmp1
@n:
  iny
  iny
  cpy #12
  bne @l
  rts

; ptr -> the spell table, its bank switched in
sp_base:
  lda #0
  jsr bankswitch
  lda H_SPELLS+1
  sta ptr
  lda H_SPELLS+2
  sta ptr+1
  lda H_SPELLS
  jmp bankswitch

; A = spell: its 12-byte record -> sp_rec
sp_load:
  tax
  jsr sp_base
  lda twelve,x          ; spells 0-31: 12 x up to 372
  clc
  adc ptr
  sta ptr
  lda twelve_hi,x
  adc ptr+1
  sta ptr+1
  ldy #11
:
  lda (ptr),y
  sta sp_rec,y
  dey
  bpl :-
  rts

; a spell's amount: power, less a random part up to a quarter
sp_amount:
  lda SP_POW
  lsr a
  lsr a
  clc
  adc #1
  jsr rand_below
  sta tmp0
  lda SP_POW
  sec
  sbc tmp0
  rts

; Turn order: everyone's agility/2 plus a random part up to agility/2,
; fastest first. Those who are down still get a place (and skip it).
bt_order:
  lda bt_nen
  clc
  adc #3
  sta bt_n
  ldx #0
@s:
  stx bt_i
  cpx #3
  bcc @m
  ldy in_type-3,x
  lda ty_agi,y
  jmp @g
@m:
  lda pm_agi,x
@g:
  lsr a
  sta bt_dmg
  clc
  adc #1
  jsr rand_below
  clc
  adc bt_dmg
  ldx bt_i
  sta bt_spd,x
  txa
  sta bt_ord,x
  inx
  cpx bt_n
  bne @s
  ; sort: bubble passes over bt_n entries
  ldx bt_n
  dex
  stx bt_j
  ldy bt_j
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
  cpx bt_j
  bne @cmp
  dey
  bne @pass
  rts

; X = enemy picked earlier -> X = it, or the first one still standing
first_up:
  jsr en_alive
  bne @r
  ldx #0
:
  jsr en_alive
  bne @r
  inx
  bne :-
@r:
  rts

; Member bt_who attacks their target. C set if that was the last enemy.
bt_attack:
  ldx bt_who
  lda bt_tg,x
  tax
  jsr first_up
  stx bt_tgt
  jsr bb_clear
  ldx bt_who
  jsr bb_name
  lda #<s_attacks
  ldx #>s_attacks
  jsr bb_str
  jsr bt_say
  ldx bt_tgt
  ldy in_type,x
  ldx ty_def,y
  ldy bt_who
  lda pm_atk,y          ; strength + weapon
  jsr calc_dmg
  sta bt_dmg
  ldx bt_tgt
; Enemy X takes bt_dmg (0: a miss). C set if that was the last enemy.
bt_hit_enemy:
  stx bt_tgt
  jsr bb_clear
  lda bt_dmg
  bne :+
  lda #<s_miss
  ldx #>s_miss
  jsr bb_str
  lda #SFX_MISS
  jsr sfx_play
  jsr bt_say
  clc
  rts
:
  ldx bt_tgt
  jsr bb_enemy
  lda #<s_takes
  ldx #>s_takes
  jsr bb_str
  jsr bb_dmg
  lda #SFX_HIT
  jsr sfx_play
  jsr bt_say
  ldx bt_tgt
  lda in_hpl,x
  sec
  sbc bt_dmg
  sta in_hpl,x
  lda in_hph,x
  sbc #0
  sta in_hph,x
  bcc @dead
  ora in_hpl,x
  beq @dead
  clc
  rts
@dead:
  lda #0
  sta in_hpl,x
  sta in_hph,x
  jsr bb_clear
  ldx bt_tgt
  jsr bb_enemy
  lda #<s_defeated
  ldx #>s_defeated
  jsr bb_str
  lda #SFX_DEFEAT
  jsr sfx_play
  jsr bt_say
  ldx bt_tgt
  jsr bt_erase
  ldx #0                ; all of them?
:
  jsr en_alive
  bne @more
  inx
  cpx bt_nen
  bne :-
  sec
  rts
@more:
  clc
  rts

; Member bt_who casts their spell. C set if no enemy is left.
bt_cast:
  ldx bt_who
  lda bt_sp,x
  jsr sp_load
  jsr bb_clear
  ldx bt_who
  jsr bb_name
  ldx bt_who            ; enough MP left?
  lda pm_mph,x
  bne @ok
  lda pm_mpl,x
  cmp SP_MP
  bcs @ok
  lda #<s_outmp
  ldx #>s_outmp
  jsr bb_str
  jsr bt_say
  clc
  rts
@ok:
  lda pm_mpl,x
  sec
  sbc SP_MP
  sta pm_mpl,x
  lda pm_mph,x
  sbc #0
  sta pm_mph,x
  jsr bb_casts
  jsr bt_say
  ldx bt_who
  jsr bt_status
  lda SP_KIND
  and #4
  bne @heal
  lda SP_KIND
  and #1
  bne @all
  ldx bt_who            ; one enemy
  lda bt_tg,x
  tax
  jsr first_up
  stx bt_aj
  jsr sp_amount
  sta bt_dmg
  ldx bt_aj
  jmp bt_hit_enemy
@all:
  lda #0
  sta bt_aj
:
  ldx bt_aj
  jsr en_alive
  beq @nx
  jsr sp_amount
  sta bt_dmg
  ldx bt_aj
  jsr bt_hit_enemy
  bcs @r
@nx:
  inc bt_aj
  lda bt_aj
  cmp bt_nen
  bne :-
  clc
@r:
  rts
@heal:
  lda SP_KIND
  and #1
  bne @party
  ldx bt_who
  lda bt_tg,x
  tax
  jsr bt_heal_m
  clc
  rts
@party:
  lda #0
  sta bt_aj
:
  ldx bt_aj
  jsr bt_heal_m
  inc bt_aj
  lda bt_aj
  cmp #3
  bne :-
  clc
  rts

; "<caster in bt_buf> casts HEAL!"
bb_casts:
  lda #SFX_SPELL
  jsr sfx_play
  lda #<s_casts
  ldx #>s_casts
  jsr bb_str
  jsr bb_spell
  lda #'!'
  jmp bb_chr

; spell name (sp_rec) -> bt_buf
bb_spell:
  ldx #0
:
  lda SP_NAME,x
  beq :+
  jsr bb_chr
  inx
  cpx #8
  bne :-
:
  rts

; Member X gets the spell's amount of HP back (up to their max)
bt_heal_m:
  stx bt_tgt
  jsr alive
  bne :+
  lda #<s_nothing        ; can't heal someone who's down
  ldx #>s_nothing
  jsr bb_cs
  jmp bt_say
:
  jsr sp_amount
  ldx bt_tgt
  clc
  adc pm_hpl,x
  sta tmp0
  lda pm_hph,x
  adc #0
  sta tmp1
  lda tmp0              ; over the max? stop at it
  cmp pm_mhpl,x
  lda tmp1
  sbc pm_mhph,x
  bcc :+
  lda pm_mhpl,x
  sta tmp0
  lda pm_mhph,x
  sta tmp1
:
  lda tmp0              ; how much it went up
  sec
  sbc pm_hpl,x
  sta bn_l
  lda tmp1
  sbc pm_hph,x
  sta bn_h
  lda tmp0
  sta pm_hpl,x
  lda tmp1
  sta pm_hph,x
  jsr bb_clear
  ldx bt_tgt
  jsr bb_name
  jsr bb_recovers
  jsr bt_say
  ldx bt_tgt
  jmp bt_status

; " recovers N HP." with N in bn_l/bn_h
bb_recovers:
  lda #SFX_HEAL
  jsr sfx_play
  lda #<s_recovers
  ldx #>s_recovers
  jsr bb_str
  jsr bb_num
  lda #<s_hpdot
  ldx #>s_hpdot
  jmp bb_str

; A/X = string: bt_buf = just it
bb_cs:
  pha
  txa
  pha
  jsr bb_clear
  pla
  tax
  pla
  jmp bb_str

; Enemy X gets the spell's amount of HP back (up to its max)
bt_heal_e:
  stx bt_tgt
  jsr en_alive
  bne :+
  rts
:
  jsr sp_amount
  ldx bt_tgt
  clc
  adc in_hpl,x
  sta tmp0
  lda in_hph,x
  adc #0
  sta tmp1
  ldy in_type,x
  lda tmp0
  cmp ty_hpl,y
  lda tmp1
  sbc ty_hph,y
  bcc :+
  lda ty_hpl,y
  sta tmp0
  lda ty_hph,y
  sta tmp1
:
  lda tmp0
  sec
  sbc in_hpl,x
  sta bn_l
  lda tmp1
  sbc in_hph,x
  sta bn_h
  lda tmp0
  sta in_hpl,x
  lda tmp1
  sta in_hph,x
  jsr bb_clear
  ldx bt_tgt
  jsr bb_enemy
  jsr bb_recovers
  jmp bt_say

; X = enemy: its picture disappears, one row a frame
bt_erase:
  ldy in_type,x
  lda ty_w,y
  sta be_w
  lda in_col,x
  sta be_c
  lda in_row,x
  sta be_r
@row:
  lda be_r
  ldy be_c
  jsr scr_addr
  lda be_w
  jsr vb_header
  ldx be_w
:
  lda #0
  jsr vb_byte
  dex
  bne :-
  jsr wait_frame
  inc be_r
  lda be_r
  cmp #20
  bne @row
  rts

; Every enemy still standing acts (when running away fails).
; C set if everyone is down.
bt_enemies_act:
  lda #0
  sta bt_j
@l:
  ldx bt_j
  jsr en_alive
  beq :+
  jsr bt_enemy_turn
  bcs @r
:
  inc bt_j
  lda bt_j
  cmp bt_nen
  bne @l
  clc
@r:
  rts

; X = member -> X = them, or someone else still standing if they're down
rand_member:
@pick:
  lda #3
  jsr rand_below
  tax
  jsr alive
  beq @pick
  rts

; Enemy X attacks someone still standing, or sometimes casts its spell.
; C set if everyone is down.
bt_enemy_turn:
  stx bt_ei
  ldy in_type,x
  lda ty_spl,y
  beq @hit
  lda #4
  jsr rand_below        ; keeps Y
  cmp ty_sch,y
  bcs @hit
  jmp bt_cast_e
@hit:
  jsr rand_member
  stx bt_tgt
  jsr bb_clear
  ldx bt_ei
  jsr bb_enemy
  lda #<s_attacks
  ldx #>s_attacks
  jsr bb_str
  jsr bt_say
  ldx bt_ei
  ldy in_type,x
  ldx bt_tgt
  lda pm_dfn,x          ; defense + armor, shield, helmet
  tax
  lda ty_atk,y
  jsr calc_dmg
  sta bt_dmg
; Member bt_tgt takes bt_dmg (0: they dodge). C set if everyone is down.
bt_hurt:
  jsr bb_clear
  ldx bt_tgt
  jsr bb_name
  lda bt_dmg
  bne :+
  lda #<s_dodges
  ldx #>s_dodges
  jsr bb_str
  lda #SFX_MISS
  jsr sfx_play
  jsr bt_say
  clc
  rts
:
  lda #<s_takes
  ldx #>s_takes
  jsr bb_str
  jsr bb_dmg
  lda #SFX_HURT
  jsr sfx_play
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

; Enemy bt_ei casts its spell: damage hits one member or all of them
; (defense doesn't help); healing heals itself or all its side.
bt_cast_e:
  ldx bt_ei
  ldy in_type,x
  lda ty_spl,y
  sec
  sbc #1
  jsr sp_load
  jsr bb_clear
  ldx bt_ei
  jsr bb_enemy
  jsr bb_casts
  jsr bt_say
  lda SP_KIND
  and #4
  bne @heal
  lda SP_KIND
  and #1
  bne @all
  jsr rand_member
  stx bt_tgt
  jsr sp_amount
  sta bt_dmg
  jmp bt_hurt
@all:
  lda #0
  sta bt_aj
:
  ldx bt_aj
  jsr alive
  beq @nx
  stx bt_tgt
  jsr sp_amount
  sta bt_dmg
  jsr bt_hurt
  bcs @r
@nx:
  inc bt_aj
  lda bt_aj
  cmp #3
  bne :-
  clc
@r:
  rts
@heal:
  lda SP_KIND
  and #1
  bne @side
  ldx bt_ei
  jsr bt_heal_e
  clc
  rts
@side:
  lda #0
  sta bt_aj
:
  ldx bt_aj
  jsr bt_heal_e
  inc bt_aj
  lda bt_aj
  cmp bt_nen
  bne :-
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
  ldx #SL_VICTORY       ; the victory fanfare, then quiet till the map
  lda mus_slots,x
  ldx #$FF
  jsr music_fanfare
  ; the group's XP and gold (4 x 9999 fits in 16 bits)
  lda #0
  sta bt_xpl
  sta bt_xph
  sta bt_gdl
  sta bt_gdh
  ldx #0
@sum:
  ldy in_type,x
  lda bt_xpl
  clc
  adc ty_xpl,y
  sta bt_xpl
  lda bt_xph
  adc ty_xph,y
  sta bt_xph
  lda bt_gdl
  clc
  adc ty_gl,y
  sta bt_gdl
  lda bt_gdh
  adc ty_gh,y
  sta bt_gdh
  inx
  cpx bt_nen
  bne @sum
  ; XP for everyone still standing, gold for the party
  ldx #2
@xp:
  jsr alive
  beq :+
  lda pm_xpl,x
  clc
  adc bt_xpl
  sta pm_xpl,x
  lda pm_xph,x
  adc bt_xph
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
  adc bt_gdl
  sta gold
  lda gold+1
  adc bt_gdh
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
  lda bt_xpl
  sta bn_l
  lda bt_xph
  sta bn_h
  jsr bb_num
  lda #<s_xp
  ldx #>s_xp
  jsr bb_str
  jsr bt_say
  lda bt_gdl
  ora bt_gdh
  beq :+
  jsr bb_clear
  lda #<s_and
  ldx #>s_and
  jsr bb_str
  lda bt_gdl
  sta bn_l
  lda bt_gdh
  sta bn_h
  jsr bb_num
  lda #<s_gold
  ldx #>s_gold
  jsr bb_str
  jsr bt_say
:
  lda #0                ; level ups
  sta lu_k
:
  ldx lu_k
  jsr alive
  beq :+
  jsr bt_levelup
:
  inc lu_k
  lda lu_k
  cmp #3
  bne :--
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
  jsr map_music         ; the map's song again
  jsr load_chr
  lda map_bank
  jsr bankswitch
  jsr load_looks
  jsr load_palettes
  jsr draw_full
  lda #0                ; (before build_oam, which shows nobody in a battle)
  sta bt_on
  jsr build_oam
  jsr ppu_on
  lda #1
  jmp fade_to

; Everyone fell. What happens next is the game's setting (H_LOSE): wake
; up at the save spot with half the gold (lose_gold), or GAME OVER and
; back to the last save (lose_save). Both are in saves.asm.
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
  lda #0
  jsr bankswitch
  lda H_LOSE
  beq :+
  jmp lose_gold
:
  jmp game_over

; Member lu_k levels up as many times as their XP allows (top level 30):
; new stats from their class's table, "ARIN reaches level 2!" and what
; went up.
bt_levelup:
  ldx lu_k
  lda pm_lv,x
  cmp #30
  bcc :+
  rts
:
  jsr lv_ptr
  ldx lu_k
  lda pm_lv,x           ; XP needed for the next level: entry [level]
  asl a
  tay
  lda pm_xpl,x
  cmp (ptr),y
  iny
  lda pm_xph,x
  sbc (ptr),y
  bcs :+
  rts
:
  inc pm_lv,x
  ; the class's row for the new level: 60 + class*210 + (level-1)*7
  ldy pm_cls,x
  lda cls_lo,y
  clc
  adc ptr
  sta ptr
  lda cls_hi,y
  adc ptr+1
  sta ptr+1
  lda pm_lv,x
  sec
  sbc #1
  sta tmp0
  asl a
  asl a
  asl a
  sec
  sbc tmp0              ; x7
  tay
  ldx #0
:
  lda (ptr),y
  sta lu_new,x
  iny
  inx
  cpx #7
  bne :-
  ; how much each went up; current HP and MP go up as much as the max
  ldx lu_k
  lda lu_new
  sec
  sbc pm_mhpl,x
  sta lu_up
  lda lu_new+1
  sbc pm_mhph,x
  sta lu_up+1
  lda lu_new
  sta pm_mhpl,x
  lda lu_new+1
  sta pm_mhph,x
  lda pm_hpl,x
  clc
  adc lu_up
  sta pm_hpl,x
  lda pm_hph,x
  adc lu_up+1
  sta pm_hph,x
  lda lu_new+2
  sec
  sbc pm_mmpl,x
  sta lu_up+2
  lda lu_new+3
  sbc pm_mmph,x
  sta lu_up+3
  lda lu_new+2
  sta pm_mmpl,x
  lda lu_new+3
  sta pm_mmph,x
  lda pm_mpl,x
  clc
  adc lu_up+2
  sta pm_mpl,x
  lda pm_mph,x
  adc lu_up+3
  sta pm_mph,x
  lda lu_new+4
  sec
  sbc pm_str,x
  sta lu_up+4
  lda lu_new+4
  sta pm_str,x
  lda lu_new+5
  sec
  sbc pm_agi,x
  sta lu_up+5
  lda lu_new+5
  sta pm_agi,x
  lda lu_new+6
  sec
  sbc pm_def,x
  sta lu_up+6
  lda lu_new+6
  sta pm_def,x
  ; the news
  jsr bt_status
  jsr wait_music        ; (the victory fanfare, or an earlier level up)
  ldx #SL_LEVELUP
  lda mus_slots,x
  ldx #$FF
  jsr music_fanfare
  jsr bb_clear
  ldx lu_k
  jsr bb_name
  lda #<s_reaches
  ldx #>s_reaches
  jsr bb_str
  ldx lu_k
  lda pm_lv,x
  sta bn_l
  lda #0
  sta bn_h
  jsr bb_num
  lda #'!'
  jsr bb_chr
  jsr bt_say
  ldx #0
@up:
  stx bt_i
  lda lu_up,x
  sta bn_l
  lda #0
  cpx #4
  bcs :+
  lda lu_up+1,x         ; HP and MP are 16-bit
:
  sta bn_h
  ora bn_l
  beq @next
  jsr bb_clear
  ldx bt_i
  lda up_lo,x
  pha
  lda up_hi,x
  tax
  pla
  jsr bb_str
  lda #<s_upby
  ldx #>s_upby
  jsr bb_str
  jsr bb_num
  lda #'.'
  jsr bb_chr
  jsr bt_say
@next:
  ldx bt_i
  inx
  cpx #4
  bcs :+
  inx                   ; HP, MP: skip their high byte (1 and 3)
:
  cpx #7
  bne @up
  jmp bt_levelup        ; maybe another level

; ptr -> the levels table, its bank switched in
lv_ptr:
  lda #0
  jsr bankswitch
  lda H_LEVELS+1
  sta ptr
  lda H_LEVELS+2
  sta ptr+1
  lda H_LEVELS
  jmp bankswitch

; ---------------------------------------------------------------------
; loading (PPU off)

; A = group number: the group's enemies and kinds -> in_*/ty_*, and each
; kind's pieces -> BG tiles from $80 on, one kind after another.
bt_load:
  sta tmp0              ; group table + 5 * A
  lda #0
  sta tmp1
  lda tmp0
  asl a
  rol tmp1
  asl a
  rol tmp1
  clc
  adc tmp0
  sta tmp0
  bcc :+
  inc tmp1
:
  lda #0
  jsr bankswitch
  lda H_GROUPS+1
  clc
  adc tmp0
  sta ptr
  lda H_GROUPS+2
  adc tmp1
  sta ptr+1
  lda H_GROUPS
  jsr bankswitch
  ldy #0
  lda (ptr),y
  sta bt_nen
  ldy #4
:
  lda (ptr),y           ; enemy numbers, for now
  sta in_type-1,y
  dey
  bne :-
  ; the kinds: each different enemy number once
  lda #0
  sta bt_nty
  ldx #0
@d:
  lda in_type,x
  ldy #0
@f:
  cpy bt_nty
  beq @new
  cmp ty_id,y
  beq @have
  iny
  bne @f
@new:
  sta ty_id,y
  lda #0
  sta ty_cnt,y
  inc bt_nty
@have:
  tya
  sta in_type,x
  lda ty_cnt,y          ; how many of this kind came before it
  sta in_let,x
  clc
  adc #1
  sta ty_cnt,y
  inx
  cpx bt_nen
  bne @d
  ; letters (A, B, ...) only where a kind repeats
  ldx #0
@l:
  ldy in_type,x
  lda ty_cnt,y
  cmp #2
  bcc @one
  lda in_let,x
  clc
  adc #'A'
  bne @sl
@one:
  lda #0
@sl:
  sta in_let,x
  inx
  cpx bt_nen
  bne @l
  ; each kind: its record, then its pieces
  bit PPUSTATUS
  lda #$08
  sta PPUADDR
  lda #$00
  sta PPUADDR
  lda #$7F
  sta bt_tile
  lda #0
  sta bt_i
@t:
  ldx bt_i
  lda ty_id,x
  jsr bt_rec
  ldx bt_i
  lda en_rec+0
  sta ty_hpl,x
  lda en_rec+1
  sta ty_hph,x
  lda en_rec+2
  sta ty_atk,x
  lda en_rec+3
  sta ty_def,x
  lda en_rec+4
  sta ty_agi,x
  lda en_rec+5
  sta ty_xpl,x
  lda en_rec+6
  sta ty_xph,x
  lda en_rec+7
  sta ty_gl,x
  lda en_rec+8
  sta ty_gh,x
  lda en_rec+9
  sta ty_w,x
  lda en_rec+10
  sta ty_h,x
  lda en_rec+26
  sta ty_spl,x
  lda en_rec+27
  sta ty_sch,x
  lda bt_tile
  sta ty_base,x
  ldy three,x
  lda en_rec+11
  sta ty_pal,y
  lda en_rec+12
  sta ty_pal+1,y
  lda en_rec+13
  sta ty_pal+2,y
  ldy nine,x
  ldx #0
:
  lda EN_NAME,x
  sta ty_name,y
  iny
  inx
  cpx #9
  bne :-
  ; pieces
  lda EN_PIC+1
  sta ptr
  lda EN_PIC+2
  sta ptr+1
  lda EN_PIC
  jsr bankswitch
  ldy #0
  lda (ptr),y           ; piece count
  tax
  clc
  adc bt_tile
  sta bt_tile
  inc ptr
  bne :+
  inc ptr+1
:
  cpx #0
  beq @lay
@pc:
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
  bne @pc
@lay:
  ldx bt_i
  lda EN_PIC
  sta ty_lb,x
  lda ptr
  sta ty_ll,x
  lda ptr+1
  sta ty_lh,x
  inc bt_i
  lda bt_i
  cmp bt_nty
  beq :+
  jmp @t
:
  ; HP, and places: side by side, 2 columns apart, standing on row 19.
  ; Columns stay even so each picture lines up with the 16x16 color grid.
  lda #0
  sta tmp0
  ldx #0
@w:
  ldy in_type,x
  lda ty_hpl,y
  sta in_hpl,x
  lda ty_hph,y
  sta in_hph,x
  lda #20
  sec
  sbc ty_h,y
  sta in_row,x
  lda tmp0
  clc
  adc ty_w,y
  adc #2
  sta tmp0              ; total width + 2
  inx
  cpx bt_nen
  bne @w
  lda #34
  sec
  sbc tmp0
  lsr a
  and #$FE
  ldx #0
@c:
  sta in_col,x
  ldy in_type,x
  clc
  adc ty_w,y
  adc #2
  inx
  cpx bt_nen
  bne @c
  ; the color strips: palette 1-3 by kind
  ldx #15
  lda #0
:
  sta bt_cp,x
  dex
  bpl :-
  ldx #0
@cs:
  lda in_type,x
  clc
  adc #1
  sta tmp0
  ldy in_type,x
  lda ty_w,y
  lsr a
  sta tmp1
  lda in_col,x
  lsr a
  tay
  lda tmp0
:
  sta bt_cp,y
  iny
  dec tmp1
  bne :-
  inx
  cpx bt_nen
  bne @cs
  rts

; A = enemy number: its 32-byte record -> en_rec
bt_rec:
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
  ; rows 8-19: each 2-column strip in its enemy's palette
  bit PPUSTATUS
  lda #$23
  sta PPUADDR
  lda #$D0
  sta PPUADDR
  ldy #3
@ar:
  ldx #0
@ab:
  lda bt_cp+1,x         ; right half
  asl a
  asl a
  ora bt_cp,x           ; left half
  sta tmp0
  asl a
  asl a
  asl a
  asl a
  ora tmp0              ; the same for the bottom half
  sta PPUDATA
  inx
  inx
  cpx #16
  bne @ab
  dey
  bne @ar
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
  ; the pictures
  lda #0
  sta bt_i
@p:
  ldx bt_i
  ldy in_type,x
  lda ty_lb,y
  jsr bankswitch
  ldx bt_i
  ldy in_type,x
  lda ty_ll,y
  sta ptr
  lda ty_lh,y
  sta ptr+1
  lda ty_base,y
  sta tmp4
  lda ty_w,y
  sta tmp5
  lda ty_h,y
  sta tmp2
  lda in_row,x
  sta tmp3
  lda in_col,x
  sta tmp1
@pr:
  lda tmp3
  ldy tmp1
  jsr ppu_rc
  ldy #0
@px:
  lda (ptr),y           ; piece number, 1-based (0 = blank)
  beq :+
  clc
  adc tmp4
:
  sta PPUDATA
  iny
  cpy tmp5
  bne @px
  tya
  clc
  adc ptr
  sta ptr
  bcc :+
  inc ptr+1
:
  inc tmp3
  dec tmp2
  bne @pr
  inc bt_i
  lda bt_i
  cmp bt_nen
  bne @p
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

; palette 0: windows (black, grays, white); palettes 1-3: the enemy kinds
bt_palettes:
  ldx #15
:
  lda bt_pal,x
  sta pal_ram,x
  dex
  bpl :-
  lda #0
  sta tmp0
  ldx #0
  ldy #5
@k:
  lda tmp0
  cmp bt_nty
  beq @d
  lda ty_pal,x
  sta pal_ram,y
  lda ty_pal+1,x
  sta pal_ram+1,y
  lda ty_pal+2,x
  sta pal_ram+2,y
  inx
  inx
  inx
  iny
  iny
  iny
  iny
  inc tmp0
  bne @k
@d:
  jmp pal_write

; ---------------------------------------------------------------------
; status boxes (PPU on, through the VRAM buffer)

; X = member: name, HP, MP and level in their box. Waits a frame after,
; so the next screen writes don't pile up past vblank.
bt_status:
  jsr bt_status0
  jmp wait_frame
bt_status0:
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

; print bt_buf on the next line (two if it's long; clearing the box when
; it's full), then pause a moment (shorter while A is held)
bt_say:
  jsr bt_split
  lda t_row
  ldx bt_brk
  beq :+
  clc
  adc #1
:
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

; A message longer than a line breaks at its last space that fits.
bt_split:
  lda #0
  sta bt_brk
  ldy bb_i
  cpy #27
  bcc @r
  ldy #26
@f:
  lda bt_buf,y
  cmp #T_SPACE
  beq @at
  dey
  bne @f
  ldy #26               ; no space: break mid-word
  sty bt_e1
  sty bt_brk
  rts
@at:
  sty bt_e1
  iny
  sty bt_brk
@r:
  rts

; print bt_buf at t_row, letter by letter; next line
bt_line:
  lda #0
  sta t_col
  sta bt_sel
@c:
  ldx bt_sel
  lda bt_brk
  beq @n
  cpx bt_e1
  bne @n
  inc t_row             ; the second line
  lda #0
  sta t_col
  ldx bt_brk
  stx bt_sel
  sta bt_brk
@n:
  lda bt_buf,x
  beq @d
  jsr put_char
  jsr wait_frame
  inc bt_sel
  bne @c
@d:
  inc t_row
  rts

; print bt_buf at t_row, t_col all at once
bt_put:
  ldx #0
:
  lda bt_buf,x
  beq :+
  stx bb_t
  jsr put_char
  ldx bb_t
  inx
  bne :-
:
  jmp wait_frame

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
  sta bt_brk
  rts

; A = letter. Keeps A and X.
bb_chr:
  ldy bb_i
  cpy #55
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
  lda cur_bank          ; menus in the second engine bank call this:
  pha                   ; put their bank back afterwards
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
  pla
  jmp bankswitch

; X = enemy: its name, and its letter if its kind repeats ("TOADCAP B")
bb_enemy:
  stx bt_e
  ldy in_type,x
  lda nine,y
  tax
  ldy #8
:
  lda ty_name,x
  beq :+
  sty tmp1
  jsr bb_chr
  ldy tmp1
  inx
  dey
  bne :-
:
  ldx bt_e
  lda in_let,x
  beq :+
  lda #T_SPACE
  jsr bb_chr
  lda in_let,x
  jsr bb_chr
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
bt_pal:     .byte $0F,$00,$10,$30, $0F,$0F,$0F,$0F, $0F,$0F,$0F,$0F, $0F,$0F,$0F,$0F
pow_lo:     .byte <10000, <1000, <100, <10, <1
pow_hi:     .byte >10000, >1000, >100, >10, >1
three:      .byte 0, 3, 6
nine:       .byte 0, 9, 18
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
s_noescape: .byte "There's no escape!",0
s_allfall:  .byte "Everyone has fallen...",0
s_gameover: .byte "GAME OVER",0
s_fight:    .byte "FIGHT",0
s_spell:    .byte "SPELL",0
s_casts:    .byte " casts ",0
s_recovers: .byte " recovers ",0
s_hpdot:    .byte " HP.",0
s_nomp:     .byte "Not enough MP.",0
s_outmp:    .byte " is out of MP.",0
s_nospell:  .byte "No spells yet.",0
s_whom:     .byte "On whom?",0
s_nothing:  .byte "But nothing happens.",0
twelve:     .byte 0,12,24,36,48,60,72,84,96,108,120,132,144,156,168,180
            .byte 192,204,216,228,240,252,<264,<276,<288,<300,<312,<324,<336,<348,<360,<372
twelve_hi:  .byte 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0
            .byte 0,0,0,0,0,0,1,1,1,1,1,1,1,1,1,1
s_run:      .byte "RUN",0
s_item:     .byte "ITEM",0
s_nouse:    .byte "Nothing to use.",0
s_which:    .byte "Attack which one?",0
s_reaches:  .byte " reaches level ",0
s_upby:     .byte " goes up by ",0
s_maxhp:    .byte "Max HP",0
s_maxmp:    .byte "Max MP",0
s_str:      .byte "Strength",0
s_agi:      .byte "Agility",0
s_def:      .byte "Defense",0
; stat names by lu_up index (0 HP, 2 MP, 4-6 strength, agility, defense)
up_lo:      .byte <s_maxhp, 0, <s_maxmp, 0, <s_str, <s_agi, <s_def
up_hi:      .byte >s_maxhp, 0, >s_maxmp, 0, >s_str, >s_agi, >s_def
; where each class's rows start in the levels table: 60 + class * 210
cls_lo:     .byte <60, <270, <480, <690, <900, <1110, <1320, <1530
cls_hi:     .byte >60, >270, >480, >690, >900, >1110, >1320, >1530
s_hp:       .byte "HP",0
s_mp:       .byte "MP",0
s_lv:       .byte "LV",0
