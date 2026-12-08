// src/pack/ngarea.js -- NG area-palette selector tables (bank 0). Pure model, no DOM.
//
// RE ground truth (device probes 2026-12-10, watchpoint-instrumented wasm):
// - Bank7 b7_entry_F6B5 stages one area palette per room load into the $700
//   PPU command buffer (`20 00 3f` + 32 palette bytes, subpalette index 0
//   filled with $0F; a twin command at $724 is the fade driver's working
//   copy). 8x JSR F745 each copy one pool triple (3B) to $704+X (X skips the
//   index-0 slots); RD-watchpoint proven on the h21 room-1 load at f8942.
// - Pool = bank0 rows (ngpal.js): bg 12 rows x 12B @0x3000 (48 triples),
//   sp 5 rows x 12B @0x3100 (20 triples). Pool addr = base + index*3.
// - Slots bg0/sp0/sp1 are FIXED indices 0/0/1 (C028 returns A>>5 = 0 for the
//   bg0 call; A=0/A=1 hardcoded for sp0/sp1: the player sprite palette is
//   constant (07,22,35),(16,26,30) in every live sample).
// - Per-area selector (bank0, 22 entries each; $6D = room id, $6E = sub id):
//     T_bg1 = $AF42+$6D, T_bg2 = $AF58+$6D, T_bg3 = $BFE0+$6D  (bg pool idx)
//     T_sp2 = $ACC0+$6E, T_sp3 = $ACF0+$6E                    (sp pool idx)
//     T_fill = $AC90+$6E, fill byte = FILL_BLK[(b>>4)] (low nibble don't-care)
//   Fill block = 9 palette bytes @0x3200 (0f 21 38 2c 07 04 05 22 2b).
// - Live-validated: (0,0) room-0 = bg0+sp0 rows; (1,1) room-1 base;
//   (2,4): bg idx [0,6,7,8] + sp [0,1,5,4] match; (2,5) matches.
//   EDIT-PROOF: T_bg1[1] 04->06 changes room-1 bg1 (02,14,33)->(07,10,20)
//   live (trap-free, det x2). Areas with $6D>2 not visited live (room-1-exit
//   engine work OPEN) but tables parse statically with valid ranges.
// - Palette animator (bank7 LE483, X=$1F sliding down): copies a 9B window
//   [$B000+X..$B008+X] over bg subpals 1-3 every ~5 frames in gated zones.
//   It reads the LIVE pool, so pool edits inherit; it owns no table.
// - NOT this model (other systems, OPEN): intro-stage palette (triples not
//   in pool), cutscene/boss palettes (bank7 inline), title (direct rows).
// - Pack shape: value-edits only (in-place 1B index diffs over bank 0,
//   same discipline as ngpal/fqpal). Table lengths fixed (22).
export const NGAREA_BANK = 0;
export const NGAREA_N = 22;
export const NGAREA_T_BG1 = 0x2F42;
export const NGAREA_T_BG2 = 0x2F58;
export const NGAREA_T_BG3 = 0x3FE0;
export const NGAREA_T_SP2 = 0x2CC0;
export const NGAREA_T_SP3 = 0x2CF0;
export const NGAREA_T_FILL = 0x2C90;
export const NGAREA_BG_POOL = 0x3000;
export const NGAREA_BG_TRIPLES = 48;
export const NGAREA_SP_POOL = 0x3100;
export const NGAREA_SP_TRIPLES = 20;
export const NGAREA_FILL_BLK = 0x3200;
export const NGAREA_FILL_N = 9;
export function isSafeBgIdx(v) {
  v |= 0;
  return v >= 0 && v < NGAREA_BG_TRIPLES;
}
export function isSafeSpIdx(v) {
  v |= 0;
  return v >= 0 && v < NGAREA_SP_TRIPLES;
}
export function isSafeFillByte(v) {
  v |= 0;
  return v >= 0 && v <= 255 && ((v >> 4) | 0) < NGAREA_FILL_N;
}
function needBank0(bank0) {
  return bank0 instanceof Uint8Array && bank0.length === 16384;
}
export function parseAreas(bank0) {
  const errors = [];
  if (!needBank0(bank0)) return { ok: false, areas: null, errors: ['ngarea:need-16K'] };
  const t = (off, i) => bank0[off + i];
  const areas = [];
  for (let i = 0; i < NGAREA_N; i++) {
    areas.push({
      bg1: t(NGAREA_T_BG1, i), bg2: t(NGAREA_T_BG2, i), bg3: t(NGAREA_T_BG3, i),
      sp2: t(NGAREA_T_SP2, i), sp3: t(NGAREA_T_SP3, i), fill: t(NGAREA_T_FILL, i),
    });
  }
  for (let i = 0; i < NGAREA_N; i++) {
    const a = areas[i];
    if (!isSafeBgIdx(a.bg1)) errors.push('bg1:' + i);
    if (!isSafeBgIdx(a.bg2)) errors.push('bg2:' + i);
    if (!isSafeBgIdx(a.bg3)) errors.push('bg3:' + i);
    if (!isSafeSpIdx(a.sp2)) errors.push('sp2:' + i);
    if (!isSafeSpIdx(a.sp3)) errors.push('sp3:' + i);
    if (!isSafeFillByte(a.fill)) errors.push('fill:' + i);
  }
  if (errors.length) return { ok: false, areas: null, errors };
  return { ok: true, areas, errors };
}
export function serializeAreas(areas) {
  if (!Array.isArray(areas) || areas.length !== NGAREA_N) throw new Error('ngarea:count');
  const out = {};
  const keys = ['bg1', 'bg2', 'bg3', 'sp2', 'sp3', 'fill'];
  for (const k of keys) out[k] = new Uint8Array(NGAREA_N);
  for (let i = 0; i < NGAREA_N; i++) {
    const a = areas[i];
    if (!a) throw new Error('ngarea:row:' + i);
    const bg1 = a.bg1 | 0, bg2 = a.bg2 | 0, bg3 = a.bg3 | 0;
    const sp2 = a.sp2 | 0, sp3 = a.sp3 | 0, fill = a.fill | 0;
    if (!isSafeBgIdx(bg1) || !isSafeBgIdx(bg2) || !isSafeBgIdx(bg3)) throw new Error('ngarea:bg:' + i);
    if (!isSafeSpIdx(sp2) || !isSafeSpIdx(sp3)) throw new Error('ngarea:sp:' + i);
    if (!isSafeFillByte(fill)) throw new Error('ngarea:fill:' + i);
    out.bg1[i] = bg1; out.bg2[i] = bg2; out.bg3[i] = bg3;
    out.sp2[i] = sp2; out.sp3[i] = sp3; out.fill[i] = fill;
  }
  return out;
}
export function tripleFromPool(bank0, kind, idx) {
  const base = kind === 'sp' ? NGAREA_SP_POOL : NGAREA_BG_POOL;
  const o = base + (idx | 0) * 3;
  return [bank0[o], bank0[o + 1], bank0[o + 2]];
}
// 32B staged palette for one area (index-0 slots filled with $0F, as staged).
// bg slots = [0, bg1, bg2, bg3]; sp slots = [0, 1, sp2, sp3].
export function areaPalette32(bank0, entry) {
  const bgIdx = [0, entry.bg1 | 0, entry.bg2 | 0, entry.bg3 | 0];
  const spIdx = [0, 1, entry.sp2 | 0, entry.sp3 | 0];
  const out = new Uint8Array(32);
  for (let s = 0; s < 4; s++) {
    const t = tripleFromPool(bank0, 'bg', bgIdx[s]);
    out[s * 4] = 0x0F; out[s * 4 + 1] = t[0]; out[s * 4 + 2] = t[1]; out[s * 4 + 3] = t[2];
    const u = tripleFromPool(bank0, 'sp', spIdx[s]);
    out[16 + s * 4] = 0x0F; out[16 + s * 4 + 1] = u[0]; out[16 + s * 4 + 2] = u[1]; out[16 + s * 4 + 3] = u[2];
  }
  return out;
}
export function fillColor(bank0, fillByte) {
  return bank0[NGAREA_FILL_BLK + ((fillByte >> 4) | 0)];
}
export function ngAreaRole(i) {
  if (i === 0) return 'room-0 stage 1-1 start (proven live)';
  if (i === 1) return 'room-1 (proven live)';
  if (i === 2) return 'area 2 (spots validated live)';
  return 'area $6D=' + i + ' (static, trigger OPEN)';
}
