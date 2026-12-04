
## 2026-12-04 DONE — v0.6.1: FQ/JTS/NG editor BM-parity shipped (user escalation)
- eea3592 parity (tabs, export/IPS, cross-game CHR import), 4627db0 doc.id fix, 649b03d doc.patches.length fix; suites green (fqjts 60/60, ng 19/19).
- Mirror: src/bm/ at 649b03d (68 files incl new pack/exportdl.js, zero mismatches); preview shell green, www v0.6.1, all 21 new editor IDs present.
- Tag v0.6.1 -> 649b03d. First tag-push release run failed in attach step only (gh cwd was workspace root, not a git repo); fixed by 3588b3e (working-directory: frontend). Dispatch re-run green; release v0.6.1 + BM-Web.apk (1808162 B, signed, zero nes) attached.
