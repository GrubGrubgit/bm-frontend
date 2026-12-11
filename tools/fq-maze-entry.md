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
## Follow-up 3 2026-12-11 (fast sweep method + X=0x20 close-out)

- X=0x20 Y 0x400-0x600 CLOSED: 17 fresh-boot stock probes (step 0x20),
  all trap-free STOP. No doors there. (Probes fqm53; session home.)
- Fast multi-point sweep VALIDATED 8/8 vs fresh-boot ground truth
  (probes fqm54b, SETTLE=120 and SETTLE=40 both 8/8): one boot, per-point
  teleport + explicit resets (CB/05A0/0508/015D=5/HP=2), 40f settle,
  3f A-tap, 12f observe. Cleans stay clean, (0x2c0,0x340)+(0x360,0x480)
  set CB=1, (0x020,0x320) traps. Pre-A zone reads ze0 (teleport drift) in
  multi-point runs, yet verdicts match fresh-boot (z30) because CF93
  overwrites the regs the tile fetch needs. Carryover defeated by the
  per-point resets (the fqm33 pollution vector). Trap aborts a run, so the
  driver (fqm55b/fqm55c) resumes at SKIP=done+1; trap index = SKIP+done.
- CORRECTION (verified ROM bytes bank5 0x8000 plus engine_link.c):
  rooms = win_8003 to b5_entry_8324 (05A0, per-room table 8887), NOT 83E3.
  Full mapping: win_8000 to b5_entry_800F (maze-A, X=0508*2 to 8447
  vectors), win_8003 to b5_entry_8324 (rooms), win_8006 to b5_entry_83E3
  (interior EXIT path via bank7 LD0A5/LC33B; not an entry), win_800C to
  b5_entry_A9EF (maze-B). The earlier shifted jump-table line saying
  room dispatch 83E3 is superseded by this.
- Trap forensics note: stock entry traps are raw wasm unreachable
  with trap_flag=0 (NOT fq_trap), so they do not name a lift site.
  Census verdicts are unaffected (trap-in-A-window = entry attempted).
## Follow-up 4 2026-12-11 (full door census, classification, contents)

Step-0x10 sweeps (256 pts each, fqm55 harness + fqm55b/c drivers) over all
11 table boxes. Every found door spans exactly 2 adjacent X pixels in one
Y row (doors are about 32px wide, Y height under 32px). Stock verdict:
rooms/maze-A trap (unlifted path), maze-B sets CB=1.

m1 maze-A idx1 (Y-hi 03, X-hi 00): (010,320)+(020,320), maze-wasm 0508=1.
r4 room4 (03,01): (160,380)+(170,380), maze-wasm 05A0=4, Thing room.
m0 maze-A idx0 (01,00): (070,1c0)+(080,1c0) NEW, maze-wasm 0508=0
(idx0 match, not fallthrough 5).
r2 room2 (05,00): (050,510)+(060,510) NEW, maze-wasm 05A0=2.
r5 room5 (00,00): (050,0a0)+(060,0a0) NEW, maze-wasm 05A0=5.
r3 room3 (00,02): (2a0,0c0)+(2b0,0c0) NEW, maze-wasm 05A0=3.
r1 room1 (05,01): (110,590)+(120,590) NEW, maze-wasm 05A0=1.
m2 maze-A idx2 (04,05): (530,4d0)+(540,4d0) NEW, maze-wasm 0508=2.
m3 maze-A idx3 (05,05): (590,5f0)+(5a0,5f0) NEW, maze-wasm 0508=3.
r0 room0 (00,07): NONE (256/256 clean) -- anomaly, see below.
m4 maze-A idx4 (05,04): NONE (256/256 clean) -- anomaly, see below.

Maze-B (coord-free B6/B7, all CB=1 fresh-boot confirmed on stock): known
(2c0,340),(360,480) plus 5 new from inside swept boxes: (5b0,400),
(530,570) in m2, (70,3b0) in m0, (b0,550) in r2, (7c0,50) in r0.

Sweep integrity: every 2-trap box has exactly 254 clean verdict lines;
r0/m4 have 256/256 clean. Classification (fqm56, session fq-maze.wasm,
reads 0508/05A0/CB at t38-69) matches table rows exactly.

Anomalies r0/m4: fully swept coordinate boxes contain no door tile at 16px
resolution (maze-wasm centers (780,080)/(480,580): F8=0,A0=0,CB=0, grounds
zone -- tile is not a door class there). Either no outdoor door exists for
those rows, or the region gate (91/92/93) blocks them (not probed), or the
areas are not reachable outdoors. The room-0 interior may still exist via
another path (compare the death-continue interior, a different mechanism).
No blind re-sweeps: boxes are closed at 16px.

