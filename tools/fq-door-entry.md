# FQ building-interior entry: Count's house via death-continue (TAS-proven)

Date: 2026-12-11/12. Engine: frontend/build/fq.wasm (stock). Input:
scratch/fqtas-pads.bin (70845-frame BizHawk TAS). All claims below are
trap-free, multi-run-agreed live-probe facts (probes fqdoorG/H/I/J/K/L/M/N/O/P/Q/Q2/R/S/T).

## Headline

The TAS enters the Count's house interior WITHOUT any walk-through-door
warp. There is NO position teleport, NO zone/mode change, NO flag flip at
entry. The entry path is:

1. Walk east through zone 30 (town) to the doorway recess at X=0x250 Y=0x3dd
   (arrives f=0x45cc, facing Up). Same zone/mode (30,3) throughout.
2. Get killed there (~0x45EC; crab enemy; HP $04E5 2->0).
3. Death cutscene -> GAME OVER (~0x48a9) -> title (0x48b0) ->
   copyright (0x4cb8) -> title (0x4eb0). B-mash on the death screens
   (DOWN+B from 0x48c4, LEFT+B through the transition; no START/A/SELECT
   anywhere in 0x4800-0x66ad) accepts CONTINUE.
4. Continue respawns Fester INSIDE the Count's audience chamber at the SAME
   coordinates (250,3dd), zone still (30,3). Title->gameplay fade ~0x5340-0x5600;
   interior stable from ~0x55xx through 0x66b7. Screenshots: interior w/ Count
   NPC + candles at 0x5800/0x6600 (device fqshot-5800.raw / fqshot-6600.raw).
5. Interior = non-walkable audience mode: all four d-pad directions x2 cycles
   (probe R, 0x66b0-0x7200, STARTs zeroed) produce ZERO displacement from
   (250,3dd), facing stays Up(3). HP stays 0 throughout (continue-without-heal).
6. Exit: START at 0x66ad/0x66b1 opens zone-0x56/mode-1 menu (COUNT/CONTINUE
   dialogue); menu close (START 0x672e/0x6734) teleports Fester outside to
   X=0x79 Y=0x408 (zone 7), HP restored 0->2, $04EB 1->0. TAS then walks south
   through the courtyard doorway (1-frame zone flickers 9/89/8c/28/31/19 are
   mid-load garbage, never real areas) and shoots the street door.

So zone 30's continue-checkpoint IS the Count's house interior: die anywhere
in zone 30 -> wake up in the audience chamber -> talk -> CONTINUE -> exit
outside the street door. (Design-plausible: checkpoint respawn, cf. Zelda 2.)

## Controls (decisive)

- S (godmode $04E5=2 pinned from 0x4500 + stock TAS pads): Fester survives
  the doorway, TAS wiggle inputs walk him north then west then south
  (0x45ca (250,3dd) -> north to Y~3a1 -> west to X~215 -> south X270 to Y40d+);
  NO room flip, NO death screens, exterior at 0x5000 (screenshot fqshotS-5000).
  => Without death there is no entry here; the flip REQUIRES the death.
- Q2 (godmode + forced Up-hold from 0x45cc): walks north past the doorway to
  (250,35f), zone 0x60 by 0x4c8f. => Pushing Up at the recess walks through;
  the recess is not a door trigger.
- R (interior, STARTs zeroed, scripted Up/Right/Down/Left 150f each x2+):
  zero displacement. => Audience mode, movement locked.
- G/F (jump/zone-change scans 0x4532-0x5600 / 0x5600-0x6010): NO jumps >8px,
  NO zone/mode/04EB changes. => The 0x1b8->0x250 approach is a plain walk
  (~1px/frame east, 0x4534-0x45c8), not a warp.

## Frame/position goldens (zone,mode,X,Y,facing,hp)

- 0x4532: (30,3) X1b8 Y3df fx0 (zone-30 entry, exterior road by the house)
- 0x45cc: (30,3) X250 Y3dd fx3 (doorway recess arrival; J-screenshot exterior)
- ~0x45EC: death (HP->0; TAS dec-frame 17900)
- 0x48b0: GAME OVER screen (P-screenshot); 0x48c0/0x4eb0: title; 0x4cb8: copyright
- ~0x5340-0x5600: title->interior fade (fbsum ramp); interior from ~0x55xx
- 0x5800/0x6600: interior gameplay (Count + candles), (30,3) X250 Y3dd fx3 hp0
- 0x66b7: (56,1) menu X250 Y3dd; 0x6731: (7,0) X79 Y408 (exit landing) hp still 0
- 0x6758: (30,4) X79 Y408 hp2 (healed); courtyard walk south from 0x676e

