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