Room contents (session fq-maze.wasm entries, screenshots session-home
fqm57-room-t80/110/150.png, t110 stable interiors):
- room1 (110,590): WEDNESDAY GIVES YOU VICE GRIPS.
- room2 (050,510): PUGSLEY GIVES YOU TNT.
- room3 (2a0,0c0): MAMA GIVES YOU NOOSES.
- room4 (160,380): THING GIVES YOU POTIONS. (earlier fqm26)
- room5 (050,0a0): THING GIVES YOU INVISIBLE POTIONS.
Entry path on maze-wasm: t62 z11/mad to z5f/m01 to z50/m01 stable, 05A0
set, 015D kept at 5 by probe (fee DEC is the only per-entry cost).
Maze-A interiors render a first-person corridor (HUD health top-left,
right-hand doors; fqm57-m0-t110.png) -- a distinct renderer from maze-B
wireframe, selected by the 8447 vector for 0508. Per-maze layouts beyond
the entry corridor remain unmapped (low value; vectors are static).

Editor feasibility (unchanged): docs-only. All entry tables and doors are
static above; 015D fee DEC per entry. No RAM knobs shipped.
## Follow-up 5 2026-12-11 (full-grid census + methods hardening; probes fqm58-fqm81)

### Method corrections (all reconfirmed live)

- 32-bit CYCLE OVERFLOW corrupts long multi-point boots: at ~30k cycles/frame,
  2^31 wraps near 72k frames (DIV=0x4532=17714 + 52f/pt => keep boots under
  ~1000 pts). Past it: missed entries AND spurious traps (stock (50,310) trap
  at 74.5k frames, fresh-boot clean). Rule: 256-pt boxes (~31k frames) max.
  Fix driver resume as next=done>skip?done+1:skip+1 (a resume trapping on its
  first point yields done=0; the naive k=done loops forever).
- maze-wasm multi-point is UNSOUND after room entries: rooms stick (z50
  persists across teleports+resets, 190f+; 2nd A never exits; fqm70-72). Stock
  multi-point is sound (rooms/maze-A trap => fresh resume; maze-B chains per
  S2 two-point test). maze-wasm = single-point classification only.
- maze-A idx0 is INVISIBLE to the maze-wasm worker (F8=0 reads as clean).
  Stock trap is the idx0 signal.
- Fresh-boot single-point (fqm40 pattern) is ground truth. Everything below
  is fresh-confirmed.
- Region gate $91/$92/$93 = FF FF FF everywhere probed (r0/m4 boxes, all
  doors) -- never blocks outdoors.

### r0/m4 anomalies CLOSED (no outdoor doors)

- r0 (X700-7FF Y000-0FF) + m4 (X400-4FF Y500-5FF) clean at step 0x10 AND step
  0x08 (1024 pts each, zero traps/CB). Teleports there land in ze0/m04
  grounds (not z30 street) but entry works from ze0 (maze-B (7c0,50) proves
  it), so zone is not the cause. r0/m4 simply contain no 56/57 or 6B/09
  tiles: room0 (00,07) and maze-A idx4 (05,04) have NO outdoor entry.
- Room/maze interiors still exist: table-redirect on maze-wasm (patch one
  ROM byte in staged PRG: room row0 (00,07)->(05,01), enter room1 door =>
  $05A0=0; mask maze rows 0-3 to 0F and row4->(03,00), enter idx1 door =>
  $0508=4) loads both interiors. Correct table offsets need the 16-byte
  iNES header: room $D066/$D06D => PRG idx 0x1D066/0x1D06D, maze
  $D017/$D01D => 0x1D017/0x1D01D (verified live byte-exact before patching).

### Final door catalog (all fresh-boot confirmed on stock)

Rooms (56/57 -> $05A0, trap stock) + contents (maze-wasm screenshots):
- idx1 (05,01) (110,590)+(120,590): WEDNESDAY VICE GRIPS.
- idx2 (05,00) (050,510)+(060,510): PUGSLEY TNT.
- idx3 (00,02) (2a0,0c0)+(2b0,0c0): MAMA NOOSES.
- idx4 (03,01) (160,380)+(170,380): THING POTIONS.
- idx5 (00,00) (050,0a0)+(060,0a0): THING INVISIBLE POTIONS.
- idx0 (00,07): no outdoor door; redirect => MORTICIA WHIP (fqm61b-room0).
- idx6 fallthrough (A0=6): (750,490)+(760,490), (3b0,700), (5f0,710),
  (5f0,740): THING MISSILES (fqm80-room6, z50 room mode).
Maze-A (6B/09 -> $0508, trap stock; corridor renderer, $8447 vectors):
- idx0 (01,00) (070,1c0)+(080,1c0); idx1 (03,00) (010,320)+(020,320);
  idx2 (04,05) (530,4d0)+(540,4d0); idx3 (05,05) (590,5f0)+(5a0,5f0).
- idx4 (05,04): no outdoor door; redirect => corridor renders ($0508=4).
- idx5 fallthrough (F8=5): (320,5e0), (610,720), (630,720), (690,720),
  (3e0,750).
