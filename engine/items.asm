; =====================================================================
; items.asm — items, gold, and the pause menu (ITEM, STATUS). Included at
; the end of engine.asm, after battle.asm. Each member carries up to 8
; items. See docs/DATA_FORMAT.md, "Items".
;
; The script steps and item helpers are in the fixed bank. The menus are
; in the second engine bank (CODE2, bank 14, at $8000), entered through
; pause_menu. Code there must only call fixed-bank routines that leave
; bank 14 selected: the window, menu, text and number routines do (they
; never switch banks), bb_name puts the bank back, say_buf shows bt_buf
; with bank 14 selected, and it_load ends in bank 14 because the exporter
; always puts the item table there.
; =====================================================================

.segment "BSS"
inv:       .res 24      ; 3 members x 8 slots: item + 1 (0 = empty), packed to the front

.segment "BWRAM"
it_rec:    .res 16      ; the item being looked at (its record)
it_id:     .res 1
it_n:      .res 1       ; how many items the member in the list has
ia_item:   .res 1
ia_k:      .res 1
mu_who:    .res 1       ; whose items
ps_sel:    .res 1       ; the pause menu's cursor, kept while it's open
mu_slot:   .res 1       ; which of them
mu_to:     .res 1       ; on or to whom
pr_i:      .res 1
pr_n:      .res 1
st_row:    .res 1
st_k:      .res 1
og_m:      .res 1
ec_s:      .res 1
eq_n:      .res 1       ; gear in the EQUIP list
eq_map:    .res 8       ; list row -> slot
pm_atk:    .res 3       ; attack: strength + weapon (eq_calc)
pm_dfn:    .res 3       ; defense + armor, shield, helmet

IT_KIND = it_rec        ; 0 keep (key items), 1 heals HP, 2 heals MP,
                        ; 3 weapon, 4 armor, 5 shield, 6 helmet
IT_POW  = it_rec+1
IT_CANT = it_rec+4      ; classes that can't wear it (bit = class)
IT_NAME = it_rec+7
K_WEAPON = 3

.segment "CODE"

; power-on: starting gold and everyone's starting items
items_init:
  lda #0
  jsr bankswitch
  lda H_GOLD
  sta gold
  lda H_GOLD+1
  sta gold+1
  ldx #23
:
  lda H_INV,x
  sta inv,x
  dex
  bpl :-
  rts

; A = item -> it_rec (16 bytes)
it_load:
  sta it_id
  lda #0
  jsr bankswitch
  lda it_id             ; ptr = table + item x 16
  lsr a
  lsr a
  lsr a
  lsr a
  sta tmp0
  lda it_id
  asl a
  asl a
  asl a
  asl a
  clc
  adc H_ITEMS+1
  sta ptr
  lda tmp0
  adc H_ITEMS+2
  sta ptr+1
  lda H_ITEMS
  jsr bankswitch
  ldy #15
:
  lda (ptr),y
  sta it_rec,y
  dey
  bpl :-
  rts

; X = slot (0-23) -> A = the item there (C set if empty)
inv_at:
  lda inv,x
  and #$7F
  sec
  beq :+
  sbc #1                ; C stays set
  clc
:
  rts

; A = item -> C clear and X = the first slot holding it; C set if the
; party doesn't have it
inv_find:
  clc
  adc #1
  sta tmp0
  ldx #0
:
  lda inv,x
  and #$7F
  cmp tmp0
  beq @yes
  inx
  cpx #24
  bne :-
  sec
  rts
@yes:
  clc
  rts

; A = item, X = member -> into their first free slot; C set if they're full
inv_give:
  clc
  adc #1
  sta tmp0
  txa
  asl a
  asl a
  asl a
  tax
  ldy #8
:
  lda inv,x
  beq @put
  inx
  dey
  bne :-
  sec
  rts
@put:
  lda tmp0
  sta inv,x
  clc
  rts

; A = item -> to the first member with room: C clear, X = who; C set if
; no one has room
inv_add:
  sta ia_item
  ldx #0
@m:
  stx ia_k
  lda ia_item
  jsr inv_give
  ldx ia_k
  bcc @ok
  inx
  cpx #3
  bne @m
@ok:
  rts

; X = slot -> takes that item out; the member's later items move up
inv_drop:
  txa
  and #7
  cmp #7
  beq @last
  lda inv+1,x
  sta inv,x
  inx
  bne inv_drop
