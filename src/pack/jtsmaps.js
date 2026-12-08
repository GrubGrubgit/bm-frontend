// JTS maps v1: L8AD9 9-entry level-stream pointer table (PRG bank 4).
// Pure model; no DOM, no engine change.
// RE ground truth (device probes, stock ROM):
// - Table at bank4 file 0x0AD9 (CPU 0x8AD9), 9 LE pointers:
//   8AEB 8B1A 925B 9361 8B4B 8C3E 8D94 8F01 905B.
// - Selector b4_L8417 loads ZP A0 from [L8AD9+X], X = 2*index
//   (X=4 -> 925B boot-A, X=8 -> 8B4B area-1; see jtspal.js R6).
// - Each stream opens with 2 header bytes then a sparse palette
//   section at head+2 (FF = none for A0/A1; 81.. markers + FF end
//   otherwise; see jtspal.js JTPAL_SPARSE).
// - Stream tile/nametable command encoding AFTER the palette section
//   is OPEN (PPU RLE details in RE 11b; canvas deferred to v2).
// v1 scope: pointer table only (remap streams, never edit blobs).
// Any table value in 0x8000-0xBFFF is data-safe (stream base pointer;
// invalid targets render garbage but never trap the CPU path).
export const JTSMAP_BANK = 4;
export const JTSMAP_TBL_OFF = 0x0AD9;
export const JTSMAP_COUNT = 9;
export const JTSMAP_STOCK = [0x8AEB, 0x8B1A, 0x925B, 0x9361, 0x8B4B, 0x8C3E, 0x8D94, 0x8F01, 0x905B];
function u16le(b, o) { return b[o] | (b[o + 1] << 8); }
export function parseMapTable(bank4) {
  const errors = [];
  if (!(bank4 instanceof Uint8Array) || bank4.length !== 16384) {
    errors.push('bank4:need-16K');
    return { ok: false, entries: null, errors };
  }
  if (JTSMAP_TBL_OFF + JTSMAP_COUNT * 2 > bank4.length) {
    errors.push('tbl:range');
    return { ok: false, entries: null, errors };
  }
  const entries = [];
  for (let i = 0; i < JTSMAP_COUNT; i++) {
    const ptr = u16le(bank4, JTSMAP_TBL_OFF + i * 2);
    const off = ptr - 0x8000;
    const e = { index: i, ptr, off: (ptr >= 0x8000 && ptr < 0xC000) ? off : null };
    if (ptr < 0x8000 || ptr >= 0xC000) errors.push('ptr:range:' + i);
    entries.push(e);
  }
  return { ok: errors.length === 0, entries, errors };
}
export function serializeMapTable(entries) {
  if (!Array.isArray(entries) || entries.length !== JTSMAP_COUNT) throw new Error('maps:count');
  const o = new Uint8Array(JTSMAP_COUNT * 2);
  for (let i = 0; i < entries.length; i++) {
    const v = entries[i].ptr | 0;
    if (v < 0 || v > 65535) throw new Error('maps:range:' + i);
    o[i * 2] = v & 255;
    o[i * 2 + 1] = (v >> 8) & 255;
  }
  return o;
}
export function isSafeMapPtr(v) {
  return Number.isInteger(v) && v >= 0x8000 && v < 0xC000;
}
export function setMapPtr(entries, i, val) {
  if (!isSafeMapPtr(val)) return false;
  const e = entries[i | 0];
  if (!e) return false;
  e.ptr = val;
  e.off = val - 0x8000;
  return true;
}
export function mapTableRegion(bank4) {
  return bank4.slice(JTSMAP_TBL_OFF, JTSMAP_TBL_OFF + JTSMAP_COUNT * 2);
}