Dead tiles (trap stock, maze-wasm no-op, z20 nothing set; suspected
win_8006 exit-gate class refusing outdoors): (440,1a0)+(450,1a0),
(540,710)+(560,710), (540,740)+(560,740).
Maze-B (B6/B7 -> CB=1, works stock): 16 discrete doors, each 2-px X pairs
where refined (8px: (7b8,420)+(7c0,420), (18,660)+(20,660),
(5f8,20)+(600,20), (4d8,520)+(4e0,520)):
(2c0,340),(360,480),(5b0,400),(530,570),(70,3b0),(b0,550),(7c0,50),
(7c0,420),(20,660),(600,20),(4e0,520),(90,280),(4c0,270),(7c0,600),
(190,120),(390,540). Plus south terrain (Y~6F0-7FF rows
6f0,700,720,730,750,760,780,7e0,7f0 across X40-7F0), east strip
(X700+ at Y50,150,310,420,600...), and patches (530,180),(530,2e0),
(4e0,2e0),(720,2a0),(240,310),(750,310),(670,650),(1d0,690),(2d0,700).
94 maze-B lattice pts total, every one fresh-boot CB=1 (fqm75+fqm81).
South terrain enters the same wireframe system (fqm80-mazeBsouth).

### Trap forensics: site pinned

- Post-trap nmi_pc: 0xD00A (JSR L8000 in b7_LCFFE, maze-A) and 0xD059 (JSR
  L8003 in b7_LD04D, rooms). Callee nmi_pc never advances: the trap is the
  win_8000/win_8003 swbank-mismatch fallback itself (swbank ptr 0x18890
  matches neither prg[3]/prg[6] nor prg[4]). Raw wasm unreachable,
  trap_flag=0 (fq_trap never called) in the shipped Dec-9 wasm.
- Build archaeology: build_fq.sh rewrites 36 __builtin_trap to fq_trap, but
  build/vendor_fq is gitignored and the on-disk TU still shows 36 raw traps
  with 0 fq_trap (a later cp without rebuild, or partial run). The 6
  fq_trap strings in fq.wasm are inconclusive (name section only).
  Residual: rebuild + re-probe to confirm the rewrite lands; census
  unaffected either way (trap-in-A-window = entry attempted).

### Maze-A interiors (all 6 mapped, fqm63 + fqm64 button probe)

- Entry views captured (t110) for idx0-5; end-wall palette differs
  (idx2 green-lit, idx5 dark opening; right-hand door present).
- Movement locked: 90f arrow holds move nothing (pos + facing F6 frozen,
  $0502-0505 = 0101/0001 constant); B/second-A dead; START opens the z56
  inventory menu (F8 persists). Static entry-corridor render in this build.

### Editor feasibility (unchanged): docs-only. Tables + doors static above;
$015D fee DEC per entry. No RAM knobs shipped.

### FOLLOW-UP 6 (2026-12-11): rooms + maze-A ENTERABLE (fq-recomp fdfba88)

- The stock trap was ONLY the missing window providers (win_8000/8003/8006/
  800C had no prg5 arm: 8000 slots are a jump table with no routine labels,
  so auto-scan finds no provider). MANUAL_WIN (8 lines in
  tools/lift/build_combined.py) completes the dispatcher; fixed-bank LC*
  stubs already forward to b7_entry_* via the committed a>=0xC000 link
  rule. No lift changes. The earlier session-wasm RangeError ("recurse")
  was an -O0 artifact, not the wiring: -O0 C-frames overflow the wasm
  stack on pre-existing NMI-pump spin-waits (839B/83A6 $ED.0 spin + DEC
  $1C countdown; CA2A stream-copy loop), e.g. -O0 stock-lift crashes the
  TAS road at f11307 (zone 0x50) while -O1 sails to 17719. METHOD RULE:
  all behavior probes at -O1 (the shipped opt level); -O0 unusable past
  a few thousand frames. Static call-graph roots: b5_entry_8324 -> L837C
  -> L839B <-> L83A6 mutual tail (HW backward JMPs); b7 CA0F subgraph
  LCA61->LCA7A->LCA7C->CA2A->LCA35 (exits on $FF stream byte / $F5.4).
- Trap-rewrite forensics CLOSED: build_fq.sh's python -c had a `# 21 + 15`
  comment AFTER code on the same logical line, commenting out the
  replace/write/print -- the rewrite NEVER ran (all shipped wasms had 36
  raw unreachable traps). Fixed (comment to own line); official rebuild
  prints "traps rewritten: 36".
- Verification on the official -O1 build (fq.wasm 1269454B): 12 fresh-boot
  door probes trap-free with reference-identical classification -- rooms
  idx1-5 A0=1-5 (z50/m01), idx6 A0=6; maze-A idx0-3/5 F8=0/1/2/3/5
  (ze0/m04); maze-B (2c0,340) CB=1; dead tiles (440,1a0) clean no-ops
  (z20/m03, no spurious entry). Room1 render pixel-identical to the
  maze-wasm reference (0/61440 diff, t110+t150). Full TAS-70k stock-vs-new
  parity ZERO divergence (1400 samples: z/m/hp/E1/236/CB/A0/F8/slots).
  Verifier battery ALL-GREEN: fqstats, fqmaps, fqchr, fqsongs, live-fqjts,
  apu-fq, fq-enhance, enhance-sync + editors fqjts/stats/maps/render.
- Shipped 0.6.29: rooms + maze-A enterable in-game; trap-rewrite fix in
  tools/build_fq.sh. Editor stays docs-only (no RAM knobs; tables above).