@last:
  lda #0
  sta inv,x
  rts

; everyone's attack and defense with what they wear -> pm_atk, pm_dfn
eq_calc:
  ldx #2
:
  lda pm_str,x
  sta pm_atk,x
  lda pm_def,x
  sta pm_dfn,x
  dex
  bpl :-
  ldx #23
@s:
  lda inv,x
  bpl @next             ; bit 7: worn
  stx ec_s
  and #$7F
  sec
  sbc #1
  jsr it_load
  lda ec_s
  lsr a
  lsr a
  lsr a
  tax
  ldy #0                ; weapons add to attack, the rest to defense
  lda IT_KIND
  cmp #K_WEAPON
  beq :+
  ldy #pm_dfn-pm_atk
:
  stx tmp0
  tya
  clc
  adc tmp0
  tax
  lda pm_atk,x
  clc
  adc IT_POW
  bcc :+
  lda #255
:
  sta pm_atk,x
  ldx ec_s
@next:
  dex
  bpl @s
  rts

; ---------------------------------------------------------------------
; script steps

; give item (item): to the first member with room, "ARIN gets HERB.".
; If no one has room, says so and the script stops there.
op_give:
  jsr sc_fetch
  pha
  jsr it_load
  pla
  jsr inv_add
  bcs @full
  jsr bb_clear
  jsr bb_name
  lda #<s_iget
  ldx #>s_iget
  jsr bb_str
  jsr bb_item
  jsr bb_dot
  jsr say_buf
  jmp run_script
@full:
  lda #<s_noroom
  ldx #>s_noroom
  jsr bb_cs
  jsr bb_item
  jsr bb_dot
  jsr say_buf
  jmp op_end

; take item (item): from whoever has it first. If no one does, the script
; stops there (so "take item" can check for a key).
op_take:
  jsr sc_fetch
  jsr inv_find
  bcc :+
  jmp op_end
:
  jsr inv_drop
  jmp run_script

; gold (0 give / 1 take, amount 16-bit). Giving says "The party gets N
; gold."; taking says nothing, and stops the script if there isn't enough.
op_gold:
  jsr sc_fetch
  sta og_m
  jsr sc_fetch
  sta bn_l
  jsr sc_fetch
  sta bn_h
  lda og_m
  bne @take
  lda gold
  clc
  adc bn_l
  sta gold
  lda gold+1
  adc bn_h
  sta gold+1
  bcc :+
  lda #$FF              ; stops at 65535
  sta gold
  sta gold+1
:
  lda #<s_gets
  ldx #>s_gets
  jsr bb_cs
  jsr bb_num
  lda #<s_gold
  ldx #>s_gold
  jsr bb_str
  jsr say_buf
  jmp run_script
@take:
  lda gold
  sec
  sbc bn_l
  tax
  lda gold+1
  sbc bn_h
  bcs :+
  jmp op_end
:
  sta gold+1
  stx gold
  jmp run_script

; ---------------------------------------------------------------------
; message helpers (they build on the battle message buffer, bt_buf)

bb_item:
  lda #<IT_NAME
  ldx #>IT_NAME
  jmp bb_str
bb_dot:
  lda #'.'
  jmp bb_chr
bb_nl:
  lda #TC_LINE
  jmp bb_chr

; show bt_buf in the text box (waits for a button unless t_nowait).
; Leaves bank 14 selected (bt_buf is RAM, so any bank would do).
say_buf:
  lda #CODE_BANK
  sta tx_bank
  lda #<bt_buf
  sta tx_ptr
  lda #>bt_buf
  sta tx_ptr+1
  jmp show_text

; A/X = string: show just it, without waiting (a prompt under a menu)
prompt:
  jsr bb_cs
  lda #1
  sta t_nowait
  jsr say_buf
  lda #0
  sta t_nowait
  rts

; print bt_buf at screen row pt_r, column pt_c, as one VRAM write (two
; where the nametable wraps). Waits a frame when the buffer gets full.
pr_buf:
  ldx #0
@run:
  lda bt_buf,x
  beq @d
  stx pr_i
  lda pt_c              ; room before the nametable wraps
  clc
  adc cam_tx
  and #31
  eor #$FF
  sec
  adc #32
  sta pr_n
  ldy #0
:
  lda bt_buf,x
  beq :+
  inx
  iny
  cpy pr_n
  bne :-
