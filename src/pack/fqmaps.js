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
// - Decoder R2 SHIPPED 2026-12-12 (fqMapDecodeByte below; proven live with
//   fq-map-probe.wasm on the TAS-head route, statpay/fqMapVerify.txt):
//   each map byte b -> 2x2 metatile, top row (T0,T1), bottom row (T2,T3).
//   Pair table lives in the SAME bank under view at file offset 0x3800:
//     recBase = 0x3800 + (b>>6)*256 + (b&63)*4; tiles = bank[recBase+k].
//   (2888/2888 probe tile events match bank 0's window; $B800-$BBFF is the
//   switchable PRG window so the table travels with the viewed bank. Map
//   rows brute-force-located in bank 0, e.g. the f509 decode row at b0+0x1c20.)
//   Quadrant nibble = BC00[b]&3 from fixed PRG bank 7
//   (file off 7*16384+0x3C00+b; straight table lookup, no branches).
//   Screen placement (probe PPUADDR tag + phase lock, 57 row flushes):
//   even PPU rows render T0T1 halves, odd rows T2T3 halves; consecutive
//   loads alternate halves (E1 bit0/bit1 toggles in E004/E05C). The static
//   bank view shows every byte's full 2x2 (checked against live vram:
//   f600/f850 $30 rows hit vram nt1 verbatim, e.g. nt1+608 row 19).
//   Pixels: gameplay bg CHR = 4KB bank 29 (live snap chr1=29, PPUCTRL
//   bg=$1000) + area1 bg palette (live-verified identical to the snap
//   vram palette at f600/f850/f2150/f2399). JTS maps still raw (own RE).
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

export const FQMAP_PAIR_OFF = 0x3800;
export const FQMAP_BC00_BANK = 7;
export const FQMAP_BC00_OFF = 0x3C00;
export const FQMAP_BG_CHR4K = 29;
export function fqMapDecodeByte(viewBank, bc00, b) {
  b &= 255;
  const o = FQMAP_PAIR_OFF + ((b >> 6) << 8) + ((b & 63) * 4);
  return {
    quad: bc00[b] & 3,
    tiles: [viewBank[o] | 0, viewBank[o + 1] | 0, viewBank[o + 2] | 0, viewBank[o + 3] | 0],
  };
}
