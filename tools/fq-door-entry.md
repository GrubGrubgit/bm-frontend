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
