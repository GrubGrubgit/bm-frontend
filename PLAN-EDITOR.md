# PLAN-EDITOR — in-app level/game editor + custom packs (device canonical)

Status: APPROVED order (user 2026-11-23). Phases run in order: P0 pack
plumbing -> P1 map editor -> P2 CHR/palette -> P3 enemies (after bank-3 RE).
A phase is DONE only when ALL its acceptance checks pass, then rebundle +
workspace sync per the release checklist. SPEC.md stays authority on
conflict; this doc is the editor work order. Workspace mirror pointer:
perchance workspace scratch/CURRENT_TASK.md ("NEW: in-app level/game
editor") — the workspace src/bm/ tree is a GENERATED BUNDLE, never hand-edit.

## 1. Goal / non-goals
- Goal: users open an Editor from the app shell, edit tile-map layouts
  (dungeon levels 1-8 AND overhead levels 9-16), enemy/object placement,
  doors/entrances, scroll regions ("rooms"), palettes, CHR patterns, and
  enemy attributes; save the result as a custom pack; the Game section can
  import and boot custom packs (patched bytes replace the extracted pack at
  spawn on BOTH engines).
- Non-goals (explicit): brand-new levels (level count/flow hardcoded in
  engine code), resizing the 32x32 block grid (engine-indexed), CHR bank
  count/layout changes. New rooms only via unused map regions + scroll
  borders (see 2.3). No engine-code changes in any phase.

## 2. Verified facts (do not re-derive; re-verify only if ROM changes)
- 2.1 ROM layout (Data Crystal ROM map + Data Structures, VERIFIED byte-exact
  against work/roms-dev/blaster-master-usa.nes 2026-11-23: bank0 L1 pointer
  chain pal 0x20 / combo 0x30 / struct 0x298 / block 0x668 / map 0x994 /
  attr 0xD94 / scroll 0xE2E; palette bytes match 1t palette; map length math
  0x994+1024=0xD94). PRG = 8x16KB. Banks 0-2 hold level data:
  bank0: levels 1-5; bank1: 6,7,8,9,11; bank2: 13,10,14,16,12,15
  (levels 9-16 = overhead). Bank3 (file 0xC000-0xFFFF): enemy/powerup data
  (offsets UNRESEARCHED — see 6.1). Banks 4-7: engine code (hands off).
- 2.2 Level record (per level, all pointers same-bank, level paged at 0x8000;
  file offset = ptr - 0x8000 + bank*16384): bank head has per-level
  (tablePtr, scrollPtr); table = 6 pointers in FIXED order [pal, attr,
  combo, struct, block, map]: bg palette (16B), combo attrs (N x 1B),
  combos (N x 4B: 4 pattern indices), structures (M x 4B: 4 combo
  indices), blocks (K x 4B: 4 struct indices), map (32 cols x rows =
  1024B tank rows=32; overhead L9 = 800B rows=25, L13 = 928B rows=29).
  Lengths derive exactly: attr runs to the next span (attr count ==
  combo count), combo = 4x attr, struct/block run to the next span
  (multiples of 4), map fixed per level, pal/scroll/table fixed.
  Inter-table gaps exist (L10/L12/L14/L16: 4-12B after combos) and are
  preserved; bank-tail free starts (bank-relative): bank0 0x3D8C,
  bank1 0x382B, bank2 0x3A63. Geometry (measured headless: 2-block
  stripe period 128px, 8px grid): pattern 8x8, combo 16x16, struct
  32x32, block 64x64, row-major [TL,TR,BL,BR] PROVEN exact (2026-11-23: full 32x30 L1 spawn vicinity reproduced the live PPU nametable + attrs 960/960 under the unique surviving arrangement of 8 hypotheses; tile pixels mean-ham 0.12/64 vs live frame; settled PPU palette RAM byte-identical to the level pal). Screen = 4x4 blocks.
  Scroll = 16B (8B vertical + 8B horizontal flags over 8x8 screen grid
  (V byte i = screen ROW i, bit j = column j (column-hypothesis refuted
  headless); H byte i = screen row i, bit6 = +32px camera-origin row
  flag; V bit6 = NO shift, confirmed 2x), grid offset +32/+32px). Combo
  attr bits, tank: 0-1 palette, 2-3 door/overhead entrance, 4 damage,
  5 ladder, 6 water (solid+water = breakable), 7 solid (solid+door =
  scrolling-region doorway). Overhead (6.2 PROVEN headless 2026-11-23):
  0-1 palette, 2-3 door/entrance (all 15 overhead transit-door table
  entries sit on door-bit combos), 4 NO damage effect on Jason, 5 UNUSED
  (absent from every overhead level), 6 solid-only (0xC1-0xC3; walkable
  0x42 probe at full speed), 7 solid. Transit-door table: fixed bank
  $DD7E (areas) / $DDEA (xhi) / $DE56 (yhi), entries (area, xhi, yhi) in
  X_raw>>8 units, EOR-1 paired two-sided.
- 2.3 Free space (growth headroom, same-bank only): bank0 624B, bank1 2003B,
  bank2 1471B (TRUE compact capacity = 16384 - head/slack - all table spans,
  proven by grow-until-overflow: 620/2000/1468 usable at 4-alignment; the ROM
  map's 628/2005/1437 counts a few unusable head-slack/hole bytes).
  Tables may be intermixed/relocated within the bank; pointers make it
  explicit ("data ... could be intermixed").
- 2.4 CHR: pack stores 16x8KB chr banks (= 32x4KB physical). Per-level
  sprite/bg bank assignments documented in ROM map CHR section. Patterns are
  standard NES 2bpp 8x8 tiles. Level bg palettes listed in ROM map Misc.
- 2.5 Pack architecture (device frontend/src): pack = {meta, prg[8x16KB],
  chr[16x8KB]} in IDB (pack/store.js, key "v1"). wasm host stages banks via
  bm_stage_ptr/bm_load_prg/bm_load_chr (core/host.js spawn). Mesen host
  rebuilds the full ROM from the pack (_buildRomBytes, core/mesen_host.js).
  => A patch overlay applies cleanly to BOTH engines at spawn. Movies stay
  deterministic (record pack crc in movie at record time; refuse/warn on
  mismatch at replay — see 3.4).
- 2.6 Shell (workspace index.html is the GENERATED copy; source is device
  frontend/www or equivalent shell markup + frontend/src/app.js L6 shell):
  Game section (start/reset/pause/stop/slots), ROM loader L1, engine
  picker (wasm/mesen). Editor gets a shell button + its own view; Game
  section gets a pack selector (stock vs custom).

## 3. Architecture decisions (locked)
- 3.1 Custom pack = {baseCrc (stock ROM crc32), patches: [{bank:
  "prg"|"chr", bankIndex, offset, bytes(base64)}], meta:{name, builtAt,
  editorVersion}}. Full-bank replacement allowed but patch list preferred
  (small, diffable, shareable). PACK_VERSION bump (schema.js) -> v2 with
  reader accepting v1 (stock) and v2 (custom); validatePack extended.
- 3.2 Application order at spawn (both hosts): load stock pack -> apply
  custom patches in order -> stage/rebuild. One shared pure module
  (pack/overlay.js, no DOM): applyOverlay(stockPack, customPack) ->
  {pack|errors}. Bounds-checked: every patch must land inside its bank;
  baseCrc must match the loaded stock pack or spawn refuses with a message.
- 3.3 Storage: IDB packs store gains key "custom-<id>"; store.js gains
  saveCustomPack/listCustomPacks/deleteCustomPack (same DB, same patterns).
  Export = download JSON file; import = file picker + validate + save.
- 3.4 Determinism rule: movies record activePackCrc ("stock" or custom id);
  replay with a different pack shows mismatch warning and refuses (or
  explicit override). Savestates are pack-scoped (slot key includes pack id).
- 3.5 Editor reads the LOADED pack (stock or custom) and writes a NEW custom
  pack (never mutates stock in place; "Save as" naming). All editor parsing
  lives in pure modules (pack/levels.js: pointer-chain parser + serializer;
  pack/chr.js: 2bpp codec; pack/enemies.js in P3) with headless tests.
- 3.6 No hand-edits to workspace src/bm/ ever. EXCEPTION that is not an
exception: the workspace root index.html (generator page shell markup)
mirrors the device index.html shell section by hand on every sync that
changes shell DOM (the bundle only carries src/bm/index.html, the
standalone copy). Verify the row placement matches in both files. Editor ships via the normal
  release path: device build -> make-www --version X -> mk-page-zip ->
  PRIVATE transfer only (chunked base64 over the bridge exec channel or
  another user-approved private path — NEVER a public file host; catbox
  and equivalents are BANNED, user order 2026-11-24) -> reassemble +
  sha-check vs the device PAGEZIP line -> extract over src/bm/ ->
  PACKAGING/MANIFEST/README -> page_refresh boot-verify.

## P0-COMPLETE (2026-11-23, frontend e8ccd45, bundle 0.2.50).
All acceptance checks that can run without a user-supplied ROM pass: node overlay suite 15/15, node wasm/mesen byte-equality 5/5, browser end-to-end 19/19 (resolve/patch/gates/UI), movie fields 3/3, boot log clean (shell ready, zero errors). Closed on device 2026-11-23 with the reference ROM (work/roms-dev/blaster-master-usa.nes, crc bc300047): ~/verify-pack-p0.mjs 32/32. CHR-modded pack boots trap-free and renders changed video (stock vs mod fnv differ); wasm loaded-PRG/CHR readback is byte-equal to the overlaid banks through the exact spawn load sequence; real GameHost.packGate throws pack-mismatch on cross-pack load and passes on match/legacy; real MesenHost._buildRomBytes rebuilt ROM carries the overlay bytes; replay gate (app.js condition) fires on real parsed movies for custom-vs-stock and passes on match/legacy-v1, as does the mesen save-gate condition. No user-supplied ROM was ever needed; the device reference ROM covers it.

## 4. Phases
### P0 — Custom-pack plumbing (no editor UI beyond shell hooks)
Steps: schema v2 + validate; overlay.js + bounds checks; store custom CRUD;
host.js + mesen_host.js apply path; shell pack selector (stock/custom list,
import/export buttons, delete); movie pack-crc record + mismatch guard;
headless tests (overlay apply, bounds reject, baseCrc reject, both-host
byte-equality: patched staged bytes identical for wasm-stage and
mesen-rebuild paths).
Acceptance: stock boot unchanged (zero diff); a hand-made 1-byte patch pack
boots on BOTH engines with the byte visible in staged bytes; export/import
round-trips; wrong-base pack refused with message; movie mismatch refused.

### P1 — Tile-map editor (dungeon + overhead)
Steps: levels.js parser/serializer (pointer walk, table length by next-diff
with pointer-table order fallback, free-space accounting per bank);
map canvas (block grid paint, region/scroll overlay, door-combo highlight);
combo/structure/block browsers + attribute bit editor (per-mode bit
meanings); scroll-boundary editor (8x8 toggles + legality hints: rectangular
regions, doorway connections); palette viewer (edit in P2); write-back
(relocate grown tables into free space, update pointers, fail loudly if
overflow); headless round-trip tests (parse->serialize = identical bytes
for all 16 levels; grow-table relocation test).
Acceptance: all-16-level byte-identical round-trip; edited map boots and
plays on both engines (warp + walk a scroll region on wasm); overflow
produces an error, never a corrupt pack.

### P2 — CHR + palette editors (CLOSED 2026-11-24, frontend commit P2, tools/verify-pack-p2.mjs 20/20)
Done: src/pack/chr.js 2bpp codec (decodeTile/encodeTile/bank helpers, copy-on-write setTile);
8x8 pixel editor bound to (4KB bank, tile) with bank picker defaulting to the level bg bank
(BG_CHR_BANK labels), 256-tile grid, 4 inks + subpalette select, tile preview in all 4
subpalettes, live map repaint via chrBankView overlays; per-level 16B palette editor
(16 slot buttons + full 64-color picker, same-size edit = serialize fast path, in-place);
write-back via overlay patches (chr area, base = active pack, diff vs stock; prg path
unchanged). editorVersion p2.
Acceptance (all headless): codec round-trips all 16 stock chr banks (8192 tiles) +
rejects bad input; pal edit = one run inside the pal span, reparse ok; most-used L1 tile
solid + sky/accent pal shift boots trap-free on wasm with identical gameplay state
(warp(0) tank, same px) but different video at f3000; mesen stock-vs-edited SAD 400k /
14.6k px fullscreen. (Calibrations learned: title-screen video is edit-invariant —
compare gameplay frames; wasm f4300 converges because the tank walks out of edited L1;
mesen needs Start+Right drive script, no warp available.)
Acceptance: pixel round-trip; edited tile visible in-game on both engines.

### P3 — Enemies (gated on 6.1 bank-3 RE)
Steps: enemies.js tables (attributes + placement/spawn lists + boss rooms);
attribute editor (HP/damage/speed/sprite fields per RE); placement editor
(add/move/remove spawns, room bounds checking); boss-room safeguards.
Acceptance: per RE doc + in-game verification (warp to edited room, observe).
  STATUS 2026-11-24: placement core DONE (not yet committed as P3-acceptance).
  src/pack/enemies.js: parse/serialize all 16 sublists (triplet + t[n+1]/x[n]/y[n],
  t[n]=$FF terminator enforced immutable, types <0x80, B7 y-tail past xlen
  excluded incl. $BF53 stub; add/remove fail loudly, P3b) + engine sprite
  tables SPR_A/SPR_B ($B51/$B7C) + spriteFor. Editor enemies tab: per-area
  record table (type/x/y edit, sprite preview, boss-record warning names the
  $20 record per tank area, 6.3 CLOSED 34/34); save path via overlay
  prg-bank-3 patches (editorVersion p3).
  P3c CLOSED 2026-11-24: per-type HP/damage editing (bank-6 table, byte0=HP byte1=damage; lib getStatEntry/serializeStats; editor stat table per overhead area, GLOBAL-per-type, traps locked, tank areas 6.1c-gated). tools/verify-pack-p3c.mjs 25/25 green (static guards + boot: slot byte13==HP, first-drop==damage, tank unaffected). Editor save writes bank-6 patches via overlay diff. P3 placement now add/remove + attribute capable; REMAINING for P3 acceptance: in-page editor smoke post-mirror.
  P3b CLOSED 2026-11-24: zero-sum compacting rebuild (region [0x219B,0x3CA5)
 exactly full, 0 slack: every add funded by removals, over-budget rejected).
 tools/verify-pack-p3b.mjs 27/27 green (no-op byte-identical, remove/add/move,
 boss-delete/retype rejected, boot: spawn gone/added, cross-area isolation,
 early-list edit moves every later triplet transparently).
 Editor: per-row delete (boss blocked), add form, budget readout, save picks
 rebuild when lengths differ else serialize. P3 placement now add/remove-capable;
 REMAINING for P3 acceptance: per-type attribute editing in UI (lib has 6.1b stat API),
 boss-room safeguards (6.3 CLOSED), editor smoke test post-mirror.
  tools/verify-pack-p3.mjs 17/17 green (round-trip identical, rejects bad
  input, overlay write path boots: type edit 00->05 gives actor 0x60, x edit
  moves spawn; warp(9) observed). REMAINING for P3 acceptance: add/remove
  records (needs bank-3 free-space map, P3b); per-type attributes HP/damage
  (6.1b CLOSED dcbc204, lib has stat API); boss-room safeguards (6.3 CLOSED:
  BOSS_REC/isBossRecord in enemies.js, editor names the boss record); editor smoke
  test post-mirror (UI wiring syntax-checked only).

## 5. Shell UI plan
- Editor button in shell grid (opens editor view; game view untouched).
- Editor views: level picker (1-16, tank/overhead badge) -> map canvas +
  inspector (selected block/combo/structure + attrs) -> scroll overlay
  toggle -> palette strip -> (P2) CHR tab -> (P3) enemies tab.
- Game section: pack selector (Stock + custom names), Import/Export/Delete
  custom pack buttons, active-pack shown in status + bug reports.

## 6. Research items (do BEFORE the phase that needs them)
- 6.1 Bank-3 enemy/powerup layout (REQUIRED for P3): identify tables via
  disasm cross-refs from the lifted actor-init/spawn path (vec007A family
  + B4xx/B5xx/B9xx init functions read spawn tables — trace addresses back
  to bank-3 ROM offsets), document record format, verify by patching one
  byte (e.g. enemy HP) and observing in-game. Estimate: small (days, not
  weeks) — spawn path is already lifted and understood.
  CLOSED 2026-11-24 (tools/verify-pack-6.1.mjs, 23/23 green: 8 static + 15 headless).
  Pointer chain (all bank-3 CPU-mapped addrs): EA3A(0x31) reads R1[1]=$A174
  (R1 = 16x16-bit LE table at bank-rel 0); EB51(area) indexes the 16-entry
  area list (8 A-subpointers tank + 8 B-subpointers overhead; area-1 = index
  9 = B1 = $B2A2); B-subpointer aims at a 3-pointer triplet
  [type[]][x[]][y[]] (B1 = [$B2A8][$B320][$B397]); CA89 (fixed bank) copies
  the triplet to ZP $00-$05 and round-robin-scans ($8E) entries whose
  ($00),y must be <0x80 (negative = wrap/end marker).
  Record format (parallel arrays): type[i] -> sprite base via LCB51/LCB7C
  ($0150) AND actor id via bank6 vector[0] init (bank6 $8000-table base
  $8002, entry (id-1), indirect jmp; actor-0x55 init at $A40B->$A4A4);
  x[i]/y[i] -> slot $0403/$0405 (pixel-hi; lo init $80); slot byte0 = 1
  (dormant) at spawn, $040D=$20; dedupe vs $0100 table, spawn idx -> $F8.
  Area-1 proven spawns: entries 0,2,0x0e,0x26 -> slots 8,9,10,11
  (x = $4B,$4F,$54,$52 matches array; slots 8/9 -> actor 0x55).
  One-byte proofs (deterministic x2, no trap, all controls identical):
  type[0] 00->05 changes slot8 actor 0x55->0x60 AND sprite $54->$5F
  (=LCB7C[5]) with changed rendered pixels (video SAD>0); x[0] $4B->$51
  moves slot8 spawn px-hi $4B->$51. Activation gate (documented, gated
  the x-run): byte0=1 dormant slots convert only in a ~32px camera band
  (fixed-bank vec $8124->$815B->$813C tests |pos-cam+8|&$7F<$20); patched
  entry stayed dormant to +600 (still proves x mapping), converts on
  approach (drive-run: slot8 cycled dormant->02->despawn->respawn).
  6.1b CLOSED 2026-11-24 (tools/verify-pack-6.1b.mjs, 25/25 green).
  Stat table (bank6, CPU $A36A, 30x4B entries e0-e29, ends $A3E1, code resumes
  JMP $A40A): byte0 = max HP, byte1 = contact/attack damage ($44 published to
  $7E grid, D697 subtracts $45&$7F from victim $53; $40 = L898D fallback
  constant). statidx = record type for types 0-29 EXCEPT type1->e2 (shares
  actor $59 with type2); types 30+ have no entry (HP stays $20 default).
  Proofs (deterministic x2): e5.byte0->02 type5 HP=02; e3.byte0->07 type3
  HP=07; e0.byte1 08->30 moves first-hit damage 08->30 (walk-right contact
  run, fine snaps); stock control first-hit=08.
  Type->actor empirical map (area-9 overhead, 64 values swept, determinism
  x2): 0:55 1:59 2:59 3:5c 4:5e 5:60 6:63 7:65 8:67 10:6b 11:6d 12:6f
  13:71 14:73 16:77 17:79 18:7b 19:4f 20:51 22:81 23:83 24:86 26:89 27:8b
  28:8e 32:32 33-41:35(subtype=type-33 in slot byte10) 42:25 43:27 44:29
  53:10 55:60 57:03(Sophia!) 58:86 62:86; no-actor outcomes: 30/31/46/50/59
  ->byte0 00, 51/63->dormant 01; TRAP set (area-9 init/behavior, x2 determin:
  9 15 21 25 29 45 47 48 49 52 54 56 60 61. Trap is activation-time (type9
  dormant to f80, traps by f150). Validity beyond area 9 NOT proven (area-12
  probe hit an unpatched out-of-band entry, inconclusive) -- editor must
  validate types per area before packing (P3 follow-up).
  Type->actor conversion CODE location still open (micro-item): actor id
  reaches slot byte0 between spawn and activation; writers audited (CA89=01,
  LC928/DF29 full-copy, D851/DF46 script-spawn) but the dormant->actor step
  for table spawns is unidentified.
  A-group consumer CLOSED: warp_raw(0..5,7) -> $14=area, ZP parks A-group
  triplet tail (area0: a1 27 a2 ac a2 = A0), slot8 spawns (area0 entry92
  type14 -> actor 45, same CA89 path, ZP quirk: $00 reads 00, copy lands
  $01-$05). R1 others documented: R1[0]=$8004 variant table (EA3A $30
  callers, incl. C742 area-variant select via LC76A), R1[14]=$0042 ZP/SRAM
  stub path (dead, $D8 never written), R1[2..13,15] bank3 data (map/attr,
  exact decode future work). STOCK warp_raw(6) traps (area-6 entry itself
  broken pre-existing, not spawn-list-caused; A6 edits still valid data).
  6.1c CLOSED 2026-11-24 (tools/verify-pack-6.1c.mjs, 21/21 green).
  Tank stat table (bank4, CPU $B326, 16x4B entries e0-e15, ends $B366, code
  resumes JMP $B392): byte0 = max HP, byte1 = shot/ranged damage; bytes 2-3
  UNIDENTIFIED (never written). Stock rows: e0 04101a90 e1 01101a80 e2
  02101e70 e3 01101c50 e4 02102040 e5 01101a60 e6 08101a80 e7 012021ff e8
  18201cff e9 08201ca0 e10 08181a80 e11 08181a80 e12 06201c50 e13 083020ff
  e14 203022ff e15 04201aa0. HP row matches alone-method sweep 16/16.
  Proofs (deterministic x2): e1.byte0->07 type1 spawn HP=07; e1.byte1
  16->48 moves walk-right hits 16/16/16 -> 16/48/16 at identical frames
  (f310/405/535; first hit is CONTACT on a separate fixed path, T1 = 16
  regardless of byte1). Dispatch: EA3A($40) = bank4 R1[0]=$8006 vector
  base; EB51(actor-1)->init; vent spots 0x45->$BE61 0x5B->$9FB7
  0x63->$A589; filler sets dormant=01/HP=$20 (bank7 LCB), converter
  overwrites actor+HP from the table (converter type-read: single bank4
  LDA ($00),Y at rel $76B, routine boundaries open micro-item).
  Tank type->actor map (area-0 alone-method sweep, all 64 types, x2):
  1:27 2:2a 5:31 6:33 8:38(+4x 0x4F spawner children) 9:3a 10:02 11:3e
  12:40 13:42 14:45 15:47 16-31:empty(01) 32:5b egg 33-41:23 powerup
  (subtype=type-33 in slot byte10) 43/45/63:dormant(00) 46:5b 47:5d
  48:0x74 PAIR (splitter, two spawns one record) 49:63 boss HP $80
  (source unknown, NOT table -- e49 unmapped, masking ruled out by
  e1-byte0->7 test leaving T49 at $80) 53:6a 54:6c 56:70 57:72 58:74
  62:4f; TRAP set (activation-time, x2): 0 3 4 7 42 44 50 51 52 55 59 60
  61. Lib: TANK_STAT_* + tankStatIdxFor/tankStatByteRel/getTankStatEntry/
  serializeTankStats + TANK_TYPE_ACTOR/TRAP/DORMANT/tankEmptyType in
  src/pack/enemies.js. Open micro-items: boss-HP-128 source, T48 splitter
  mechanics, T63 phantom player damage (HP df w/ no visible spawn),
  T46/47 byte11=8b vs T32 4c, converter routine boundaries. Tank
  attribute editing in UI CLOSED as P3d 2026-11-24 (see tail).
- 6.2 Overhead physics bit meanings (CLOSED 2026-11-23, headless proofs):
  door bits 2-3 shared (all 15 overhead door-table entries sit on 0x8/0x9/
  0xB combos); bit7 solid (boundary-exact stops; cleared cells entered);
  bit4 harmless to Jason (hurt-rate 17% on 0x10 vs 43% open-floor control);
  bit5 unused (absent overhead-wide); bit6 solid-only (0xC1-0xC3; walkable
  0x42 at full speed). Control method: dismount via game-Select hold
  (pad 4 = game bit $20), then warp_raw(k) as Jason; 4-way top-down
  movement confirmed. (Pad map is bit-reversed in this build: game button
  bit i = pad bit 7-i.) Live door transit remains un-triggered (Down-edge
  gate decoded at bank6 $82E4 -> $D238/$D1EF(1) -> $B7=1 -> dispatcher
  $C465 -> $C4C8 -> table scan $C7A8; observed $B7=2 events were
  enemy-damage state, not doors); not required for P1 since the table
  data is ground truth for the highlight.
- 6.4 Full-game RE backlog (user order 2026-11-24: record now, pursue after P3; long-term goal is a complete reverse-engineering of the game). Not gated on anything; pick items as editor phases demand them:
  a. Per-level sprite palettes CLOSED 2026-11-25 as 6.4ad (was: P2 CHR tab bg-palette approximation, recorded as known limitation).
  b. Bank-3 enemy/powerup record formats (this is 6.1, active now as P3 groundwork).
  c. Boss-room linkage (CLOSED as 6.3 below; was required for P3 placement safeguards).
  d. Sprite-bank assignments per level CLOSED 2026-11-25 as 6.4ad (was: Data Crystal CHR-ROM table covers bg only).
  e. Sound engine (song/sfx table layout; future music editor).
  f. Tank/Jason physics constants (accel/friction/jump arcs; would ground a future physics-accurate preview).
  g. Enemy AI state machines per type (behavior tables beyond spawn placement).
  h. STRUCK 2026-11-24 (not applicable to this game): header battery bit is clear (no SRAM), no PASSWORD/SAVE strings anywhere in PRG; the sole CONTINUE hit is the game-over menu text (CONTINUE/END at PRG 0x1F7C4). There is no password or save encoding to reverse-engineer.
  i. Text/dialog encoding (font + message tables; future script editor).
  Rule: every item closes with a headless proof (byte-equality or observed in-engine effect), same bar as 6.2.
- 6.3 Boss-room linkage (P3 safeguards) CLOSED 2026-11-24
  (tools/verify-pack-6.3.mjs, 34/34 green: 20 static + 14 dynamic, all x2).
  One type-$20 record per tank area (static census A0-A7 at idx
  29/125/164/3/186/19/42/122). In-band it spawns actor $5B (boss egg),
  proven headless in A0/A1/A2/A3/A4/A5/A7 (A6 honest-open: warp_raw(6)
  traps on stock and the cooked-warp spawn trajectory never covers its egg;
  A6 rests on the static unique-type fact + the 7-area pattern).
  Chain (bank4): $5B egg, $51=$C0 countdown ~192f -> area boss (observed
  A0->0x63, A5->0x5F; L9FE6 table reads 62 5E 60 5C 64 5E 5C 66, so observed
  = table+1 -- which routine adds +1 is an open micro-item). Kill: boss
  HP->0 -> A07B, $03FD counts to $80 -> LA100 sets the $03FB area bit
  (LBF8A masks 01..80) + actor $5A; re-entering then spawns $68/$6A (area 7
  gets $68), or jumps LC14A/D804 when the $03FC area bit is set. $03FC is
  normally $00 (sole direct writer is new-game clear; gameplay sets bits via
  the hidden jsr-A072/ora/sta $03FC setter in data after L9FE6; readers in
  prg4/6/7 gate upgrades/variants). C742/LC76A area-7/15 variant is
  static-proven (boss bit7: level $0A else table 05 03 06 04 07 03 04 09;
  door path only -- no headless door driver exists, dynamic open).
  Spawn mechanics mapped en route (CA89 28/27px registration gate, $0100
  dedupe holds record indices via sta $F8,y, CBA9 $FF-clear, $8E cursor is
  scratch reuse and raw warps do not reset it: future spawn tests must place
  records in the SETTLED camera band and mind cursor history; A5 boss
  behavior traps the recomp engine ~f2000, a pre-existing area-5+ vector gap
  -- keep boss-active windows short). Editor rule: NEVER delete/retype/move
  the boss record far (kill sets $03FB; the egg needs its camera band).

## P4 Enhancements menu + entrance save system CLOSED 2026-11-24 (user order 2026-11-24)
- Decisions: saving OPTIONAL, default off (original experience preserved);
  new Enhancements panel modeled on cheats/tweaks (future home of widescreen;
  earlier widescreen research not found in repo -- re-research when ordered);
  save points at area/dungeon entrances: Up on entrance -> save prompt (Down
  still enters, unchanged); NO passwords ever (exact-state saves).
- Door/entrance RE (headless-proven, see 6.4i probes): dispatcher b7
  C78F/C79D/C7A8 -- 6-byte column pointers from [($7A)] ($DD76/77); scan
  INY/BNE over Y: areas[Y]==$14 AND xcol[Y]==$49 AND ycol[Y]==$4B (EXACT byte
  equality, no tolerance); FOUND: Y^=1 (EOR-1 pair), $14/$49/$4B = pair row
  (teleport). Player X=$49, Y=$4B (dispatcher WR(0x49)/WR(0x4B) post-Down-gate).
  Down gate b6 $82E4: $F3&$04 (Down) + X=$4E slot state ($0500+X>=$C0, bit $08)
  via b7 D238, then $B7=1. Up game-bit = $08 (bit-reversed pad map).
  Up-save mirrors the same qualify + overlap test in JS.
- Engine: bm_freeze/bm_thaw in bm_api.c (full live state at host_frame edge;
  tailcall model resumes exactly); proof = freeze@F, run, thaw, hash-equality.
  Rebuild via tools/build_game.sh; full battery re-green (engine change).
- UI: Enhancements <details> (enable checkbox default off, slots, widescreen
  placeholder), Up-edge detect in per-frame hook, pause + confirm menu, kv
  slots keyed by pack id, load into live instance at frame edge.
- Suite: tools/verify-pack-p4.mjs (overlap unit tests, freeze/thaw hash
  equality x2, kv round-trip, disabled-by-default untouched, prompt fires on
  poked-door + Up). Mirror game.wasm + UI files, MANIFEST hashes.

## 7. Risks
- Pointer-relocation bugs corrupting packs -> mitigated by byte-identical
  round-trip tests + validator + never touching stock.
- Overhead attr semantics wrong -> gate overhead attr editing on 6.2.
- Scope creep into new levels/engine flow -> explicitly out; say no.
- Bundle size: editor is dev-time UI; keep it lazy (dynamic import) so the
  game path loads nothing extra.

## 8. Decisions log
- 2026-11-23 user: phase order P0->P1->P2->P3 approved; plan doc first.
- 2026-11-23: pack overlay (not forked packs) so stock stays pristine and
  both engines share one apply path.
- 2026-11-23 P1 acceptance closed: all-16-level byte-identical round-trip (verify-pack-p1 57/57) + edited map boots and plays on BOTH engines (verify-pack-p1-play 15/15: wasm warp(0)+walk dx=9792 trap-free, mesen stock-vs-edited divergence + scroll motion).
- 2026-11-24 P2 debt closure (verify-pack-p2 26/26): save path covered by pure chr.js helper chrPatchDescs (saveAsPack uses it verbatim; diffRuns moved to overlay.js with editor re-export so old imports keep working); dead edChrPix container removed from shell; 5695c78 repaint-after-save recorded. Known limitation (NOT debt): CHR tab previews every bank with the level bg palette, so sprite banks preview approximately (per-level sprite palettes are now RE'd + previewed exactly (6.4ad 2026-11-25); codec + write-back are bank-agnostic and covered). Next: rebundle 0.2.57 + private bridge sync.
- 2026-11-24 P2 closed (verify-pack-p2 20/20; P0 32/32, P1 57/57, P1-play 15/15, debt 45/45, 6.2 18/18 re-green = 187 checks): chr.js codec, CHR tab + palette editor in the editor view (shell gains palette-picker + CHR-tab DOM, mirrored to workspace root index.html), editorVersion p2. Next: rebundle 0.2.55 + private bridge sync. P3 (enemies, gated on 6.1 bank-3 RE) not started.
- 2026-11-23 P1 completion: H row-flag mapping + V row-indexed mapping proven
  headless (column-hypothesis refuted dynamically; V bit6 no-shift confirmed
  twice); door-combo highlight + H +32 row markers shipped; 6.2 closed
  (overhead attrs editable with honest per-bit labels; bit5 hidden as
  unused); framebuffer-vs-mesen scare closed as non-issue (matcher
  mirroring bug + idle spawn colors; NT d=0 at (288,800), NAT boot
  identical to warp(0)).
- 2026-11-23 P0/P1 debt closure (verify-pack-debt 43/43; P0 32/32, P1 57/57, P1-play 15/15 re-green): save slots are now pack-scoped keys (slot-N::packId, legacy slot-N fallback; store.slotKeyFor) so stock/custom saves coexist; bug reports + status line carry the active pack (report uses v2 movies); editor saves auto-activate the new pack + use newCustomId; brush max refreshes live; tiles.js arrangement comment corrected to PROVEN; levels.js exports bankFreeBytes with live per-bank free readout in the scroll-hint line; doorway hint is informational counts only (measured: stock maps legitimately contain doorless screens AND doorless regions, e.g. L1 V 2 doorless regions, so absence is never flagged — auto-checks stay stock-green; true door semantics wait on 6.2). No engine/recomp/disasm changes.
- 2026-11-24 P3e CLOSED (verify-pack-p3 43/43; battery p3b/p3c/6.1/6.1b/6.1c/6.3 re-green = 198 checks; 77728e3 pushed, mirrored): 16-warp palette survey proved warp_raw(k) loads level k<8?k+9:k-7 ($14 6 stock init trap excluded); shipped enemies-tab mapping was A/B-swapped every level. Fix: subLevel/subMode swapped, pure keyForLevel/levelForKey in enemies.js (editor delegates), stat gate on tank mode. Side finding: bank4 actor conversion lands ~250f (use span>=250 for bank4 actor asserts).
- 2026-11-24 P4 engine CLOSED (tools/verify-pack-p4.mjs 32/32; battery p3/p3b/p3c/6.1/6.1b/6.1c/6.3/p0 re-green): freeze+thaw BOTH at NMI-entry top (thaw_maybe, patch_vendor.py hook 5). First draft froze at end-of-nmi_frame: skipped the main-slice wait (wall+1/cycles-28k divergence). Fix: entry-freeze, byte-exact re-runs (K=1/10 ndiff=0). Wait-poll labels int_pc/nmi_pc (E93A/E93C) may swap rarely with identical gameplay (RTI discards; proof masks 8B). Door table: bank7 0x1D7E 108 rows, (9,69,75)r1<->(8,9,125)r0 (Down-drive proven), (10,85,7)r5<->(9,22,93)r4. New lib src/pack/doors.js. UI phase (Enhancements panel + entrance saves) next.
- 2026-11-24 P4 UI: Enhancements panel (opt-in, default off) + entrance saves. Up on a doorway captures the exact-state freeze and offers Save-to-slot; Down entry unchanged. Slots in IDB entrance-<n>::<pack> (apart from replay slots); loads stage thaw bytes and rewind live. Widescreen placeholder (disabled). New: src/ui/enhance.js, src/pack/entrance.js (pure detector: 6-frame stability, one prompt per side); hook entranceApply in host.js onFrame (suspended, read-only). Suite p4 now 44 checks (detector units + headless presnap/Up/capture/load flow).
- 2026-11-24 P3d CLOSED (tools/verify-pack-p3d.mjs 27/27 green: 21 static + 6 dynamic headless x2): tank-side per-type HP/damage editing via bank-4 table ($B326, 16x4B; lib getTankStatEntry/serializeTankStats pre-existing from 6.1c). Editor stat table now covers A-list areas (levels 9-16, $14 0-7), GLOBAL-per-type, trap types locked, boss egg ($20) noted HP-$80-not-table-driven, no-entry types listed (16-31 empty, 32+ special). Save writes bank-4 patches via overlay diff (base = active pack). Boot proofs: alone-method area-0 span-250 (byte13==HP for e1->07 and e14->09), walk-damage 16/16/16 control vs 16/48/16 patched at identical frames, B-area boot unaffected by tank edit. No engine/recomp/disasm changes.
- 2026-11-24 Text survey (6.4i groundwork, user-prompted): game text is plain ASCII in FIXED bank7 ($8000-mapped): SELECT START AREA AND PRESS START @rel 3525, CREDIT @35C8, ENTERING INTO AREA @3709, CONTINUE/END @37C4/37CD, LEFT @3814, full staff roll @3B40+ (VERY THANKS !! PRESENTED BY / DIRECTOR H.HIGASIYA / K.KITAZUMI / MANAGER K.YOSHIDA / GAME DESIGN FANKY. / CHARACTER DESIGN FANKY. / ART DESIGN / PGM-F1 / MUSIC COMPOSER NAOKI KODAKA / SOUND PROGRAM MARUMO ...). Separators observed: / and . (engine mapping TBD). Text-draw routine NOT yet identified (auto-disasm has no labels at these addrs); next step is xrefing loads from $B525-$BE00 to find it + the font tile/CHR bank. No dialog-box UI exists in-game (title/pause/game-over/credits only).
- 2026-11-24 Recommended working order (SUPERSEDED by P5 Enhanced-mode program below): 1) 6.4i font-map + text routine (small, unblocks 2); 2) save-prompt game-feel pass -- canvas overlay in the game typeface + pause-while-prompting, NO ROM patch (small, immediate P4 payoff); 3) 6.4d sprite-bank assignments then 6.4a sprite palettes (pair, exact CHR-tab sprite preview); 4) 6.4f physics constants (preview accuracy); 5) widescreen SPIKE first (likely infeasible on NES mirroring -- decide drop vs margins/HUD use -- before any implementation); 6) 6.4g enemy AI incl. 6.1c micro-items (big, only when behavior editing demands); 7) 6.4e sound engine (big, fully independent, anytime/parallel). Rationale: dependencies first, value/effort next, spikes before commitments, independent-big-items last.
- 2026-11-24 ARCHITECTURE RULE (user order): enhancements must live in the ENGINE (wasm core) behind a stable API, never in the shell -- they must work if the core moves to a different frontend. Current P4 save system violates this (DOM panel + shell log/IDB in enhance.js/store.js, JS detector on presnap). Required redesign (after 6.4i): engine owns doorway match (live RAM + bank7 table, no presnap), Up detector on pad bits, capture into static slot buffers, prompt state machine, pause (hold core, keep emitting frames), in-canvas prompt drawn into framebuf post-render in the game typeface, pad-driven choice, blob export/import + slot metadata exports. Frontend (any) only renders the canvas and persists opaque blobs. Proof bar: headless suite driving stable exports only (pad in, frames/blobs out -- no DOM), which itself proves frontend-independence. Wasm-core-only constraint unchanged (mesen has no exports).

