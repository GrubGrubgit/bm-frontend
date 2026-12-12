// src/pack/ngarea.js -- NG area-palette selector tables (bank 0). Pure model, no DOM.
//
// RE ground truth (device probes 2026-12-08..10, lift bank7 + watchpoint wasm + forced visits):
// - Room entry latches (bank7 LE3DC/LE438, lifted): X = area; $6D = X;
//   $6E = $AF2C+X (area->sub map, 22 entries, values 0..47); $60/$61/$64 = 0;
//   $76 = 2. LE438 then inline-stages bg0 (pool idx0 triple 26,30,0f +
//   slot0 fill, same bytes F6B5 stages) and runs the animator.
// - Stager = bank7 b7_entry_F6B5, once per room load: 3x Y=RD($6D) reads
//   T_bg1=$AF42+Y, T_bg2=$AF58+Y, T_bg3=$BFE0+Y (bg pool idx, 22 entries
//   each); bank-switch to sp page; A=0/A=1 fixed (sp0/sp1: player sprite
//   constant (07,22,35),(16,26,30)); 2x Y=RD($6E) reads T_sp2=$ACC0+Y,
//   T_sp3=$ACF0+Y (sp pool idx, 48 entries each); X=RD($6E),
//   A=$AC90+X, LSRx4, X=A, A=$B200+X (fill color from 9B block @0x3200:
//   0f 21 38 2c 07 04 05 22 2b) written to all 8 slot-0 positions ($703
//   $707 $70B $70F $713 $717 $71B $71F). 8x JSR F745 each copy one pool
//   triple (3B, A*3+$01/$02 arithmetic) to $704+X (X skips index-0 slots).
//   RD-watchpoint proven on the h21 room-1 load at f8942.
// - Pool = bank0 rows (ngpal.js): bg 12 rows x 12B @0x3000 (48 triples),
//   sp 5 rows x 12B @0x3100 (20 triples). Pool addr = base + index*3.
// - $6E lanes: sp2/sp3/fillT tables are 48 entries (NOT 22): tiling proof
//   fill+48 = sp2 ($2C90+48 = $2CC0), sp2+48 = sp3 ($2CC0+48 = $2CF0),
//   sp3+48 = $2D20 (next data); every byte valid (sp<20, fill hi<9) on
//   both ROMs. bg tables are 22 entries ($AF42+22 = $AF58, $AF58+22 =
//   $AF6E). $AF2C values (entry subs) run 0..47, all <48.
// - Canonical area palette: bg from $6D, sp/fill from $6E=$AF2C[$6D].
//   The game recomputes live $6E from scroll after entry (LE625 tick),
//   so forcing $6E via frame-end pokes races the stager (sp reads use the
//   latched $AF2C value); forcing $6D persists (nothing recomputes it
//   pre-stage). Forced-visit proof pokes $6D only and compares against
//   the canonical ($6D,$AF2C[$6D]) model.
// - Live-validated (h21 room-1 load, PPU pal RAM = ground truth; the $700
//   PPU command buffer is transient scratch, reused by later uploads, and
//   MUST NOT be pinned): forced $6D over stages 0..21 except 1 (subs 0,2,
//   6,9,10,11,12,13,16,17,21,22,23,27,34,35,36,41,45,46,47; stage 1 is
//   covered by the natural room-1 live pin) stages the canonical 32B
//   (slot0 = fill color, triples exact) trap-free, det x2 -- 22/22
//   match, trap-free (sweep 2026-12-10). Natural (0,0)/(1,1) + (2,4)/
//   (2,5) static spots stand. EDIT-PROOF (old): T_bg1[1] 04->06 changes
//   room-1 bg1 (02,14,33)->(07,10,20) live (trap-free, det x2).
// - Palette animator (bank7 LE483, X=$1F sliding down): copies a 9B window
//   [$B000+X..$B008+X] over bg subpals 1-3 every ~5 frames in gated zones.
//   It reads the LIVE pool, so pool edits inherit; it owns no table.
// - LE438 runs the animator (X=$1F, LE483) at every room entry; base
//   room-1 (1,1) drifts by f9500 (sp 8,5 -> 2,3 as $6E advances 1->5).
// - Area seed $0600 = $AFC6[$6D] (22 entries @0x2FC6 bank0, values = enemy
//   kinds <50 = NG_KIND_N): staged by all 5 bank7 area-load paths (LC0A6
//   game-start, LE409/E429 death-return, LE4F6/E511, E526, LE8A8) into RAM
//   $0600 (bank3 enemy-slot base). Proven live on the h21 route (AFC6-log
//   hook, stock-identical observer): f667 E526 (0,3) game start, f4354 E429
//   (0,3) area-0 return, f8942 LE8A8 (1,6) room-1 entry; trap-free, det x2.
//   Frame-boundary $0600 always reads 0: bank3 (b3_entry_8000 slot loop)
//   consumes the seed same-frame (spawn vs 0x25-clear). Per-seed kind
//   mapping is CLOSED (src/pack/ngspawn.js: $877D table + win_L8243
//   stream records, proven live for 17 kinds).
// - Death/lives return paths (bank7 lift + live h21 TAS, CLOSED): $76 =
//   lives (2 = full). Death enters b7_entry_E3C9: A=RD($77); bit7 set ->
//   LE3DC re-latch ($6E=$AF2C[X], $6D=X with X=$6D-1 for $6D<$13;
//   observed $6D/$6E 1->0) and bit7 clear (AND $7F); bit7 clear -> LE3E8
//   directly (same room, $6D/$6E untouched). $77.7 is set by the room-1
//   enemy-init task b7_entry_CCA5 (PC CCA7: LDA #$80; STA $77), state-0
//   entry of task vector table @CC95 (master task table @C1C3): fires once
//   @f9071 on h21 (slot-7 spawn, AFC6[1]=6; $79|=1 + 2x JSR E285 spawn).
//   Full-run $77 PC census (ng_w77_log observer, all 11 bank7 WR-$77
//   sites, verifier-pinned): exactly 2 writes -- CCA7@9071 (0->$80) and
//   E3CF@9217 (E3C9 AND $7F, $80->0). D32D/D35B (ORA $80), siblings
//   CD41/CE7F/CFB6/D0F7 (STA $80), D443 (STA $83), D60C (AND $7F), DF6B
//   (ORA 1/2) never fire on this route. LE3E8: fixed
//   seed WR $0600=$23, hp WR $65=$10, DEC $76: lives remain -> LE409
//   (AFC6[$6D]->$0600 at E429 + F6B5 full palette staging); lives
//   exhausted ($76 0->$FF) -> b7_LE438-direct latch ($6E, $60/$61/$64=0,
//   lives reset 2, inline bg0 + animator), NO seed, NO F6B5: the game-over
//   branch. Live (trap-free, det x2): death1 ~f41xx lives 2->1 ($77.7=0
//   direct, latch f4140 hp16 $64 5->2 via LSR, E429 (0,3) @f4354); death2
//   f9183 lives 1->0 ($77=128, relatch @f9217, $64 27->13, E429 (0,3)
//   @~f9431 -- staging lands ~200f after the visible latch, same ~214f
//   gap as death1); death3 hp=0 @f11454 lives 0->2 @f11492 ($64=0, hp16,
//   no event in (9431,26996]: game-over stages nothing); title-tail E511
//   (0,3) area-load @f26996 = game-over cascade completion (CLOSED):
//   lives $FF -> LE438-direct ($6E latch, lives reset 2, inline bg0,
//   X=$1F) -> LE483 animator cascade (32 outer steps; each LE4CA runs
//   5x(LF104+LF5A2+EB64); tail $59=$10, F768, E7DC; ~15.5k frames
//   f11500->26994 on h21: GAME OVER presentation) -> LE4F6 (E4F6_top
//   spins on $29&$10) -> $29.4 clears f26995 ($A3 $48->0, $5A->$10
//   transient) -> X=$6D=0, AFC6[0]=3->$0600 @E511. Input-independent
//   (tail held-input ignored). Pins: afc6[4] + $A3/$29 release.
//   WR-$6D census is complete
//   (advance INC x2, LE3DC latch, LE8A8 advance): death1's $6D=0
//   persistence independently confirms the direct branch (LE3DC with
//   X=0 would underflow to $FF).
// - Bar 1-2 input-death is CLOSED (no gating; dead-actor + pin-freeze +
//   time-over, tools/verify-ng-bar.mjs 13 pins ALL-GREEN): STAGE 1-2 bar
//   is area (1,1), single-screen (scroll 0 throughout), NMI timer ~150s.
//   h21 enters @f8919 with hp=1 (hit @f8753 in area 0); unshifted tape
//   never exits (3f phase: dies f8439 area-0). Post-entry A/U/D look dead
//   because the actor IS dead: (i) lethal hit starts the death sequence
//   (C 11->1->3-lock @f9426, whole room halts incl. enemies) and the
//   live-hp pin (5 forced 16) stalls its hp==0 advance -- living corpse,
//   pad ignored; (ii) post-death lives==0 is playable last-life gameplay
//   (scroll advances), but the old walker harness START-mashed at lives==0
//   (START only valid at lives==255 = game over; mashing toggles pause).
//   Door-entry C 10/0 cycles are normal landing, not a gate. The timer
//   (NMI-side, ~1/sec) bypasses the stall: time-over (1,1)->(0,0) @f18240
//   with hp=16, lives 1->0. Natural survival past the bar (1hp entry +
//   thug room + ~150s clock) remains gameplay-skill matter, NOT a model
//   gap; sword never lands there (facing-left/crouch/combined slash variants:
//   all $490 slot bytes static 03/04=00 07=0x10 through f9350, zero
//   hits -- scripted chasers); every palette in (1,1) stages through the same F6B5 path.
// - BOSS PALETTES CLOSED (no boss-specific staging path exists): bank7
//   census shows exactly two pool->PPU readers -- the F6B5 room-entry
//   stager (sole caller of the F745 pool-copy; all 8 F745 call sites sit
//   inside F6B5) and the LE483 animator (sliding $B000+X window over live
//   pool bytes) -- plus title/cinema paths (ngpal/ngcine, CLOSED). A 76-site
//   literal-write census of $0700-$071F maps every site into room-entry-orbit
//   functions (F47E 18, LE438 11, F6B5 11, LE483 9, EAC1 7, LC12A 6, LEA97 5,
//   F8F0 4, LF808 3, LF50B 3); no gated/boss-only writer. Every stage's
//   palette -- boss rooms included -- stages through F6B5, proven live for
//   all 22 $6D above. Boss rooms are named by gameplay below (ngAreaRole);
//   palettes stay staging-agnostic (no gated/boss-only writer exists).
// - ACT MAP + DEATH/CHECKPOINT RULES CLOSED (tools/verify-ngacts.mjs ALL-GREEN):
//   AF2C area->sub golden (22B, both ROMs incl. redux): 00 01 02 06 09 0a 0b
//   0c 0d 10 11 15 16 17 1b 22 23 24 29 2d 2e 2f. Room->STAGE text read from
//   genuine-respawn renders (forced windows stage palettes but keep bar
//   geometry; the LE3DC/LE409 death-return path transports genuinely):
//   (0,0)=1-1 (1,1)=1-2 (2,2)=2-1 (3,6)=2-2 (4,9)=2-3 (5,10)=3-1 (6,11)=3-2
//   (7,12)=3-3 (8,13)=4-1 (9,16)=4-2 (10,17)=4-3 (11,21)=4-4 (12,22)=5-1
//   (13,23)=5-2 (14,27)=5-3 (16,35)=6-1 (17,36)=6-2 (18,41)=6-3 (19,45)=6-4
//   (20,46)=6-4 (21,47)=6-5; (15,34) banner unobserved (still stale 1-2 at
//   +186f), inferred 5-4 by position (act-5 end). So acts are 1:{0,1}
//   2:{2,3,4} 3:{5,6,7} 4:{8..11} 5:{12..15} 6:{16..21} (the old
//   {3,6,9,12,16,21} hypothesis was WRONG: those are act second rooms).
//   The 6-4 boss zone spans two rooms (19,45)+(20,46): same arena art +
//   ENEMY boss bar in both, both genuinely reachable (DIRECT77) and fought.
// - Boss evidence grades (gameplay, never palette): (21,47)=6-5 FINAL BOSS
//   CONFIRMED (giant head visual + ENEMY bar + real combat hp 16->14 +
//   act-6 checkpoint target); (19,45)+(20,46)=6-4 boss complex CONFIRMED
//   (arena art + ENEMY bar + combat); (7,12)=3-3 CONFIRMED (ENEMY bar +
//   red demon + scroll-0 $8C=3 lock, hp 16->2 heavy two-way combat, act-3
//   end, death-transit (6,11)); (4,9)=2-3 CONFIRMED (ENEMY bar + statue
//   arena + scroll-0 $8C=3 lock, survives to f11000, hp 16->11 by hits,
//   act-2 end); (11,21)=4-4 CONFIRMED (ENEMY bar + heads/statues +
//   scroll-0 lock, hp 16->1 brutal combat, act-4 end, death-transit
//   (10,17)); (9,16)=4-2 STRONG transit-arena (ENEMY bar + bridge art,
//   scroll ADVANCES 165->461 + hp 16->10 by hits, act-4 middle);
//   (15,34) DOUBTFUL (act-5 end + fuse kill @f9491 exact x3, zero combat;
//   ambush, not a fight);
//   (11,21) CONFIRMED above; (1,1)=1-2 bar-boss CONFIRMED (ENEMY bar visual + enemies + waves
//   + real two-way combat hp 255->253 + combat-driven E3B4 $8B.6+$84.0
//   death @9214 hp-independent; single-screen arena scroll 0;
//   survival = no-hit skill). Boss rooms named by gameplay above (ngAreaRole).
// - Death/return rules (RAM-logic pins, det x2): force-A stages (A,AF2C[A])
//   @f8942; death ~f9214 -> (A-1,AF2C[A-1]) lives 1->0 (minus-1, A<19);
//   A in {19,20} -> (16,35) act-6 checkpoint (double-death -> lives 2);
//   $77.7 clear @f9205 forces the DIRECT same-room branch (LE3E8, no latch)
//   -- genuine re-entry with real combat, the only way to observe deep
//   rooms. Forced rooms die hp/input-independent ~270f (forcing artifact,
//   NOT a room property). (12,22)=5-1 is an autoscroll-pit transit room:
//   idle Ryu drifts input-free (sc 4f->5d), takes a real hit (hp 255->254),
//   scroll reverses and falls, abrupt DIRECT-branch ($77=0) death -- the
//   hp-bypass is a FALL, explained; not a boss. (15,34) differs: $8C stuck
//   at 0x10 (landing) from entry, zero drift, $77 late-set, abrupt LE3DC
//   latch @f9491 exact x3 -- spawn-defect REJECTED (staging correct EAC1/E9E0), kill = LD5BD $8A-fuse
//   (general, hp-independent, zero hits land, frozen throughout) -- NOT
//   combat boss. Re-graded DOUBTFUL above. Genuine boss rooms (18,19,20,21) survive and fight
//   (scroll advances, hp declines by hits).
// - $8C ACTOR-STATE CENSUS + STUCK-LANDING MECHANISM (bank7 lift, live differential):
//   all $8C refs are bank7-local (25: 9 WR + 16 RD). WR census: LE6D8 clear-gate
//   (A=0 STA $8C when ($03|$04)&$0A != 0 -- the grounded/gameplay release, via
//   table[$E782+Y] fetches into $03/$04); LE75F bit4-setter ($8C=($8C&$F5)|$10,
//   reached from LE739 when table[$E782+Y]&$10); LE705/LE71F bit7 accumulators
//   ($8C |= ($8F&$23), $8C |= ($04&$0C), $8C |= $80); LE67E bit7-keeper
//   ($8C &= $80); E9E0 room-entry bulk-clear ($8C=0 with $50/$51/$A0-$A3/$AC/$AD).
//   Entry $8C=0x10 is a normal landing (m1-5 shows it +86f post-entry); healthy
//   rooms release it via LE6D8. Genuine (15,34) never releases: per-frame gate
//   bytes frozen ($03=0xb0,$04=0,$02=7,$07=a4, nat room-1 control churns every
//   frame) so ($03|$04)&$0A==0 fails every frame for 270f+, LE75F reasserts
//   $10 each frame, $77 late-sets (~9320-9440), abrupt LE3DC latch @f9491
//   exact x3 (walker + idle + bossrooms). Same b0/0 bytes occur transiently in
//   healthy landings -- the discriminator is DURATION (frozen9300+frozen9480
//   verifier pins). WHY the fetches freeze is CLOSED: not spawn tables but
//   the $84.2-gated EB7B freeze (see $8A chain below); the EAC1
//   area-entry tables $AFB0/$AF84/$AF00 + $AF16/$AF6E/$AF9A
//   are decoded (see SPAWN-RE below), bank0 @ $8000 golden both ROMs
//   incl. redux. $4E CLOSED (F1AC 16-bit scroll-shift scratch: STA $52 hi,
//   4x LSR $4E + ROR A, STA $4E = scroll-tiles low byte, ADC #$10 to $4F;
//   readers LD90B/LE560/LE581 feed PPU addrs. Live det x2: $4E == scroll>>4
//   on all samples; stale 0xb0 at entry staging, 0 in scroll-0 rooms.)
// - $8A DRIVER CHAIN: CLOSED (bank7 lift + live force-probes, det x2).
//   Staging E9E0/EA1A ($86/$8A from ROM tables indexed by $6E at room
//   entry; room-27 stages $8A=$F8/$86=$F0); freeze/thaw = $84.2 gating
//   EB7B ($84=$52: $8A frozen $D0; thaw t9441 sets $84.2). Ramp = EB7B
//   1x/frame ($8A += signed $89; LEB90 $87 += $37 carry-bumps $89;
//   preset $89=$FC/$87=$00 @t9441; $89 FC->06 over t9441-91; +1..+6/f).
//   Trim arms EC20/EC2D (+-1, $28 bits 2/3) + LF069 ($8A&=$F0) + LF031
//   ($87=$89=0) all INERT here ($28 never has bits 2/3; no trim/zeroing
//   over 110+ frames incl $8A.3 windows). Thaw context @t9433: $77.7 set,
//   $84 40->00, $8C 00->10, $80=$01, control bytes churn->stable.
//   E3C9 callers: E3B4's 3 gates ($63==$FF; $8B.7 via ($63&$8B) N-test;
//   $8B.6 + $84.0) + LD5BD's fuse ($8A>=$F8, then $65==0, $63==$FF).
//   Checks run per-frame INDEPENDENT of $77.7: LD5BD fuse (natural
//   $8A>=$F8 -> LD632 @f9491; forced $63=$FF -> death next frame;
//   forced $65==0 loses to the hp-refresh, death still @f9491) + E3B4
//   gates (forced $8B.7 -> E3C9 death next frame; live: $63=0x95,
//   $8B=0, $84=0x04 all CLEAR while $8A hits $F8 @f9491, exact x5).
//   $77.7 routes the DEATH HANDLING, not the checks: SET -> LE3DC
//   relatch (X=$6D-1; (15,34)->(14,27)) -> LE3E8 (heal, DEC $76 0->$FF)
//   -> LE438 (lives reset 0->2, $6E latch); CLEAR -> LE3E8-direct (same
//   room, $76--, $8B=0) or the LE438 game-over arm when lives==0
//   (reset 2, same-room latch). Proven: $77-clear parks $8A=$F8
//   forever (ramp runs, fuse never fires, no latch, lives 0->2 via
//   LE3E8->LE438); $84-clear delays death exactly 20f (9491->9512);
//   the fuse fires at the FIRST $8A>=$F8 ($FC seen post-delay).
//   Full t9491 path: LD5BD CMP -> LD632 (slot wipe) -> E3C9 -> LE3DB/C
//   -> LE3E8 -> LE438. Pinned (verify-ngacts.mjs, 14 drv pins ALL-GREEN:
//   b87/g63 next-frame kills, hp0 refresh-wins, clr84 20f delay, clr77
//   park+gameover-reset, c77 same-room resets). MID-FRAME ORDER CLOSED
//   (bank7 lift + live 79f post-thaw win9441 det x2 626 events): every
//   frame EB7B E677 E682 E70B E725 plus E765 plus EFF1 F031 plus E864;
//   LD5BD never fires; EB7B gated off f8919-f8941 $84=$52. E682 LE67E
//   keeper $8C and $80; E70B E725 accumulators OR 0 here; E864 LE858 WR
//   $86 churn $2D $2F $30 $32 and up. $8C routing: E9F4 bulk $8C=0 entry
//   $00 boundary; E682 keeper plus E70B E725 per frame; E765 LE75F
//   reasserts $10 landing frames; E701 clear-gate never fires room-1
//   post-thaw. Pinned verifier sp-pce-order.
//   SPAWN-RE PART 1: EAC1 + $63 TIMER + SLOT7 (bank7 lift + live,
//   det x2). EAC1 (X=$6D): $63=[$AFB0+X] (22x $96, golden),
//   $C2=[$AF84+X], Y=[$AF00+X]: $45=(Y&$1C)+$80, $44=0,
//   $47=(Y&3)+$B0, $49=2(Y&3)+$A4, $43=4(Y&3)+$A0,
//   $46=$42=0; $5A=[$AF16+X]>>3 ($01 at X=1), $59=$10,
//   $0200=$26/01=0/02=$20/03=$A0, $A7=8; $0700=3/01=$96/
//   02=$20/03=[$AF6E+X]>>4/04=$18/05=[$AF6E+X]&$0F/06=0; tail F90C.
//   Callers: E526 boot (X=$6D=0), LE8A8 transitions (X=$6D+1), LE409
//   death-return (X=current $6D: 190x LF104/LF5A2/EB64 loop (X=$BE->0),
//   F8F0/EAC1/E902 + AFC6 seed @E429; EAC1 reads the relatched $6D). Entries:
//   X in {0,1} ($C2=$67); death-returns: X=relatched $6D (observed
//   $61 for X=3 @f9405: $5A $01->$05, $45 $80->$84, $63->$96).
//   $C2 varies via E8A0 forward transitions (X=$6D+1; AF84 = 67 67 5F 61
//   67 62 63 67 64 65 5F 67 60 60 5F 67 66 60 5F 67 67 67; E8A0 leg UNOBSERVED
//   (no probed route advances naturally; skill-gated)) AND via LE409
//   death-returns (X=relatched $6D, OBSERVED).
//   $AF tables golden both ROMs incl. redux (pins: af84/afb0/af00/af16/af6e/af9a-golden + ad50-spots).
//   $63/$62 TIMER (LF7E4, per-frame via LC0BB while $4C.6 clear): DEC $62;
//   on wrap $62=$3C + $63-- + CMP $0A: $63<$0A -> $0600=$1B
//   (kind 27) else LF7FC. $63 ticks 150->0 (~62f/step ungated), seeds kind-27
//   ~10 wraps, then $63=$FF -> E3B4 gate -> E3C9 = the ~150s stage
//   time-over (bar entry f8919 + ~9362f ~= f18240 observed, within $62-phase
//   slop). Live: boot $96 -> $51 @f8900 (deaths restage $96), entry $96
//   @f8919, $93 @f9214. E3B4 $63==$FF unreachable except via timer.
//   SLOT7 ($0407, bank7-task-managed; bank3 loop X5 to 0 only): t9071
//   CCA5 task $77.7 setter route-independent frame spawns kind $17
//   ($77=$80 $79 00 to 01 to 41 $0427=$01 $0467=$D0); t9433 thaw second
//   $77.7-set same signature $79 00 to $41 spawns kind $1E ($0427=$1F
//   $0467=$40). Kind-30 live enemy delay ticks down pos advances
//   frozen at t9491 fuse kill not the kill: kill is LD5BD $8A-fuse
//   hp-independent not a kill grab. t9433 setter CLOSED equals
//   task-vector state D0F7 b7_entry_D0F7 LDA $80 STA $77 at D0F9
//   JSR E285 slot staging same vec_0000 table as CCA5. W77 drain
//   forced-16 idle det x2: cca7=80 e3cf=00 d0f9=80 e3cf=00. Reg
//   transition t9432 $77=00 to t9433 $80. Pinned verifier sp-slot7
//   plus sp-pce-w77.
//   CLOSED: f8941/f8942 single LE8A8 call f8919 to f8942 (bank7 lift + live,
//   det x2). PCE exact-9 nat K8960 win8850: e8a8@8919=0 e8ab@8919=1
//   e8b5@8919=1 eac1@8919=0 e902@8922=0 e9e0@8941=0 e9f4@8941=0
//   ea11@8941=32 e8c7@8942=1. f8922 E902 from LE8A8-E8BA only
//   continuation reaching E8C7; other 5 E902 callers excluded
//   structurally: LE409-E421 LE4F6 E526 E8D2-E8E3 E8EA-tail.
//   f8941: X=$6E=1 $6F.7=0 E9E0 path not LEA1A: E9F4 bulk $8C=0,
//   EA11 $86=[$AD50+1]=$20 $8A=[$AD80+1]=$D0. f8942: E8C7 latch
//   $6E=[$AF2C+$6D]=1 plus AFC6[1]=6 to $0600 tail F653.
//   C028 pre-read bank mapper WR $5C plus C02A $FFFF. Tables
//   golden both ROMs: AD50 2020209b9b9bd05b AD80 d0d0d0e8e8e8c058
//   ADB0 ffff9b9b9bff5b3b ADE0 ffff585858ffe858 AF2C canonical.
//   Pinned verifier sp-pce9 sp-pce-order sp-pce-w77.
// - Cinema SCRIPT mapping is CLOSED (src/pack/ngscene.js, 0.6.16): scene
//   table @bank4 $8EE0 (14 scenes), stepper b7_entry_83F5 mapped, nge10.
//   Cinema PALETTES are CLOSED (src/pack/ngcine.js): 120-triple pool
//   @bank4 0x8BB8, 8 selectors in $038C + fill $038B (both script-driven),
//   staged by b4_L8340 (Lo/Hi $8BB4->$8BB8, $8BB6->$8CB7=pool triple 85).
//   Old row0 = pool triples 0-7 (boot scene B). Title rows = ngpal (CLOSED).
// - Pack shape: value-edits only (in-place 1B index diffs over bank 0,
//   same discipline as ngpal/fqpal). bg/map/afc6 lengths 22, sp/fillT 48.
//   Slot maxima: bg idx <48 (pool), sp idx <20 (pool), sub <48 (table),
//   fillT byte hi<9 (block), fillBlk byte <0x40 (palette), afc6 <50 (kind).
export const NGAREA_BANK = 0;
export const NGAREA_N = 22;
export const NGAREA_T_BG1 = 0x2F42;
export const NGAREA_T_BG2 = 0x2F58;
export const NGAREA_T_BG3 = 0x3FE0;
export const NGAREA_T_SUB = 0x2F2C;
export const NGAREA_T_SP2 = 0x2CC0;
export const NGAREA_T_SP3 = 0x2CF0;
export const NGAREA_T_FILLT = 0x2C90;
export const NGAREA_T_AFC6 = 0x2FC6;
export const NGAREA_T_AD50 = 0x2D50;
export const NGAREA_T_AD80 = 0x2D80;
export const NGAREA_T_ADB0 = 0x2DB0;
export const NGAREA_T_ADE0 = 0x2DE0;
export const NGAREA_SP_N = 48;
export const NGAREA_BG_POOL = 0x3000;
export const NGAREA_BG_TRIPLES = 48;
export const NGAREA_SP_POOL = 0x3100;
export const NGAREA_SP_TRIPLES = 20;
export const NGAREA_FILL_BLK = 0x3200;
export const NGAREA_FILL_N = 9;
export function isSafeBgIdx(v) {
  v |= 0;
  return v >= 0 && v < NGAREA_BG_TRIPLES;
}
export function isSafeSpIdx(v) {
  v |= 0;
  return v >= 0 && v < NGAREA_SP_TRIPLES;
}
export function isSafeSubIdx(v) {
  v |= 0;
  return v >= 0 && v < NGAREA_SP_N;
}
export function isSafeFillByte(v) {
  v |= 0;
  return v >= 0 && v <= 255 && ((v >> 4) | 0) < NGAREA_FILL_N;
}
export function isSafeAfc6(v) {
  v |= 0;
  return v >= 0 && v < 50;
}
function needBank0(bank0) {
  return bank0 instanceof Uint8Array && bank0.length === 16384;
}
function u8(arr) {
  return Array.from(arr);
}
export function parseAreas(bank0) {
  const errors = [];
  if (!needBank0(bank0)) return { ok: false, s: null, errors: ['ngarea:need-16K'] };
  const t = (off, i) => bank0[off + i];
  const bg1 = [], bg2 = [], bg3 = [], map = [], afc6 = [];
  for (let i = 0; i < NGAREA_N; i++) {
    bg1.push(t(NGAREA_T_BG1, i)); bg2.push(t(NGAREA_T_BG2, i)); bg3.push(t(NGAREA_T_BG3, i));
    map.push(t(NGAREA_T_SUB, i)); afc6.push(t(NGAREA_T_AFC6, i));
  }
  const sp2 = [], sp3 = [], fillT = [];
  for (let i = 0; i < NGAREA_SP_N; i++) {
    sp2.push(t(NGAREA_T_SP2, i)); sp3.push(t(NGAREA_T_SP3, i)); fillT.push(t(NGAREA_T_FILLT, i));
  }
  for (let i = 0; i < NGAREA_N; i++) {
    if (!isSafeBgIdx(bg1[i])) errors.push('bg1:' + i);
    if (!isSafeBgIdx(bg2[i])) errors.push('bg2:' + i);
    if (!isSafeBgIdx(bg3[i])) errors.push('bg3:' + i);
    if (!isSafeSubIdx(map[i])) errors.push('sub:' + i);
    if (!isSafeAfc6(afc6[i])) errors.push('afc6:' + i);
  }
  for (let i = 0; i < NGAREA_SP_N; i++) {
    if (!isSafeSpIdx(sp2[i])) errors.push('sp2:' + i);
    if (!isSafeSpIdx(sp3[i])) errors.push('sp3:' + i);
    if (!isSafeFillByte(fillT[i])) errors.push('fillT:' + i);
  }
  if (errors.length) return { ok: false, s: null, errors };
  return { ok: true, s: { bg1: bg1, bg2: bg2, bg3: bg3, map: map, afc6: afc6, sp2: sp2, sp3: sp3, fillT: fillT }, errors };
}
export function serializeAreas(s) {
  if (!s) throw new Error('ngarea:s');
  const out = {};
  const take22 = (arr, name) => {
    if (!Array.isArray(arr) || arr.length !== NGAREA_N) throw new Error('ngarea:count:' + name);
    const o = new Uint8Array(NGAREA_N);
    for (let i = 0; i < NGAREA_N; i++) { const v = arr[i] | 0; o[i] = v; }
    return o;
  };
  const take48 = (arr, name) => {
    if (!Array.isArray(arr) || arr.length !== NGAREA_SP_N) throw new Error('ngarea:count:' + name);
    const o = new Uint8Array(NGAREA_SP_N);
    for (let i = 0; i < NGAREA_SP_N; i++) { const v = arr[i] | 0; o[i] = v; }
    return o;
  };
  out.bg1 = take22(s.bg1, 'bg1'); out.bg2 = take22(s.bg2, 'bg2'); out.bg3 = take22(s.bg3, 'bg3');
  out.map = take22(s.map, 'map');
  out.afc6 = take22(s.afc6, 'afc6');
  out.sp2 = take48(s.sp2, 'sp2'); out.sp3 = take48(s.sp3, 'sp3'); out.fillT = take48(s.fillT, 'fillT');
  for (let i = 0; i < NGAREA_N; i++) {
    if (!isSafeBgIdx(out.bg1[i]) || !isSafeBgIdx(out.bg2[i]) || !isSafeBgIdx(out.bg3[i])) throw new Error('ngarea:bg:' + i);
    if (!isSafeSubIdx(out.map[i])) throw new Error('ngarea:sub:' + i);
    if (!isSafeAfc6(out.afc6[i])) throw new Error('ngarea:afc6:' + i);
  }
  for (let i = 0; i < NGAREA_SP_N; i++) {
    if (!isSafeSpIdx(out.sp2[i]) || !isSafeSpIdx(out.sp3[i])) throw new Error('ngarea:sp:' + i);
    if (!isSafeFillByte(out.fillT[i])) throw new Error('ngarea:fillT:' + i);
  }
  return out;
}
export function tripleFromPool(bank0, kind, idx) {
  const base = kind === 'sp' ? NGAREA_SP_POOL : NGAREA_BG_POOL;
  const o = base + (idx | 0) * 3;
  return [bank0[o], bank0[o + 1], bank0[o + 2]];
}
export function entrySub(s, area) {
  return s.map[area | 0] | 0;
}
export function areaSeedFor(s, area) {
  return s.afc6[area | 0] | 0;
}
export function fillColorFor(bank0, fillTByte) {
  return bank0[NGAREA_FILL_BLK + ((fillTByte >> 4) | 0)];
}
// Canonical staged palette for one area (index-0 slots = fill color, as staged).
// bg slots = [0, bg1, bg2, bg3]; sp slots = [0, 1, sp2[sub], sp3[sub]].
export function areaCanonical32(bank0, s, area) {
  const a = area | 0;
  const e = entrySub(s, a);
  const bgIdx = [0, s.bg1[a] | 0, s.bg2[a] | 0, s.bg3[a] | 0];
  const spIdx = [0, 1, s.sp2[e] | 0, s.sp3[e] | 0];
  const fill = fillColorFor(bank0, s.fillT[e] | 0);
  const out = new Uint8Array(32);
  for (let k = 0; k < 4; k++) {
    const t = tripleFromPool(bank0, 'bg', bgIdx[k]);
    out[k * 4] = fill; out[k * 4 + 1] = t[0]; out[k * 4 + 2] = t[1]; out[k * 4 + 3] = t[2];
    const u = tripleFromPool(bank0, 'sp', spIdx[k]);
    out[16 + k * 4] = fill; out[16 + k * 4 + 1] = u[0]; out[16 + k * 4 + 2] = u[1]; out[16 + k * 4 + 3] = u[2];
  }
  return { bytes: out, sub: e, fill: fill };
}
// Legacy 22-window single-area view (byte windows, sub = area index).
// Kept for byte-window checks; canonical (above) is the live model.
export function areaPalette32(bank0, entry) {
  const bgIdx = [0, entry.bg1 | 0, entry.bg2 | 0, entry.bg3 | 0];
  const spIdx = [0, 1, entry.sp2 | 0, entry.sp3 | 0];
  const out = new Uint8Array(32);
  for (let k = 0; k < 4; k++) {
    const t = tripleFromPool(bank0, 'bg', bgIdx[k]);
    out[k * 4] = 0x0F; out[k * 4 + 1] = t[0]; out[k * 4 + 2] = t[1]; out[k * 4 + 3] = t[2];
    const u = tripleFromPool(bank0, 'sp', spIdx[k]);
    out[16 + k * 4] = 0x0F; out[16 + k * 4 + 1] = u[0]; out[16 + k * 4 + 2] = u[1]; out[16 + k * 4 + 3] = u[2];
  }
  return out;
}
export function fillColor(bank0, fillByte) {
  return bank0[NGAREA_FILL_BLK + ((fillByte >> 4) | 0)];
}
export function ngAreaRole(i, sub) {
  if (i === 0) return 'room-0 stage 1-1 start (proven live)';
  if (i === 1) return 'room-1 (proven live)';
  if (i === 2) return 'area 2 (spots validated live)';
  if (i === 4) return 'area $6D=4 sub 9, stage 2-3 boss (ENEMY bar + arena lock + combat, proven live)';
  if (i === 7) return 'area $6D=7 sub 12, stage 3-3 boss (ENEMY bar + scroll-lock + combat, proven live)';
  if (i === 12) return 'area $6D=12 sub 22, stage 5-1 autoscroll transit (proven live)';
  if (i === 9) return 'area $6D=9 sub 16, stage 4-2 transit-arena (ENEMY bar + combat, scroll advances, proven live)';
  if (i === 11) return 'area $6D=11 sub 21, stage 4-4 boss (ENEMY bar + scroll-lock + combat, proven live)';
  if (i === 15) return 'area $6D=15 sub 34, stage 5-4 act end (scripted $8A-fuse kill, proven live)';
  if (i === 19) return 'area $6D=19 sub 45, stage 6-4 boss (arena, proven live)';
  if (i === 20) return 'area $6D=20 sub 46, stage 6-4 boss (arena, proven live)';
  if (i === 21) return 'area $6D=21 sub 47, stage 6-5 FINAL BOSS (proven live)';
  const extra = (sub === undefined) ? '' : ' sub ' + sub;
  return 'area $6D=' + i + extra + ' (forced-visit proven live)';
}
