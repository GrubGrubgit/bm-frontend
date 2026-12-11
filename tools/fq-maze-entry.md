# FQ maze + building-room entry via A-press (live-proven)

Date: 2026-12-11. Engine: stock frontend/build/fq.wasm (trap-free build).
Input: scratch/fqtas-pads.bin (70845-frame BizHawk TAS, DIV=0x4532).
Probes fqm18-fqm42 (session home, not committed). Screenshots: workspace
scratch/fqm*.raw.png + session-home fqm41-t*.raw (raw RGBA 256x240).

## Headline

A-press on special ground tiles enters first-person maze interiors and
building rooms. Dispatch is bank7 CF93. Two entries are fresh-boot proven:
maze-B at (0x2c0,0x340) and Thing's room ($05A0=4) at (0x160,0x380).

## Static dispatch (fq-recomp/gen/bank7.c; ROM PRG 256KB, bank7 @ file 0x1C000)

CF93 gate: $015D>=2 AND $CB==0, else return. Then stage
$D2=0x18 $D1=0x08 $10=0xF0 $11=0x04, JSR D1C3 (map tile at Fester into X):

- tile 6B/09 -> LCFD4: C3C5, DEC $015D, clear $0300-$037F, LCFE9 loop
  (Y-hi $04FA vs [$D017+X], X-hi $04FC vs [$D01D+X], 5 entries) -> $0508=X
  (fallthrough X=5) -> bank5 map (LC9D2) + JSR L8000. MAZE-A.
- tile 56/57 -> LD023: C3C5, DEC $015D, clear $0300, LD038 loop
  (Y-hi vs [$D066+X], X-hi vs [$D06D+X], 6 entries) -> $05A0=X = room number
  (fallthrough X=6, past the 6-vector table) -> bank5 map + JSR L8003
  (win_8003 UNLIFTED in stock -> unreachable trap). ROOMS.
- tile B6/B7 -> LCFCC: C3C5, LD074 (DEC $015D, clear $0300, NO coord table)
  -> D088 (bank5 map + JSR L800C; win_800C works stock). MAZE-B.
- other tiles -> return, no entry.

C3C5 region gate (called with A=0x38): A==$91/$92/$93 -> LC3E6 return
(no entry). Else STA $00, A=$FF vs $91/$92/$93 -> LC3E7/LC3EE/LC3F5.
Zone-0x30 street has $91=$92=$93=$FF (live), so the gate passes there.

## Tables (ROM bytes, verified against live)

Room table $D066 (Y-hi) / $D06D (X-hi), 6 entries, index = $05A0:
  0: (00,07)  1: (05,01)  2: (05,00)  3: (00,02)  4: (03,01)  5: (00,00)
Maze-A table $D017 (Y-hi) / $D01D (X-hi), 5 entries, index = $0508:
  0: (01,00)  1: (03,00)  2: (04,05)  3: (05,05)  4: (05,04)
Bank5 $8447 vectors (serve the MAZE path via b5_entry_800F, X=$0508*2):
  $8459 $84D9 $8579 $8619 $86D9 $8799 (NOT room vectors - corrected).
Bank5 $8000 jump table: win_8000->JMP $8324, win_8003->JMP $83E3,
win_8006->JMP $A66D, win_800C->JMP $A9EF. Room dispatch = $83E3 (unlifted).
## Live proofs (stock, fresh-boot single-point probes unless noted)

- MAZE: teleport (0x2c0,0x340) zone 0x30 + A@40-42 -> (2c0,33f) z07/m00
  CB=1 -> ze0/m04 CB=1 D8=09 = wireframe view. Tile class deduced B6/B7
  (maze-B): (Y-hi 03, X-hi 02) is NOT in the maze-A table, and $0508 stays
  0 (maze-A fallthrough would set 5). Second A toggles CB 1->0 (overhead
  view of the same ze0 grounds); B does nothing; START clears CB and opens
  the z56 inventory menu. Walk bounds X 2c0-338, Y 30f-33f (walls: FC=cf).
  Render follows POSITION but is facing-INVARIANT: strict same-pos E-vs-S
  test (DOWN tap into south wall, pos fixed 2c0,33f, F6 00->02) diffs
  6/61440 px. $0502-$0505 stay 0, $05A0 stays 0. D8 01<->09 on entry/exit.
- THING ROOM: (0x160,0x380) z30 + A -> z96 -> z60 -> z50/m01 $05A0=4
  (table idx4 = (Y-hi 03, X-hi 01) EXACT match). Screenshot: THING GIVES
  YOU POTIONS. (proven on session fq-maze.wasm; stock traps at win_8003
  on the identical path - fqm40 x160y380A err=unreachable, trap in A window).
- FRESH-BOOT NEGATIVES (stock, zone stable 0x30, A no-op): (0x160,0x320),
  (0x160,0x360), room-box centers (0x780,0x080) (0x180,0x580) (0x080,0x580)
  (0x280,0x080) (0x080,0x080). Box centers are NOT doors; doors are exact
  56/57 tiles somewhere inside the (X-hi,Y-hi) boxes - exact pixels are a
  map-decode follow-up (find 56/57 tiles via fqMapDecodeByte), not blind X/Y.
## Census status + methods warning

Full-map A-press census (stock, 1056-pt grid X 0-3E0 x Y 200-600 step 20,
DIV+50f/point, slices fqm33): maze-CB=1 cluster incl. proven (2c0,340);
extra CB=1 hits (2c0,440) (2e0,300/400/500) are CARRYOVER-SUSPECT and need
fresh-boot confirmation. Slice traps: idx42 (020,320) room-candidate
(unconfirmed); idx375 (160,380) = Thing room (confirmed).