:
  sty pr_n
  lda pt_r
  ldy pt_c
  jsr scr_addr
  lda pr_n
  jsr vb_header
  ldx pr_i
:
  lda bt_buf,x
  jsr vb_byte
  inx
  inc pt_c
  dec pr_n
  bne :-
  lda vb_idx
  cmp #64
  bcc @run
  stx pr_i
  jsr wait_frame
  ldx pr_i
  jmp @run
@d:
  rts

; X = member (+12 for MP), A = amount: adds up to the max. bn_l/bn_h = how
; much it went up. (The MP arrays sit 12 bytes after the HP ones.)
heal:
  clc
  adc pm_hpl,x
  sta tmp0
  lda pm_hph,x
  adc #0
  sta tmp1
  lda tmp0
  cmp pm_mhpl,x
  lda tmp1
  sbc pm_mhph,x
  bcc :+
  lda pm_mhpl,x
  sta tmp0
  lda pm_mhph,x
  sta tmp1
:
  lda tmp0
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
  rts

; X = slot: bt_buf = "E" (worn) or " ", then the item's name (it_rec).
; -> A/X = bt_buf, for win_item
bb_worn:
  lda inv,x
  pha
  jsr bb_clear
  pla
  asl a
  lda #' '
  bcc :+
  lda #'E'
:
  jsr bb_chr
  lda #' '               ; "E CLUB"
  jsr bb_chr
  jsr bb_item
  lda #<bt_buf
  ldx #>bt_buf
  rts

; A = power -> power minus a random part up to power/4
amount:
  sta tmp2
  lsr a
  lsr a
  clc
  adc #1
  jsr rand_below
  sta tmp0
  lda tmp2
  sec
  sbc tmp0
  sta tmp2
  rts

; ---------------------------------------------------------------------
; pause menu (Start): ITEM, STATUS. B or Start closes it.

pause_menu:
  lda #$FF              ; hide everyone while the menu is open: sprites
  ldx #0                ; would draw over the windows
:
  sta oam,x
  inx
  inx
  inx
  inx
  bne :-
  lda #CODE_BANK
  jsr bankswitch
  jsr pause14
  jsr build_oam
  lda map_bank
  jmp bankswitch

.segment "CODE2"
pause14:
  lda #0
  sta ps_sel
@open:
  ldx #WIN_PAUSE
  jsr win_open
  lda #<str_item
  ldx #>str_item
  ldy #0
  jsr win_item
  lda #<str_equip
  ldx #>str_equip
  ldy #1
  jsr win_item
  lda #<str_status
  ldx #>str_status
  ldy #2
  jsr win_item
@menu:
  ldx #WIN_PAUSE
  jsr win_set
  lda #3                ; back on the last choice
  sta mn_n
  lda #1
  sta mn_cancel
  lda ps_sel
  sta mn_sel
  jsr menu_go
  cmp #$FF
  bne :+
  jmp win_close
:
  sta ps_sel
  cmp #2
  beq @status
  cmp #1
  beq @equip
  jsr item_menu
  jmp @menu
@equip:
  jsr equip_menu
  jmp @menu
@status:
  jsr win_close         ; the status window covers it
  jsr st_show
  jmp @open

; A = choices: menu_run that B can back out of
menu_b:
  sta mn_n
  lda #1
  sta mn_cancel
  jmp menu_run

; pick a member in the WHO window (already open) -> A, or $FF
pick_who:
  ldx #WIN_WHO
  jsr win_set
  lda #3
  jmp menu_b

; open the WHO window with the 3 names
who_open:
  ldx #WIN_WHO
  jsr win_open
  ldy #0
@names:
  sty mu_to
  jsr bb_clear
  ldx mu_to
  jsr bb_name
  lda #<bt_buf
  ldx #>bt_buf
  ldy mu_to
  jsr win_item
  ldy mu_to
  iny
  cpy #3
  bne @names
  rts

; ITEM: whose items, then which, then USE / GIVE / DROP
item_menu:
  jsr who_open
@who:
  jsr close_box
  jsr pick_who
  cmp #$FF
  bne :+
  jmp win_close
:
  sta mu_who
  asl a
  asl a
  asl a
  tax
  lda inv,x
  bne @list
  jsr bb_clear          ; "BRUNO has no items."
  ldx mu_who
  jsr bb_name
  lda #<s_noitems
  ldx #>s_noitems
  jsr bb_str
  jsr say_buf
  jmp @who
