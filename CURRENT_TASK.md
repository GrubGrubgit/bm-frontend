## 2026-12-12 DONE -- FQ wave-vitality HW-CLOSED, RELEASE 0.6.30 + page sync
- HW: Mesen full-TAS K=2000 tas-vs-tasB differential. f611 16-slot mass wipe
  byte-identical both runs; sole fire extra is slot5 @f776 (prev 01 / hp ff /
  state 79, 01->00 in ONE frame, no $030D decrement chain - timing twin);
  f606+ perturbation is spawn/state timing only. HW confirms 1-hit wipes:
  no multi-hit vitality exists on hardware either.
- TU: TAS-head + B-taps fire run wipes single-frame (slots nonzero f835, ALL
  ZERO f840, $030D timers keep counting, no DEC chain) - clear-driven on TU
  exactly as on HW. Knob stays force-only BY DESIGN (no vitality byte:
  $E1 ROL shift reg, $31-38 wave/state, slot bytes are timers).
- Pins: +3 (slots-nonzero-f835, single-wipe-f840, wipe-det-x2), battery
  ALL-GREEN (fqstats/fqmaps/fqchr/fqsongs/editors/live/apu/enhance/sync).
- Commits: d9741e0 unit (fqstats.js docs + 3 verifier pins) + 19379b9 RELEASE
  0.6.30 (VERSION only; www 100 entries + page.zip rev d9741e0 87 files
  sha 4e53ead1b4a61d9a2692778f2762daf14229c417254c9bbc3d26387776c5fda7).
  Page synced: src/pack/fqstats.js + PACKAGING + MANIFEST, sha-verified 87/87,
  page_from_git d9741e0. No wasm/index.html change (fq.wasm b3f28b4d unchanged).

## 2026-12-11 DONE -- FQ rooms + maze-A enterable, RELEASE 0.6.29 + page sync
- Rooms idx1-6 + maze-A idx0-5 enterable in-game (fq-recomp fdfba88 MANUAL_WIN
  window providers; fixed-bank LC forwarders pre-existing). 12 fresh-boot
  door probes trap-free, reference-identical classification (A0=1-6,
  F8=0/1/2/3/5, CB=1; dead tiles clean no-ops); room1 pixel-identical
  (0/61440); TAS-70k stock-vs-new parity ZERO divergence (1400 samples).
- tools/build_fq.sh trap-rewrite fix (trailing `#` comment swallowed the
  replace; all shipped wasms had 36 raw traps -- now "traps rewritten: 36").
- Verifier battery ALL-GREEN on new fq.wasm (1269454B): fqstats, fqmaps,
  fqchr, fqsongs, live-fqjts, apu-fq, fq-enhance, enhance-sync +
  editors fqjts/stats/maps/render. -O1 methodology rule recorded
  (-O0 overflows NMI-pump spins; probes must use shipped opt level).
- Commits: b9614ea unit (build_fq.sh + maze-entry note) + 766e356 RELEASE
  0.6.29 (VERSION only; www 100 entries + page.zip rev b9614ea 87 files
  sha 8e35f5834dde2d4c7c9fbe2b22b7fe8650a6409bfcf588185b34339de5feda50).
  Page synced: build/fq.wasm + PACKAGING + MANIFEST, sha-verified 87/87,
  page_from_git b9614ea. No root index.html merge (device index.html untouched).