## P5 Enhanced mode: engine enhancement platform (user order 2026-11-24)
- Vision: the stock game has no main menu and almost no menus at all (only the
  graphical pause display and the game-over CONTINUE/END cursor list at bank7
  rel 37C4/37CD). Enhanced mode adds: a master toggle, an injected main menu,
  an in-game pause menu, in-engine SRAM saves, and future enhancements
  (widescreen, map). All of it lives in the ENGINE (wasm core) behind stable
  additive exports per the 2026-11-24 architecture rule -- no shell dependence.
- Global bars (every phase): enhanced mode defaults OFF with stock behavior
  bit-identical (full battery re-green); headless proofs, same bar as 6.2;
  engine suites drive stable exports only, no DOM (proves frontend-portability).
- E0 6.4i text/font (PREREQUISITE for every menu below). Deliverables: ASCII
  byte->tile-index map, the text-draw routine entry + calling convention, the
  font CHR bank(s), control-code meanings (/ and . separators observed).
  Anchors: fixed-bank7 strings at rel 3525/35C8/3709/37C4/37CD/3814/3B40+.
  Menu precedent: game-over cursor list (reuses existing game structure;
  basic text-only menus are the target style, no wheel reinvention).
- E1 SRAM in-engine. The cart never shipped SRAM (header battery bit clear);
  we add NVRAM to the core (ROM-hack precedent exists for real hardware, so
  this is legitimate). Scope: in-core save storage, exact-state freeze/thaw
  slots (NO passwords, per P4 decisions), last-save tracking for Continue,
  blob export/import for frontend persistence, per-pack namespacing kept.
