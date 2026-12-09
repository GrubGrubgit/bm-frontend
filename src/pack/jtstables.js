// JTS engine data tables: bank2 0x13D8+, bank0 9500-refs, bank5 0x15E0+ (ROM-ONLY census).
// Pure model; no DOM, no engine change.
//
// RE ground truth (jts-recomp/RE.md s8; stock ROM crc32 of jts-rom.nes):
// - Bank 2 file 0x13D8+ (CPU 0x93D8+): LE pointer tables, 0x9414 = default /
//   empty entry (long runs of it pad the gaps); sub-table heads 0x957E-0x95E7,
//   0x94E3-0x9523, 0x9553-0x9571 at ~0x13 stride. Level/enemy data tables
//   for the bank-4 engine.
// - Bank 5 file 0x15E0+ (CPU 0x95E0+): 16-byte struct array; record+13 holds
//   a bank-4 target (8x 0x95DF + 2x 0x95FF interleaved pattern). Sound/engine
//   interface table.
// - Bank 0 file 0x04D2/0x0508/0x06BB: LE 0x9500 refs (bank-4-engine data lives
//   in bank 0, not just text; see RE s8).
// - TU status (shipped build/vendor_jts/combined_jts.c, pinned by
//   verify-pack-jtstables): b0/b3 have ZERO lifted functions; all 20 b2 defs
//   sit at CPU 0x9000-0x90EC (below the 0x93D8 table zone); no b5 def in
//   [0x95E0,0x9800) (lifted b5 code resumes at 0x98A9: vector-switch targets,
//   not table data); no same-bank lifted RD/WR literal touches the table
//   zones. So these tables are consumed only by unlifted code paths in the
//   current builds: ROM bytes are real for Mesen/HW/IPS/future lifts, wasm
//   effect none. Read-only (no setters: engine-structural, unlike per-site
//   spawn HP or the bank-4 stream pointers in jtsmaps.js).
export const JTSB2TBL = { bank: 2, rel: 0x13D8, cpu: 0x93D8, note: "pointer tables, 0x9414 default pad" };
export const JTSB5TBL = { bank: 5, rel: 0x15E0, cpu: 0x95E0, note: "16B struct array, rec+13 = bank-4 target" };
export const JTSB5TBL_END = { bank: 5, rel: 0x1800, cpu: 0x9800, note: "table zone end (lifted code resumes 0x98A9)" };
export const JTSB0REFS = [0x04D2, 0x0508, 0x06BB].map(function (rel) {
  return { bank: 0, rel: rel, val: 0x9500, note: "LE 0x9500 bank-4-engine ref" };
});
// Golden head bytes (stock ROM): first 8 bytes of each table zone.
export const JTSB2TBL_HEAD = [0x7E, 0x95, 0x8B, 0x95, 0xA4, 0x95, 0xBD, 0x95];
export const JTSB5TBL_HEAD = [0x01, 0x00, 0x07, 0x79, 0x01, 0x00, 0x07, 0xFA];
function u16le(b, o) { return b[o] | (b[o + 1] << 8); }
function isBanks(banks) {
  return Array.isArray(banks) && banks.length === 8 && banks.every(function (b) { return b instanceof Uint8Array && b.length === 16384; });
}
// Verifies golden stock bytes + shapes (pointer sanity, default-pad run).
export function parseJtsTables(banks) {
  var errors = [];
  if (!isBanks(banks)) return { ok: false, errors: ["banks:need-8x16K"] };
  var b2 = banks[2], b5 = banks[5], b0 = banks[0];
  JTSB2TBL_HEAD.forEach(function (v, i) {
    if (b2[JTSB2TBL.rel + i] !== v) errors.push("b2-head:" + i);
  });
  JTSB5TBL_HEAD.forEach(function (v, i) {
    if (b5[JTSB5TBL.rel + i] !== v) errors.push("b5-head:" + i);
  });
  // b2 pad run: two consecutive 0x9414 slots inside the padded gap.
  if (u16le(b2, 0x13FC) !== 0x9414 || u16le(b2, 0x1400) !== 0x9414) errors.push("b2-pad-9414");
  // b5 struct records: rec+13 pointer field is 0x95DF in the first two records.
  if (u16le(b5, 0x15E0 + 13) !== 0x95DF || u16le(b5, 0x15F0 + 13) !== 0x95DF) errors.push("b5-rec13-95DF");
  // b0 refs: LE 0x9500 at all three file offsets.
  JTSB0REFS.forEach(function (s, i) {
    if (u16le(b0, s.rel) !== 0x9500) errors.push("b0-ref9500:" + i);
  });
  if (errors.length) return { ok: false, errors: errors };
  return { ok: true, errors: [] };
}
// Census rows (all rom-only: no lifted reader, no setters).
export function jtsTableRowDescs() {
  var rows = [];
  rows.push({ bank: 2, rel: JTSB2TBL.rel, cls: "ptr-table", val: null, note: JTSB2TBL.note, effect: "rom-only" });
  rows.push({ bank: 5, rel: JTSB5TBL.rel, cls: "struct-array", val: null, note: JTSB5TBL.note, effect: "rom-only" });
  JTSB0REFS.forEach(function (s) {
    rows.push({ bank: s.bank, rel: s.rel, cls: "b4-ref", val: s.val, note: s.note, effect: "rom-only" });
  });
  return rows;
}
