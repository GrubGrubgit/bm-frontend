// src/pack/ngpal.js -- NG boot/title palette tables (PRG bank 0). Pure model, no DOM.
//
// RE ground truth (device probes 2026-12-09, read-only + wasm PPU dumps):
// - Bank0 file 0x3000: 12 rows x 12B (bg pool); file 0x3100: 5 rows x 12B
//   (sp pool). Blocks FF-delimited both ends (144B = 12x12, 60B = 5x12);
//   EVERY byte <0x40 on stock ROM (fail-closed: parse refuses >=0x40).
// - Row format: 4 triples = subpalette colors 1-3; the driver inserts $0F
//   at subpalette index 0 (universal bg / transparent) when expanding to
//   16B in a RAM buffer, then uploads 32B to PPU $3F00 (a `20 00 3f`
//   len/lo/hi upload command was seen staged in RAM during the title
//   fade). Title fade itself runs f~680-1000 (fade-out to black at f900,
//   subpalette-by-subpalette fade-in after).
// - PROVEN live: title bg = block1 row0, title sp = block2 row0 (exact
//   12B match to wasm PPU dumps at title: bg
//   25300f001032172636151030, sp 0722351626300f37170f2636).
// - Gameplay palettes do NOT match any of these 17 rows (31 distinct
//   live states sampled over ng_play1 K=12000, incl. palette animation);
//   they come from per-area streams elsewhere (OPEN). Other rows here =
//   other non-gameplay screens (intro/ending/game-over family), triggers
//   OPEN. The 9B block @0x3200 is NOT part of this table (shape unknown).
// - Pack shape: value-edits only (in-place 12B-row diffs over bank 0,
//   same discipline as fqpal). Index-0 bytes are driver-filled and are
//   NOT stored (sp index-0 live bytes are stale/ignored for transparent
//   pixels, e.g. title sp row3 index0 = 0x17).
export const NGPAL_BANK = 0;
export const NGPAL_BG_OFF = 0x3000;
export const NGPAL_BG_ROWS = 12;
export const NGPAL_SP_OFF = 0x3100;
export const NGPAL_SP_ROWS = 5;
export const NGPAL_ROW = 12;
export function isSafePalVal(v) {
  v |= 0;
  return v >= 0 && v <= 63;
}
export function parsePalettes(bank0) {
  const errors = [];
  if (!(bank0 instanceof Uint8Array) || bank0.length !== 16384) return { ok: false, tables: null, errors: ['ngpal:need-16K'] };
  const bg = [];
  const sp = [];
  for (let r = 0; r < NGPAL_BG_ROWS; r++) bg.push(Array.from(bank0.slice(NGPAL_BG_OFF + r * NGPAL_ROW, NGPAL_BG_OFF + r * NGPAL_ROW + NGPAL_ROW)));
  for (let r = 0; r < NGPAL_SP_ROWS; r++) sp.push(Array.from(bank0.slice(NGPAL_SP_OFF + r * NGPAL_ROW, NGPAL_SP_OFF + r * NGPAL_ROW + NGPAL_ROW)));
  const tables = { bg: bg, sp: sp };
  for (const id of ['bg', 'sp']) {
    for (let r = 0; r < tables[id].length; r++) {
      for (let i = 0; i < NGPAL_ROW; i++) {
        if (!isSafePalVal(tables[id][r][i])) errors.push(id + r + ':' + i);
      }
    }
  }
  if (errors.length) return { ok: false, tables: null, errors };
  return { ok: true, tables: tables, errors };
}
export function serializePalettes(tables) {
  const out = {};
  for (const id of ['bg', 'sp']) {
    const rows = tables[id];
    const want = id === 'bg' ? NGPAL_BG_ROWS : NGPAL_SP_ROWS;
    if (!Array.isArray(rows) || rows.length !== want) throw new Error('ngpal:count:' + id);
    const flat = new Uint8Array(want * NGPAL_ROW);
    for (let r = 0; r < want; r++) {
      const row = rows[r];
      if (!Array.isArray(row) || row.length !== NGPAL_ROW) throw new Error('ngpal:row:' + id + r);
      for (let i = 0; i < NGPAL_ROW; i++) {
        const v = row[i] | 0;
        if (!isSafePalVal(v)) throw new Error('ngpal:range:' + id + r + ':' + i);
        flat[r * NGPAL_ROW + i] = v;
      }
    }
    out[id] = flat;
  }
  return out;
}
export function ngPalRole(table, row) {
  if (row === 0) return 'title (proven live)';
  return 'OPEN (non-gameplay screen, trigger unknown)';
}