- E6 Enhanced-mode master toggle (build FIRST after E0 -- everything gates
  on it). Engine flag, persisted in the settings blob, default off. Shell
  checkbox binds it. Unlocks: main-menu injection, in-game settings changes,
  entrance saves, and all future enhancements.
- E2 Main menu (needs E0+E1+E6). Injection point: the title-screen Start edge
  and the intro-cutscene skip button -- instead of starting the game, enter
  the menu when enhanced mode is on (stock path untouched when off). Options:
  START (new game), CONTINUE (last save; hidden unless saving enabled and a
  save exists), LOAD (save-slot menu; same visibility rule), SETTINGS.
  Cursor-list style per the game-over precedent, game typeface via E0.
- E4 Settings core (needs E6; wanted by E2/E3 menus). Canonical store moves
  into the core: volume, mute, scale, filter, with get/set exports; shell
  prefs.js becomes a sync wrapper. Shell controls ALWAYS work (not locked
  behind enhancements); the in-game settings menu requires enhancements on.
  Engine/slot/pad-swap/pack/touch stay frontend-owned (not game settings).
- E3 In-game pause menu (needs E0+E1+E4+E6). Confirm headless FIRST that
  Select-during-pause is currently a no-op (pad injection + state hash),
  then bind it: CONTINUE (resume), LOAD (slot menu, saving-enabled only),
  SETTINGS (E4 store), QUIT TO TITLE (engine reset into the E2 main menu --
  the in-engine equivalent of pressing reset).
  2026-11-24 E3 findings (engine done, suite v3 tools/verify-pause-e3.mjs running on -O0):
  stock Start-pause video BLINKS (2-cycle, b7 latches $04), stock Select-pause video FREEZES (b7 untouched); resume is same-button-only.
  THAW CONSTRAINT (pre-existing, not E3): thaw of running-gameplay into a non-running destination wedges (idle message screen / freeze); destination must be booted+running (P4 only thawed title/transition/same-run).
  Hence LOAD uses resume-then-thaw (pmenu_pending_load: confirm closes menu + injects stock Start, sram_load fires when presnap $BE==1); suite is single-run throughout (no cross-boot thaw).
- 2026-11-24 E3 in-game pause menu CLOSED (tools/verify-pause-e3.mjs 49/49 green, full battery re-greened on ship build): engine-side menu in src/core/bm_api.c (E3 section). Opens on Select edge while Start-paused when enhanced (stock untouched when off). CONTINUE (stock resume via injected Start edge), LOAD (slot menu, saving-enabled only, resume-then-thaw via pmenu_pending_load), SETTINGS (E4 store), QUIT TO TITLE (in-engine reset into E2 main menu). Race-free pad_fn open (scan-241, returns 0 synchronously) + race-free CONTINUE confirm (same-frame Start so post-menu ram/full-state reconverges bit-identical with stock resume, probe30/31); post-dismiss echo swallowed by pmenu_swallow_cd=12; inject frame-counted in menu_tick. Stock models proven headless: Start-pause blinks + same-button resume, Select-pause freezes + same-button resume. Ship profile 2026-11-24 eve: -O0 + wasm-opt -O3 (1.32MB; bit-identical behavior, full battery green on the shipped bytes). clang -O1/-O2 builds were OOM/reap-killed all evening (device 387MB free + 3GB/4GB swap used by a sibling session; memguard STOPs + relay reaps session trees), so the C-level ship (-O2/-O3) is deferred to a quiet window (re-ship = rebuild + battery + mirror, no engine change).
NEXT: E5 (entrance-save engine port).
- E5 Entrance-save engine port (needs E0+E1+E6; SUPERSEDES the P4 shell
  implementation). Per the architecture rule: detector (live RAM + bank7
  door table, no presnap), capture, prompt state machine, pause-while-prompt,
  in-canvas prompt in the game typeface, pad-driven choice, core slot buffers.
  Shell enhance.js shrinks to blob persistence + optional slot list; the JS
  detector retires (keep for cross-check). Suite must be DOM-free.
- 2026-11-25 E5 entrance-save engine port CLOSED (tools/verify-entrance-e5.mjs 22/22 green, full battery re-greened on ship build 86b86abf): detector in menu_tick engine-side in src/core/bm_api.c (E5 section): presnap door-table overlap 6 frames + presnap $B7 bit0 transit marker (warp-init transients excluded, no BE gate), Up edge-or-held + once-per-side, race-free pad_fn open, prompt phase + slot cursor + level Start-inject pause with lazy render snap (BE 1->0 edge / b7&4 evidence / 240f backup), choices in pad_fn (A/Start save+resume via bm_sram_save crc 0, B/Select leave+resume, Down leave+resume+injected Down, Left/Right cursor), modal swallow, E3 interlock ev5_phase==0. F-suite lesson: save+resume reconvergence uses a prompt+B-leave control, never a never-paused control. Shell src/ui/enhance.js shrunk to toggles + engine-slot list + Mem<->browser shuttle (bm_sram_info/blob_ptr/len export, thaw-stage + bm_sram_store import with packCrc-hash crc, bm_sram_load direct Load) + per-frame enhanced/saving pushes (fixes the P4 gap where the shell never pushed saving_on); the JS detector module is retired but kept on disk. Ship profile: -O0 + wasm-opt -O3 (1.32MB). clang -O1/-O2 still OOM/reap-killed on device; C-level re-ship deferred to a quiet window (rebuild + battery + mirror, no engine change). NEXT: E7 spike, then E8.
- Build order: E0 -> E6 -> E1 -> E2 -> E4 -> E3 -> E5, then E7 spike, then E8.
- E7 True widescreen (needs PPU/scroll/mirroring RE). NOTE: a previous
  session judged feasibility promising but it was NEVER recorded (confirmed
  missing 2026-11-24) -- so this starts as fresh research, and this time the
  findings land in the plan either way. Spike first (record!): can the engine
  draw beyond the stock viewport (nametable/attribute/sprite-edge limits)?
  Implement or drop on the spike result.
- 2026-11-25 E7 SPIKE RESULT: DROP true widescreen (reversible render_wide probe at W=384 in bm_api.c, reverted after; render() untouched throughout, zero shipped-code change). Findings (dungeon area 9 driven + overhead areas 0-5,7 static, all mir==2 vertical mirroring): (1) static camera: extra strip 94-97% single color, 3-7 distinct colors vs 10-14 in main -- the offscreen NT holds no ahead-data; seam crop shows valid tiles to x=255 then void. (2) scrolled to scx=235: strip = ~21px genuine draw-ahead tail + wraparound duplicate of the room start (1.8% pixel diff at the correct +3 scroll alignment vs the scx=0 frame of the same run; 36-41% at wrong alignments -- decisive). (3) scroll-invariance: ahead-strip vs later-main pixels at the same world coords 0/24 columns match, 33-42% bad pixels -- the game draws columns on arrival and keeps no ahead buffer. (4) sliding-window argument: the strip is always ahead-of-camera, hence always undrawn by construction; vertical has zero headroom (240 = full NT height). True widescreen would require patching the game column-draw routines to maintain a wider live window (deep Sunsoft scrolling-engine surgery, high regression risk across all 16 areas) for an aspect gain the engine cannot source -- not worth it. Even a 272px widening would lean on undocumented draw-ahead margin. The widescreen checkbox in the Enhance panel stays a disabled placeholder.
- E8 Map system (own sub-plan; big). Minimap HUD filled in as you explore +
  full map on the pause screen (option or button press, TBD in sub-plan).
  Symbols for dungeon entrances, gates/doors, and upgrade-gated blocks
  (hyper/crusher). Metroid-style, plain, built from repurposed game assets.
  Sub-plan phases: M1 world/room-topology RE, M2 exploration tracking
- E8 SUB-PLAN (map system; static-first, engine/shell later):
  M1 world-topology RE CLOSED 2026-11-25 (src/pack/world.js + tools/verify-world-e8m1.mjs 12/12 green, no engine/shell changes): AREA_LEVEL rule a<8?a+9:a-7 PROVEN -- all 108 door sides land in-bounds on door-combo blocks of exactly that level (extends 6.2 overhead-only to all 16); 54 pair edges (involution, no self-pairs); per-level counts incl. L7 hub (26 sides, several intra-level pairs); walkable-border edges (tile-level, bit7=solid) + door edges = traversable world (main 773 screens + sealed 10-screen L1<->L9 pair loop sides 14-23; the old 763/1-comp pins were artifacts of the pre-fix nested-push assembly -- re-pinned 12/12 x2 after the 2026-11-27 row-major fix); other pockets hold no doors (map margins or upgrade-sealed -- M3 fog-of-war + M4 symbols handle them; exact D/E counts pin the border rule). Screens are 4x4 blocks, 8 per row; rows 32 (25 L9, 29 L13).
  M2 exploration tracking CLOSED 2026-11-25 (engine visited bitmask 16 levels x 64 screens = 128B in bm_api.c + tools/verify-visits-e8m2.mjs 10/10 green; shell IDB persistence + union sync in store.js/enhance.js, harness check deferred to M3): mark in menu_tick when enhanced+gameplay (pregame gate built in), current screen from area+scroll center ((scx+128)>>8, (scy+120)>>8, clamped to level rows); zeroed in engine_reset_to_title (fresh boot + quit-to-title); E2 START/LOAD/CONTINUE leave bits alone; shell per-pack visits record (v1, 128 bytes) union-merged bitwise-OR both ways on pack switches, pregame edges and every 240 dirty frames, so quit/load ordering cannot clobber; exploration is per-pack monotonic, never auto-cleared (documented rule; M4 may add per-slot scoping). Shell sync has no headless harness yet (needs IDB/DOM) -- M3 covers it with a static-data harness (no game boot).
  M2 exploration tracking in-engine: visited bitmask (16 levels x 64 screens = 128B) + current-screen derivation (area+scroll) + exports (get/set/reset/ptr) + shell IDB persistence per pack; suite drives across screens incl. door transit + determinism.
  M3 HUD minimap CLOSED 2026-11-25, PORTED IN-ENGINE 2026-11-25 (user spec: all enhancements live in the engine, no shell overlay): framebuf post-process in nmi_frame after render() in src/core/bm_api.c (E8-M3 section): 2px/block thumbnails parsed from prg level tables in C (same layout as levels.js; map->block indirection included -- first draft dropped it and read past the block table, caught by the C-vs-JS thumb cross-check), 16-sample struct average quantized to nearest NES color (integer math, bit-exact JS twin in the suite), fog-of-war from visit_bits (unvisited dim 1/4, sub-map rows void black), gold door ticks at block precision, white/red player dot at screen center, 1px border; gate enhanced+gameplay+no modal (E2/E3/E5); framebuf-only (vram/ram/saves untouched, determinism preserved); thumbs cached per level, cleared on engine_reset_to_title + bm_map_invalidate (shell pack switches); exports bm_map_invalidate/thumb_hash/doors/visible (test observability). Shell enhance.js stripped to sync/persistence only (IDB union + invalidate hook). tools/verify-map-e8m3.mjs 14/14 green (16/16 thumb-hash C-vs-JS match, 16/16 door counts, pregame/gameplay/enh-off/modal gates, A/B confinement to rect, byte-exact expected rect incl fog+dot+ticks, determinism, shell statics); full battery re-greened on ship build. Pocket semantics unchanged (M3 plain fog; M4 symbols+legend). Ship profile: -O0 + wasm-opt -O3.
  M4 pause full-map CLOSED 2026-11-25 (engine-side E3 MAP row -> pmenu_phase 4, no shell changes): 2x full-level map (X0=64 Y0=8, fog 1/4, M3 thumb cache) with symbols: gold intra-level doors, white cross-area entrances (74 EOR-1 cross sides), cyan breakable borders (tank lv<=8 combo attr bit7+bit6, pinned 3/9/4/0/6/44/113/20), red/white player dot on current level; vram legend rows (MAP L/DUNGEON/GOLD DOOR/WHITE ENTRANCE/CYAN BREAKABLE/DARK UNSEEN/DOT YOU/LEFT RIGHT LEVEL/B BACK); Left/Right/Up/Down cycle 1-16 with wrap, B/A back (cursor MAP). New exports bm_map_brkcnt/brkhash/entcnt/mylv. tools/verify-map-e8m4.mjs 23/23 green; E3 suite updated for MAP row (runs A/H2/I re-timed) 49/49. Full battery green on ship build. Ship profile: -O0 + wasm-opt -O3.
  Open Q: pocket semantics (margins vs breakable-sealed -- decide display in M3); area-6 warp trap is pre-existing stock-init behavior (L15 top-row pockets nearby, possible link, not E8 business).
  in-engine, M3 HUD minimap rendering, M4 pause full-map + symbols/legend.
