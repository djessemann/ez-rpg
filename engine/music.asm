; =====================================================================
; music.asm — songs. This is nes-tracker's 6502 driver (its
; src/export6502.js, music_init / music_play / mus_step), extended:
;   - many songs in one bank (MUSIC_BANK), each pattern row stored once:
;     a song is a list of rows, each row 4 pointers to 16-step blocks
;   - songs are started by request (music_song) and played from the NMI,
;     which maps the music bank in and back out; while the main code is
;     switching banks (bs_busy) the NMI skips and catches up next frame
;   - fanfares: play once, then a "back" song starts (from the top)
;   - sound effects: a short list of per-frame register values that
;     borrows pulse 2 or the noise channel; the song keeps going without it
;     and gets the channel back when the effect ends
; Note data, envelopes and register writes are exactly the tracker's, so
; a song sounds the same here as in nes-tracker. See docs/DATA_FORMAT.md,
; "Music" and "Sound effects".
; =====================================================================

MUSIC_BANK  = 13
MB_SLOTS    = $8000     ; 8 songs for title, battle, ... ($FF = none)
MB_SONG_LO  = $8008     ; 16 song addresses
MB_SONG_HI  = $8018
MB_MAPSONG  = $8028     ; each map's song ($FF = none), 64 maps
MB_SFX_LO   = $8068     ; 16 sound effect addresses (hi 0 = none)
MB_SFX_HI   = $8078
SL_TITLE    = 0
SL_BATTLE   = 1
SL_VICTORY  = 2
SL_LEVELUP  = 3
SL_INN      = 4
SL_GAMEOVER = 5
SL_THEEND   = 6

; built-in sound effects (src/core/sfx.js, in the same order)
SFX_CURSOR  = 0
SFX_CONFIRM = 1
SFX_BUMP    = 2
SFX_DOOR    = 3
SFX_STAIRS  = 4
SFX_CHEST   = 5
SFX_HIT     = 6
SFX_HURT    = 7
SFX_MISS    = 8
SFX_SPELL   = 9
SFX_HEAL    = 10
SFX_DEFEAT  = 11
SFX_RUN     = 12
SFX_COIN    = 13

; song header
SH_FPS   = 0            ; frames per step
SH_C1    = 1            ; pulse 1 duty bits | $30
SH_C2    = 2
SH_FLAGS = 3            ; (unused, 0)
SH_ROWS  = 4            ; rows in the song (1-255)
SH_ENV1  = 5            ; 16-byte envelopes: pulse 1, pulse 2, noise
SH_ENV2  = 21
SH_ENVN  = 37
SH_ORDER = 53           ; rows: 4 pointers (pulse 1, pulse 2, triangle, noise)

.segment "ZEROPAGE"
mus_hdr:     .res 2     ; the song's header
mus_ord:     .res 2     ; its next row
mus_p1_ptr:  .res 2     ; this row's blocks (in this order: copied as 8 bytes)
mus_p2_ptr:  .res 2
mus_tri_ptr: .res 2
mus_no_ptr:  .res 2
sfx_ptr:     .res 2

.segment "BSS"
bs_busy:     .res 1     ; the main code is switching banks
mus_owe:     .res 1     ; frames to play at the next chance
mus_on:      .res 1     ; a song is playing
mus_cur:     .res 1     ; which ($FF = none)
mus_want:    .res 1     ; the last one asked for ($FE: a fanfare)
mus_loop:    .res 1     ; the last song asked for with music_song
mus_req:     .res 1     ; 1: start mus_next at the next NMI
mus_next:    .res 1
mus_nonce:   .res 1     ; ... once (a fanfare) if 1
mus_nback:   .res 1     ; ... and then this song
mus_back:    .res 1     ; the playing fanfare's back song
mus_fps:     .res 1
mus_c1:      .res 1
mus_c2:      .res 1
mus_once:    .res 1
mus_left:    .res 1     ; rows left
mus_stepin:  .res 1     ; step in the row (0-15)
mus_frame:   .res 1     ; frames left in the current step
mus_p1_rem:  .res 1     ; steps left on the sounding note (0 = silent)
mus_p2_rem:  .res 1
mus_tri_rem: .res 1
mus_no_rem:  .res 1
mus_p1_env:  .res 1     ; envelope index into the header (SH_ENV1-SH_ENV1+15)
mus_p2_env:  .res 1
mus_no_env:  .res 1
mus_p2_lo:   .res 1     ; the song's pulse 2 period and noise period, put
mus_p2_hi:   .res 1     ; back when an effect lets go of the channel
mus_no_per:  .res 1
sfx_q:       .res 2     ; effects asked for: effect + 1 (0 = none)
sfx_on:      .res 2     ; an effect has pulse 2 / the noise channel
sfx_lo:      .res 2     ; ... its next frame
sfx_hi:      .res 2
sfx_ph:      .res 1     ; pulse 2 period hi the effect last wrote