@list:
  jsr items_open
@pick:
  ldx #WIN_ITEMS
  jsr win_set
  lda it_n
  jsr menu_b
  cmp #$FF
  bne :+
  jsr win_close
  jmp @who
:
  sta mu_slot
  jsr cur_item
  ldx #WIN_ACT
  jsr win_open
  lda #<str_use
  ldx #>str_use
  ldy #0
  jsr win_item
  lda #<str_give
  ldx #>str_give
  ldy #1
  jsr win_item
  lda #<str_drop
  ldx #>str_drop
  ldy #2
  jsr win_item
@act:
  jsr close_box
  ldx #WIN_ACT
  jsr win_set
  lda #3
  jsr menu_b
  cmp #$FF
  bne :+
  jsr win_close
  jmp @pick
:
  cmp #1
  bne :+
  jmp @give
:
  bcc :+
  jmp @drop
:                       ; USE
  lda IT_KIND
  bne @heal
  jsr bb_uses           ; key items: "ARIN uses KEY. But nothing happens."
  jsr bb_nl
  lda #<s_nothing
  ldx #>s_nothing
  jsr bb_str
  jmp @say
@heal:
  lda #<s_onwhom
  ldx #>s_onwhom
  jsr prompt
  jsr pick_who
  cmp #$FF
  bne :+
  jmp @act
:
  sta mu_to
  jsr bb_uses
  jsr bb_nl
  ldx mu_to
  jsr alive
  bne :+
  lda #<s_nothing       ; can't help someone who's down
  ldx #>s_nothing
  jsr bb_str
  jmp @say
:
  lda IT_POW
  jsr amount
  ldx mu_to
  ldy IT_KIND
  cpy #2
  bne :+
  ldy #12               ; MP
  sty tmp3
  txa
  clc
  adc tmp3
  tax
  lda tmp2
:
  jsr heal
  ldx mu_to
  jsr bb_name
  lda #<s_recovers
  ldx #>s_recovers
  jsr bb_str
  jsr bb_num
  lda #<s_hpdot
  ldx #>s_hpdot
  ldy IT_KIND
  cpy #2
  bne :+
  lda #<s_mpdot
  ldx #>s_mpdot
:
  jsr bb_str
  jsr drop_cur
  jmp @say
@give:
  lda #<s_towhom
  ldx #>s_towhom
  jsr prompt
  jsr pick_who
  cmp #$FF
  beq :+
  sta mu_to
  cmp mu_who
  bne :++
:
  jmp @act
:
  tax
  lda it_id
  jsr inv_give
  bcc :+
  jsr bb_clear          ; "BRUNO has no room."
  ldx mu_to
  jsr bb_name
  lda #<s_full
  ldx #>s_full
  jsr bb_str
  jmp @say
:
  jsr drop_cur
  jsr bb_clear          ; "ARIN gives HERB / to BRUNO."
  ldx mu_who
  jsr bb_name
  lda #<s_gives
  ldx #>s_gives
  jsr bb_str
  jsr bb_item
  jsr bb_nl
  lda #<s_to
  ldx #>s_to
  jsr bb_str
  ldx mu_to
  jsr bb_name
  jsr bb_dot
  jmp @say
@drop:
  lda IT_KIND
  bne :+
  lda #<s_keep          ; key items stay
  ldx #>s_keep
  jsr bb_cs
  jmp @say
:
  jsr drop_cur
  jsr bb_clear          ; "ARIN drops HERB."
  ldx mu_who
  jsr bb_name
  lda #<s_drops
  ldx #>s_drops
  jsr bb_str
  jsr bb_item
  jsr bb_dot
@say:
  jsr say_buf
  ldx #WIN_ACT          ; back to the member list
  jsr win_set
  jsr win_close
  ldx #WIN_ITEMS
  jsr win_set
  jsr win_close
  jmp @who

; "ARIN uses HERB."
bb_uses:
  jsr bb_clear
  ldx mu_who
  jsr bb_name
  lda #<s_uses
  ldx #>s_uses
  jsr bb_str
  jsr bb_item
  jmp bb_dot

; the item picked in the list -> it_rec
cur_item:
  jsr cur_slot
  jsr inv_at
  jmp it_load