- 2026-11-24 E0 font-map CLOSED (tools/verify-text-font.mjs 16/16 green: 12 static + 4 dynamic headless x1): text bytes are ASCII with tile index == byte ($00 = blank/space separator; proven on the title screen: NT0 rows spell SUN CORPORATION OF AMERICA / LICENSED BY NINTENDO OF / (c)1988 with identity indices). Font glyphs live in CHR bank 3 $1000-half (4KB page 7 of concatenated stock.chr, offset 0x7000): digits + uppercase complete, $00 blank, $01-$03 present (possible cursor tiles for E2/E3 menus). Open micro-items: text-draw routine entry unidentified (NOT needed for engine overlay -- overlay blits harvested glyph pixels directly); literal $2E periods exist in the staff roll but tile $2E is blank on the title page (credits font page or routine translation TBD in E2).
- 2026-11-24 E2 main menu CLOSED (tools/verify-menu.mjs 15/15 green): engine-side menu in src/core/bm_api.c (E2 section, no shell dependence, suite DOM-free via stable exports + vram/RAM observation). Opens on the title-screen Start edge and the intro skip button when enhanced mode is on (stock path untouched when off). START (new game), CONTINUE (last save; hidden unless saving enabled and a save exists), LOAD (save-slot menu; same visibility rule), SETTINGS (E4-core store folded in: volume 0-10, mute, scale INTEGER/FIT/FILL/STRETCH, filter NEAREST/BILINEAR, with bm_setting_get/set exports; stored engine-side, shell sync deferred to E4 with the order adjustment recorded). Cursor-list + game typeface; menu text uses proven glyphs only (A-Z 0-9 space + $01 solid block for cursor/border; $3E/E25E, -, :, . are BLANK on the title page). Full-NT0 takeover drawn in nmi_frame, pad filtered while modal. Pregame gate (ram $DD==0 && $37E==0) keeps the menu out of gameplay/demo/game-over; dismissals repaint via transitions (START=new-game init, CONTINUE/LOAD=thaw restore, submenu BACK returns to main list); cooldown lasts until the game leaves pregame. RE findings: (a) the stock interactive CONTINUE/END menu is unreachable headless in 6000f soaks (post-death auto-continues, unattended title runs the attract demo) -- E2 defines its own cursor-list standard instead of chasing the precedent; (b) pad race: the game polls the pad in the main slice BEFORE NMI entry while the host sets the pad after menu_tick, so a tick-side open always loses (game starts AND menu opens) -- the Start-edge open moved into pad_fn itself (scan-241 sample, returns 0 synchronously, race-free by construction) with the edge consumed so the held Start cannot instant-confirm; tick-side open stays as idempotent backup; (c) new-game init writes DD=2/cont=5 ~600f AFTER the area-8 transition (not at it) -- tests must wait for real gameplay before forcing lives 0; (d) frame_no rewinds on thaw (E1 lesson reused; LOAD spans sized accordingly; mid-drive bm_boot NESTS the game loop, so the sticky-across-boot check uses a single-shot guarded boot); (e) bm_menu_dbg/bm_menu_dbg2 headless observability exports kept in shipped code (phase/cursor/prevpad/cooldown, pad+swallow). Battery on E2 build fully re-green: P3 43 + P3b 27 + P3c 25 + P3d 27 + 6.1 23 + 6.1b 25 + 6.1c 21 + 6.3 34 + P0 32 + P4 44 + E0 16 + E6 8 + E1 16 + E1b 15 + E2 15. NEXT: E4 (shell sync: prefs.js becomes a sync wrapper over the E2 store; shell controls always work, in-game menu requires enhancements).
- 2026-11-24 Lives/continues rule (user order): when saving is enabled, lives and continues are DISABLED (they make no sense with saves). Implemented in E1b (device 8a41630): infinite lives while enhanced+saving (life-loss respawn path unchanged, counter never decrements, game-over/continue-end unreachable). RE resolved in E1b: lives counter ram $DD (sole DECs C52A/C537), continues ram $37E (sole DEC C53B); game-over trigger C530 goes cold under the gate (C52A always takes the LC551 respawn path). Exact respawn semantics confirmed headless in E1.
- 2026-11-24 E1a SRAM core CLOSED (tools/verify-sram.mjs 16/16 green): 8x7836B in-core slots + metadata (area/x/y/frame/packCrc) + last-save + blob export/import/store + bm_saving_set/get flag. Rewind proof: masked-identical blob (poll labels 32-35/64-67 + ONE dead stack byte ram+0xF8/offset 884 -- S=249 in both runs, slot unreachable by pop, single diff of 7836, same P4 stale-stack phenomenon). Harness lessons: stage-once flags (frame_no rewinds on thaw); end-frame comparisons must use equal spans (frame_no-based G was off by one). Battery on SRAM build: P4 44 + E6 8 + E0 16 + E1 16 green. E1b CLOSED 2026-11-24 (device 8a41630, pushed, trees clean; tools/verify-lives.mjs 15/15 green): vendor hook 6 in tools/patch_vendor.py gates the sole lives-DEC (C52A/C537, ram $DD) + sole continues-DEC (C53B, $037E) on saving_on (anchor-asserted count==1 each; arithmetic restore, single RD, cycles/PPU untouched; flags reflect the un-decremented value so C52A always takes the LC551 respawn path and the LC55A->C29E game-over branch goes unreachable; new-game init WRs lives=2 at C301 / cont=5 at C2BC untouched). saving_on moved above the engine include in src/core/bm_api.c for hook visibility. Death driver: warp(9) dungeon B0 Jason, walk right, ram $40D HP 255->0; deaths at exact frames 1487/2095/2703 (x2). Saving-off control: lives 2->1->0->underflow $FF, cont 5->4, then STUCK (continue/game-over flow). Saving-on: 8 deaths all respawn (~243f, hp 255), lives=2/cont=5 frozen, death frames identical to control, $6F3==0 at every death (C530 direct-game-over branch cold). Boundary lives=0 forced stays 0 (never underflows). Mid-run saving-off resumes decrements (gate is dynamic). Mode-independence by construction: the two gated DECs are the only lives/continues decrements in the whole engine. Battery on E1b build fully re-green. NEXT: E4 (E2 closed below).
- 2026-11-24 E4 settings sync CLOSED (tools/verify-settings-e4.mjs 18/18 green): prefs.js is now a sync wrapper over the E2 core store (SCALE_ORDER/FILTER_ORDER, prefsToSettings/settingsToPrefs with documented 10%-step quantization, pushPrefsToEngine/pullEngineToPrefs no-ops without engine exports). app.js syncSettingsTick runs per-frame in presentFrame: first frame after any (re)spawn pushes shell prefs into the fresh engine (one hook covers shellStart/shellReset/replay spawns), later frames pull in-game menu edits into shell controls + video/audio + localStorage. All four shell controls (scale/filter/volume/mute) push live and are NEVER gated on enhanced mode; frontend-owned prefs (slot/engine/pack/touch/swap) never touch the core (static proof). In-game SETTINGS still requires enhancements on (engine pad_fn/menu_tick gates, only menu_adjust writes). Settings sticky across bm_boot (guarded single-shot proof). No engine/wasm change. Battery on final tree fully green: P3 43 + P3b 27 + P3c 25 + P3d 27 + 6.1 23 + 6.1b 25 + 6.1c 21 + 6.3 34 + P0 32 + P4 44 + E0 16 + E6 8 + E1 16 + E1b 15 + E2 15 + E4 18. NEXT: E3 (in-game pause menu).
- 2026-11-25 6.4ad SPRITE BANKS + SPRITE PALETTES CLOSED (device e340452; tools/verify-pack-6.4ad.mjs 18/18 green): engine area-init C6EF sets D4=LC72A[$14] (bank7+0x72A: 8x$10 overhead + dungeon 00 01 03 00 02 01 00 01) -> MMC1 CHR0 via EC34/LE664, D5=LC71A[$14] (BG banks, matches BG_CHR_BANK) -> CHR1; r2000 $90 dungeons (8x8 sprites from chr0) / $B0 overhead (8x16, even tiles chr0 + odd tiles chr1); mmc $1E (4KB mode) everywhere. Sprite subs 0-2 global from LC6BF/LC6CB (identical 12B, $FF&$20 select; 30 15 0f / 30 00 0f / 3b 1b 0f), staged $0660-$066B via C683; sub-3 bytes 1-3 rewritten every frame by C642 from LC651[$10&7] (period 8, observed phase lag 1: pal==LC651[(r10-1)&7]); pal[28] stable $00 ($066C never written at init); NMI upload LEBD2 translates through 64B LUT LEBF4 (mirrors->$0F, used bytes identity). Gated/transient tables out of scope: T4/LC73A (8B) + LC6D7 (24B triple), C5&2-gated (C5&2 clear in all settled gameplay). 15-area settled survey green (warp@700, sample 950-1150; hostile-spawn areas 0/2/4 die ~1300+ so the early window matters); area6 warp_raw traps (pre-existing stock init trap, static-only + trap assert). Proofs: LC72A L1 0->3 routes chr0==3 + drive-right video differs 66/66 (banks 0-3 share all on-screen tiles when standing still, so the proof walks right); LC6CB[1] $30->$35 shows sp[1]==$35 + video differs; 16-frame cycle == LC651[(r10-1)&7]; determinism x2. New pure lib src/pack/sprites.js (SPR_BANK_DUNGEON/OVERHEAD, SPR_PAL 9B, SPR_CYCLE 8B, SPR_ROM/SPR_PIN, spriteBanksFor/isPureSpriteBank). Editor CHR tab: [spr L#] picker tags + info line + sprite-palette preview for pure sprite banks (sub3 shows cycle phase 0, animates in game). Battery on final tree fully green: P3 43 + P3b 27 + P3c 25 + P3d 27 + 6.1 23 + 6.1b 25 + 6.1c 21 + 6.3 34 + P0 32 + P4 44 + E0 16 + E6 8 + E1 16 + E1b 15 + E2 15 + E4 18 + E3 49 + E5 22 + E8M1 12 + E8M2 10 + E8M3 14 + E8M4 23 + 6.4ad 18.
- 2026-11-25 6.4f TANK/JASON PHYSICS CLOSED (tools/verify-pack-6.4f.mjs 32/32 green): headless-measured movement constants on stock bytes, pure lib src/pack/physics.js (no editor UI -- no physics preview exists yet; lib grounds a future one). Method: warp_raw(k)@700, Start@61, act>=860, HP ($40D) flat over every window; OAM slots rotate/flicker + enemy traffic crosses the tank pocket, so ALL proofs are RAM-only. Shared X pair ($402 lo/$403 hi, 16 subunits=1px, HI steps exactly on LO wrap -- wrap-lockstep proven both modes, camera $28 static in deadzone). Jason run symmetric L/R: accel +-2/f2, vmax +-24/f (1.5px/f), release friction -+1/f2, ~2f input latency. Wall contact pins the sprite while RAM keeps accumulating; release-while-pinned shows a strange decay (fast drop, ~10/f plateau, clean stop) -- only clean-air runs feed the constants. Jason jump (standstill A-tap): $7D arc 147->100->147 (~40f); $404 in Jason mode is air Y-velocity (offset-binary rest 128): takeoff pair 64,2 (~-64), exact +2/f2 ramp, one frozen frame at the apex hover (...,146,146,148,...) during the $7D=100 plateau, snap to 128 on landing. Tank: velocity = held-direction * 24/f within ~1f, zero within ~1f of release -- NO ramp, NO friction, X and Y symmetric (Up -24/Down +24; Y pair $404 lo/$405 hi, -512 net = -32px ceiling run). Ceiling/floor contact zeroes Y velocity while held (observed -24,-8,0). CORRECTIONS to mid-research notes (do not revive): tank Y Up vmax is -24/f, not -48/f (every-2nd-frame sampling misread); naive high*256 pairing is wrong, correct scale is hi*256+lo over 16 vs slotX; tile-number OAM tracking fakes +-16px jumps (walk animation swaps tiles) -- fixed-slot tracking only, and even that is advisory; $7C (124) is NOT an air timer (flat 140 across a running jump after reading 100->140 across a standstill jump) -- role open; $405 in Jason mode drifts 59->56->60 across a jump, not Y-hi -- open; $408 steps but breaks correct-scale constancy -- camera-adjacent, not X-hi. OPEN (6.4f-followup, not asserted): the $404->pixel gain (naive integration predicts ~64px rise vs observed 47px, ~2x factor -- half-rate application or a missing high byte). Battery on final tree fully green: P3 43 + P3b 27 + P3c 25 + P3d 27 + 6.1 23 + 6.1b 25 + 6.1c 21 + 6.3 34 + P0 32 + P4 44 + E0 16 + E6 8 + E1 16 + E1b 15 + E2 15 + E4 18 + E3 49 + E5 22 + E8M1 12 + E8M2 10 + E8M3 14 + E8M4 23 + 6.4ad 18 + 6.4f 32.
- 2026-11-25 BOSS +1 MICRO-ITEM CLOSED (6.3 suite +4 static pins, 38/38 green): no routine adds +1 at the L9FE6 store (bank4 lda L9FE6,x / sta $46 is exact). Hatch writes the raw table value to the slot for exactly 1 frame (A0: slot $62 at f=1326); then the actor loop (LC8DF slot->$46, C9AE lda $46 + sbc #1, EB51 indexes behavior[type-1], LC928 writes back) dispatches type $62 to the tank behavior table (base bank4 $8006) index 97 -> routine $A571 (sole user of 140 entries), which inits $53=$80/$50=$51=$4C=$00/$4D=$08 and inc $46 ($A586) -> slot $63 (f=1327; byte7 08 + byte13 80 all predicted). The +1 is actor-$62 behavior init; actor $62 exists only as the 1-frame egg-hatched state. Patch proof: L9FE6[0] $62->$70 gives slot $70 stable, no morph/boss.
- 2026-11-25 6.4f-FOLLOWUP ($404 GAIN) CLOSED (physics.js lib update + 6.4f suite +8, 40/40 green): ($405:$404) is a 16-bit offset-binary displacement accumulator, rest VREST=0x3B80 Jason ($405=59,$404=128) / TANK_YREST=0x1680 ($405=22,$404=128). dV: takeoff -64, +2/f gravity, ONE frozen apex frame (dV=0, $404 146->146), landing snap (+48 not +54), rest zeros; exact 43-value flight series pinned; $7D = Y0 + floor(V/16) EVERY frame (81/81). No gain factor exists: $404 alone wraps (displacement-lo, not velocity) and must pair with $405; $405 is displacement-hi (59->56->59 tracks floor(V/256)). Full battery on final tree green: P3 43 + P3b 27 + P3c 25 + P3d 27 + 6.1 23 + 6.1b 25 + 6.1c 21 + 6.2 18 + 6.3 38 + P0 32 + P1 57 + P1-play 15 + P2 26 + debt 45 + P4 44 + E0 16 + E6 8 + E1 16 + E1b 15 + E2 15 + E4 18 + E3 49 + E5 22 + E8M1 12 + E8M2 10 + E8M3 14 + E8M4 23 + 6.4ad 18 + 6.4f 40. NEXT: device PLAN-EDITOR.md 6.4 backlog (6.4e sound engine, 6.4g enemy AI) or user order.
- 2026-11-27 6.4g ENEMY BEHAVIOR v1 CLOSED (device lib+suite, 52/52 green): actor-slot arch + dispatch chain (static disasm) + vector tables + dynamic state machines for 5 actors. Slot file: 18 slots x 14B @ RAM $0400 stride $0E ($57=count); LC8DF shadows slot -> ZP 0x46-0x53 (73B pinned), LC928 writeback (73B), C971 loop (skips empty, dec byte9 timer $4F, C9A4 dispatch, EC73 post-step), C9A4 bank select $14&8 ($40 dungeon / $60 overhead) -> EA3A (28B, LE61B MMC1 switch + ($7A) = table base) -> A = actor-1 -> EB51 vector fetch (19B, asl + ($7A),y -> $7A/$7B) -> jmp ($7A), A += 3 if $15 == 0. TABLE BASES: dungeon ($7A) = $8002 = bank6 rel 2, word[actor id] (146 words, [85] =  actor-$55 init matching the 6.1 note, nulls at 55/87, idx146 = 0x5b4c out-of-range guard); tank ($7A) = $8006 = bank4 rel 6, word[type-1] (140-word read, idx97 = $a571, re-verifying item 4, valid run ends ~idx137  tail TBD). DYNAMICS (all x2, 0 RAM diffs mask 0x10): dungeon warp(9)+Right: $55 falls $4738->$4Bc0 then patrols X +-15/f (5f-sampled exact series), b1 3-phase anim, b6 $f1 left/$0f right flips at xhi $48 turn, b10 $01 (enter/fall) -> $00 (patrol), b11 follows (8i mod 13) early then diverges (open), b13 HP $04 const; dormant slots convert on camera approach (slot11 -> $59 @f955, slot10 -> $59 @f980, HP $08), slot11 $59 -> $02 @f1080 (form change vs death, open). Tank warp_raw(0)+Right: $45 slow +X drift (xhi $5A->$5F) + rises -$18/f to yhi $16 then hovers 3-cycle bob ($7c/$86/$81), b6 $07 const, b8 countdown to f floor then 50/51 (trigger TBD), HP $20 = e14 byte0; $23 powerup static with b11 loiter countdown $f9->$69 (~1/4.6f); slots 9/10 stay dormant (behind start). Egg/boss (cooked pack bank3[8701] = 0x20, warp_raw(0)): $5B hatches f1140 (b11=$BA, $C0-set minus ~6f), -1/f to $06, morphs f1320-1330 to $63 with EXACT A571 init bytes (b6 $00, b7 $08, b10 $00, b11 $00, b13 $80 = 128, re-verifying item 4 live), boss dormant ~280f then activates (Y moves, b11 counts up). Player slot0 bonus: b9 = invuln timer, death $03->$04 with b11 respawn counter. METHOD LESSONS: warp-at + snap-grid must be single-warp (a f1000 re-warp artifact froze $55/$23 timers and was caught by cross-run majority + triple-0-diff determinism; one unexplained single-run b8 deviation in a contaminated run, 5:1 majority stands). DEFERRED to v2: T48 splitter, T63 phantom damage, exact dungeon type->actor converter routine (narrowed to 8127/813C/815F camera-gate + 0-state dispatch), full 140-routine sweep. New lib src/pack/behavior.js (slot map, dispatch consts, DUN_TABLE 146 + TANK_TABLE 140) + tools/verify-pack-6.4g.mjs 52/52. NEXT: full battery, commit, push, mirror; then editor-gap batch or 6.4e sound per user order (user picked: editor gaps after 6.4g, sound last).
 - 2026-11-27 EDITOR-GAP BATCH CLOSED (device lib+UI+suite, no engine change): behavior column in enemies tab (actor->routine per row from TYPE_ACTOR/TANK_TYPE_ACTOR + DUN_TABLE/TANK_TABLE, TRAP/dormant/empty/egg tags, measured-note tooltips for the six traced actors), RE-notes panel (physics consts + slot-arch/dispatch + door sides+pairs for current level via doors.js on fixed bank prg[7]), trap validation on spawn add/retype per mode via new pure enemies.js spawnTypeAllowed() (refuses proven-harmful types, closing the 6.1 per-area-validation follow-up; unmapped types pass with warn). New pure lib src/pack/gaps.js (behaviorFor/behaviorText/doorsForLevel/physicsText/slotText). Suite tools/verify-pack-gaps.mjs 27/27 green. Full battery green on final tree: P3 43 + P3b 27 + P3c 25 + P3d 27 + 6.1 23 + 6.1b 25 + 6.1c 21 + 6.2 18 + 6.3 38 + P0 32 + 6.4f 40 + 6.4g 52 + 6.4ad 18 + P4 44 + P1 57 + P1-play 15 + P2 26 + debt 45 + E1 16 + E6 8 + E0 16 + E2 15 + E4 18 + E3 49 + E1b 15 + E8M1 12 + E8M2 10 + E8M3 14 + E8M4 23 + gaps 27, E5 22/22 via manual rerun (battery run hit the new 240s per-suite timeout mid-suite under device load; identical tree, EXIT=0). Method notes: node suites can finish-all-checks then linger at teardown (futex park, zero CPU) blocking tail pipelines -- battery.sh now wraps each suite with timeout 240. NEXT: 6.4e sound engine last (user order).
- 2026-11-27 SPRITE-MARKER CORRECTION CLOSED (device lib+UI+suite, no engine change): staged SPR_A/SPR_B bytes are spawn-time only (CA89 slot-fill into $0150) -- behaviors overwrite OAM every frame, so the old spriteTileFor markers showed wrong pictures (tank $45 staged $44 vs live $4c+$ad-$cf; dungeon $55 staged $54 vs live $c2/$d2; staged sub 0 vs live sub 1-2). New enemies.js ACTOR_SPRITES (actor->observed OAM cluster, 10 actors pinned: tank $23/$31 pairs, $45 7-sprite, $5b null/invisible egg, $63 boss pair sub2; dungeon $55 pair, $59/$02/$35 2x2, $60 2x3; missing key = unobserved honest dot) + actorFor/actorSpriteFor/liveSpriteSummary; gaps.js enemyTypeOptions shows live summaries; editor.js enemyActorImg composites (per-sprite subpalette via spec.sub, tall 8x16 pair logic kept) + live readouts + live column; suite gaps 71/71 (statics + T45-still/Dpow-drive OAM dynamics x2 + wiring incl no-staged-markers pin). CORRECTIONS to mid-research notes: tank $31/$23 DO emit OAM (cooked still: $31 $c7/$d7 frames, $23 $80/$90 static) -- the invisible/background-P claims were $0600-only inspection artifacts; $0600 is a partial HUD/composition path, native OAM (bm_oam_ptr) is truth. Regression: p2 26 + p3 43 + 6.1 23 + 6.1b 25 + 6.1c 21 + 6.3 38 + 6.4g 52 green (enemies.js touched). NEXT: user order.

- 2026-11-27 6.4e SOUND ENGINE v1 CLOSED (device lib+suite, no engine change): bank-5 driver map (init entry_8000 silence, start entry_8013 A=id via L84B0 table into 8 channel pages, tick entry_8077 fetch/decode; CPU vectors BFE5/BFE8/BFF1 jmp 8000/8013/8077), fixed-bank scheduler (DEC2 path silence+init, DECC 8-slot queue at 0370 with dedup, DEEB pump starts every queued id then ticks, NMI EC44 maps bank 5 + runs pump). Period table 97 LE words at bank5+1006 (w0 06AE, w96 0000, strictly descending; note<<1 indexes it, values written to 4002/4006/400A). Song pointer table 85 entries at bank5+1200 (ids 00-54, all in 8000-BFFF, ids 0+6 alias 983A, 84 distinct). Area entry music LCDC8 = 06 04 02 13 07 05 37 2B indexed by area-and-7 via CDBA. Immediate-id request sites (static): title 54 (E309), intro 4E (F5D9 loop), same-area door 39 / dungeon-dungeon 01 / overhead 38, death 3D (C52A), boss 36/1D (D6AB), enemy cues 0C/0D (D763/D770), adjust jingle 19 (F88C), seq-end 17, cutscene pulse 03, cut-B 18. Dynamics headless (all x2 exact, bm_audio_read ring + ZP E9): title 54 at f404 (497f/1256ev), Start flow 6 at f73 area-entry then intro 4E at f298 then dungeon BGM 2D at f686, area-9 rotation 66 at f988 / 60 at f1054 / 41 at f1218, area-0 cues 30 at f1038 / 81 at f1262; APU audit pins addrs subset of 4000-400F + 4010 (zero-only init write) + 4015, never 4017, 4015 bit4 never set (no DMC). Requesters of 2D/30/81/42/3C/29 left TBD (v2 music-state machine). New pure lib src/pack/sound.js + tools/verify-pack-6.4e.mjs 25/25 green (24s). Full battery green on final tree (31 suites). NEXT: user order (6.4 program done through 6.4e; remaining bits per PLAN 6.4 if any).
- 2026-11-27 6.4e MUSIC-STATE MACHINE v2 CLOSED (device lib+suite, no engine change): request paths ROM-pinned (bank6 50 JSR DECC = 49 immediate + 1 shared tail STX B9/JSR served by 3 upstream LDAs 1F/21/22 conduct; bank4 43 JSR C216 = 42 immediate + 1 LA124 tail LDA 14/AND 7/TAX/LDA LA124,x area-BGM select 2A/09; bank7 15 immediate; no other bank holds either pattern; driver never requests; no STA 0370 anywhere). Jason slot machine (byte10 shadow 50): 0 idle (Up game 80 -> 2E fanfare L948B), 1 second-hurt (33, 4F 20, no restore), 2 hit (3C + 4F 20 invuln -> 2D restore exactly +2f, 12/12 idle), 3 intro staging (byte10 2 at f663, 2D + 8F 4-3-2-1 at f686-689, cleared f690). Tank fire-and-forget (1E hits, never restored; destruction 51 slot0->4 C5 bit3, CDBA reloads AREA_SONGS[0], HP 255-48 steps every 32f to 0 then respawn, 629f idle cycle). Vocalize grids (all x2): 55 routine A40E gate byte10 0 + 52 0 + 11AND15 0 -> 42 (post-frame 11 landscape 1 mod 16 at every 66-start); hush 52 = RNG 48-63 via LEB71 (plus 18-27 path); 29 RNG bursts; 45 8f grid; 47 32f tank grid (11 AND 1F). Conduct triple (bomb game 40 press -> L9738 03FC bits -> 1F/21/22; tap -> 1F +2f, back in 2f; hold -> 1F at +2f, 28 at +20f). Bomb song 34 (880B F3-AND-40 gate + slot-14 LD7CF + spawn actor 2A). Death chains 2C/3F/40 (byte Twins bank6 9CDC/bank4 9690, byte10 parity). Spawner family 28, powerup beep 30 (90 2, 10 AND 7 3), full SITES map (110 entries: bank/commit convention cpu = JSR addr, conduct LDAs pinned) in sound.js + MUSIC/JASON_SLOT/TANK_DESTRUCTION consts. Suite verify-pack-6.4e.mjs 54/54 (24 v1 + 30 v2: census multisets, xbank exclusivity, byte windows, grid/pairing/intro/bomb/tank dynamics all x2). Full battery green on final tree (32 suites). Open/TBD (statically pinned, never observed in 2600f idle+drive runs): song 34 + song 52 dynamic triggers; drive-run note: vocalize 42 can preempt the 60->45 pairing (idle pairing exact, drive interleaves). NEXT: user order (6.4 program complete; remaining bits per PLAN 6.4 if any).
- 2026-11-27 SOUND-EDITOR S1 CLOSED (UI-only read-only sound panel, gaps suite 36/36 green): gaps.js areaSongText/soundText/soundSitesLine (pure, from the sound.js 6.4e v2 model) + editor per-level sound line (edSoundNotes) + song-id lookup (edSoundId/edSoundOut, sitesFor bank/cpu/note rows, TBDs marked) + index.html sound section; no save-path or engine change. Full battery green on final tree (32 suites, zero fails). NEXT: S2 area-music table (LCDC8 fixed bank7) editing, then S3 song data (bank5), then S4 request sites.
- 2026-11-27 SOUND-EDITOR S2 CLOSED (area entry-music editing, s2 suite 15/15 green): LCDC8 pinned bank7+3528 (CPU $CDC8, unique 8-byte seq, code-tight JMP-DECC/LDA-$15 neighbors); sound.js AREA_TABLE + getAreaSongs/serializeAreaSongs (exact-8-byte, 0-84 validated); editor 8-row area table (tank L/dung L per row) + save path bank-7 patches; headless Start-flow proof: table[0] 6->19 moves the CDBA song to frame 73 exact. FINDING: intro advance is gated on entry-song completion (song 19 sustains 3000f, $14 stuck at 8, no $4E/$2D) -- longer entry songs delay the dungeon BGM; surfaced as an editor note. Full battery green on final tree (33 suites, zero fails). NEXT: S3 song data (bank5 channel-format RE).
- 2026-11-27 SOUND-EDITOR S3 CLOSED (song structure model, s3 suite 11/11 green): new src/pack/songs.js -- songPtr/header parse (85 words @bank5+1200), stream walker for the full tracker bytecode (notes/duty/loop/gosub/vib/env/end with exact lengths incl. $C2 2-or-4 rule and count-0 = infinite loop with no fallthrough), parseSong + songLine. Validated: all 85 parse, every jump target in-bank, driver-trace byte-exact on song 6 (loop landing $9A43 + durations). FINDINGS: slot-0 channels are legal but never ticked (X=8..1); earlier channels flow into later streams (contiguous layout, no per-channel end); infinite-loop BGMs by design. Editor song browser (edSongSel/edSongOut, read-only). Full battery green on final tree (34 suites, zero fails; p1-play 15/15 via background run under load). NEXT: S4 pointer-table swaps, then S5 request sites.
- 2026-11-27 SOUND-EDITOR S4 CLOSED (pointer-table remap, s4 suite 13/13 green): songs.js remapSongs/ptrOf (exact 2-byte word copy, 0-84 validated) + editor remap row (edPtrId/edPtrTarget/edPtrOut) + bank-5 save path. Headless Start-flow proof: id 6 remapped to $54 data still requests at frame 73 exact (request path intact) but plays different music deterministically. NOTE: exact event-equality with the title run does NOT hold ($54 data diverges by start-frame state); the long song also holds the intro gate (key stays '0,6', S2 finding again). Full battery green on final tree (35 suites, zero fails; p3d/6.1c/e3 needed 500s reruns under device load). NEXT: S5 request-site editing (last).
- 2026-11-27 SOUND-EDITOR S5a CLOSED (request-site model + read-only browser, s5 suite 21/21 green): songs.js S5 model -- allSiteInfos/sitePatchInfo/siteKey (Shape I 106 rows, id at cpu-0x8000-1, A9/20 guards; Shape L 3 conduct pins 1F/21/22, id at cpu-0x8000+1; Shape T 1 LA124 tank row) + tankTableOffset/getTankSongs/serializeTankSongs/serializeSites (pure, byte-exact singles, noop-identical, range-refused) + SITES 54-note corrected; editor site browser (edSiteTbl + edSiteFilter + edSiteInfo, 109 rows read-only) + tank table browser (edTankTbl, 8 rows read-only); deliberately NO save-path wiring (no placebo). ARCHITECTURE FINDING (suite-pinned): staged-prg patches serve DATA reads only -- five code-immediate probes (7:a30b title, 6:89b7 hit, 6:9499 restore, 6:9757 conduct tap, 4:8c61 tank destruction) all run bit-identical to stock (title $54@404, tap $31@902, destruction $51@1162+1791 intact), while S2 bank7 data re-greens 15/15 on this build; cause: the static recomp bakes code immediates into the wasm. S5b (tank-table editing + A118 driver dynamic; sole A118 caller is the actor-gated A089 $03FD-countdown machine, $03FD setters at bank4 9FA1/9FC8=255 and AC6A=0) and S6 (engine+recomp per-site override hook for immediates) are defined followups. Full battery green on final tree (36 suites, zero fails). NEXT: user order.
- 2026-11-27 SOUND-EDITOR S5b CLOSED (tank-table editing, s5 suite 25/25 green): editor tank inputs (effTankSong/commitTankSong 0-84 validated) + bank-4 save path (serializeTankSongs + diffRuns, 1 patch per byte) + suite boss-flow proof. DRIVER (natural, disasm-pinned): cooked egg pack bank3[8701]=$20 + warp_raw(0) -> morph f1320-1330 sets $03FD=255 (bank4 $51-decay path) -> A089 countdown machine (sole A118 caller; owner actors 93/95 $5D/$5F via tank vector table; $53=$20 gate satisfied) ticks to 0 -> A118 fires LA124[$14&7=0]=$2A -> FIRST-EVER 42@1609 (repeats 42@2925). Patch LA124[0] 42->48 moves the event to 48@1609 exact, stripped timelines identical, x2 deterministic. $03FD injection alone proven inert (owner actor absent in plain flow). Sites stay read-only (immediates compiled in; S6 hook still defined). Full battery green on final tree (36 suites, zero fails). NEXT: user order.
- 2026-11-27 SOUND-EDITOR S6 CLOSED (engine+recomp per-site override hook; lib+UI+suite 33/33; full battery green on 37 suites): build-time hook 7 (tools/patch_hook7.py, runs between patch_vendor and patch_tailcalls) rewrites 103 lifted site LDAs into A = song_site_ovr(bank, cpu, stock) -- 106 rewrites (3 dup-lift copies), 6 unlifted conditional sites reported not failed (6:a33b,6:b66c,6:9f56,4:ac80,4:b879,4:aec1 stay read-only via songs.js SITE_HOOK7_UNHOOKED); bm_api.c sparse table (SITEOVR_MAX 128, stock fallback, sticky config) + bm_siteovr_reset/set/info exports (info = HOOK7_SITES<<16|HOOK7_REWRITES = 0x67006a). Pack sites map {key:newId} validated in overlay.js (format-only) + passthrough in applyOverlay + applied at host.js spawn (mesen ignores it, ROM-byte patches from serializeSites govern there). Editor I/L rows editable with live-pack markers, T row untouched (data path), save writes prg patches + sites map; sitesMapOf refuses bad-key/T/unhooked/range. Dynamics (all x2, e9-only harnesses): title 7:a30b $54->$30 @404 exact; conduct 6:9757 $1F->$2D/$2E moves the 902 event $31->$2D/$2E with stripped-identical timelines (the $31 requester is conditional on the conduct value and remains unattributed -- v2-followup, BB0D ruled out as the firer); tank destruction 4:8c61 $51->$30 @1162/1791 exact; stock parity + pack-roundtrip e2e (doc->overlay->spawn loop) green. LESSONS: (1) dynamics harnesses must be e9-only -- per-frame bm_audio_read(SP) perturbed the tap flow (phantom $1F@902); verbatim v2 harness on the new build reproduces pinned behavior = build bit-identical. (2) post-pump host_frame sampling always sees an empty $0370 queue -- queue-watch from the edge is impossible. (3) shell brace-vars (${x}) misfire inside JS template literals -- use awk -v instead. NEXT: user order (sound-editor program complete through S6; $34/$52 triggers + $31-requester attribution remain open v2-followups).
- 2026-11-28 DOOR-SPRITE RESTORATION CLOSED (device lib+suite, no engine/UI change): extended enemies.js ACTOR_SPRITES to the full headless-observed set (per-mode tank/dun specs; new VISIBLE_AS tank 10->3c, dun 19->7c/20->7d/32->91 for spawner/child/band-dependent cases; explicit null = proven no-OAM) from cooked same-type sweep (overhead still + drive to f2300, dungeon still + drive, native-area re-probes for area-gated types) via bm_oam_ptr + 0400 slots; editor compositing + live summaries consume the new shape unchanged (mode-keyed specs, no spec.mode field); suite gaps 75/75 (new visible-as/null pins). Regression: p2 26 + p3 43 + 6.1 23 + 6.1b 25 + 6.1c 21 + 6.3 38 + 6.4g 52 green. NEXT: user order.
- 2026-11-27 LAST-DOT SWEEP CLOSED (device lib+suite, no engine/UI change): observed the final 3 unobserved dungeon actors headless (cooked B0 all-same-type + warp_raw(8) + Right-drive, bm_oam_ptr + $0400 slots, 2f/10f fine sweeps, x2 determinism sweep4-vs-sweep6 f950 byte-identical): $5e (t4, 7-sprite {c5,c0,c1,c2,d0,d1,d2} sub1, B0 + B6-native agree, converts to $02, X-flip variant), $03 (t57, 3x2 walker {20,10,15}/{30,0c,50} sub0, $50/$40 animation + flip variants), $10 (t53, same 3x2 walker + static behind-BG 3x3 $19 block excluded as HW-invisible + noted; converts $10->$11). entries $03/$10/$5e spliced (dun block, numeric spots); suite gaps 80/80 (5 new pins + live-table-complete pin; tank+dun unobserved now EMPTY = every mapped type has an observed spec). Regression: p2 26 + p3 43 + 6.1 23 + 6.1b 25 + 6.1c 21 + 6.3 38 + 6.4g 52 green (device hostile: load 7-9, memguard STOPs + reaps killed p2 4x at check 21 and 6.3 once at 27, zero FAILs every time; all green on calm-window reruns). NEXT: user order.
- 2026-11-28 8-SPRITE LIMIT CLOSED (device engine render() HW-accuracy fix, zero gameplay impact): NES PPU draws at most 8 sprites per scanline, first 8 in OAM order; the port drew all 64, so crowded scenes showed sprites real HW drops. Measured L1 dungeon gameplay overflowing (maxPerLine 12 at f1070, 22 frames over 8 in a 4000f drive) while OAM prio bits stayed zero throughout. Fix is a per-row Y-range count of earlier OAM slots in render(), dropping at 8 or more (Y-only per PPU spec, hidden oy EF excluded; game never reads 2002 sprite bits so no flag effects). Validation: scratch -O0 build boots trap 0; RAM trace bit-identical old-vs-new; video identical on sampled overflow frames. Ship -O0 plus wasm-opt -O3 (1335596B). Full battery green on ship bytes (39 suites; 6.1c 21 of 21 and E3 49 of 49 needed 400s reruns under load; pause-e3 killed once by operator after memguard wedge, green on rerun). ENGINE_PIN bumped 8dbf5c1 to 9bdb001 for the build (recomp change since pin is docs-only). NEXT: user order.
- 2026-11-28 IPS EXPORT CLOSED (device shell-only, no engine/pack-lib change): Export-pack-as-IPS option (new pure src/pack/ips.js buildIps maps overlay patches to iNES file offsets prg 16+b*16384+o / chr 16+131072+b*8192+o, sorted, 0xFFFF-split plain records, PATCH/EOF; verified live header/trailer/offsets + zero-ROM apply round-trip + empty/bad refusals + stock-guard log line + editor-doc chain; IPS button in index.html pack row + app.js handler via saveBlobWithDialog, song-override sites left out with shell note since mesen ignores them). Device files byte-identical to workspace (ips ac242086, app c728b248, index 8ef6b6f). NEXT: APK rebuild + user order.
- E8-M5 CLOSED 2026-11-27: minimap HUD toggle in the Enhancements menu (user rule: every engine enhancement is surfaced in that menu). Engine bm_api.c: static map_show default 1 + bm_map_show_set/get, map_blit gated (pause full-map unaffected); engine-config class (excluded from blobs, sticky across boot, default-on keeps all existing video goldens identical). Shell enhance.js Map section: show-minimap checkbox persisted bm-enhance-map-v1, per-frame push, live status line (level, seen count, HUD state, MAP-row hint). Suite e8m3 +6 = 20/20 (default-on, round-trip, off equals enhanced-off video byte-exact, on/off diff confined to HUD rect, determinism x2, shell wiring). Full battery green on ship bytes (list in CURRENT_TASK). NEXT: user order.
- E8-M6 CLOSED 2026-11-27: modal font fix (user: in-game menu text garbled, minimap unreadable). Root cause: menu_draw clears NT0 to text-only but nothing ever mapped the E0 font CHR page -- render used live game banks, so all E2/E3/E5/legend text drew as garbage tiles (NT bytes were always right, which is why every suite passed). Fix is render-side only (2 lines): when a modal is active (same gate as menu_draw) force BG bank page bb=7 (E0 font); sprites untouched (OAM hidden by menu_draw); zero engine-state impact (regs/snaps/blobs pristine, so freeze/thaw/save/sram goldens unaffected). Real-play pixel proof (no warps): E2 menu crisp, HUD appears in gameplay and updates (rect diff 351px over 800f, seen 1->2), pause MAP opens with legend + level cycle. Suite e8m3 +1 pin (HUD still confined, default path identical). Full battery green on ship 15d51b68 (37 suites, all RC=0). NEXT: user order.
- 2026-11-28 E8-MAPFIX CLOSED (device engine map-tracking fix, zero gameplay impact): visit_mark/bm_visit_cur/HUD-dot/full-map-dot all used PPU fine-scroll (scx/scy uint8, wraps per nametable) so only a 2x2 corner ever filled. New abs_cell helper uses player world pair X=(R403:R402)/16 Y=(R405:R404)/16 (both proven absolute headless: teleport-accepted, ground/wall-covarying) shifted >>12 and clamped 0..7, zero-pair guard with always-set outputs (no uninit stack); visit_mark early-returns on guard, cur returns -1, both dot paths skip. Warp loads hold X/Y at 0 for about 130f (cur -1 during load, vis stays 1). Suites: visits-e8m2 10/10 (C pin re-timed to real L2 path 4,4->5,4), map-e8m3 22/22 (staged section re-timed set f500/sample f600 past the load window), map-e8m4 28/28. Full battery green on ship bytes (38 suites, zero fails). Ship -O0 + wasm-opt -O3. NEXT: user order.
- 2026-11-28 VEC-B2EC CLOSED (device recomp+engine, user movie trap vec007A-unmapped v=B2EC at f=2521, area-8 dungeon L1, slot actor type 125: bank6 behavior word[125]=B2EC direct-path vector, only the +3 twin B2EF had been observed. ROM bytes B2EC-B2EE are JMP B308 (disasm had marked ByteTable); B308 body pre-exists. Fix: recomp manual_B2EC (lifted thunk, off/enf identical) + wp_b2ec splice (decls sorted both blocks, body before B2EF body, plain bank6-only case before B2EF case, ADDRMAP/PROV/vec007A) + new suite verify-vec-b2ec.mjs 7/7 (pad-log fixture tools/bug2521-pads.b64, replays trap-free to 2600 + determinism x2). Full battery green on ship bytes 88810dc1 (39 suites, zero fails). NEXT: user order.
- 2026-11-28 BM ENHANCEMENT POLISH CLOSED (device engine+shell+manifest+suites): three reported BM bugs fixed. (1) Enhanced-flag cleared on resize/reset: root cause APK manifest configChanges lacked screenLayout and smallestScreenSize so floating-window resize recreated the activity; shell push-if-different also went stale after any respawn. Fix: manifest adds screenLayout, smallestScreenSize and density; enhance.js apply tracks pushInst plus 30f read-back watchdog healing enhanced and saving desyncs and adopting in-engine MAP toggles; shellStart and shellReset spawn wrapped with loud log, toast and trap-banner. (2) Map restarts on room transitions: door transit is 2-phase with area flipping about 90f before the position teleport; phase-1 stamped the stale cell into the new level. Fix: engine transit-hold starting on area-change until large jump or 300f timeout; visit_mark skipped, visit_cur -1, both map dots hidden. X and Y proven area-absolute continuous; warp zero window already guarded. (3) Map persisted globally: shell OR-union restored IDB bits on every pregame edge. Fix: engine truth with visit_bits inside freeze and SRAM blob, SAVE_VERSION 1 to 2 with v1 back-compat zero-fill, SRAM inherits via blob copy, save-state replays re-mark; shell adopt-only with IDB mirror only and never restore, bm_visit_reset on pack switch, fresh runs start clean. Suites: len pins 7836 to 7964 in p4, sram and text-font; e8m2 extended 10 to 15 with hold, blob-carry, SRAM preserve and fresh-clean; new verify-enhance-sync.mjs 11 of 11 with statics and DOM-stubbed fresh-push, respawn, watchdog, adopt-no-restore and pack-reset. Ship -O0 plus wasm-opt -O3, 1338474B. Full battery green on ship bytes, 41 suites. NEXT: user order with multi-game on hold.
- 2026-11-28 APP VERSIONING (device versioning-only commit, no engine/shell change): single source frontend/VERSION = 0.3.0 (last in-app was 0.2.58 from Nov 24; three ad-hoc schemes replaced). make-www.py defaults --version to the VERSION file; pages.yml CI uses it (git sha provenance stays in the PACKAGING.json git field); apk_build.sh reads it for the sw cache stamp plus new --version-name/--version-code on the aapt2 link (code = git rev-list --count HEAD, now 225) and now writes PACKAGING.json into the APK www bundle so the installed app shows www vX.Y.Z and bug reports carry it (previously absent in-app). README gains a Versioning section. Tags go semver from here (v0.3.0); date tags kept as history. NEXT: user order.
- 2026-11-28 MAP VIEWPORT (user: HUD minimap + pause full-map too narrow, appear to wrap): engine viewports follow player on current level else visited-centroid, clamped, no wrap (HUD 64x40 into 96x64 at 188,4; pause 144x96 into 192x160 at 56,22); level stepping clamps 1-16 skipping unentered. Suites: e8m3 22/22; e8m4 L1 brks below viewport so L6 (5,0) viewport test added (Right 1-2-3-6, ox48 oy0, cyan 140,22 + 140,41), 28/28. Ship -O0+wasm-opt -O3 1340737B sha 36367638. Full battery green (40 suites; E3 49/49 rerun after load-timeout). Release v0.3.1.
- MAP-VIEWPORT-032 CLOSED 2026-11-28 (user: 0.3.1 worse, map wraps at gates, big map not scrollable, minimap cut off): HUD minimap overscan-safe (64x40 at 182,10; borders 181..246/9..50); transit-hold hides fills/ticks/dot mid-transit (bg+border only); pause full-map SELECT-toggle manual scroll (dpad pans 8px/tick clamped, level locked; SELECT back resets; legend DPAD SCROLL). Suites E8M3 24/24, E8M4 34/34. Ship -O0+wasm-opt -O3. Battery 40 suites zero FAIL. NEXT user order.

- MAP-TRUTHFULNESS-033 CLOSED 2026-11-28 (user replay bmmovie-mapproblem + screenshots + trap bmbug-f6774): (1) vec007A-unmapped val=A1F1 crash fixed, same coverage-gap family as B2EC: bank6 behavior word[70]=A1F1 direct-path, only +3 twin A1F4 observed before; manual_A1F1 thunk JMP-A201 plus vec case via wp_a1f1.py, ADDRMAP-PROV-vec007A-PORT5 updated, suite verify-vec-a1f1.mjs 7-7 green on user movie to f6850 with determinism x2, recomp 0dac5ab. (2) abs_cell out-of-frame reject replaces clamp: gatehouse X beyond the 32x32-block level (x=34496, worldpx 2156 over 2048) no longer stamps the edge cell and the dot hides until the true landing cell; same-area teleports proven 1-frame with no stale window; east-gate U-turn 7,3 to 0,3 and shaft gate 0,4 to 1,4 verified against world.js screens and door sides as the authentic layout. Suites E8M2 15-15 E8M3 24-24 E8M4 34-34. Ship minus-O0 plus wasm-opt minus-O3 1341767B sha a05c93b9. Full battery green 41 suites. Frontend 4649d05 VERSION 0.3.3 APK c6a3a08 tag v0.3.3 release live.
- E8-M5 CLOSED 2026-11-29 (perceived-placement trail, user Area-1 maps): in-game maps now draw rooms in walked order, not raw tilemap order. Engine bm_api.c: 16x16 perceived backing map_pslot[16][256] + pcur + pvalid; trail_note on every visit_mark (adjacent step, wrap/teleport +-1 resolution, entry revisit-or-claim); SAVE_VERSION 3, SAVE_MAX 16384, blob 12108B; ver gates 1/2/3, ver<3 seeds from visits at tilemap+(4,4); new exports bm_map_pcur/pslot/pslot_count/slot; bm_visit_set claims offset slot for staged tests; HUD + pause blits rewritten to slot coords (fills/door ticks/breakables/dot/viewport). world.js comboAt fixed (block->struct->combo chain; old pattern-index artifacts). Suites: E8M1 repinned (28 comps, main 135, sides 2,3,10,11,42-49, 12/12), E8M2 17/17 (V 12108/ver3 + T1 offset 118 + T2 wrap cur24 pcur136 s24=136 s31=135 x2), E8M3 24/24, E8M4 34/34 (slot viewport/notch/breakable/fog/fill/dot + pan clamp 240,224), len pins p4/sram/text-font 12108. Ship -O0+wasm-opt -O3 1347303B. Full battery green 43 suites, 1168 PASS, zero FAIL/RC!=0.

- PHASE B CLOSED 2026-11-29 (multi-game shell: BM + Fester's Quest + Journey to Silius; maintainer note: separation lifted 2026-11-29, this commit is mine, other session stopped): game picker (gameSel + per-game ROM status), per-game ROM packs in IDB (BM keeps legacy v1/id keys; fq/jts v1-fq/v1-jts), per-game save slots (slot-N::game::pack with new->legacy->bare fallback), GameHost prefix dispatch (bm_/fq_/jts_; audio_read/pad_wall/trap_code/siteovr optional with silent fallbacks — FQ/JTS play silent, no APU in Phase-A TUs), movies carry game + gate, editor/enhance/tweaks/Mesen gated BM-only, packaging ships 3 wasms. Ship wasms rebuilt -O0 + wasm-opt -O3 (fq 433287B b6945ab9, jts 581825B a591155a; game.wasm untouched). Suites on final bytes: fq-a 9/9, jts-a 9/9, shell-b 45/45 (new), debt 45/45, p0 32/32, s6 33/33, e4 18/18, e3 49/49. ROMs never ship (picker + IDB only; dev ROMs git-ignored). NEXT: Phase C (per-game editor packs; needs game-specific RE) or user order.
- PAGES-FIX CLOSED 2026-11-29 (Phase B broke Pages deploy: make-www.py requires build/fq.wasm + build/jts.wasm but pages.yml built only game.wasm; run 46252318546 failed at Assemble with missing frontend input: build/fq.wasm): vendored frozen FQ/JTS combined TUs as tracked tools/vendor_tu/combined_fq.c + combined_jts.c (sha-identical to FROZEN_SHAs) + new FQ_PIN/JTS_PIN (0c4efee/c6a3f33, like ENGINE_PIN); build_fq.sh/build_jts.sh prefer the sibling checkout TU and fall back to the vendor copy under the same sha gate (runtime.h still from the pinned checkout); pages.yml checks out + pins all three engine repos, builds all three wasms, smoke-tests each (magic + boot/stage_ptr/video_ptr/hash/load_prg/load_chr + single env.host_frame import; audio_read required for bm only, APU pending for fq/jts). Device proof: new scripts build clean, wasm-opt restores ship-identical bytes (fq b6945ab9, jts a591155a), smoke logic green on all three ship wasms (game 159 exports, fq 84, jts 85). No engine/shell/pack change, no battery re-run (tooling + CI only, ship bytes untouched).
- C1 CLOSED 2026-11-29 (Phase C pack management for FQ/JTS; import-only, no editors yet):
  pack row (select/import/export/delete) unhidden for all games (editor/enhance/tweaks/Mesen stay BM-gated);
  l2ensurePack resolves custom packs for any game (S6 sites still BM-only at spawn via the host game guard);
  refreshPackSel lists only packs whose baseCrc matches the ACTIVE game stock ROM + auto-resets to stock on mismatch;
  import compares baseCrc against loadPack(activeGame()) (was loadPack() = BM always);
  switchGame refreshes the picker. Suite tools/verify-pack-c1.mjs 20/20 (synthetic 8x16 ROM, overlay land/refuse,
  IPS offsets/sort/trailer + zero-image round-trip, sites portability, 7 wiring statics).
  shell-b 45/45 re-greened (pinned editor-gate strings preserved). No engine/pack-lib change, ship bytes untouched.
  NEXT: C2 first editable content per game (needs game-specific RE: spawn/stat/map formats).
- VEC-JTS-808B CLOSED 2026-11-29 (C2 survey unblocked JTS gameplay: post-title Start + Right trapped at f1175 site b7_L808B, same unmapped-vector family as BM B2EC):
 ROM bank7+0x8B 14B STA/JSR-chain (callees pre-lifted; body mirrors C089 idiom); jts-recomp 18eb2ce (wp_808b.py re-runnable splice + decl/body/case, unreferenced trap stub dropped, TU 0 diagnostics, 291->290 traps, combined refrozen c0361a85 + TRACER entry).
 Frontend: build_jts.sh FROZEN_SHA + vendor TU + JTS_PIN 18eb2ce; new jts.wasm ship 465c5e2e (582793B, +472B).
 Proof: confirm-tape trap-free to 1800, suite tools/verify-vec-jts-808b.mjs 6/6 (vec repoint + body statics, trap-free, determinism x2, gameplay-exercised pin); battery on new bytes: jts-a 9/9 (native parity exact), apu-jts 8/8, shell-b 45/45.
 Survey payoff: late Start@900 unlocks gameplay (dpad ignored pre-title = attract/demo); Right moves player — 23 input-dependent RAM bytes incl. 1281/1284 + 489-493 + 1455-1458 candidate records. NEXT: pin JTS player X/Y + slot arch (C2 continues).
- FQ-C2 CLOSED 2026-11-29 (wave spawn bytecode editor model + bank6 save path + proof suite):
  Spawner = $CA0F subroutine (bank7, hand-decoded): bytecode interpreter, per slot stores
  [b0,b1,b2,b3] = [type, 0x02, age-derived, tag]; ($18) points at the wave bytecode, selected
  via pointer table. Pointer table @ bank6 file 0x1DB3 (CPU $9DB3): 4 LE entries
  [$9DBB, $9DC4, $9DD5, $9DE6] = 4 wave-group entry points into ONE bytecode program.
  Groups: records 4B [prefix, type, 0x02, age], group ends $FF. g0 (entry $9DBB, 2 recs):
  types 79/89 = wave-0 odd/even lanes. g1-3 (entries $9DC4/$9DD5/$9DE6, 4 recs each):
  types 7a,7b,8a,8b / 7c,7d,8c,8d / 7e,7f,8e,8f. Odd-lane age FF, even-lane age 07 stock.
  Proven dynamics (stock tape, trap-free + determinism x2): odd type byte -> ALL odd-lane
  T1 b0 (79->7D, evens kept); even type byte -> ALL even-lane b0 (89->8D, odds kept);
  even age 07->FF shifts every even-lane b2 by EXACTLY -8 at f700 (signed age+8 init);
  prefix 00->F8 on g0 rec0: T1 unchanged, T2 b3 78->70 (mechanism open).
  Negative proofs along the way (all trap-free no-effect): R1 row swap, LDA/LDY #$89/#$79
  immediates, chunk5 B-sextets, LDX #$0F, all-12 wave-list index zeroing, b7 LDA #$F4 x2,
  $04F3 RAM-force (spawner does NOT read $04F3 live; LCD38 $04F3=$04FB-$DA recompute).
  Staging: F1-F4 latched once at f434 [70,00,79,00]; $DA free-runs +1/f from f433.
  New pure lib src/pack/fqwaves.js (parse/serialize/validate/setType/setAge, round-trip
  byte-identical) + tools/verify-pack-fqc2.mjs 26/26 green (14 statics + 10 dynamics incl
  pack e2e via buildPack->applyOverlay bank6 patch->boot->T1 follows). Save path = stock
  overlay prg-bank patches (game-agnostic, no shell change). Regression: fq-a 9/9 (with
  FQ_SCRATCH; bare run SKIPs native-parity = environmental), pack-c1 20/20, shell-b green.
  OPEN (not v1): bank7 wave lists not read this segment (all eliminations negatory);
  entries 1-3 dynamics (later waves unobserved to f2200); T1/T2 split + tag semantics;
  FQ editor UI (no FQ editor exists; C2 = data layer per slice). NEXT: user order
  (JTS slice: Y + dynamic slots + layout-table ROM source, or FQ editor UI).
- VEC-JTS-8865 CLOSED 2026-11-29 (second manual vector fix, 808B family): left-room B-fire dispatches $0000-vector $8865 via bank7 C4F5, bare trap stub pre-fix. ROM bank7+0x865 (31B) hand-lifted (LDX/JSR/ORA/BNE chain, all callees pre-lifted). jts-recomp 15f3b3c (wp_8865.py splice + decls/bodies/case + stub dropped, regen 0 diagnostics, 290->289 traps, TU refrozen 21a7fce0 + TRACER entry).
- Frontend: build_jts.sh FROZEN_SHA + vendor TU + JTS_PIN 15f3b3c; new jts.wasm ship 801ec866 (584978B, +2185B); suite tools/verify-vec-jts-8865.mjs 7/7 (vec repoint, body, trap-free x2 determinism, input-shaped RAM, projectile slot 1008-1014, control sane). Battery on ship bytes: jts-a ALL-GREEN (native parity exact), apu-jts ALL-GREEN, shell-b ALL-GREEN. Y-model side finding (no code): player screen-Y = even-frame ram[3] (160 stand, 176 crouch, jump arc via tiles 76/92); Down = crouch pose, A = jump, Up dead this segment; ZP struct alternates player/other contexts each frame; A-only crash report closed as missing-stack-size artifact (clean with 65536).
- JTS-C2 CLOSED 2026-11-29 (stage screen setup records + bank7/2/3 save path + proof suite):
  Screen setup = b7 LD20E (CPU D20E), X-indexed (X = 2 * ZP 0x170, +10 when ZP 0x153
  nonzero). Five bank7 tables feed ZP: D2BD+X -> 0x40/0x41 (level-stream base),
  D291+X -> 0x3A/0x3B, D2A7+X -> 0x3E/0x3F, D27B+X -> 0xD9/0xDA, D2D3+X -> 0x42/0x43
  (11 entries each, X stride 2). Entry 0 observed live at f393 (base 0x8570, d9da
  0x8010, a3a3b 0x8000, a3e3f 0x8390, c42 0x87C8) matching ROM bytes exactly.
  Stream path: D38F builds ZP 0x02/0x03 from decoded bits + 0x40/0x41; D3AD bulk
  loop copies to the 0x0101 staging window (bank0 stream, swbank 0 measured by
  per-frame bank census; descending cursor 0x866x->0x85CC). Transitions f1545/f1951
  structurally identical (same 0x02 sequences = same room data or repeated rooms).
  Switched-window tables: bank2 [0x8000+X] -> 0x54/0x55 (5 entries), bank3
  [0x8000+X] -> 0x44/0x45 (11 entries), bank2 [0x90FE+X] -> 0x46/0x47 (5 entries);
  entry 0 = 0x800A/0x8016/0x9108 (LC6ED bank switches around the reads).
  Proven dynamics (Start 240/900, Right 940+, f1561 post-STOP, trap-free + x2):
  base lo 0x70->0x78: staging 21/52B, full-snap 864B from off 64; p4647 lo
  0x08->0x0C: snap 1513B + staging 45B; c42 lo 0xC8->0xD0: snap 128B + staging
  8B; b2[0]/b3[0] lo +2: 1B self-byte only (loaded live, inert this segment).
  Watch-build method (gitignored build/watch): vendor TU + apu + jts_vendor
  rewrite, then hook patch (ROM RD 0x8000-0xBFFF + staging/ZP WR, frame gates).
  New pure lib src/pack/jtsscreens.js (parse/serialize/validate/setField,
  round-trip identical) + tools/verify-pack-jtsc2.mjs 27/27 green (13 statics +
  10 dynamics incl pack e2e via buildPack->applyOverlay bank7 patch->same diffs).
  Save path = stock overlay prg-bank patches (no shell change). Battery: jts-a
  ALL-GREEN (native parity 50/50 exact), apu-jts ALL-GREEN, shell-b ALL-GREEN,
  jtsc2 27/27. No engine change (ship jts.wasm untouched).
  OPEN (not v1): entries 1-10 dynamics (stage 1 runs entry 0); 0x54/0x55 +
  0x44/0x45 semantics; X/+10/0x170 advance; bank2 offset 10+ region; JTS + FQ
  editor UIs together as one batch (user order).
- FQ+JTS EDITOR UI BATCH CLOSED 2026-11-29 (user order: both UIs together as one batch, after JTS C2). New src/ui/fqeditor.js (14-row wave table over fqwaves.js: prefix select 00/F8 + type/age hex inputs, save writes bank-6 prg patches, editorVersion fqc2) + src/ui/jtseditor.js (11-entry screen table over jtsscreens.js: 8 word fields hex, save writes bank-7/2/3 prg patches, editorVersion jtsc2); DOM owned by modules like the BM editor (open/close + Reset). index.html fqEditorCtn/jtsEditorCtn containers. app.js per-game wiring: getFQMod/getJTSMod lazy imports, loadStock(game) game-aware, openEditorView fq/jts branch with no-ROM notice, setEditorView(false) closes all three modules + hides all three containers, syncGameUI editorBtn always visible + non-BM hides all three editor containers. games.js editor true for fq/jts. FIX (bug in this batch, found before commit): eachPlayEl .shellRow sweep excluded only #editorCtn, so opening an FQ/JTS editor hid its own rows; now excludes all three editor containers. Suite pins updated to the new intent: shell-b per-game editors (fq/jts editor true), c1 per-game editors + editor button ungated. Proof: tools/verify-editors-fqjts.mjs 11/11 (14 fq rows incl g0r0 type 79, 11 jts rows incl row0 base 8570, minimal one-run edits). Battery on final tree: editors 11/11, fqc2 ALL-GREEN, jtsc2 ALL-GREEN, shell-b ALL-GREEN, c1 ALL-GREEN, apu-jts ALL-GREEN, apu-fq ALL-GREEN; jts-a wasm-side PASS, native-parity SKIP (no JTS_SCRATCH on this session; engines byte-identical to green ship bytes 801ec866/cff9ebad/53c5ebfc). No engine change.
- SRAM-CART S1 CLOSED 2026-11-29 (engine WRAM layer; user pivot: enhanced saves must work like a real NES SRAM cart, Zelda II MMC1+battery model, reusable by any engine game). WRAM $6000-$7FFF in the shared runtime model: bm/fq/jts runtime.h same 3-line shape (wram[0x2000], MMC1 CHR0-bit4 disable, disabled reads return 0 matching prior open-bus behavior, disabled writes dropped). Static census: BM/FQ/JTS never touch $6000-$7FFF (only zero-page $60 hits), so behavior-neutral by construction. Amalgamated BM TUs mirrored (gen/combined_off.c + combined_enf.c inline the runtime; trace.c left alone, same never-touches reason). BM snapshot SAVE_VERSION 4 (wram after oam, ver<4 zero-fill; SRAM slots auto-scale via SAVE_MAX 16384->24576; thaw gate accepts 4, keeps 1-3). Reset does NOT clear wram (cart-accurate: battery survives reset; fresh process is zero-init deterministic). New exports bm/fq/jts_wram_ptr + wram_size. New suite tools/verify-sram-cart.mjs 15/15 (roundtrip + product-path disable/enable + guards + determinism x2 + 8192B battery image + fresh-process restore, all 3 runtimes via standalone C harness with cycles pinned). HARNESS HYGIENE LESSON: first harness hung in sync_dots (uninit cycles skew) and 3 orphaned copies spun at 75 percent CPU for 2h causing load 16+ and suite timeouts; always pin cycles, always timeout+harness-death-check, pkill -x on sight. New ship bytes game c9f7fb76 fq 4655266e jts 92d1f824. Full battery 57 suites green on ship bytes (fq-a/jts-a wasm PASS, native-parity SKIP environmental, no scratch dirs on this session). Commits: bm-recomp d3cda78 (runtime) + 3b8ae84 (gen mirror), fq-recomp 1fb7859, jts-recomp 3f1cf40 (all pushed); frontend PINs follow. - SRAM-CART S2 CLOSED 2026-11-29 (shell battery files; no engine change, ship bytes untouched). store.js wramKey(game,crc) to wram::game::crc keys + saveWram/loadWram (v1 kind wram, 8192-validated, STORES.saves, no schema change) + pure wramDirty comparator. host.js batteryRestore at spawn after load_chr before boot (ROM-crc key with packCrc fallback, guarded wram_ptr for older engines, total never-throws) + batteryFlush(force) with cache compare + periodic dirty-flush every 600 consumed frames + _wramCache init. app.js shellStop awaits batteryFlush(true) on all three hosts before terminate (covers game switch) + pagehide best-effort flush. enhance.js BM-panel battery section: Export .sav (raw 8KB download bm-crc.sav, Mesen .sav compatible) + Import .sav (exact-8192 enforced, flushes after set). FQ/JTS restore/flush live in host (universal) with no panel UI yet (panel is BM-only by syncGameUI). New suite tools/verify-battery-s2.mjs 40/40 (live key/dirty proofs via node import + wiring statics). Battery subset green: shell-b + sram 16/16 + visits-e8m2 + enhance-sync 11/11 + sram-cart 15/15 + p4 + e5 + e4 18/18. NEXT: S3 docs + Zelda 2 acceptance (blocked on Z2 engine lift/dispatch; do not touch zelda2 trees).
- MESEN MULTI-GAME CLOSED 2026-11-29 (user: Mesen being BM-only makes no sense; ungate it). MesenHost is game-agnostic (ROM rebuilt from pack.meta + 8x16K PRG + 16x8K CHR, the shared 3-game layout); the gate was shell-only. Fix: games.js fq/jts engines +mesen, resolveHost grants mesen to the active game (sets mesenHost.game), engineSel no longer disables mesen, MesenHost.save tags game + load passes game with game-mismatch/legacy guards (same shape as GameHost.packGate). Proof tools/verify-mesen-fqjts.mjs 23/23: real core boots of both device ROMs (mapper1 8+16 confirmed, determinism x2, video, audio, snapshot roundtrip), saves land on slot-N::game::stock keys, cross-game loads find nothing, wrong-game/legacy tags rejected, legacy BM saves still load under bm. Pins: shell-b fq/jts defs to engines 2, debt fakeMes gains game+gameOf. No engine change.

- FQ CHR CLOSED 2026-11-29 (FQ CHR/PRG bank tables for CHR-tab role labels). Y=RAM $D8; Y=0 keeps boot banks (chr0,chr1)=(0,0); Y!=0 via bank7 C968: CHR1=ROM $C99A[Y] 18 entries {00,10,10,05,05,07,09,14,00,11,12,18,15,16,00,0d,00,00}, PRG=$C9AC[Y] 18 entries {00,00,01,05,02,06,08,13,1a,03,04,19,17,17,0a,0e,0b,0c} (&7). CHR0 immediates via C9BE 5-write block: LC1AC=$1E, C26E=$1D, LCAB6=$1C, E17B=$1D (all bit4 set = WRAM disabled, FQ has no battery). $D8 sources: E17B boot (d8=3,ec=2), LCAFD ($D2D5[X] 6 entries then {0,1,2} when X!=0), LCAB6 ($CF21[X] 6 entries), LC29D ($C360 head). Observed live $D8={5,3,1}, banks pinned (0,0) to f600. New pure lib src/pack/fqchr.js + tools/verify-pack-fqchr.mjs 29/29 green (ROM pins + TU 5-write/y-source pins + boot dynamics x2). No engine change. OPEN: table extents past gameplay reach (engine stops yielding NMI edges ~f1000-2000 on every tape tried, input or not; same wall as FQ-C2 later waves unobserved); X bounds for $CF21/$C360; which CHR0 site serves which mode.
- VEC-JTS-84A7 + STREAM BATCH CLOSED 2026-11-29 (jts_start tape walked five unlifted $00E3 stream-loader vectors in sequence: 84A7 JMP $8243 at wall=3429, 85A1/85AA LDA/STA/INY/JMP $8266 stanzas right after the f4580 CHR change, 85E7 countdown stanza at wall=7115, 84FE tail-only + 8513 countdown+tail at wall=7143, 8813 E3/E2/E1 tail at wall=7943 via the bank7 87xx path). tools/lift/wp_84a7.py + wp_85ax.py + wp_85e7.py (new internal labels L85F7/L85FC) + wp_8513.py (84FE + 8513 + L8523/L8528) + wp_8813.py splice hand-lifted bodies in place (all lifter idioms mirrored; one hand-caught missing nmi_pc 0x852B patched). Proof: native run trap-free to 24000 post-fix. Recombined TU wired (vendor copy + FROZEN_SHA + JTS_PIN 4155456, ship jts.wasm 7e600e31). Suites: verify-vec-jts-84a7.mjs 6/6 + verify-vec-jts-stream.mjs (10 lifted-body pins + trap-gone + stream run 12000 trap-free x2 + determinism). jts-recomp 4155456.
- JTS CHR CLOSED 2026-11-29 (JTS CHR/PRG bank tables for CHR-tab role labels). Staging pair ($D2,$D3) = (PRG,CHR1) from $170-indexed bank7 tables: CHR1 = ROM $DCD0[Y] 6 entries {08,09,0a,0b,08,08} via LDCAC; PRG = ROM $DA2A[Y] 10 entries {10..19} via LD7A3; consumed at area init by C18E/C190 + C193/C195. CHR0 immediates via $9FFF 5-write blocks: bank1 B6D1 = $1E, bank1 B6E7 = $1F, bank7 C6D7 = $1E (others unattributed: bank1 9E40, bank7 LC013/C8E2/D41E/D4F2). All bit4 set = WRAM disabled (no battery). CORRECTION: B1A7 sets $DB = $FF ONLY when $170 == 4 (BEQ LB1C1; else JSR EA67, no write) -- the advance gate is stage-4-specific, and B1A7 has no direct-JSR callers in ROM (raw hits are data bytes; bank6 has no vector dispatcher). So entries 1-10 + $170 advance + B1A7 trigger stay OPEN (same class as FQ later waves). New pure lib src/pack/jtschr.js + tools/verify-pack-jtschr.mjs 34/34 green (ROM pins + TU pins + boot/entry-0/Right dynamics x2). Observed live: boot (0,0); entry 0 staged f4580-81 (D3 = 8, D2 = 16); Right oscillates D2 0/16; $170 = $153 = 0, MMC1 (0,0) to 24000f. No engine change (ship bytes above).
- NEXT-BLOCK ITEM 3 CLOSED 2026-11-30 (FQ/JTS CHR tabs + BM cross-game import; user order, RE+UI in that order). FQ/JTS CHR: fqeditor.js/jtseditor.js gain CHR sections reusing chr.js codec (decodeTile/encodeTile/chrPatchDescs) + tiles.chrBankBytes; role labels from fqchr.js/jtschr.js (fqChrRole/jtsChrRole pure: FQ 16=Y2,3/30=LC1AC/31=unused, JTS 8=Y0,4,5/30=B6D1,C6D7/31=B6E7/0=unused; bank labels fqChrBankLabel/jtsChrBankLabel); session edits S.chr with base from api.ensurePack().chr (fallback stock); grayscale canvas grid+tile paint; save merges chrPatchDescs->makePatch("chr") with existing prg patches (editorVersion stays fqc2/jtsc2, format unchanged). BM CHR-tab import: game picker (bm/fq/jts via loadStock, bm via resolved) + bank picker + grayscale preview + write into S.chr[dest] as decoded tiles (chrImportEdits/chrImportBankLabel pure in editor.js); tab anchors extended; undoable via pushHistory. Suite tools/verify-editors-fqjts.mjs 26/26 (10 old + 16 new: 7 role/label + 4 chr save-path + 3 import + 2 bank-label). Battery on final tree: fqchr 29, jtschr 34, editors 26, shell-b, c1, p2 26, gaps 80, s4 13, s5 25, s6 33, e3 49, e8m4 34 green (e3/e8m4 formalities on unchanged game.wasm c9f7fb76, now closed; full 63/63). No engine change.
- OPEN-RE BATCH CLOSED 2026-11-30 (user order: continue in the order that makes sense; FQ T2/tag/wave-list/entries 1-3 + JTS entries 1-10/X/advance semantics). All dynamics trap-free + determinism x2, stock tape (FQ: title 60/200/400, Right 420+; JTS: Start 240/900, Right 940+).
  FQ: $04F5=ROM[$D41B+$04F7]+$1B ($04F7 cycles 0-7 reads in f690-900, entry 8 never read live; $1B=0); D41B[1..3]->0x57 patch makes $04F5=0x57 exactly when $04F7 in 1..3, else stock-identical. T1/T2 = PARITY-PHASE PING-PONG (even frames render T2 slots, odd frames T1; x=slot b2 exact, ~-1/f flight, y=0x78 row, tile=slot type, attr const). b3 TAG: occupied slots blink 0xF4 iff (frame+b2) odd else 0x78 (212/212 covered + sole miss T1 rec8 f701 stale-F4). 12th slot at 713-716 [121,2,b2,b3] renders BOTH parities (even OAM x=b2, odd x=b2-1) with own parity tag (0x18 even/0xF4 odd). Even OAM = 9 occupied T2 + slot11; odd OAM = 9 occupied T1 + slot11-1. Prefix F8 on odd-lane driver kills odd-lane emission both parities (10->5 even-lane sprites, slot11 suppressed) and stamps 0x70 on the rendering table even lanes (T2 even-f, T1 odd-f); 0x70 is a squelch mark not never-emit; rec8 stale-F4 exempt. Group-select chain: LCCCA/CC83/CE34/CA0F/LCEAF static decode ($04F0=0 here). Formation fwd/reverse fill, stable to f1560, NMI wall ~f1600+. OPEN: claim-writer location, $CEEB/D423 roles, 12-list $D300 reader, later waves past wall. Lib fqwaves.js gains FQW_LIST_* + parse/serialize/setListEntry. Suite fqc2 26->51 (counter rule, D41B rule, blink, slot11, OAM correlation, F8, all x2).
  JTS: forced entry via code patch IMPOSSIBLE (recomp bakes immediates; N=1 LDY/LDA#imm silent no-ops). Transplants entry-1->entry-0: b7/p54/p44-only trap-free; p46-only ($921C) deterministic TRAP b7_L80D1 via C4D5/LC4A2/C4DE/LC4F8/vec_0000 (VEC-family followup, not in batch). N=1 combo (b7+p54+p44, p46 stock): ZP exactly entry-1 words (base 8FDB c42 914F p44 85F6 p54 8012 d9da 8897 a3a3b 885E a3e3f 8D17), snap 1109/staging 17. N=2/N=3 b7-only trap-free (1100/32, 1138/41). Target-data (p44t+p54t sentinels): snap 2259/staging 30 @f2600 x2. Watch f393-2500: $1C=$DB=$170=$153=0, $40=70 $54=0A $44=16 $46=08 const. Advance chain static: D1E8 Y=$170 (+5 if $153; bytes AC 70 01 / AD 53 01 pinned), LD1F5 region stages $D8=ROM[$D2E9+Y] (B9 E9 D2 / 85 D8 pinned), C21F/LC224/LC258/LC141, reachable X {0,2,4,6,8}+20, D2E9 bank table; B1A7 has 5 REAL JSR callers (DEC $1C/BNE/JSR in unlifted bank6 A8DB/B11E/B435/B5BA/BA78, never executed; corrects 11-29 data-bytes note). Consumers: ($44)=D002 stream ptr, ($54)=DFB5 bitstream ptr, ($46)=bank2 INC/DEC+indirect, $D8=C11D switch arg. Entries 5+ p54 filler 1111/1011/4011 + null by design in lib, p46 past-table 9128-9171 raw. OPEN: p46 $921C lift, $153=$10 mode dynamics, B1A7 trigger, entries 5-10 selection, bank2 off-10+ content. Lib jtsscreens.js header docs only. Suite jtsc2 27->44 (D1E8/LD1F5/filler/entry1 pins, combo, b7-only N2/N3, p46 trap, target @2600, watch, all x2).
  LESSONS: Node Buffer.slice is a VIEW (aliasing poisoned one debug run: stock-after-target compared equal; suites use new Uint8Array (copy) and are immune; always copy probe ROM buffers). jts_snap writes into the stage buffer (stage[0..4160] clobbered post-snap; post-snap reads fine, never re-stage). Battery 63/63 green on final tree (fqc2 55 PASS, jtsc2 44/44; rest unchanged). No engine change (ship bytes untouched). Mirror: fqwaves.js + jtsscreens.js + MANIFEST.
- EDITOR+RESEARCH BATCH CLOSED 2026-11-30 (user order: editor stuff + research, then release).
  FQ wave-list editor: fqeditor.js list table (9 entries, hex inputs, bank-7 save, editorVersion fqc2->fqc3) + index.html fqListTbl/fqListInfo; lib header documents 0/4-7 live proof + cycling + indirect claim-writer + D300 BE list.
  JTS p46 safety: jtseditor.js p46 read-only (lift note, traps L80D1) + info text; lib header notes bank2 off-10+ raw + p46 readonly.
  Research: FQ entries 0/4-7 proven (0x57 rule x2, trap-free); entry 8 never read; F0/F6 const 0; D423/CEEB/D300 decoded statically (paths pinned, overwrite mystery stands).
  Suites: fqc2 57/57 (added 0/4-7 multi), editors 32/32 (list + p46 pins), jtsc2 44/44, shell-b + c1 green. No engine change.
- VEC-80D1 CLOSED 2026-11-30 (JTS p46 path, first bank1 vector; user order p46-first). Entry-1 p46=921C dispatches 0000-vector 80D1 via C4D5/LC4A2/C4DE/LC4F8/LC6ED (bank1-mapped C50B window, Y=12 from ZP 18=9); pre-fix win_80D1 had no bank1 provider (deterministic b7_L80D1 trap). Lift in jts-recomp c98ed1f: bank1 80D1 (13B) plus 837D (55B) plus 84DA (13B+9B) via tools/lift/wp_80d1.py; link rewrites b7_L80D1 to win_80D1 to b1_entry_80D1. Frontend wires refrozen TU (JTS_PIN c98ed1f) and unlocks p46 editing (JTS_P46_READONLY=false). Proofs: native stock and p46 jts_start runs trap-free to 1500; p46 plus jtsc2-tape passes 80D1 to next unlifted vector 91CE at wall 1190 (later-stages followup). Suites on new bytes: 80d1 8/8, jtsc2 46/46, editors 32/32, jtschr 34/34, vec 808B/8865/84A7/stream regression green, jts-a native-parity exact (ram/vram 0 diffs), apu-jts plus shell-b green. No release cut (lift only; 0.4.1 needs a fresh order).
- FQ SAFE-VALUE RULES CLOSED 2026-11-30 (user order; research + enforcement, no engine change). Probes (all trap-free + determinism x2 unless noted): type ANY u8 safe (15 values; lane = record position, value copied to slot b0); age ANY u8 safe (7 values; age+8 claim spawn-X shift); prefix {00,F8} only (parse+editor unchanged; 01/08/80/F0/FF boot-tolerated with squelch semantics: nonzero sampled squelches odd-lane emission 5/5 even-lane, FF kills all 0/0, T2 even-lane stamp 0x70 F8 / 0x80 08 -- documented as OPEN non-editor values); wave-list value-driven hangs: {0C,0E,10,12,14,16} freeze hard (no NMI, no trap; index-independent, entry1+entry5 confirmed). Lib: FQW_ROUTINE_TABLE_OFF 0x1613 + COUNT 24 + UNSAFE_LIST + PROVEN_WILD {20,40,57,80,FF} + fqwRoutinePtr + isSafeListValue (fail-closed: proven only); setListEntry refuses unsafe. Editor: list rows show routine ptr + HANG tag, refusal with message; info texts document lane/claim/squelch/routine rules. Suites: fqc2 76/76 (57 + 19: type/age sweeps, prefix FF/08, list rule + routine pins + select dynamics), editors 34/34 (+2). Battery: fqchr 29, fq-a native-parity exact, apu-fq, shell-b, c1 green.
- FQ WAVE SELECTION CLOSED 2026-11-30 (user order; static decode + live proof, no engine change). Chain: LCCE7 divider ($04FE to 6 -> $04F7++ 1..7, wrap 8->0, $04F7==0 skips) -> LCD0B/LCEAF recompute $04F5 = list[$04F7] + 3*$04F6 ($1B) -> gate ROM[$CEEB+($04F0-$D0)] -> CA0F spawner (($10)=$04F0 table, Y=2*table[5], ($18)=[($16)+Y], per-record 4B bytecode, $FF ends) -> $0200+X slots. ($16) tables: $D613 live (24 routines stride 0x25, D643..D97A; even 12+ hang in current state, odd safe), $D43F (LCCCA, 12 entries, [$015B]==0), $D99F (CE34 path). Later waves: $04F0>=0x80 path re-derives $04F5=D423[($04F0-$80)]+$0C+$1B with $04F0 auto-increment; $04F6 inits {0,1,2,3} select the set. Live: $04F6=$04F0=0, gate index 0x30, ($18)=group0 $9DBB at f700. Proof: routine-select dynamics (entry1 0x00/0x0D trap-free, 0x0D T1 differs from stock, determinism x2) + table pins. OPEN: even-routine-12+ hang cause; ($16)=$9DB3/($10)=$0340 census scratch mystery; $D300 12-list reader; claim-writer; bank6-groups path caller.
- VEC-91CE + VEC-9600 CLOSED 2026-11-30 (JTS later stages, p46 path). Post-80D1 the p46-transplant + jtsc2-tape run trapped b7_L91CE (nmi_pc=C4F5 wall=1190, $0000-vector via C4DE table, bank6-mapped): head 91CE-91EB new via tools/lift/wp_91ce.py (tail pre-lifted), link rewrites stub to win_91CE (jts-recomp 8a6aa51). Then the wasm run trapped b7_L9600 at f1416 (fixed-bank NMI JSR from C1FC after LC6ED(1)): 9600-family + 986C + A179 new via tools/lift/wp_9600.py, stub to win_9600 (jts-recomp 05bb515). Frontend wires refrozen TU (JTS_PIN 05bb515, FROZEN_SHA 1b2e0230...), unlock note extended (transplant trap-free to 4000), OPEN now records no unlifted vector on probed inputs. Proofs: new suites 91ce 10/10 (p46 trap-free to 1500) and 9600 11/11 (p46 trap-free to 1600); wasm p46 probe trap-free to 4000; native stock 1500 + p46 2500/8000nmis trap-free, determinism x2; battery green (80d1, 808B/8865/84A7/stream, jtsc2, editors, jtschr 34, jts-a native parity exact incl ram-bit-exact, apu-jts, shell-b). No release cut (release needs a fresh order; 0.4.1 pending user go-ahead after remaining items).
- E1 PARITY BATCH CLOSED 2026-12-03 (FQ/JTS editor chrome + preview, no new RE; commit 068391e; editors 44/44, shell-b + c1 green; mirrored to generator bundle). Undo/redo (60-deep snapshots, per-stroke CHR coalescing via pointerup/tile-change, persisted CHR bank/tile/ink per game in localStorage) in fqeditor.js + jtseditor.js + Undo/Redo buttons in both save rows. FQ wave schematic canvas (fqWavePrev: per-record lane ODD/EVEN from record parity, parity table T1/T2, type/age hex, SQUELCH mark on nonzero prefix; pure wavePrevCells + snapFqState/restoreFqState tested headless). JTS header tooltips with per-field roles (pure jtsFieldRoles: base/d9da/a3a3b/a3e3f/c42 bank7 tables, p54/p44/p46 bank2/3 ptrs) + snapJtsState/restoreJtsState. Still NOT par (needs named RE): FQ/JTS map canvas (maze/stream-to-tile render path unknown), palettes (table locations unknown), stats/sound (tables/drivers unknown) = Phase D.
- FQ PALETTE BATCH CLOSED 2026-12-08 (device lib+UI, no engine change): src/pack/fqpal.js NEW (bank7 verbatim 4x32B: area1 @0x0488 + pre-game @0x04A8/0x0528/0x0848, every byte <0x40 vs stock ROM probe, fail-closed) + tools/verify-pack-fqc2.mjs +10 pins; fqeditor.js palette tab (fqPalRowDescs/palPatches/renderFqPal, snap/restore, fqc4 save path) + index.html fqSecPal + tools/verify-editors-fqjts.mjs +14 pins. Suites green on final tree (fqc2 + editors + ngeditor ALL-GREEN).
- NG CHR-ROLES BATCH CLOSED 2026-12-08 (device lib+UI, no engine change): src/pack/ngchr.js NEW (boot 0/0, title 0/16, game window 27/17, stage 1-1 chr1=16; commit sites F5BE split / F9BF vblank; beyond title/stage1-1 OPEN) + editor.js chrImportBankLabel NG branch + NG options on edChrImpGame/fqImpGame/jtsImpGame + ngeditor role wrapper; pins 8540311/8540317. Suites green.
- FQ ENTITY BATCH CLOSED 2026-12-08 (device lib+UI, no engine change): src/pack/fqentities.js NEW (bank5 per-area spawn tables @0x0974: 7 areas x 8 rows, x==8*(ri+1), dedup by target to 5 layouts, setEntityId u8 with shared-target sync, headers NOT editable) + fqeditor.js entities tab (entityRowDescs/entityPatches/renderFqEntities, fqc5 save path) + index.html fqSecEntities + pack pins + editor pins (area/slot/x/id/stock/share table). Suites green on final tree.
- NG PALETTE BATCH CLOSED 2026-12-08 (device lib+UI, no engine change): src/pack/ngpal.js NEW (bank0 boot/title tables: 12 bg rows @0x3000 + 5 sp rows @0x3100, 12B rows, implicit $0F separators, fail-closed <0x40) + ngeditor.js 7th pal tab + nge4 save path + index.html ngSecPal + 18 pins (title rows = exact live-PPU hex). Suites ALL-GREEN. One harness fix: fakeEl lacked firstChild (tables accumulated across re-renders; real browsers clear).