.segment "BWRAM"
mus_slots:   .res 8     ; copies of the music bank's slot and map tables
mus_maps:    .res 64

.segment "CODE"

; at power-on: the tracker's music_init APU setup, nothing playing
music_init:
  lda #$0f
  sta $4015             ; enable pulse1, pulse2, triangle, noise
  lda #$40
  sta $4017             ; 5-step frame sequencer, no IRQ
  lda #$08
  sta $4001             ; sweep off (negate set so low notes aren't muted)
  sta $4005
  lda #$FF
  sta mus_cur
  sta mus_want
  sta mus_loop
  ; fall through
mus_quiet:
  lda #$30
  sta $4000             ; silent, constant volume, length halt
  ldx sfx_on            ; (not a channel an effect has)
  bne :+
  sta $4004
:
  ldx sfx_on+1
  bne :+
  sta $400c
:
  lda #$80
  sta $4008             ; triangle silent
  rts

; Main code: A = song to play over and over ($FF = silence). Starts at
; the next NMI, unless it's the one already asked for.
music_song:
  sta mus_loop
  cmp mus_want
  beq :+
  sta mus_want
  sta mus_next
  lda #0
  sta mus_nonce
  lda #1
  sta mus_req
:
  rts

; Main code: A = song to play once (a fanfare), X = the song to start
; after it ($FF = silence). Always starts over.
music_fanfare:
  cmp #$FF
  beq @out
  sta mus_next
  stx mus_nback
  lda #$FE
  sta mus_want
  lda #1
  sta mus_nonce
  sta mus_req
@out:
  rts

; X = slot: its song over and over (none set: silence)
music_slot:
  lda mus_slots,x
  jmp music_song

; X = slot: its song over and over; none set: the music stays as it is
music_slot_keep:
  lda mus_slots,x
  cmp #$FF
  bne music_song
  rts

; X = slot: its fanfare, then back to the song before it (mus_loop)
fanfare_slot:
  lda mus_slots,x
  ldx mus_loop
  jmp music_fanfare

; the current map's song
map_music:
  ldx map_id
  lda mus_maps,x
  jmp music_song

; script step: play song (A = song, $FF = silence), until the next map
op_song:
  jsr sc_fetch
  jsr music_song
  jmp run_script

; Any code, any bank: A = sound effect, starting at the next NMI. Keeps X, Y.
sfx_play:
  clc
  adc #1
  pha
  lda sfx_q
  bne :+
  pla
  sta sfx_q
  rts
:
  pla
  sta sfx_q+1
  rts

; script step: play sound effect
op_sfx:
  jsr sc_fetch
  jsr sfx_play
  jmp run_script

; script step: play fanfare (song): once, waiting for it to end; then the
; song from before it starts again
op_fanfare:
  jsr sc_fetch
  ldx mus_loop
  jsr music_fanfare
  jsr wait_music
  jmp run_script

; Wait while a fanfare plays (or is about to start)
wait_music:
  jsr wait_frame
  lda mus_req
  bne wait_music
  lda mus_on
  beq :+
  lda mus_once
  bne wait_music
:
  rts

; at power-on: the slot and map tables -> RAM (any code can read them)
music_tables:
  lda #MUSIC_BANK
  jsr bankswitch
  ldx #7
:
  lda MB_SLOTS,x
  sta mus_slots,x
  dex
  bpl :-
  ldx #63
:
  lda MB_MAPSONG,x
  sta mus_maps,x
  dex
  bpl :-
  rts

; From the NMI, every frame (A/X/Y are saved there)
music_nmi:
  inc mus_owe
  lda bs_busy
  bne @out              ; mid-switch: the mapper can't be touched now
  lda #MUSIC_BANK
  jsr mmc1_prg
  lda mus_req
  beq @play
  lda #0
  sta mus_req
  lda mus_nonce
  sta mus_once
  lda mus_nback
  sta mus_back
  lda mus_next
  jsr mus_start
@play:
  jsr sfx_nmi
@more:
  lda mus_on
  beq @done
  jsr music_play
  dec mus_owe
  bne @more
@done:
  lda #0
  sta mus_owe
  lda cur_bank
  jmp mmc1_prg
@out:
  rts

; From music_nmi (music bank in): start effects asked for, then play a
; frame of each. A pulse 2 effect ending puts the song's note back.
sfx_nmi:
  ldx #0
@q:
  lda sfx_q,x
  beq @nq
  tay
  lda #0
  sta sfx_q,x
  dey
  lda MB_SFX_HI,y
  beq @nq               ; no such effect
  sta sfx_ptr+1
  lda MB_SFX_LO,y
  sta sfx_ptr
  ldy #0
  lda (sfx_ptr),y       ; its channel: 0 pulse 2, 1 noise
  tay
  lda sfx_ptr
  clc
  adc #1
  sta sfx_lo,y
  lda sfx_ptr+1
  adc #0
  sta sfx_hi,y
  lda #1
  sta sfx_on,y
  cpy #0
  bne @nld
  lda #$FF
  sta sfx_ph            ; pulse: write the period hi on its first frame
  bne @nq
@nld:
  lda #$f8
  sta $400f             ; noise: load the length counter (halted)
@nq:
  inx
  cpx #2
  bne @q
  ; pulse 2
  lda sfx_on
  beq @noise
  lda sfx_lo
  sta sfx_ptr
  lda sfx_hi
  sta sfx_ptr+1
  ldy #0
  lda (sfx_ptr),y
  beq @p2end
  sta $4004
  iny
  lda (sfx_ptr),y
  sta $4006
  iny
  lda (sfx_ptr),y
  cmp sfx_ph
  beq :+
  sta sfx_ph
  sta $4007             ; (restarts the wave: only when it changes)
:
  lda sfx_lo
  clc
  adc #3
  sta sfx_lo
  bcc @noise
  inc sfx_hi
  bcs @noise
@p2end:
  sty sfx_on
  lda #$30
  sta $4004             ; quiet, unless the song sounds a note this frame
  lda mus_p2_rem
  beq @noise
  lda mus_p2_hi
  sta $4007
  lda mus_p2_lo
  sta $4006
@noise:
  lda sfx_on+1
  beq @out
  lda sfx_lo+1
  sta sfx_ptr
  lda sfx_hi+1
  sta sfx_ptr+1
  ldy #0
  lda (sfx_ptr),y
  beq @noend
  sta $400c
  iny
  lda (sfx_ptr),y
  sta $400e
  lda sfx_lo+1
  clc
  adc #2
  sta sfx_lo+1
  bcc @out
  inc sfx_hi+1
  rts
@noend:
  sty sfx_on+1
  lda #$30
  sta $400c
  lda mus_no_per
  sta $400e
@out:
  rts

; A = song ($FF = silence)
mus_start:
  sta mus_cur
  lda #0
  sta mus_on
  jsr mus_quiet
  ldx mus_cur
  cpx #$FF
  beq @out
  lda MB_SONG_LO,x
  sta mus_hdr
  lda MB_SONG_HI,x
  sta mus_hdr+1
  ldy #SH_FPS
  lda (mus_hdr),y
  sta mus_fps
  iny
  lda (mus_hdr),y
  sta mus_c1
  iny
  lda (mus_hdr),y
  sta mus_c2
  jsr mus_rewind
  lda #0
  sta mus_p1_rem
  sta mus_p2_rem
  sta mus_tri_rem
  sta mus_no_rem
  lda #1
  sta mus_frame         ; the first music_play starts step 0 at once
  sta mus_on
@out:
  rts

; back to the first row (also the loop point: notes keep sounding)
mus_rewind:
  lda mus_hdr
  clc
  adc #SH_ORDER
  sta mus_ord
  lda mus_hdr+1
  adc #0
  sta mus_ord+1
  ldy #SH_ROWS
  lda (mus_hdr),y
  sta mus_left
  lda #0
  sta mus_stepin
  rts

music_play:
  dec mus_frame
  bne @envelopes
  lda mus_fps
  sta mus_frame
  jsr mus_step
  lda mus_on
  bne @envelopes
  rts                   ; a play-once song just ended

@envelopes:
  ; ---- pulse 1: volume envelope, or silence when no note ----
  lda mus_p1_rem
  bne @p1on
  lda #$30
  sta $4000
  jmp @p2
@p1on:
  ldy mus_p1_env
  lda (mus_hdr),y
  ora mus_c1
  sta $4000
  cpy #SH_ENV1+15
  bcs @p2
  inc mus_p1_env
@p2:
  ldx sfx_on            ; (skip writes to a channel an effect has)
  lda mus_p2_rem
  bne @p2on
  lda #$30
  cpx #0
  bne @noise
  sta $4004
  jmp @noise
@p2on:
  ldy mus_p2_env
  lda (mus_hdr),y
  ora mus_c2
  cpx #0
  bne :+
  sta $4004
:
  cpy #SH_ENV2+15
  bcs @noise
  inc mus_p2_env
@noise:
  ldx sfx_on+1
  lda mus_no_rem
  bne @noon
  lda #$30
  cpx #0
  bne :+
  sta $400c
:
  rts
@noon:
  ldy mus_no_env
  lda (mus_hdr),y
  ora #$30
  cpx #0
  bne :+
  sta $400c
:
  cpy #SH_ENVN+15
  bcs @done
  inc mus_no_env
@done:
  rts

; ---- advance one step: read events, start/stop notes, walk pointers ----
mus_step:
  lda mus_stepin
  bne @events
  lda mus_left          ; a new row: past the last one, the song ends
  bne @row
  lda mus_once
  beq @loop
  lda #0                ; a fanfare ended: its back song, over and over
  sta mus_once
  lda mus_back
  sta mus_want
  jmp mus_start
@loop:
  jsr mus_rewind
@row:
  ldy #7
:
  lda (mus_ord),y
  sta mus_p1_ptr,y
  dey
  bpl :-
  lda mus_ord
  clc
  adc #8
  sta mus_ord
  bcc :+
  inc mus_ord+1
:
  dec mus_left
@events:
  ; pulse 1
  ldy #1
  lda (mus_p1_ptr),y
  cmp #$ff
  beq @p1rest
  sta $4003             ; period hi (also reloads the length counter)
  ldy #0
  lda (mus_p1_ptr),y
  sta $4002             ; period lo
  ldy #2
  lda (mus_p1_ptr),y
  sta mus_p1_rem
  lda #SH_ENV1
  sta mus_p1_env
  jmp @p1next
@p1rest:
  lda mus_p1_rem
  beq @p1next
  dec mus_p1_rem
@p1next:
  clc
  lda mus_p1_ptr
  adc #3
  sta mus_p1_ptr
  bcc @p2ev
  inc mus_p1_ptr+1
@p2ev:
  ; pulse 2
  ldy #1
  lda (mus_p2_ptr),y
  cmp #$ff
  beq @p2rest
  sta mus_p2_hi
  ldx sfx_on
  bne :+
  sta $4007
:
  ldy #0
  lda (mus_p2_ptr),y
  sta mus_p2_lo
  cpx #0
  bne :+
  sta $4006
:
  ldy #2
  lda (mus_p2_ptr),y
  sta mus_p2_rem
  lda #SH_ENV2
  sta mus_p2_env
  jmp @p2next
@p2rest:
  lda mus_p2_rem
  beq @p2next
  dec mus_p2_rem
@p2next:
  clc
  lda mus_p2_ptr
  adc #3
  sta mus_p2_ptr
  bcc @triev
  inc mus_p2_ptr+1
@triev:
  ; triangle — no volume; gate it with the linear counter
  ldy #1
  lda (mus_tri_ptr),y
  cmp #$ff
  beq @trirest
  ora #$f8              ; length-counter load bits (halted, value irrelevant)
  pha
  lda #$ff
  sta $4008             ; linear counter: control set, reload 127 = keep playing
  ldy #0
  lda (mus_tri_ptr),y
  sta $400a
  pla
  sta $400b             ; period hi + linear counter reload
  ldy #2
  lda (mus_tri_ptr),y
  sta mus_tri_rem
  jmp @trinext
@trirest:
  lda mus_tri_rem
  beq @trinext
  dec mus_tri_rem
  bne @trinext
  lda #$80
  sta $4008             ; reload value 0 -> silent at the next quarter-frame
@trinext:
  clc
  lda mus_tri_ptr
  adc #3
  sta mus_tri_ptr
  bcc @noev
  inc mus_tri_ptr+1
@noev:
  ; noise
  ldy #0
  lda (mus_no_ptr),y
  cmp #$ff
  beq @norest
  sta mus_no_per
  ldx sfx_on+1
  bne :+
  sta $400e             ; period index, long mode
  lda #$f8
  sta $400f             ; reload length counter (halted)
:
  ldy #1
  lda (mus_no_ptr),y
  sta mus_no_rem
  lda #SH_ENVN
  sta mus_no_env
  jmp @nonext
@norest:
  lda mus_no_rem
  beq @nonext
  dec mus_no_rem
@nonext:
  clc
  lda mus_no_ptr
  adc #2
  sta mus_no_ptr
  bcc @count
  inc mus_no_ptr+1
@count:
  lda mus_stepin
  clc
  adc #1
  and #15
  sta mus_stepin
  rts