WARNING - do not trust multi-point sweep diffs at face value: runs carry
zone/CB/$05A0 state across teleports (39f settle is NOT enough). Post values
conflate teleport-settle drift with A effects, CB/$05A0 linger into later
points, and trap points are state-dependent (slice264 died at idx372 =
(160,320), yet fresh-boot (160,320)+A is clean). Only fresh-boot
single-point probes (fqm40 pattern) are conclusive. Snapshot/restore probing
was REJECTED: snapshot-at-DIV-1 + 1-frame re-emu reads zone 0x20 where
continuous runs hold 0x30 (fqm35m vs fqm26/fqm37) - root cause undiagnosed,
restore-based negatives void.

## Inside the maze (zone 0xe0 mode 04, CB=1)

Arrows move overhead X/Y ($04FB/C, $04F9/A), facing $04F6 (UP=03 DOWN=02
LEFT=01 RIGHT=00, flips on 3rd frame of a held direction, movement starts
same frame or blocks at walls). Screenshots: entry (fqm27-ta0), N/E/S/W
walls (fqm28-tf0/t190/t258/t2d0), overhead courtyard with CB=0 (fqm29-tff).

## Engine gaps (do NOT ship workarounds)

- Stock win_8003 unlifted: every room entry traps (unreachable). Room
  dispatch bank5 $83E3 + per-room contents (NPC/item) need a bank5 lift
  (vendor work) - only room4 content is known (Thing, potions).
- Session fq-maze.wasm (MANUAL_WIN arms for win_8000/8003/8006/800C;
  uncommitted fq-recomp changes RE.md, build/engine/combined.c,
  tools/lift/build_combined.py) enters rooms but RECURSES on some paths
  (nmi_poll->sync_dots RangeError) - arms unsound as added, not committed.
- Exact door pixels for rooms 0,1,2,3,5 + maze-A portals + unconfirmed
  maze-cluster points: open, map-decode driven.

## Editor feasibility

Docs-only. Entry tables are static (above); $015D fee DEC per entry
(probes pin 5). No RAM knobs shipped. Follow-up: door-pixel census via the
maps decoder, then (optionally) a bank5 room-content lift.
## Follow-up 2026-12-11 (probes fqm40 m1-m4/t5, n1-n5; batches fqm43/fqm44)

- Maze-cluster CB=1 hits REJECTED fresh-boot: (0x2c0,0x440),
  (0x2e0,0x300), (0x2e0,0x400), (0x2e0,0x500) all zone-0x30-stable, A no-op.
  The sweep hits were CB=1 linger from the proven (0x2c0,0x340) entry.
  Single proven maze entry stands.
- Maze-A idx1 door FOUND at (0x020,0x320): fresh-boot A traps in the A
  window (t=40 z07/m00, then unreachable). Tile 6B/09 + table match
  (Y-hi 03, X-hi 00) -> $0508=1 -> JSR L8000 -> win_8000 UNLIFTED on stock
  (traps like win_8003). Only maze-B (L800C, bank4 arm) runs on stock.
- (0x320,0x5c0)+A clean (zone drifts 30->ze0 grounds, A no-op); teleport-only
  control also clean. Slice792 trap is therefore idx856+ (tail X 0x320
  Y 0x5e0+ / X 0x340-0x3E0) - still unclassified.
- Maze-A idx0/2/3/4 box centers (080,180),(580,480),(580,580),(480,580) all
  clean (zone 0x30 or ze0-grounds drift, A no-op). Exact door pixels remain
  a map-decode follow-up (find 6B/09 and 56/57 tiles via fqMapDecodeByte).
## Follow-up 2 2026-12-11 (probes fqm45-fqm50)

- Slice792 tail resolved: sweep SLICE=856:200 trapped at FIRST point idx856
  = (0x320,0x5e0); rest of tail (idx857-1055) completed STOP, trap-free.
  Fresh-boot (320,5e0)+A traps in the A window (t40 z07/m00, unreachable).
  Maze-wasm classifies it: $0508=5, zone flicker then ze0/m04, CB=0 A0=0 =
  MAZE-A FALLTHROUGH (coords (Y-hi 05, X-hi 03) match no table row). Stock
  traps at win_8000.
- Match-vs-fallthrough nailed on maze-wasm: (020,320) -> $0508=1 (table idx1
  exact hit); (320,5e0) -> $0508=5 (fallthrough). So ANY 6B/09 tile enters
  maze-A (matched index, else 5); by symmetry ANY 56/57 tile enters rooms
  (matched index, else 6); B6/B7 maze-B needs no coords. Model complete.
- Second working maze-B door: (0x360,0x480)+A fresh-boot stock -> CB=1 from
  t42, ze0/m04 stable to t99. Sweep idx911 CHG (z07/m00 CB=1) was real; the
  918/932/940 CB=1 chain was linger.
- Maze-A idx1 door confined to the Y~0x320 tile row: (020,340),(020,360),
  (020,380),(020,3a0),(020,3e0),(020,300),(020,2e0) all fresh-boot clean.
- Census final: full 1056-pt stock sweep traps at exactly 3 points, all
  fresh-boot confirmed: idx42 (020,320) maze-A idx1, idx375 (160,380) room4,
  idx856 (320,5e0) maze-A fallthrough. Everything else = teleport-settle
  drift or CB/$05A0 linger. win_8000 + win_8003 unlifted on stock (trap);
  only maze-B win_800C runs.
- Still open: exact door pixels (rooms 0-3/5, maze-A idx0/2/3/4, further
  maze-B doors); per-room contents ($83E3+ bank5 lift, vendor work);
  X=0x20 Y 0x400-0x600 fresh-boot (9 pts, low value).