cur_slot:
  lda mu_who
  asl a
  asl a
  asl a
  ora mu_slot
  tax
  rts
drop_cur:
  jsr cur_slot
  jmp inv_drop

; open the item list for mu_who; it_n = how many
items_open:
  ldx #WIN_ITEMS
  jsr win_open
  lda #0
  sta it_n
@l:
  lda it_n
  sta mu_slot
  jsr cur_slot
  jsr inv_at
  bcs @d
  jsr it_load
  jsr cur_slot
  jsr bb_worn
  ldy it_n
  jsr win_item
  inc it_n
  lda it_n
  cmp #8
  bne @l
@d:
  rts

; EQUIP: whose gear, then pick a piece to put it on (or take it off).
; Wearing one weapon (or armor...) takes off the one worn before.
equip_menu:
  jsr who_open
@who:
  jsr close_box
  jsr pick_who
  cmp #$FF
  bne :+
  jmp win_close
:
  sta mu_who
  lda #0
  sta mn_sel
@list:
  ldx #WIN_ITEMS        ; the member's gear, worn marked E
  jsr win_open
  lda #0
  sta eq_n
  sta mu_slot
@l:
  jsr cur_slot
  jsr inv_at
  bcs @shown
  jsr it_load
  lda IT_KIND
  cmp #K_WEAPON
  bcc @skip
  jsr cur_slot
  txa
  ldy eq_n
  sta eq_map,y
  jsr bb_worn
  ldy eq_n
  jsr win_item
  inc eq_n
@skip:
  inc mu_slot
  lda mu_slot
  cmp #8
  bne @l
@shown:
  lda eq_n
  bne :+
  jsr win_close
  jsr bb_clear          ; "BRUNO has no gear."
  ldx mu_who
  jsr bb_name
  lda #<s_nogear
  ldx #>s_nogear
  jsr bb_str
  jsr say_buf
  jmp @who
:
  jsr eq_calc           ; "ATTACK 14  DEFENSE 9" under the list
  lda #<s_attack
  ldx #>s_attack
  jsr bb_cs
  ldx mu_who
  lda pm_atk,x
  jsr bb_num8
  lda #<s_defense
  ldx #>s_defense
  jsr bb_str
  ldx mu_who
  lda pm_dfn,x
  jsr bb_num8
  lda #2                ; printed at once, so the cursor answers right away
  sta t_nowait
  jsr say_buf
  lda #0
  sta t_nowait
  ldx #WIN_ITEMS
  jsr win_set
  lda eq_n
  sta mn_n
  lda #1
  sta mn_cancel
  lda mn_sel            ; keep the cursor on the same row
  cmp eq_n
  bcc :+
  lda #0
  sta mn_sel
:
  jsr menu_go
  cmp #$FF
  bne :+
  jsr win_close
  jmp @who
:
  tay
  ldx eq_map,y
  lda inv,x
  bpl @wear
  and #$7F              ; take it off
  sta inv,x
  jmp @again
@wear:
  stx ec_s
  jsr inv_at
  jsr it_load
  ldx mu_who            ; can this class wear it?
  ldy pm_cls,x
  lda bitmask,y
  and IT_CANT
  beq :+
  jsr bb_clear          ; "BRUNO can't use STAFF."
  ldx mu_who
  jsr bb_name
  lda #<s_cant
  ldx #>s_cant
  jsr bb_str
  jsr bb_item
  jsr bb_dot
  jsr say_buf
  jmp @again
:
  lda IT_KIND           ; take off what's worn of the same kind
  sta tmp4
  lda mu_who
  asl a
  asl a
  asl a
  sta mu_slot           ; (reused: first slot of the member)
  ldx #7
@off:
  stx mu_to
  txa
  ora mu_slot
  tax
  lda inv,x
  bpl @no
  stx ec_s+0
  jsr inv_at
  jsr it_load
  lda IT_KIND
  cmp tmp4
  bne @no
  ldx ec_s
  lda inv,x
  and #$7F
  sta inv,x
@no:
  ldx mu_to
  dex
  bpl @off
  ldy mn_sel
  ldx eq_map,y
  lda inv,x
  ora #$80
  sta inv,x
@again:
  jsr win_close
  jmp @list

; A = 0-255 -> bt_buf
bb_num8:
  sta bn_l
  lda #0
  sta bn_h
  jmp bb_num

