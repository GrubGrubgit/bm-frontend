// JTS C2: stage screen setup records (PRG banks 7, 2, 3). Pure model.
//
// RE ground truth (device probes, all trap-free + determinism x2):
// - Screen setup = b7 LD20E (CPU D20E), X = 2 * ZP $170 (+10 if ZP $153).
//   Five bank7 tables -> ZP: D2BD+X -> $40/$41, D291+X -> $3A/$3B,
//   D2A7+X -> $3E/$3F, D27B+X -> $D9/$DA, D2D3+X -> $42/$43. Entry 0
//   live at f393 (base $8570) matches ROM exactly.
// - $40/$41 = level-stream base: D38F decoder builds ZP $02/$03 from
//   decoded bits + $40/$41; D3AD bulk loop copies stream bytes to the
//   $0101 staging window (bank0 stream, swbank 0 measured).
// - Switched-window tables (LC6ED bank switches around the reads):
//   bank2 [$8000+X] -> $54/$55, bank3 [$8000+X] -> $44/$45,
//   bank2 [$90FE+X] -> $46/$47. Entry 0: $800A / $8016 / $9108.
// - Proven dynamics (stock tape Start at 240/900, Right held from 940,
//   post-STOP read at f1561; JTS snaps live ram, no presnap2 subtlety):
//   base lo $70->$78: staging 21/52B diff, full-snap 864B from off 64;
//   p4647 lo $08->$0C: full-snap 1513B + staging 45B;
//   c42 lo $C8->$D0: full-snap 128B + staging 8B;
//   b2[0]/b3[0] lo +2: 1B self-only (inert this segment).
// - FORCED ENTRY VIA CODE PATCH IS IMPOSSIBLE on recomp builds
//   (immediates baked; N=1 LDY/LDA#imm entry patches were silent
//   no-ops, snapdiff=0). Entry data patches only.
// - Transplants, entry-1 words into entry-0 slots (trap-free + x2):
//   b7-only, p54-only ($8012), p44-only ($85F6), p46-only ($921C)
//   all trap-free (VEC-80D1 closed 2026-11-30: bank1 80D1 plus 837D/84DA
//   lifted; old p46-only trap was win_80D1 with no bank1 provider).
// - N=1 combo (b7+p54+p44, p46 stock): trap-free, determinism x2, ZP
//   exactly entry-1 ROM words (base $8FDB, c42 $914F, p44 $85F6,
//   p54 $8012, d9da $8897, a3a3b $885E, a3e3f $8D17; p46 stays stock
//   $9108); snapdiff=1109B, stagediff=17B.
// - N=2/N=3 b7-only: trap-free (snapdiff 1100/1138B, staging 32/41B).
// - Target-data liveness: p44-target b3[0x16..0x1D] + p54-target
//   b2[0x0A..0x0F] sentinels -> snap 2259B + staging 30B, det x2,
//   trap-free. Contrast: pointer-+2 inertness (1B self-only,
//   same-region shift decodes identically; mechanism open).
// - Watch f393-2500: $1C=$DB=$170=$153=0 const; $40=$70, $54=$0A,
//   $44=$16, $46=$08 const (no setup re-entry across room transitions).
// - Advance chain (static lift decode): D1E8 Y=$170 (+5 if $153!=0,
//   ROM bytes AC 70 01 / AD 53 01 pinned); LD1F5 region stages
//   $D8=ROM[$D2E9+Y] (ROM bytes B9 E9 D2 / 85 D8 pinned); C21F gated
//   on $DB!=0 (from C0DD area-init) -> LC224 ($153=0,$DB=0,$170++;
//   $170==6 -> LC258 wrap $170=0+reinit; $170==5 -> $153=$10);
//   LC141 decrements $153 with $10-special-cased. Reachable X =
//   {0,2,4,6,8} plus 20 ($153-mode); D2E9 = 11B entry bank table.
//   B1A7 ($DB=$FF iff $170==4, else EA67+$18=$4D): 5 REAL JSR callers,
//   all DEC $1C;BNE;JSR $B1A7 in UNLIFTED bank6 regions
//   (A8DB/B11E/B435/B5BA/BA78; coherent code, never executed in any
//   trace). CORRECTION: the 2026-11-29 data-bytes note was wrong
//   (case-sensitive grep + unlifted gaps).
//   LIFTED 2026-11-30: b6_entry_B1A7 body exact per model, ZERO TU callers
//   (entry name is b6_entry_B1A7); $DB writers in whole TU are ONLY LB1C1
//   ($FF) + LC224 (clear). $170 stuck 0 / $DB stuck 0 on probed path.
// - Consumers (static): ($44) = D002 stream-decode pointer (->$05/$06);
//   ($54) = DFB5 bitstream pointer; ($46) = bank2 INC/DEC + indirect
//   pointer; $D8 = C11D bank-switch arg via LC6ED switch. $153=$10
//   mode (X=2*$170+10) statically decoded, never observed live.
// - Entry table: 11 entries; 0-4 fully valid; 5+ p54 = filler
//   $1111/$1011/$4011, p46 past-table $9128-$9171.
// - UPDATE 2026-11-30: p46 EDITS ENABLED (VEC-80D1/91CE/9600 lifted; transplant trap-free to 4000);
//   bank2 off-10+ raw [11x7,10,11x3,40,00,11,11,10,00,00,00,40,10,01...] (untouched);
// - UPDATE 2026-11-30 (CENSUS-MVSHIFT-16K, 16000 walls, trap-free):
//   C0DD-family runs every wall 962-6150 then goes silent; vram flips once
//   near 6181 to a stable new nametable (area transition REACHED); CD36
//   vectors on full path: C5DD/84C0/844E(<=1373) only, 8480/85ED never;
//   $0000: 808B x8, 8865 x2339 (<=5616), DA5B/DAB1 x9 (<=5617); $DB/$170/
//   $153 ZERO in all 533 RAM snaps, B1A7 never fires, LC224 never fires:
//   areas advance WITHOUT the $DB/$170 gate on this path (gate is real
//   but unused here; static deadlock refined).
// - OPEN: post-6150 E3-fed per-frame driver identity; $B8=1/3 entries
//   (8480/85ED); B1A7 trigger ($DB always 0 here); entries 5-10 selection;
//   bank2 off-10+ region content; variant-tape census (stage-select inputs).
export const JTSS_B7 = 7;
export const JTSS_B2 = 2;
export const JTSS_B3 = 3;
export const JTSS_COUNT = 11;
export const JTSS_B7_TABLES = [
  { key: "d9da", off: 0x127B },
  { key: "a3a3b", off: 0x1291 },
  { key: "a3e3f", off: 0x12A7 },
  { key: "base", off: 0x12BD },
  { key: "c42", off: 0x12D3 },
];
export const JTSS_B7_END = 0x12E9;
export const JTSS_B2_OFF = 0;
export const JTSS_B2_COUNT = 5;
export const JTSS_B2F_OFF = 0x10FE;
export const JTSS_B2F_COUNT = 5;
export const JTSS_B3_OFF = 0;
export const JTSS_B3_COUNT = 11;
export const JTSS_KEYS = ["d9da", "a3a3b", "a3e3f", "base", "c42", "p54", "p44", "p46"];
function u16(n) { return Number.isInteger(n) && n >= 0 && n <= 65535; }
function rd16(bank, off) { return bank[off] | (bank[off + 1] << 8); }
export function parseScreens(b2, b3, b7) {
  const errors = [];
  for (const [name, bank] of [["b2", b2], ["b3", b3], ["b7", b7]]) {
    if (!(bank instanceof Uint8Array) || bank.length !== 16384) errors.push(name + ":bad-bank");
  }
  if (errors.length) return { ok: false, errors };
  const entries = [];
  for (let i = 0; i < JTSS_COUNT; i++) {
    const e = { index: i };
    for (const t of JTSS_B7_TABLES) e[t.key] = rd16(b7, t.off + i * 2);
    e.p54 = i < JTSS_B2_COUNT ? rd16(b2, JTSS_B2_OFF + i * 2) : null;
    e.p44 = rd16(b3, JTSS_B3_OFF + i * 2);
    e.p46 = i < JTSS_B2F_COUNT ? rd16(b2, JTSS_B2F_OFF + i * 2) : null;
    entries.push(e);
  }
  return { ok: true, errors: [], entries };
}
export function serializeScreens(model) {
  const b7 = new Uint8Array(JTSS_B7_END - JTSS_B7_TABLES[0].off);
  for (let i = 0; i < JTSS_COUNT; i++) {
    const e = model.entries[i];
    for (const t of JTSS_B7_TABLES) {
      b7[t.off - JTSS_B7_TABLES[0].off + i * 2] = e[t.key] & 255;
      b7[t.off - JTSS_B7_TABLES[0].off + i * 2 + 1] = (e[t.key] >> 8) & 255;
    }
  }
  const b2 = new Uint8Array(JTSS_B2_COUNT * 2);
  const b2f = new Uint8Array(JTSS_B2F_COUNT * 2);
  const b3 = new Uint8Array(JTSS_B3_COUNT * 2);
  for (let i = 0; i < JTSS_COUNT; i++) {
    const e = model.entries[i];
    if (i < JTSS_B2_COUNT && e.p54 !== null) { b2[i * 2] = e.p54 & 255; b2[i * 2 + 1] = (e.p54 >> 8) & 255; }
    if (i < JTSS_B2F_COUNT && e.p46 !== null) { b2f[i * 2] = e.p46 & 255; b2f[i * 2 + 1] = (e.p46 >> 8) & 255; }
    b3[i * 2] = e.p44 & 255; b3[i * 2 + 1] = (e.p44 >> 8) & 255;
  }
  return { b7, b2, b2f, b3 };
}
export function screensRegionBytes(b2, b3, b7) {
  return {
    b7: b7.slice(JTSS_B7_TABLES[0].off, JTSS_B7_END),
    b2: b2.slice(JTSS_B2_OFF, JTSS_B2_OFF + JTSS_B2_COUNT * 2),
    b2f: b2.slice(JTSS_B2F_OFF, JTSS_B2F_OFF + JTSS_B2F_COUNT * 2),
    b3: b3.slice(JTSS_B3_OFF, JTSS_B3_OFF + JTSS_B3_COUNT * 2),
  };
}
export function setScreenField(entries, i, key, val) {
  if (!u16(val)) return false;
  const e = entries[i];
  if (!e || JTSS_KEYS.indexOf(key) < 0) return false;
  if ((key === "p54" || key === "p46") && e[key] === null) return false;
  e[key] = val;
  return true;
}