RAM anchors: $04EB=1 from zone-30 entry through menu, 0 after exit;
$04F0=0xff throughout the dead/continue span; $04F5=9; 73:ee 75:ae 76:ea frozen
0x4700-0x66b0, flipping to ff/af/aa at the 0x6738 fresh-boot signature.

## OPEN (not this note)

- The INTENDED live entry (walk up to the house front door w/ red stairs,
  west of the path, press Up, maybe with KEY) was never attempted by the TAS
  here (it walked past the house east, then died). Still unproven.
- Interior/exterior room-variant bit unidentified (best candidate from
  same-state-ram filtering: $D7 bit7; needs same-position dumps to confirm).
- Other buildings/zones (courtyard door at (79,408) zone 7 is the exit side;
  zone-7/8c flickers are garbage). Other zones' continue-checkpoints unmapped.
- No verifier pins: a full-TAS replay pin costs ~2x29k frames (~10+ min),
  hostile to the battery (precedent: full-route behavior documented, not pinned).
## FOLLOW-UP 2026-12-12: live entry NEGATIVE, D7.7 variant bit PROVEN

Probes fqdoorU/U2/Epark/Ipark/Fforce (session-home logs; U/U2/Vext/Vint/Epark/
Ipark/Fforce + fqshotF-base/d7/343/788.raw + fqramE1/E2/I1/I2.bin).

### Live front-door entry: NEGATIVE (no KEY state)
- U: replay TAS to 0x4532 (X1b8 Y3df, road south of the red-stairs house),
  godmode, Up-hold 400f: ZERO north movement (Y stuck 3df, X 1b8->1b9
  facing Up). The tile row Y3df is a solid wall across X~15b..1f2; east
  sweep finds the only gap at X~1f2 leading north to (270,35f) (the normal
  path, zone stays 30 mode 3, 0508 always 0, no trigger).
- U2: door battery at 5 X slots (1a0/1b0/1b8/1c0/1d0 along Y3df): at each,
  Up-hold 90f + A-taps + B-taps + Up+A. All: zero displacement, zone/mode
  unchanged, 0508 stays 0. (Battery had a 1px align overshoot on slots 3-4
  and a runaway slot counter past slot4 that spun to F1 -- first 5 slots
  valid, conclusions stand.)
- Fester HAS gun (04E7=1) but whip slot 04E8=0 at 0x4532; KEY item address
  still unknown, so a hypothetical with-KEY entry is untestable until the
  KEY pickup is found. TAS state at 0x4532 has no KEY either.

### Interior/exterior variant bit: $D7 bit7, CAUSALLY PROVEN
- Parked exterior at recess (godmode + zero pads, X250 Y3dc): D7=00 stable
  0x220+ frames; scroll DA=d8 DB=01 DC=6c; EB=01 F0=00.
- Stock interior (250,3dd) 0x5800-0x6600: D7=80 stable throughout;
  same scroll DA/DB, DC=6d (1px Y consequence), EB=01, F0=ff.
- Same-position RAM diff (ext-int, pos/hp/facing masked): 100 stable diffs,
  mostly enemy/OAM clearness -- but exactly three bit7 flips: D7, 0343, 0788
  (all 00->80).
- Force proof (exterior park, pin each in turn): pinning D7=0x80 drops frame
  brightness ec50->03a4 and renders the dark room: ASCII of pinned shot is
  near-black with one bright mid-screen cluster (Count NPC + candles),
  matching interior screenshots; base shot is bright textured town.
  Engine never overwrites the pin (readback sticks 80).
- Stickiness = release test: D7 pin window ends 0x48cc but readback stays 80
  and brightness stays low through 0x4ce0 (~2000f later). Gameplay never
  clears it; it is set by the room loader (death-continue path), not
  recomputed per-frame.
- 0343/0788 pins: smaller/no backdrop effect (3a4->3e54 under confounded
  D7=80-sticky conditions); treated as secondary (likely enemy/spawn state),
  not the room selector.
- Editor implication: a future FQ doors/variant editor knob is ONE bit
  ($D7.7) for zone 30, but the indoor room is a fixed non-walkable audience
  scene, so docs-only stands until a per-zone checkpoint census exists.

### Still open (scoped, NOT started)
- Per-zone continue-checkpoint census (die in each zone, record wake room):
  needs ~1 replay per zone; deferred (device under parallel-session CPU
  contention 2026-12-12, battery precedent against long pins).
- KEY item address + with-KEY door test.
- $D7 writer (which room-loader path sets bit7) -- lift/census work.

## FOLLOW-UP 2026-12-12b: continue-checkpoint mechanism (probes H/J/J2-J5/K/L1/M/N; static RE)