; STATUS: everyone's level, HP, MP, stats and XP, and the party's gold
st_show:
  jsr eq_calc
  ldx #WIN_STATUS
  jsr win_open
  lda #3
  sta pt_r
  lda #0
  sta st_row
@row:
  jsr bb_clear
  ldx #0
@cell:
  stx st_k
  lda nine,x            ; each member gets 9 columns
  sta tmp3
:
  lda bb_i
  cmp tmp3
  bcs :+
  lda #' '
  jsr bb_chr
  jmp :-
:
  ldx st_k
  jsr st_cell
  ldx st_k
  inx
  cpx #3
  bne @cell
  lda #3
  sta pt_c
  jsr pr_buf
  inc pt_r
  inc st_row
  lda st_row
  cmp #10
  bne @row
  inc pt_r
  lda #<s_goldl
  ldx #>s_goldl
  jsr bb_cs
  lda gold
  sta bn_l
  lda gold+1
  sta bn_h
  jsr bb_num
  lda #3
  sta pt_c
  jsr pr_buf
  jsr wait_ab
  jmp win_close

; X = member, st_row = which line: 0 the name, then a label and a number
st_cell:
  ldy st_row
  bne :+
  jmp bb_name
:
  stx st_k
  lda st_lbl_lo-1,y
  ldx st_lbl_hi-1,y
  jsr bb_str
  ldy st_row
  lda st_lo_l-1,y
  sta src
  lda st_lo_h-1,y
  sta src+1
  ldy st_k
  lda (src),y
  sta bn_l
  ldy st_row
  lda st_hi_l-1,y
  sta src
  lda st_hi_h-1,y
  sta src+1
  ldy st_k
  lda (src),y
  sta bn_h
  lda st_row
  cmp #9
  bne :+
  jmp bb_num            ; XP: up to 5 digits
:
  jmp bb_num3

WIN_WHO    = 12
WIN_ITEMS  = 16
WIN_ACT    = 20
str_item:   .byte "ITEM",0
str_status: .byte "STATUS",0
str_equip:  .byte "EQUIP",0
s_nogear:   .byte " has no gear.",0
s_cant:     .byte " can't use ",0
s_attack:   .byte "ATTACK ",0
s_defense:  .byte "  DEFENSE ",0
str_use:    .byte "USE",0
str_give:   .byte "GIVE",0
str_drop:   .byte "DROP",0
s_noitems:  .byte " has no items.",0
s_uses:     .byte " uses ",0
s_onwhom:   .byte "Use it on whom?",0
s_towhom:   .byte "Give it to whom?",0
s_full:     .byte " has no room.",0
s_gives:    .byte " gives ",0
s_to:       .byte "to ",0
s_keep:     .byte "Better keep that.",0
s_drops:    .byte " drops ",0
s_goldl:    .byte "GOLD ",0
st_l1: .byte "LV ",0
st_l2: .byte "HP ",0
st_l3: .byte "  /",0
st_l4: .byte "MP ",0
st_l6: .byte "AT ",0
st_l7: .byte "AG ",0
st_l8: .byte "DF ",0
st_l9: .byte "XP ",0
st_lbl_lo: .byte <st_l1, <st_l2, <st_l3, <st_l4, <st_l3, <st_l6, <st_l7, <st_l8, <st_l9
st_lbl_hi: .byte >st_l1, >st_l2, >st_l3, >st_l4, >st_l3, >st_l6, >st_l7, >st_l8, >st_l9
st_lo_l: .byte <pm_lv, <pm_hpl, <pm_mhpl, <pm_mpl, <pm_mmpl, <pm_atk, <pm_agi, <pm_dfn, <pm_xpl
st_lo_h: .byte >pm_lv, >pm_hpl, >pm_mhpl, >pm_mpl, >pm_mmpl, >pm_atk, >pm_agi, >pm_dfn, >pm_xpl
st_hi_l: .byte <zero3, <pm_hph, <pm_mhph, <pm_mph, <pm_mmph, <zero3, <zero3, <zero3, <pm_xph
st_hi_h: .byte >zero3, >pm_hph, >pm_mhph, >pm_mph, >pm_mmph, >zero3, >zero3, >zero3, >pm_xph
zero3: .byte 0, 0, 0

.segment "RODATA"
s_iget:     .byte " gets ",0
s_noroom:   .byte "No room for ",0
s_mpdot:    .byte " MP.",0
