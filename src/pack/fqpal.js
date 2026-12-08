// src/pack/fqpal.js -- FQ palette tables (static RE model, read-only).
// R4/R5 CLOSED 2026-11-28: palettes ALL in fixed bank 7 as verbatim tables.
// area-1 @bank7+0x0488 (cpu 0x8488), pre-game @0x0528/0x0848/0x04A8.
// Each 32B (bg+sp full palette; all bytes <0x40 verified on stock ROM).
// Pure model; no DOM, no engine change.
export const FQPAL_BANK = 7;
export const FQPAL_LEN = 32;
export const FQPAL_AREA1_OFF = 0x0488;
export const FQPAL_PRE0_OFF = 0x04A8;
export const FQPAL_PRE1_OFF = 0x0528;
export const FQPAL_PRE2_OFF = 0x0848;
export const FQPAL_TABLES = [
  { id: 'area1', off: 0x0488, note: 'area-1 gameplay' },
  { id: 'pre0', off: 0x04A8, note: 'pre-game' },
  { id: 'pre1', off: 0x0528, note: 'pre-game' },
  { id: 'pre2', off: 0x0848, note: 'pre-game' },
];
function needBank7(b) {
  return b instanceof Uint8Array && b.length === 16384;
}
export function isSafePalVal(v) {
  v |= 0;
  return v >= 0 && v <= 63;
}
export function parsePalettes(bank7) {
  const errors = [];
  if (!needBank7(bank7)) { errors.push('bank7:need-16K'); return { ok: false, tables: null, errors }; }
  const tables = {};
  for (const t of FQPAL_TABLES) {
    tables[t.id] = Array.from(bank7.slice(t.off, t.off + FQPAL_LEN));
  }
  return { ok: true, tables, errors };
}
export function serializePalettes(tables) {
  const out = {};
  for (const t of FQPAL_TABLES) {
    const arr = tables[t.id];
    if (!Array.isArray(arr) || arr.length !== FQPAL_LEN) throw new Error('pal:count:' + t.id);
    const o = new Uint8Array(FQPAL_LEN);
    for (let i = 0; i < FQPAL_LEN; i++) {
      const v = arr[i] | 0;
      if (!isSafePalVal(v)) throw new Error('pal:range:' + t.id + ':' + i);
      o[i] = v;
    }
    out[t.id] = o;
  }
  return out;
}
export function fqPalRole(id) {
  for (const t of FQPAL_TABLES) if (t.id === id) return t.note;
  return null;
}
