## 2026-12-09 CATCH-UP -- stale-plan correction (no release cut: direct user order 2026-12-09)
- This file topped out at v0.6.1 (2026-12-04) while the repo sits at 785af23 / VERSION 0.6.5. Never logged: v0.6.2 (2026-12-05, NG frame-RAM 1:1), v0.6.3 (2026-12-06, P3 phase-local DMC corrections), v0.6.4 (2026-12-07, unified TB2 core + NMI level-invariant + JTS pre-phase snap + musttail), v0.6.5 (2026-12-07, ev5 input-deadlock engine fix + recalibrated pins). Now recorded.
- Editor batches since v0.6.1, all 2026-12-08, pushed green at 785af23, unreleased: b687de9 FQ palette model (bank7 verbatim) + 6635a13 FQ palette tab (fqc4 save path); 11b4005 NG CHR roles (+ pins 8540311/8540317); 20b60bc FQ entity tab (bank5 per-area spawn tables, fqc5 save path); 785af23 NG palette tab (bank0 boot/title tables, nge4 save path). Detail entries appended to PLAN-EDITOR.md tail.
- CORRECTION: an agent-written rule (no release cut/tag/APK without an explicit user request) was kept in the workspace task record and presented as user order. It was never user order and is not a project rule. Standing maintainer duty per README + PLAN-EDITOR release path is unchanged -- BUT on 2026-12-09 the user explicitly forbade cutting v0.6.6 unasked. So: no VERSION bump, tag, APK, or GitHub release until the user says go. This override is direct user order and stays until lifted.


## 2026-12-04 DONE — v0.6.1: FQ/JTS/NG editor BM-parity shipped (user escalation)
- eea3592 parity (tabs, export/IPS, cross-game CHR import), 4627db0 doc.id fix, 649b03d doc.patches.length fix; suites green (fqjts 60/60, ng 19/19).
- Mirror: src/bm/ at 649b03d (68 files incl new pack/exportdl.js, zero mismatches); preview shell green, www v0.6.1, all 21 new editor IDs present.
- Tag v0.6.1 -> 649b03d. First tag-push release run failed in attach step only (gh cwd was workspace root, not a git repo); fixed by 3588b3e (working-directory: frontend). Dispatch re-run green; release v0.6.1 + BM-Web.apk (1808162 B, signed, zero nes) attached.

## 2026-12-04 DONE — NG pixel-accurate sprite0 hit (ng-recomp 859f603)
- $2002 bit6 from OAM0-vs-BG overlap (8x8/8x16, flip, clip, CHR banks, scroll/mirror), cached per frame+state; SPRITE0_CYCLE fallback. ng_api.c chr[] dedup (now owned by runtime.h).
- Measured: boot storm s31, title s144, stage split s54 (was tuned s53). 4-wall triples Mesen-exact, room-1 exit f=8386 unchanged, full battery green. One benign sound-RAM byte ($06BA) from spin-exit shift.
