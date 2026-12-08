// src/pack/jtsstats.js -- JTS player/enemy HP/damage/lives RESEARCH model (CODE-LOCKED v1).
//
// RE ground truth (device, 2026-12-10; GDB watchpoints on native eng_run +
// headless wasm probes, frontend/build/jts.wasm):
// - Player max HP = 15 ($0F), lives = 3: written by lifted fixed-bank
//   b7_entry_DE14 (nmi_pc DE16: A=0x0F STA $B0; DE1A: A=0x03 STA $53),
//   called via C0A9 <- C089. GDB: single WRITE nmi=392 pc=0xDE16 B0=15 and
//   pc=0xDE1A lives=3 on the confirm-tape path (Start 240/900 + Right 940).
// - Same 15/3 immediates exist at sibling inits (808B vector C093-C095 /
//   8093-8095, E85A clamp, 06B6) and lives sites 1BCA/1BE4. ALL are lifted
//   `A = 0x0F` / `A = 0x03` baked constants in the TU: patching the ROM
//   (38x LDA #$0F -> $07 all banks, 70x LDA #$03 -> $05, all 14 STA $B0 NOPed,
//   all STA $53 NOPed, INC $B0 NOPed) leaves B0=15/$53=3 UNCHANGED, trap-free.
//   The wasm port is a static recompilation: lifted immediates never re-read
//   ROM bytes, so these values are NOT ROM-overlay-editable in current builds.
// - Stage-1 contact damage = 2/hit: lifted b6 9E68 (file rel 0x1E6D) DEC $B0
//   twice (C6 B0 C6 B0). Live-observed on the hold-Right path:
//   B0 15 -> 13 (f1260) -> 11 (f1380) -> 9 (f1500) -> 7 (f1680) -> 5 (f1740).
//   4 sibling DEC-pairs (1C8E/1EEF/2332/3676) are unlifted (dead bytes here).
// - Other-stage damage: 6x unlifted LDA $B0/SEC/SBC #$04/STA $B0 (E9 operands
//   b6 152E/1AB3/1B2C/1C46/200E/2F83, all $04) + variable SBC $03 (b6 2D3A)
//   + SBC $0000 (b7 2A3B, lifted LEA36). Unlifted sites are inert in the
//   current TU (no lifted reader; trap-free path never executes them).
// - 06AE INC $B0 + CMP #$0F/LDA #$0F cap (regen/cap routine, trigger open;
//   NOP-neutral on the confirm path). 06CE LDA #$10 sits after an RTS
//   (dead byte, never executes). 0FA9 LDA #$80 is the death flag, not HP.
// - Bank2 0x13D8+ / bank0 / bank5 tables are consumed only by unlifted code
//   (no lifted RD in current builds) => also not overlay-editable now.
// OPEN (needs relift/rebuild track, NOT overlay): making any of these table
// -driven. This module therefore parses + verifies stock bytes and exposes
// read-only row descs for the editor stats tab. NOTHING here is writable:
// there are intentionally no setters/serializers (any byte change is either
// a no-op in the TU or a code patch, both out of scope for packs).
export const JTSHP_INITS = [
  { bank: 7, rel: 0x0093, val: 0x0F, note: "808B/C089 gameplay init (lifted A=0x0F)" },
  { bank: 7, rel: 0x06B6, val: 0x0F, note: "C6B6 init (lifted)" },
  { bank: 7, rel: 0x1E14, val: 0x0F, note: "DE14 init, GDB-proven live writer (nmi 392)" },
  { bank: 7, rel: 0x2858, val: 0x0F, note: "E858 clamp (CMP 0F / LDA 0F, lifted LE85A)" },
];
export const JTSHP_DEAD = [
  { bank: 7, rel: 0x06CE, val: 0x10, note: "dead: sits after RTS, never executes" },
  { bank: 7, rel: 0x0FA9, val: 0x80, note: "death flag (BEQ-tested vs $80), not HP init" },
];
export const JTSLIVES_INITS = [
  { bank: 7, rel: 0x1BCA, val: 0x03, note: "lives init (lifted A=0x03)" },
  { bank: 7, rel: 0x1BE2, val: 0x03, note: "lives init (lifted)" },
  { bank: 7, rel: 0x1E18, val: 0x03, note: "DE18 init, GDB-proven live writer (nmi 392)" },
];
export const JTSDMG4 = [0x152E, 0x1AB3, 0x1B2C, 0x1C46, 0x200E, 0x2F83].map(function (rel) {
  return { bank: 6, rel: rel, val: 0x04, note: "SBC #$04 operand (unlifted, inert here)" };
});
export const JTSDMG2 = [
  { bank: 6, rel: 0x1C8E, note: "DEC-pair (unlifted)" },
  { bank: 6, rel: 0x1E6D, note: "DEC-pair, lifted 9E68, live 2/hit stage-1" },
  { bank: 6, rel: 0x1EEF, note: "DEC-pair (unlifted)" },
  { bank: 6, rel: 0x2332, note: "DEC-pair (unlifted)" },
  { bank: 6, rel: 0x3676, note: "DEC-pair (unlifted)" },
];
export const JTSDMGV = [
  { bank: 6, rel: 0x2D3A, note: "SBC $03 operand (unlifted)" },
  { bank: 7, rel: 0x2A3B, note: "SBC $0000 (lifted LEA36, variable)" },
];
export const JTSREGEN = { bank: 7, rel: 0x06AE, note: "INC $B0 + CMP 0F/LDA 0F cap (trigger open)" };
function u8(n) { return Number.isInteger(n) && n >= 0 && n <= 255; }
// banks: array of 8x 16K PRG banks (file order). Verifies every stock byte.
export function parseJtsStats(banks) {
  var errors = [];
  if (!Array.isArray(banks) || banks.length !== 8 || banks.some(function (b) { return !(b instanceof Uint8Array) || b.length !== 16384; })) {
    return { ok: false, errors: ["banks:need-8x16K"] };
  }
  function needA9(sites) {
    sites.forEach(function (s, i) {
      var b = banks[s.bank];
      if (b[s.rel] !== 0xA9 || !u8(s.val) || b[s.rel + 1] !== s.val) errors.push("a9:" + s.bank + ":" + s.rel.toString(16) + ":" + i);
      if (b[s.rel + 2] !== 0x85) errors.push("sta:" + s.bank + ":" + s.rel.toString(16) + ":" + i);
    });
  }
  needA9(JTSHP_INITS.concat(JTSHP_DEAD.filter(function (s) { return s.bank === 7 && s.rel !== 0x0FA9; })));
  // 0FA9 is A9 80 85 B0 (death flag): checked separately for exact shape.
  var d = banks[7];
  if (d[0x0FA9] !== 0xA9 || d[0x0FAA] !== 0x80 || d[0x0FAB] !== 0x85 || d[0x0FAC] !== 0xB0) errors.push("deathflag");
  needA9(JTSLIVES_INITS.map(function (s) { return { bank: s.bank, rel: s.rel, val: s.val }; }));
  // lives STA target must be $53.
  JTSLIVES_INITS.forEach(function (s, i) {
    if (banks[s.bank][s.rel + 2] !== 0x85 || banks[s.bank][s.rel + 3] !== 0x53) errors.push("lives-sta:" + i);
  });
  // HP STA target must be $B0.
  JTSHP_INITS.forEach(function (s, i) {
    if (banks[s.bank][s.rel + 2] !== 0x85 || banks[s.bank][s.rel + 3] !== 0xB0) errors.push("hp-sta:" + i);
  });
  JTSDMG4.forEach(function (s, i) {
    var b = banks[s.bank];
    if (b[s.rel] !== 0x04) errors.push("dmg4:" + i);
    // full shape: A5 B0 38 E9 04 85 B0 ending at rel+2.
    if (b[s.rel - 4] !== 0xA5 || b[s.rel - 3] !== 0xB0 || b[s.rel - 2] !== 0x38 || b[s.rel - 1] !== 0xE9 || b[s.rel + 1] !== 0x85 || b[s.rel + 2] !== 0xB0) errors.push("dmg4-shape:" + i);
  });
  JTSDMG2.forEach(function (s, i) {
    var b = banks[s.bank];
    if (b[s.rel] !== 0xC6 || b[s.rel + 1] !== 0xB0 || b[s.rel + 2] !== 0xC6 || b[s.rel + 3] !== 0xB0) errors.push("dmg2:" + i);
  });
  if (banks[7][JTSREGEN.rel] !== 0xE6 || banks[7][JTSREGEN.rel + 1] !== 0xB0) errors.push("regen-inc");
  if (errors.length) return { ok: false, errors: errors };
  return { ok: true, errors: [] };
}
// Read-only row descs for the editor stats tab. No setters exist by design.
export function jtsStatRowDescs() {
  var rows = [];
  JTSHP_INITS.forEach(function (s, i) {
    rows.push({ bank: s.bank, rel: s.rel, cls: "hp-init", val: s.val, note: s.note, lock: "code" });
  });
  JTSHP_DEAD.forEach(function (s) {
    rows.push({ bank: s.bank, rel: s.rel, cls: "hp-dead", val: s.val, note: s.note, lock: "code" });
  });
  JTSLIVES_INITS.forEach(function (s) {
    rows.push({ bank: s.bank, rel: s.rel, cls: "lives-init", val: s.val, note: s.note, lock: "code" });
  });
  JTSDMG4.forEach(function (s) {
    rows.push({ bank: s.bank, rel: s.rel, cls: "dmg4", val: s.val, note: s.note, lock: "code" });
  });
  JTSDMG2.forEach(function (s) {
    rows.push({ bank: s.bank, rel: s.rel, cls: "dmg2", val: null, note: s.note, lock: "code" });
  });
  JTSDMGV.forEach(function (s) {
    rows.push({ bank: s.bank, rel: s.rel, cls: "dmgV", val: null, note: s.note, lock: "code" });
  });
  rows.push({ bank: JTSREGEN.bank, rel: JTSREGEN.rel, cls: "regen", val: null, note: JTSREGEN.note, lock: "code" });
  return rows;
}
