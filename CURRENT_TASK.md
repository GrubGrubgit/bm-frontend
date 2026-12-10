## 2026-12-10 DONE -- NG cinema palette pool CLOSED (120-triple selectors+pool, editor + pins, to release)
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