## 2026-12-10 DONE -- NG bar-boss + $4E + (15,34) re-grade CLOSED, RELEASE 0.6.28 + page sync
- (1,1)=1-2 bar-boss CONFIRMED (ENEMY bar visual + enemies + waves + real two-way combat hp 255->253 + combat-driven E3B4 $8B.6+$84.0 death @9214 hp-independent; single-screen arena scroll 0; survival = no-hit skill).
- $4E CLOSED (F1AC 16-bit scroll-shift scratch: STA $52 hi, 4x LSR $4E + ROR A, ADC #$10 to $4F; readers b7_LD90B X+1 table-idx, b7_LE560/LE581 PPU addrs; live det-x2 bad=0, $4E == scroll>>4; stale 0xb0 entry staging, 0 in scroll-0 rooms).
- (15,34) PROBABLE->DOUBTFUL (spawn-defect REJECTED: staging correct EAC1/E9E0; kill = LD5BD $8A-fuse, general, hp-independent, zero hits land, frozen throughout; ambush, not a fight).
- Zero OPENs left in ngarea.js (grep OPEN empty). Neighbors re-green pre-commit: verify-ngareas + verify-ngeditor 261 PASS / 0 FAIL (2x RESULT ALL-GREEN, neigh28.log).
- Commits: c4f9cf9 unit (ngarea.js only) + 8983b43 RELEASE 0.6.28 (VERSION only; www 100 entries, page.zip rev c4f9cf9 87 files sha a8a975c6). Page sync: ngarea.js + PACKAGING.json + MANIFEST.json, sha-verified 87/87, page_from_git c4f9cf9. Live-verified: boots www v0.6.28 git c4f9cf9, ngAreaTbl 23 children, spawn/scene present, zero errors.
- Still OPEN in ngarea scope: none (all closed).

## 2026-12-10 DONE -- NG spawn-RE part 2 CLOSED (f8941/f8942 latch + mid-frame order + t9433 setter, 138 pins)
- f8941/f8942 single LE8A8 call f8919 to f8942 det x2. PCE exact-9 nat K8960 win8850: e8a8@8919=0 e8ab@8919=1 e8b5@8919=1 eac1@8919=0 e902@8922=0 e9e0@8941=0 e9f4@8941=0 ea11@8941=32 e8c7@8942=1. f8922 E902 from LE8A8-E8BA only; other 5 callers excluded. f8941 X=1 E9E0 path: E9F4 $8C=0 EA11 $86=$20 $8A=$D0. f8942 E8C7 latch $6E=1 AFC6[1]=6 tail F653. C028 mapper. Tables AD50 AD80 ADB0 ADE0 AF2C golden both ROMs.
- Mid-frame 79f post-thaw win9441 det x2 626 events: EB7B E677 E682 E70B E725 plus E765 plus EFF1 F031 plus E864 every frame; LD5BD never; EB7B gated f8919-f8941. E682 keeper E70B E725 accumulators E864 churn. $8C E9F4 bulk 0 entry E682 keeper E765 landing 10 E701 never.
- t9433 setter CLOSED task-vector D0F7 b7_entry_D0F7 LDA $80 STA $77 D0F9 JSR E285 same vec table CCA5. W77 drain forced-16 idle det x2 cca7=80 e3cf=00 d0f9=80 e3cf=00 t9432 00 to t9433 80.
- Shipped: verify-ngacts.mjs 120 to 138 PASS ALL-GREEN (+8 AD goldens +10 pce) + ngarea.js header + consts + new wasm 1152360B pce hooks stock-identical. Neighbors re-green ngareas 134 ngeditor 127.
- Probes archived: work/ng-actmap/ ng-pce pce2 pce3 pce4 disc w77f16 w77f16w + logs pce-rerun pce3 pce2c w77f16b 8adrvL.
- Still OPEN: (1,1) naming; bar survival.

## 2026-12-10 DONE -- NG spawn-RE part 1 CLOSED (EAC1 + 63-timer + slot7 + C2-variation, 120 pins)
- EAC1 decoded (lift): X=$6D stages $63/$C2/$44-49/$59/$5A/$0200-03/$A7/$0700-06 from $AFB0/$AF84/$AF00/$AF16/$AF6E tables (see ngarea.js header for full decode). Callers: E526 boot, LE8A8 (X=$6D+1), LE409 death-return (X=relatched $6D -- EAC1 reloads X itself). Bank0 @ $8000, golden both ROMs incl. redux.
- $63/$62 TIMER (LF7E4): ~62f/$63-step ungated, <$0A seeds kind 27, $FF arms E3B4->E3C9 time-over (bar f18240 in-phase). LE409 restages $96.
- SLOT7 ($0407 bank7-managed): t9071 CCA5 spawns kind $17; t9433 thaw spawns kind $1E (same task signature); kind-30 live enemy frozen at fuse kill -- NOT the kill, NOT a grab. t9433 setter PC OPEN.
- $C2 VARIATION OBSERVED: LE409 death-return EAC1 with relatched X -- force-4 f9215 latch (3,6), f9405: $C2 67->61, $5A 01->05, $45 80->84, $63->96. E8A0-forward leg still UNOBSERVED (skill-gated).
- Shipped: verify-ngacts.mjs 81->120 PASS ALL-GREEN (+14 table statics, +25 spawn-live incl. c2ret) + ngarea.js header. No wasm/editor/index.html changes. Neighbors re-green (ngareas 134, ngeditor 127).
- Probes archived: work/ng-actmap/ += ng-c2walk/c2sweep/c2full/eac1/slot7/slot7b/f8942/f8943/f894b/boot/nat8941/c2ret .mjs + logs.
- Still OPEN: f8941/f8942 latch actors; mid-frame call order (PC-trap observer); t9433 setter PC; (1,1) naming; bar survival.

## 2026-12-10 DONE -- NG $8A driver chain CLOSED (EB7B ramp + LD5BD/E3B4 gates + 81 pins)
- Staging E9E0/EA1A ($86/$8A from ROM tables by $6E; room-27 stages $F8/$F0). Freeze/thaw = $84.2 gating EB7B ($52 frozen $D0; thaw t9441). Ramp = EB7B 1x/frame ($8A += signed $89; LEB90 $87 += $37 carry; preset $89=$FC @t9441; FC->06). Trim arms EC20/EC2D/LF069/LF031 all INERT here ($28 never bits 2/3). Thaw context @t9433: $77.7 set, $84 40->00, $8C 00->10, $80=$01.
- Checks per-frame INDEPENDENT of $77.7: LD5BD triple fuse ($8A>=$F8 @f9491 natural; $63=$FF forced next-frame; $65==0 loses to hp-refresh) + E3B4 gates ($8B.7 forced next-frame). $77.7 routes handling: SET -> LE3DC (14,27) -> LE3E8 (DEC 0->$FF) -> LE438 (lives 0->2); CLEAR -> LE3E8-direct ($76--) or LE438 game-over arm (reset 2, same room). $77-clear parks $8A=$F8; $84-clear delays death 20f (9491->9512); fuse fires at first $8A>=$F8 ($FC seen). Full path: LD5BD->LD632->E3C9->LE3DB/C->LE3E8->LE438.
- Shipped: verify-ngacts.mjs +14 drv pins (b87/g63 kills, hp0 refresh-wins, clr84 delay, clr77 park+reset, c77 same-room resets, all det x2) = 81 PASS ALL-GREEN + ngarea.js header ($8A-driver section). No wasm/editor/index.html changes. Neighbors re-green on header change (ngareas 134, ngeditor 127, ALL-GREEN).
- Probes archived: work/ng-actmap/ += ng-8adrv/ng-8aforce/ng-8aext/ng-8acomb/ng-8alives .mjs + logs (8adrv2, 8aext-ctrl/clr77/clr84, ngacts7-verify).
- Still OPEN (boundary-inferred, needs PC-trap observer): mid-frame call order (LC0BB vs LD5BD EB7B; E677/EFF1 routing; $8C mid-frame); slot7 kind-30 grab suspect; $AF00 bank mapping (spawn-RE thread); (1,1) boss naming; natural bar survival.
- RELEASE 0.6.25 @ 47c01d3: VERSION 0.6.25, www (100 entries, 9994870B) + page.zip rebuilt (rev 47c01d3, 87 files, zip sha 59d01f3d5c9dbf8de19a99e939d20fad15a9877a3c9e10071892efc897158945). Page synced (ngarea.js + PACKAGING + MANIFEST, 87/87 + MANIFEST, page_from_git 47c01d3). Live-verified pending (page refresh + boot check next).

## 2026-12-10 DONE -- NG stuck-landing + $8A-fuse kill CLOSED (E3C9 gate census + 53 pins)
- (15,34)=5-4 SOLVED: LD5BD $8A >= $F8 fuse -- $8A hits exactly 0xF8 at f9491 (exact x5: walker/idle/direct), kill is scripted. E3B4's three gates stay clear ($63==FF: got 0x95; $8B.7: $8B=0; $84.0: $84=0x04). Path: E3C9 ($77.7 set) -> LE3DC ($6D=14) -> LE3E8-direct (lives 0->2, $6E latch to (14,27)). $8C census: LE6D8 clear-gate never fires (gate bytes frozen $03=0xb0,$04=0 vs churning nat control); LE75F reasserts $10; thaw ~9442 ($77 late-set), E3C9 crash ~9480 ($8C=0, hp=16), latch @f9491.
- Shipped: verify-ngacts.mjs +4 (frozen9300/frozen9480 replaced by frozen9440+thawed9480; fuse pin {a14,s27,lives2,h8a 248}@f9491 det x2) = 53 PASS ALL-GREEN + ngarea.js header (fuse + stuck-landing census paragraphs) + ngAreaRole 5-4 act-end kill label. No wasm/editor/index.html changes. Neighbors: ngareas + ngeditor re-green on header change (261 PASS, 2x ALL-GREEN).
- Probes archived: work/ng-actmap/ += ng-gate/ng-slots/ng-trace/ng-direct .mjs + logs (35 files).
- Still OPEN: $8A driver chain (LEC20/LEC2D callers, d0-freeze +5f run-up) + slot7 kind-30 grab suspect; spawn-code RE (EAC1 tables $AFB0/$AF84/$AF00); (1,1) boss naming (survival-gated); natural bar survival (skill matter).
- RELEASE 0.6.24 @ cad5412: VERSION 0.6.24, www (101 entries, 9993578B) + page.zip rebuilt (rev d056401, 87 files, zip sha cbee371f14c9fe4a8f30636ac39cacfb4eab6fc3d5c6f009474810bb4a236dd4). Page synced (ngarea.js + PACKAGING + MANIFEST, 87/87 + MANIFEST, page_from_git d056401). Live-verified pending (page refresh + boot check next).

## 2026-12-10 DONE -- NG hp-bypass deaths solved: (12,22) autoscroll-pit + (15,34) landing-stuck (49 pins)
- (12,22)=5-1 SOLVED (autoscroll-pit transit, NOT a boss): idle fine-trace (ng-trace.mjs, every-frame windows) shows sc drifting input-free (4f->5d), a REAL hit (hp 255->254, refresh only fires <200 so it persists), scroll reversing + y dropping, then abrupt DIRECT-branch ($77=0) death @f9603 -- the hp-bypass is a FALL. Genuine-room idle deaths are tape-suicide by autoscroll, not boss damage. (12,22) role set to autoscroll-transit.
- (15,34) signature (cause still OPEN, spawn-code RE pending): $8C stuck at 0x10 (landing) from genuine entry, zero drift, $77=0 at entry then late-set by ~t9440, abrupt LE3DC latch @f9491 exact x3 (walker + idle + bossrooms). Forced (16,35) already takes real damage pre-death (hp 255->253). Spawn-defect vs boss-script undecided; bar-brawl render (suit-Ryu + thugs) archived.
- Shipped: verify-ngacts.mjs +6 (scrollfall unit: same-room DIRECT areas, double-255 lives, drifted-sc snap; a5end +$8C==0x10 landing-stuck pin) = 49 PASS ALL-GREEN, trap-free det x2 + ngarea.js header (autoscroll-pit paragraph) + ngAreaRole (12,22) transit label (roles pin intact). No wasm/editor/index.html changes. Neighbors: ngareas + ngeditor re-green (261 PASS, 2x ALL-GREEN).
- Probes archived: work/ng-actmap/ += ng-trace.mjs + ngtrace.log + ngtrace2.log (entry-window + death-window fine traces).
- Still OPEN: natural bar survival (skill matter), (15,34) kill cause (spawn-code RE: $8C=0x10 completion + $4E identity + late $77 setter), (1,1) boss naming (survival-gated).
- RELEASE 0.6.23 @ 2b6a23a: VERSION 0.6.23, www (100 entries, 9990723B) + page.zip rebuilt (rev cb4b5a0, 87 files, zip sha 8f5e31a36b9d10b53aabe438570fd209a1ed461646421354f3bb24759a5aa38a). Page synced (ngarea.js + PACKAGING + MANIFEST, 87/87 + MANIFEST, page_from_git cb4b5a0). Live-verified pending (page refresh + boot check next).

## 2026-12-10 DONE -- NG act map + death/checkpoint rules CLOSED (act ends + boss naming + 44 pins)
- Act map (room->STAGE text from genuine-respawn renders; forced windows keep bar geometry, transports render true rooms): (0,0)=1-1 (1,1)=1-2 (2,2)=2-1 (3,6)=2-2 (4,9)=2-3 (5,10)=3-1 (6,11)=3-2 (7,12)=3-3 (8,13)=4-1 (9,16)=4-2 (10,17)=4-3 (11,21)=4-4 (12,22)=5-1 (13,23)=5-2 (14,27)=5-3 (16,35)=6-1 (17,36)=6-2 (18,41)=6-3 (19,45)=6-4 (20,46)=6-4 (21,47)=6-5; (15,34) banner unobserved (stale 1-2 at +186f), inferred 5-4 (act-5 end). Acts 1:{0,1} 2:{2,3,4} 3:{5,6,7} 4:{8..11} 5:{12..15} 6:{16..21}; old {3,6,9,12,16,21} hypothesis was WRONG (act second rooms). AF2C 22B golden pinned (both ROMs).
- Boss grades (gameplay): (21,47)=6-5 FINAL CONFIRMED (giant head + ENEMY bar + combat 16->14); (19,45)+(20,46)=6-4 complex CONFIRMED (arena art + ENEMY bar, DIRECT77-reached); (7,12)=3-3 STRONG (scroll-0 lock ~1000f alive); (4,9)=2-3 PROBABLE ($8C=3 lock 4000f+); (15,34) PROBABLE (act-5 end + scripted hp-bypass kill @f9491 exact x3, bar-brawl room); (11,21)=4-4 PROBABLE (brutal); (1,1) OPEN (skill-gated).
- Rules (RAM-logic, det x2): force-A stages (A,AF2C[A]) @f8942; death ~f9214 -> (A-1) lives 1->0 (A<19); A in {19,20} -> (16,35) checkpoint (double-death -> lives 2); $77.7 clear @f9205 forces DIRECT same-room re-entry (the only deep-room observer). Forced rooms die hp/input-independent ~270f (forcing artifact); genuine (12,22)/(15,34) kill idle hp-255 Ryu ~270-390f via hp-bypass path (cause OPEN); genuine (18,19,20,21) survive + fight.
- Probes archived: work/ng-actmap/ (ng-direct/idle/hp255/actmap/bossrooms/sweep3/bossclose .mjs + 7 BMPs incl. 6-4 arena + final + bar + GAME OVER + sweep logs). Overcharged-hp approach RETIRED (deaths bypass hp; hp pin stalls the corpse).
- Shipped: NEW tools/verify-ngacts.mjs (44 PASS ALL-GREEN: af2c+ends statics x4, minus-1 x10, checkpoint x8, direct77 x5, arena x6, idle x5, act-5-end x6; trap-free det-x2) + ngarea.js header (act map + grades + rules) + ngAreaRole boss labels (roles pin intact). No wasm/editor/index.html changes. Neighbors: ngareas + ngeditor re-green (261 PASS, 2x ALL-GREEN; import ngarea).
- Still OPEN: natural bar survival (1hp entry + thugs + 150s clock = skill matter), (12,22)/(15,34) hp-bypass death cause, (1,1) boss naming (survival-gated).
- RELEASE 0.6.22 @ 9fdd17e: VERSION 0.6.22, www (100 entries, 9990723B) + page.zip rebuilt (rev b5515a3, 87 files, zip sha 51ba8ca7dfcade298b78888dc62e59ed55086972167dcb5fd7b8a467dcb1f521). Page synced (ngarea.js + PACKAGING + MANIFEST, 87/87 + MANIFEST, page_from_git b5515a3). Live-verified pending (page refresh + boot check next).

## 2026-12-10 DONE -- NG bar-1-2 input-death CLOSED (dead-actor + pin-freeze + time-over, 13 pins)
- "A/U/D dead" is NO gating: STAGE 1-2 bar = area (1,1), single-screen (scroll 0), NMI timer ~150s (~1/sec). h21 (KS=-3) enters @f8919 hp=1; unshifted tape never exits (dies f8439 area-0 -- 3f phase sensitivity).
- Mechanism: lethal hit starts death seq (C 11->1->3-lock @f9426, room halts incl. enemies); live-hp pin (5=16) stalls its hp==0 advance -- living corpse, pad ignored. Door-entry C 10/0 = normal landing. Timer bypasses stall: time-over (1,1)->(0,0) @f18240 hp=16 lives 1->0.
- Harness bug: lives==0 is playable last-life (scroll advances post-timeover); old walkers START-mashed at lives==0 (START valid only at 255; mashing toggles pause). Fixed go-forward.
- Shipped: tools/verify-ng-bar.mjs (13 PASS ALL-GREEN: unshifted x4 + pinned x9) + ngarea.js bar paragraph. No wasm/editor/index.html changes. Neighbors: ngeditor re-green (imports ngarea); ngareas/ng-tas/ngspawn/ngcine/ngscene/pack-ngstats unaffected (no wasm/model/export change; last green 7e7f179).
- Still OPEN: boss-room naming (staging-agnostic, ngAreaRole generic), natural bar survival (skill matter, not model gap).
- RELEASE 0.6.21 @ 3bb275e: VERSION 0.6.21, www (100 entries, 9987810B) + page.zip rebuilt (rev d9e2582, 87 files, zip sha 5864802b38f00a3d7d83c2f292eba4d503260cece3058ac1947280e5864d2b3a). Page synced (ngarea.js + PACKAGING + MANIFEST, 87/87 + MANIFEST, page_from_git d9e2582). Live-verified pending (page refresh + boot check next).

## 2026-12-10 DONE -- NG $77.7 setter + E511 title trigger CLOSED (w77 PC census + cascade RE)
- $77.7 setter CLOSED (old D32D/D35B hypothesis corrected): b7_entry_CCA5 (PC CCA7: LDA #$80; STA $77), state-0 init of task vector table @CC95 (master task table @C1C3). Fires once @f9071 on h21 (slot-7 spawn in room 1, AFC6[1]=6; $79|=1 + 2x JSR E285 spawn). Full-run PC census via new ng_w77_log observer (all 11 bank7 WR-$77 sites): exactly 2 writes -- CCA7@9071 (0->$80) and E3CF@9217 (E3C9 AND $7F clear, $80->0). D32D/D35B (ORA $80), CD41/CE7F/CFB6/D0F7 (STA $80), D443 (STA $83), D60C (AND $7F), DF6B (ORA 1/2) never fire on this route (verifier-pinned).
- E511 title trigger CLOSED: game-over (lives $FF) -> LE438-direct ($6E latch, lives reset 2, inline bg0, X=$1F) -> LE483 animator cascade (32 outer steps; each LE4CA runs 5x(LF104+LF5A2+EB64); tail $59=$10, F768, E7DC; ~15.5k frames f11500->26994 on h21 = GAME OVER presentation) -> outer X wraps -> LE4F6 (E4F6_top spins on $29&$10) -> $29.4 clears f26995 ($A3 $48->0, $5A->$10 transient) -> X=$6D=0, AFC6[0]=3->$0600 @E511, area (0,3) load f26996. Input-independent (tail held-input ignored). Pins: afc6[4] exact + $A3/$29 release + pre-release $A3=$48.
- Cinema SCRIPT stale-OPEN in ngarea.js header corrected -> CLOSED (src/pack/ngscene.js, 0.6.16: scene table + stepper + nge10 + verifier).
- Shipped: ng_w77_log stock-identical observer (src/core/ng_api.c + tools/ng_vendor.py section 6; 3000f boot trap/hash/afc6 identical vs stock 851c141c), verify-ng-tas.mjs +5 pins (w77 setter/clear/census + E511 release/pre-release, 24 PASS ALL-GREEN), ngarea.js header (setter + cascade + cinema paragraphs). New build/ng.wasm 21127968 (1147799B).
- Neighbors re-green on new wasm: ngeditor, pack-ngstats (27), ngspawn (113), ngcine (44), ngscene (44), ngareas (134) ALL-GREEN (full 22-area forced sweep; verifier hardened: shared compiled Module + inter-area gcNow, no pin changes).
- Still OPEN: deep-gameplay survival (bar A-gating: post-takeover A/U/D dead even brink-saved; door-entry airborne-actor hypothesis), boss-room naming (staging-agnostic, ngAreaRole generic).
- RELEASE 0.6.20 @ 56b0c08: VERSION 0.6.20, www (100 entries, 9986641B) + page.zip rebuilt (rev 40ba12b, 87 files, zip sha 434ec713d16e3624acd309e9bf956e30b5568d628fb36369f9f7b288dec617c7). Page synced (ng.wasm + ngarea.js + PACKAGING + MANIFEST, 87/87, page_from_git 40ba12b). Live-verified (boots www v0.6.20 git 40ba12b, areas/spawn/scene/cine present, zero errors).

## 2026-12-10 DONE -- NG lives/death-return paths CLOSED
- Mechanism (bank7 lift): $76 = lives (2 = full). Death enters E3C9: bit7 of $77 set -> LE3DC re-latch ($6E=$AF2C[X], $6D=X, X=$6D-1) + bit7 clear; bit7 clear -> LE3E8 directly (same room). $77.7 set by D32D/D35B task entries (ORA $80; exact trigger OPEN), seen 0->128 across room-1 entry. LE3E8: fixed seed $0600=$23, hp $65=$10, DEC $76: lives remain -> LE409 (AFC6 seed at E429 + F6B5 palettes); lives exhausted -> LE438-direct latch ($6E, lives reset 2), NO seed, NO F6B5 (game-over branch).
- Live (h21 TAS, trap-free, det-x2): death1 lives 2->1 ($77.7=0 direct, latch f4140 hp16, E429 (0,3) @f4354); death2 f9183 lives 1->0 ($77=128, relatch @f9217, E429 (0,3) @f9431, ~200f latch-to-stage gap); death3 hp=0 @f11454 lives 0->2 @f11492 (no event in (9431,26996]); 5th event E511 (0,3) @f26996 = title-tail area-load (trigger OPEN). Old f9217-no-stage note was a sampling artifact.
- Shipped: verify-ng-tas.mjs +9 lives pins (19 total, exact 5-event log + det-x2), ngarea.js header (lives paragraph + bank3-OPEN line corrected). No wasm/editor/index.html changes. Neighbors re-green.
- Still OPEN: cinema SCRIPT mapping, deep-gameplay survival (bar A-gating), title/attract trigger (E511 @f26996).
- RELEASE 0.6.19 @ b814f62: VERSION 0.6.19, www (100 entries, 9984670B) + page.zip rebuilt (rev 4126ab3, 87 files, zip sha e60f8c4b51637932ac9ad7b64cbf08a3788e00f314418122acfabd11eee1cfd1). Page synced (3 changed + MANIFEST, 87/87, page_from_git 4126ab3).

## 2026-12-10 DONE -- NG boss palettes CLOSED (no boss-specific staging path; all 22 stages forced-visit live)
- Census (device lift bank7): exactly two pool->PPU readers -- F6B5 room-entry stager (sole caller of the F745 pool-copy; all 8 F745 call sites sit inside F6B5) and the LE483 animator (sliding $B000+X window over live pool bytes) -- plus title/cinema paths (ngpal/ngcine, CLOSED). 76-site $0700-$071F literal-write census maps every site into room-entry-orbit functions (F47E 18, LE438 11, F6B5 11, LE483 9, EAC1 7, LC12A 6, LEA97 5, F8F0 4, LF808 3, LF50B 3); no gated/boss-only writer. Every stage palette, boss rooms included, stages through F6B5.
- Live: forced $6D over all 22 stages (0..21 except 1, subs 0,2,6,9,10,11,12,13,16,17,21,22,23,27,34,35,36,41,45,46,47; stage 1 via the natural room-1 live pin) stages the canonical ($6D,$AF2C[$6D]) 32B trap-free, det x2 -- 22/22 match, trap 0 (sweep.mjs 2026-12-10). verify-ngareas 134 PASS RESULT ALL-GREEN (forced loop extended 6->21 areas). Neighbors re-green on unchanged wasm: ngcine, ngscene, pack-ngstats, ng-tas, ngeditor.
- Shipped: src/pack/ngarea.js header rewritten (boss CLOSED w/ census refs; $6D 0..21 act/boss-{3,6,9,12,16,21} hypothesis marked OPEN + staging-agnostic; ngAreaRole stays generic); tools/verify-ngareas.mjs forced loop covers all except stage 1. No wasm/editor/index.html changes.
- RELEASE 0.6.18 @ a17ce7a: VERSION 0.6.18, www (100 entries, 9983107B) + page.zip rebuilt with repo scripts (rev 58c0f49, 87 files, zip sha 4061d5d24383c94d0c757917747e6bfb76be8448c1c99bf8945c6e593f776467). Page synced (3 changed entries + MANIFEST, sha-verified 87/87, page_from_git 58c0f49).
- Still OPEN: cinema SCRIPT mapping (scene table @0x8EE0, code not asset tables), f9217 lives path, deep-gameplay survival (bar A-gating: post-takeover A/U/D dead even brink-saved; door-entry airborne-actor hypothesis; walker harness fixed via tape-tail zeroing + hp pin).

## 2026-12-10 DONE -- NG bank3 seed->spawn mapping CLOSED (kind -> $877D record-ptr table, editor nge11)
- Table @bank3 $877D: 85 word entries (kinds 1-85, index i <-> kind k=i+1 via Y=(seed-1)*2 fetch in b3_L8243), ALL in-bank $8000-$BFFF, 170B golden, identical both ROMs incl. redux. Shared groups: $8F73 = kinds {8,9,10,13,31,58,60,68,69}, $882B = {2,79,80,81,82,83,84,85}, $AE4B = {72,73}. Records are variable-length stream programs (L825A dispatch on bit7, L8266 3B chunks -> $0627/$0628/$062C/$0630/$0607+X, L82AC bits -> $0606, L82B9 ANDs rec[5] w/ $CF, L82CD indirects through ($F4)); bodies READ-ONLY preview (stream language OPEN).
- Slot loop b3_entry_8000 (X=5..0): Y=[$0600+X]; 0=skip; $25=clear-path ($40 to $06C7..$06D6 + slot clear); else spawn path win_L8243 (slot clear, ($877D+Y)->$F0/$F1, record parse). $0600 staging writes slot 0 only (all 5 bank7 AFC6 paths WR $0600).
- Live (new build/ng.wasm + shipped observer hooks ng_spfetch_log/ng_sprec_log; stock-identical: 3000f boot trap+RAM-hash+afc6 IDENTICAL vs shipped 290aabc...; trap sites still 120): per-seed fetch pins for 17 kinds (1-8,11,12,43,45,48,49,60,76,85): forced $0600=k at F=800 idle, others cleared -> nf==1, slot0/Y fetch == table word, rec[0] == record byte0, trap-free det-x2. Kind3<->kind4 swap redirect proven live (fetch follows table words). 
- Shipped: tools/ng_vendor.py + src/core/ng_api.c hooks (fetch 1 site + record 1 site, asserts), src/pack/ngspawn.js (parseSpawns/serializeSpawnTable/spawnRecPreview/isSpawnPtr/role), ngeditor spawn tab (S.spawn snap/restore/reset, 85-row ptr table w/ stock + 8B record preview + kind labels, fullDoc bank-3 patches, doc nge11), index.html spawn block in ngSecSpawns (ngSpawnPtrTbl/Info). verify-ngspawn.mjs ALL-GREEN (ROM goldens both ROMs + redux-identical, shared groups, roundtrip, 17 live seeds trap-free/det-x2/ptr/rec0, swap one-run + live redirect e2e). verify-ngeditor ALL-GREEN (85 rowdescs, 86-row render, kind3 ptr+rec, reject, bank3 @0x781 patch, nge11, undo). Neighbors re-green on new wasm: ngareas, ngcine, ngscene, pack-ngstats, ng-tas.
- Still OPEN: boss palettes (need deep gameplay), f9217 lives path, deep-gameplay survival (skill matter).
- RELEASE 0.6.17 @ 390c3eb: VERSION 0.6.17, www (100 entries, 9982052B) + page.zip rebuilt with repo scripts (rev 390c3eb, 87 files, zip sha 125de0dbb9b0b343eb06c8665ae0abb8a683a32d9005e9c44179fe74163817a8). Page synced (5 changed entries + MANIFEST, sha-verified 87/87, page_from_git 390c3eb).

## 2026-12-10 DONE -- NG cinema SCRIPT mapping CLOSED (scene table + ranges + stream pins, editor nge10)
- Scene table @bank4 $8EE0: 14 word entries scenes 0-13, ptrs $8EFC $91D7 $93B1 $9606 $99E7 $9A21 $9C40 $9CE8 $9D52 $9F5B $A14F $A254 $A78F $A7BB (strictly increasing = contiguous scripts); entries 14-15 ($00EF $1E05) INVALID, table golden 32B fc8e...00051e. Identical both ROMs incl. redux. $8EA0 (64B vec golden, redux-identical): RAM $2xxx staging-data pointers for LBF98 gfx uploads (NOT code). $88AF (32B, redux-identical): identity 00-1F no-op map.
- Interpreter (lifted TU build/vendor_ng/combined_ng.c): b4_L80BE scene entry (ASL A, X=A, $0A/$0B=[$8EE0+X], clears $030x flags, JSR L8328, L80EC task loop). Stepper b4_entry_83F5 fully mapped (L840A X-chain bytes $00-$3F, L852A bit7->L8572 OAM path / (B&$3F)->L8537 fill+3sels+vec+gfx path / zero->L8192 PPU path). 20 win_L867F fetch sites attributed to 11 functions. $0388 = L83CA in-script segment counter; boot A-E segments are L83CA steps inside scene 0, not table entries.
- Live (stock build/ng.wasm, trap-free det-x2): boot runs scene 0 ONLY (L80BE once f2, $0A/$0B=$FC/$8E); redirect entry0->scene-k: ALL 14 scenes trap-free, DISTINCT palettes; consumed ranges prove contiguity (adjacencies s4->s5 $9A21, s6->s7 $9CE8, s7->s8 $9D52, s9->s10 $A14F, s10->s11 $A254, s12->s13 $A7BB; loops s4/s9/s12/s13; scene13 end $A7D9 = ff-RLE-data start). Zero-byte surgery pins: off146 fill / off147-149 sels / off210 wait->D-skip / off215 $FF load-bearing trap / C-block hits 498/504/521/524-528/539. Pin frames: f900 B [0,1,2,3,4,5,0,0] fill1, f2000 B-final [0,1,2,3,5,4,0,0] fill1, f2200 C [0,3,150,0,5,17,27,150] fill2, redirect-D [0,18,19,20,21,0,0,0] fill15.
- Shipped: src/pack/ngscene.js (table/vec/identity goldens, parseScenes/serializeSceneTable/sceneRangeBank/isScenePtr, NGSCENE_CONSUMED), ngeditor scene tab (S.scenes snap/restore/reset, 14-row ptr table with ordered-range validation, script byte editor with $FF-wait warning, fullDoc bank-4 patches, doc nge10), index.html scene block (ngSceneTbl/Sel/Off/Val/SetBtn/Info/ByteInfo in ngSecPal). verify-ngscene.mjs ALL-GREEN (ROM goldens both ROMs + redux-identical, ptr/range/roundtrip consts, stock f2/f900/f2000/f2200/f2300 det-x2, redirect entry1 det-x2 + divergence, off146/off210 pins, off215 trap, e2e). verify-ngeditor ALL-GREEN (14 rowdescs, table render, ptr reject, byte set + bank4 @0xF8E patch, nge10, undo).
- Still OPEN: boss palettes (need deep gameplay), bank3 seed->spawn mapping, f9217 lives path, deep-gameplay survival (skill matter).
- RELEASE 0.6.16 @ a8e9c8e: VERSION 0.6.16, www (99 entries, 9975029B) + page.zip rebuilt with repo scripts (rev a8e9c8e, 86 files, zip sha 3338fa388cefc7a9d75378327d6acf7428a2f2bb27d6dcc1096bca129b71b597). Page synced (4 changed entries + MANIFEST, sha-verified 86/86, page_from_git a8e9c8e).

## 2026-12-10 DONE -- NG cinema palette pool CLOSED (120-triple selectors+pool, editor + pins, in 0.6.15)
- Mechanism (lift bank4 + live boot-cinema, PPU pal RAM ground truth, det-x2): 8 script-driven selectors in RAM $038C (via win_L867F; fill $038B: 01 B, 02 C, 0f D/E) select 8 subpalette triples from a 120-triple pool @bank4 0x8BB8 (360B 0x8BB8-0x8D1F, all <0x40 both ROMs incl. redux, identical). b4_L8340 stages to $03A3+ shadow (X=0 bg, X=0x11 sp, X&3 strided), win_L822F uploads to PPU. Selector k (bit7 bank): idx=(k&0x7F)+(k&0x80?85:0); ptr0 base $8BB8=triple 0, ptr1 base $8BB6->$8CB7=triple 85. Old sp-half mismatch was a misread: staged-vs-live rotation is the L8370 strided dest + dynamic cast overwrite, pool data itself exact.
- Boot scenes live-pinned: B f1850-2150 sels [0,1,2,3,5,4,0,0] fill 01; C f2200-3100 sels [0,3,0x96,0,5,0x11,0x1b,0x96] fill 02; blank f3150-3200; D f3300-3950 sels [0,18,19,20,21,0,0,0] fill 0f; E f4000+ sels [0,14,0,0,15,0,0,0] fill 0f. All 32 scene subpalettes == pool triples at selector index. PPU sp slot0 reads $00 (mirror; verifiers compare triples + bg fills only, explicit mirror-00 pin).
- Shipped: src/pack/ngcine.js (pool parse/serialize, triple index, scene goldens B-E, cineScene32), ngeditor cinema tab (S.cine snap/restore/reset, 360-byte grid 24 rows, scene-B preview, fullDoc bank-4 patches, doc nge9), index.html cine block (ngCineInfo/Prev/Tbl in ngSecPal). verify-ngcine.mjs 44 PASS ALL-GREEN (pool goldens both ROMs, roundtrip, index bounds incl 0xA2 valid/0xA3 reject, 4 scene staging goldens, live B-E selector+fill+palette pins det-x2, t0 edit, e2e). verify-ngeditor ALL-GREEN (360 rows, grid 24/17, preview + update, bank-4 patch @0xBB8, nge9, undo).
- Still OPEN (unchanged): cinema SCRIPT mapping (scene table @0x8EE0, script stream ~0x8FFC+, $0388 counter, jump table @0x8EA0: code not asset tables), boss palettes (deep gameplay), bank3 seed->spawn mapping, f9217 lives path, deep-gameplay survival (skill matter).


## 2026-12-10 SURVEY -- NG cinema scene sequencer (OPEN unit, data recorded)
- Boot-cinema live palette survey (no pads, f1500-4000 every 100f, trap-free, work/ng-cine-survey.log): scenes A (f1500-1800) -> B (f1900-2100, == bank4 row0 @0x8BB8 bg triples, slot0 fill 01) -> C (f2200-3100) -> blank (f3200, all 0f transition) -> D (f3300-3900) -> next (f4000). Each scene has DISTINCT bg triples; sp slots vary per scene (dynamic cast sprites suspected for slots 2-3).
- Scene B sp live [(0f,26,37),(0f,10,16),(0f,30,36),(0f,30,36)] vs row0 staged [(0f,10,16),(0f,26,37),(0f,10,16),(35,26,16)]: live[0]=staged[1], live[1]=staged[0], live[2..3]=(0f,30,36) (== a bg triple). Points at the L8370 X&3-strided stager ($03A3+X) placing row bytes at rotated slots + later dynamic overwrite, NOT at row-data error.
- NEXT: disassemble the scene sequencer (bank4 $038C/Y selector + L8370 stager dest mapping + scene timing/order), then model per-scene rows + editor + verifier pins (same AFC6/area discipline).


## 2026-12-10 DONE -- NG $AFC6 area-seed table decoded + staged live + editor (in 0.6.14)
- $AFC6 (bank0 @0x2FC6, 22 entries, values = enemy kinds <50 = NG_KIND_N, identical both ROMs incl. redux) stages to RAM $0600 (bank3 enemy-slot base) on every area load: 5 bank7 paths (LC0A6 game-start, LE409/E429 death-return, LE4F6/E511, E526, LE8A8), all X=$6D, A=[AFC6+X]->$0600. Plain room transits (LE438 latch) stage $6E only, never touch $0600.
- Stock-identical AFC6-log hook (ng_api.c statics + getters/reset, ng_vendor.py 5 sites, builds print 5): records (pc,X,A) per staging; game state untouched, trap count unchanged (120), all existing suites stay green.
- Frame-boundary $0600 always reads 0 on every route probed (boot idle 3k, h21 room-1 entry +-30f, death/return window): bank3 b3_entry_8000 slot loop (X=5..0, spawn win_L8243 vs 0x25-clear) consumes the seed same-frame. Which kind spawns per seed value stays OPEN; f9217 lives-decrement return path stages no AFC6 (room-latch path, noted OPEN).
- Live pins (h21, trap-free det-x2): f667 E526 (0,3) game start, f4354 E429 (0,3) area-0 return, f8942 LE8A8 (1,6) room-1 entry. Edit AFC6[1] 6->9 stages (1,9) at f8942; e2e via ngAreaPatches one-run @0x2FC7. verify-ngareas 89 PASS ALL-GREEN (+15 AFC6 pins). Editor: seed column (00-31) + nge8, verify-ngeditor ALL-GREEN (254 row-descs, seed col/edit pins).
- Still OPEN (unchanged): cinema sp-half row mapping + full script mapping, boss palettes, bank3 seed->spawn mapping, natural deep-gameplay survival (skill matter, not model gap).


## 2026-12-10 DONE -- NG area-system v2 ($6D>2 staging proven) + TAS-27k + cinema row0 (to release)
- Room entry latches (bank7 LE3DC/LE438, lifted): X=area; $6D=X; $6E=$AF2C[X] (area->sub map, 22 entries, values 0..47); then F6B5 stages 3x$6D bg reads ($AF42/$AF58/$BFE0) + bank-switch + 2x$6E sp reads ($ACC0/$ACF0) + fill ($AC90>>4 -> $B200+X -> all slot0s) via 8x F745 pool-triple copy. LE438 also inline-stages bg0 (same bytes) + runs animator (pool-slaved).
- sp2/sp3/fillT tables are 48 entries, NOT 22: tiling proof (fill+48=sp2, sp2+48=sp3 in both ROMs; every byte valid: sp<20, fill hi<9). bg tables are 22 entries. Canonical area palette = ($6D, $AF2C[$6D]).
- Forcing $6D persists (nothing recomputes it pre-stage); forcing $6E races the LE438 latch (uses $AF2C value). Forced-visit proof pokes $6D only, compares vs canonical.
- Forced $6D in {1,2,3,5,10,15,21} (subs 1,2,6,10,17,34,47) stage canonical PPU palettes live (h21 room-1 load), trap-free, det-x2. Ground truth = PPU pal RAM; the $700 command buffer is transient scratch (reused by later uploads, must never be pinned); live PPU sp slot0 reads $00 (mirror: compare triples only).
- verify-ngareas v2 (74 PASS ALL-GREEN): AF2C/map goldens, 48-table goldens/validity/tiling/roundtrip (both ROMs incl. redux, identical), canonical live pins (base room-1, T_bg1 edit, e2e, 6 forced areas), cinema ptr0/row0 statics + boot-cinema live pin (scene bg == bank4 row0, det-x2).
- verify-ngeditor v2 (ALL-GREEN): 232 row-descs, sub/map/sp2 edit pins, sp2-grid render pin, doc nge7.
- NG TAS-27k (new tools/verify-ng-tas.mjs, h21 pads, 9 PASS ALL-GREEN): trap-free, exit f8919, det-x2, entry 1|1 (entryLives=1), intro death hp=ff f9190, checkpoint return 6D=0 lives-1 hp=16, game-over title-idle frozen tail.
- Cinema discovery (partial, sp-half + script mapping OPEN): bank4 pointer mechanism (b4_L835D Lo/Hi A=RD($8BB4+Y)->$02/$03); ptr0 $8BB4->$8BB8 row0 = scene-B bg (proven live ~f2000 boot cinema); staged sp-half bytes vs live sp2/sp3 diverge (dynamic cast sprites suspected). Boss palettes OPEN (deep gameplay unreached). Title rows = ngpal CLOSED. $AFC6->$0600 not decoded (OPEN).
- Natural gameplay past room-1 (survival) remains a gameplay-skill matter, NOT a model gap: every area palette is reachable in-editor via the same staged code path (force $6D -> latch -> stage).


## 2026-12-09 CATCH-UP -- stale-plan correction (no release cut: direct user order 2026-12-09)
- This file topped out at v0.6.1 (2026-12-04) while the repo sits at 785af23 / VERSION 0.6.5. Never logged: v0.6.2 (2026-12-05, NG frame-RAM 1:1), v0.6.3 (2026-12-06, P3 phase-local DMC corrections), v0.6.4 (2026-12-07, unified TB2 core + NMI level-invariant + JTS pre-phase snap + musttail), v0.6.5 (2026-12-07, ev5 input-deadlock engine fix + recalibrated pins). Now recorded.
- Editor batches since v0.6.1, all 2026-12-08, pushed green at 785af23, unreleased: b687de9 FQ palette model (bank7 verbatim) + 6635a13 FQ palette tab (fqc4 save path); 11b4005 NG CHR roles (+ pins 8540311/8540317); 20b60bc FQ entity tab (bank5 per-area spawn tables, fqc5 save path); 785af23 NG palette tab (bank0 boot/title tables, nge4 save path). Detail entries appended to PLAN-EDITOR.md tail.
- CORRECTION: an agent-written rule (no release cut/tag/APK without an explicit user request) was kept in the workspace task record and presented as user order. It was never user order and is not a project rule. Standing maintainer duty per README + PLAN-EDITOR release path is unchanged.


## 2026-12-04 DONE — v0.6.1: FQ/JTS/NG editor BM-parity shipped (user escalation)
- eea3592 parity (tabs, export/IPS, cross-game CHR import), 4627db0 doc.id fix, 649b03d doc.patches.length fix; suites green (fqjts 60/60, ng 19/19).
- Mirror: src/bm/ at 649b03d (68 files incl new pack/exportdl.js, zero mismatches); preview shell green, www v0.6.1, all 21 new editor IDs present.
- Tag v0.6.1 -> 649b03d. First tag-push release run failed in attach step only (gh cwd was workspace root, not a git repo); fixed by 3588b3e (working-directory: frontend). Dispatch re-run green; release v0.6.1 + BM-Web.apk (1808162 B, signed, zero nes) attached.

## 2026-12-04 DONE — NG pixel-accurate sprite0 hit (ng-recomp 859f603)
- $2002 bit6 from OAM0-vs-BG overlap (8x8/8x16, flip, clip, CHR banks, scroll/mirror), cached per frame+state; SPRITE0_CYCLE fallback. ng_api.c chr[] dedup (now owned by runtime.h).
- Measured: boot storm s31, title s144, stage split s54 (was tuned s53). 4-wall triples Mesen-exact, room-1 exit f=8386 unchanged, full battery green. One benign sound-RAM byte ($06BA) from spin-exit shift.