### D7.7 writer/reader/clearer: CLOSED (static + live)
- ROM has exactly TWO STA D7 (grep): bank7 $C262 (LDA #$00 clear, in
  entry_C24E) and $CEA4 (LDA #$80 set, in entry_CE9E, gated on A==$FF).
- Set path (lifted bank7.c): hp==0 -> $04F0=$D0 -> LCEA6 INC each frame
  (gated on no A-button) -> $04F0==$FF -> CE9E sets D7.7. Live: H (real
  death flips D7 at 0x4630 as F0 hits ff), L1 (F0 d3..ff ramp, D7 sets
  f3a0), J4 (HP=0 POKE at (1e0,3df): F0=d0 next frame, ramps to ff, D7.7
  sets; poke alone freezes gameplay, cutscene needs the hit routine).
- Reader: LC334 LDA D7 + BMI selects interior branch (force-proven).
- Clearer: C24E clear runs in the game-over transition for OVERWORLD
  deaths (L1: f700 (207,580) z40 D7:80 -> f750 (79,408) z07 m00 D7:00
  F0:00 -- teleport + clear + heal happen TOGETHER at game-over entry).

### Continue checkpoints (K census + in-place proof)
- Overworld deaths (z20 x1, z50 x3, TAS route): wake FIXED ~(79,408)
  zone 0 (+-2px walk drift), exterior D7=0. 4 samples.
- Zone-30 recess death: wake IN PLACE (250,3dd) zone 30, D7.7 kept (stock
  TAS + M run with $04EB poked to 0 -- identical outcome).
- Street-door routine (bank4 $A744, hand-decoded): clears $0300-$037F,
  $0400-$047F, $04F1-$0500, $04F0, $04EB, $C5/C6/CB/CC/CD, $04FC; stages
  LDA #04->$04FA, #79->$04FB, #08->$04F9 = (79,0408); JSR $D23A (zone
  reload). Gun reset ($04E7=1) just above at $A747.
- Recess wake = POSITION PRESERVATION: no LDA #$50 + STA exists anywhere
  in PRG (Xlo=0x250 never staged as immediate); in-place path skips the
  bank-4 routine.
- Menu ($A700 sets zone $56/mode 1 CONFIRMED) + continue gate ($A73A:
  $0103==0 -> full reset; else $015B!=0 skips item reset -- both paths
  still stage street-door, so zone-30 never enters this routine).

### Ruled OUT as the street/in-place branch
- $04EB (M probe: poked 0, stuck 0, still in-place interior).
- $0103/$015B/$015C (N probe: 1/0/1 IDENTICAL at both transitions).
- KEY item (no NPC grants it; menu-table datum at bank7 $E6A6 only).
- Live front-door entry (U/U2: solid wall + 5-slot battery negative).

### Still OPEN (bounded)
- Branch input selecting street-door-reset vs in-place-keep (left:
  zone $10 / death position / lives / $CD / progress flag). Next: STATIC
  only -- callers of bank-4 $A73A arrive via bank-switch trampolines (no
  JSR $A7xx in ROM), so learn the trampoline protocol, then back-track
  the state input. No more blind replays: road 1B0-245 is enemy-free
  (J5 30k-frame hp=1 sweep, zero contacts); only the recess crab kills
  in zone 30 at this game stage.
- Item table mapped (bank7 $E640+: BULB/MONEY/KEY/NOOSE + icon/pos data)
  for future inventory work. KEY likely cut content.

## FOLLOW-UP 2026-12-12c: branch = ZONE $10. CLOSED (probe O).

- O probe: stock TAS to 0x45E0, then force zone $10=0x20 every frame
  through the natural recess death + stock continue to 0x6A00.
- Death identical to stock (250,3dd, D7.7 sets 0x4640, F0 ramps).
- Game-over transition TELEPORTS: 0x6740 X79 Y408 hp00 z20 m00 D7:00
  F0:00 -- byte-identical to the overworld game-over line (L1 f750)
  except the forced zone. Stock (zone 30) never teleports.
- Therefore the game-over transition reads $10: zone 0x30 -> preserve
  position + keep D7.7 (Count interior); other zones observed (0x20, 0x50)
  -> C24E clear + bank-4 $A744 street-door reset to (79,0408).
- (Post-wake modes went garbage 04/9d/a5 with Y-drift to 41e: expected
  contamination from holding zone=0x20 through the zone-0/7 street area
  while stock TAS pads walked south. Decision already made before that.)
- Checkpoint map for editor docs: { 0x30: in-place + interior-bit,
  else-seen: (79,408) zone 0 exterior }. Only zone 30 has a known
  interior; no other zone observed with one.
- No orphans left running (ps-verified after every spawn).
