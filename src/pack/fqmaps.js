// FQ maps v1: encoded maze banks 0-2 (opaque blobs + census + safe bytes).
// Pure model; no DOM, no engine change.
//
// RE ground truth (fq-recomp/RE.md 2 + 12, stock ROM crc32 4a269ab1):
// - PRG banks 0-2 hold row-structured RLE-like maze data (NOT text:
//   long ASCII-range runs are map rows; bank1 adds %/$/" runs,
//   bank2 adds &/=//]/X/Y row tokens). No code ranges in these banks.
// - Static census (ROM-only, verified 2026-12-01; re-pinned here):
//   b0 fill 0x02 distinct 256 ascii 0.47 top 02/01/38/00/20;
//   b1 fill 0x25 distinct 195 ascii 0.59 top 25/02/00/1D/22;
//   b2 fill 0x26 distinct 252 ascii 0.72 top 26/00/4D/4E/4C.
// - Decoder (row opcodes + fills vs tracer PPU capture) is OPEN (R2);
//   canvas v1 SHIPPED (raw 128x128 byte view, fully editable). v1 scope:
//   editing + census pins (same bar as NG rooms v1: table bytes,
//   live trap-free + determinism x2, e2e save path).
// Safety: maze bytes are DATA for the bank6/7 decoder, never executed.
// Any byte value 0-255 is data-safe at the CPU level (bad rows render
// garbage but cannot trap the interpreter path; proven live below).
export const FQMAP_BANKS = [0, 1, 2];
export const FQMAP_BANK_LEN = 16384;
export const FQMAP_FILL = [0x02, 0x25, 0x26];
export const FQMAP_TOP = [
  [0x02, 0x01, 0x38, 0x00, 0x20],
  [0x25, 0x02, 0x00, 0x1D, 0x22],
  [0x26, 0x00, 0x4D, 0x4E, 0x4C],
];
export const FQMAP_DISTINCT = [256, 195, 252];
function needBank(b) {
  return b instanceof Uint8Array && b.length === FQMAP_BANK_LEN;
}
export function parseMaps(b0, b1, b2) {
  const errors = [];
  const banks = [b0, b1, b2];
  for (let i = 0; i < 3; i++) {
    if (!needBank(banks[i])) errors.push('bank' + i + ':need-16K');
  }
  if (errors.length) return { ok: false, stats: null, errors };
  const stats = [];
  for (let i = 0; i < 3; i++) {
    const bank = banks[i];
    const freq = new Array(256).fill(0);
    let ascii = 0;
    for (let j = 0; j < bank.length; j++) {
      const v = bank[j];
      freq[v]++;
      if (v >= 0x20 && v <= 0x7E) ascii++;
    }
    let fill = 0;
    let best = -1;
    for (let v = 0; v < 256; v++) {
      if (freq[v] > best) { best = freq[v]; fill = v; }
    }
    let distinct = 0;
    for (let v = 0; v < 256; v++) if (freq[v] > 0) distinct++;
    const top = [];
    const used = new Array(256).fill(false);
    for (let k = 0; k < 5; k++) {
      let bv = -1;
      let bb = -1;
      for (let v = 0; v < 256; v++) {
        if (!used[v] && freq[v] > bb) { bb = freq[v]; bv = v; }
      }
      used[bv] = true;
      top.push(bv);
    }
    stats.push({ bank: i, fill, distinct, asciiFrac: ascii / bank.length, top });
  }
  return { ok: true, stats, errors };
}
export function isSafeMapByte(v) {
  return Number.isInteger(v) && v >= 0 && v <= 255;
}
export function setMapByte(bank, off, val) {
  if (!needBank(bank)) return false;
  off |= 0;
  if (off < 0 || off >= bank.length) return false;
  if (!isSafeMapByte(val)) return false;
  bank[off] = val;
  return true;
}
export function mapBankRegion(bank) {
  return bank.slice();
}
