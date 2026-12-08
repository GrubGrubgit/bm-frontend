// src/pack/fqentities.js -- FQ per-area entity placement tables (PRG bank 5). Pure model, no DOM.
//
// RE ground truth (fq-recomp/tools/re/fqevt.py on stock prg5, R10 2026-11-28):
// - Entity table @ file 0x0974 (bank5 file offsets, CPU = file + 0x8000):
//   7 LE entries [0x8982, 0x8A4F, 0x8B18, 0x8BF1, 0x8CC2, 0x8CC2, 0x8CC2].
//   Areas 4-6 SHARE target 0x8CC2 (one 48B layout, three area slots).
// - Per-area layout (48B at target file offset): 16B header (8 LE words =
//   4x (ptr, 0x0000) pairs; 0x51xx first words are NOT ROM -- RAM/SRAM
//   addrs, semantics open) + 8 rows x 4B (x, id, 0x00, 0x08).
//   x = 8,16,24,32,40,48,56,64 (slot position, fixed).
// - Stock ids: area0 1-8; area1 1,9,10,11,11,13,14,15;
//   area2 1,9,10,11,11,102,103,104; area3 137-143 + 8 (last slot id 8);
//   areas4-6 209-216.
// - Pack relevance: per-area enemy/item spawn table (spawn-coverage editor
//   shape). Runner/dispatch code location still open (no static refs to
//   the table; fixed bank calls bank5 only via C246 -> L8009). Headers NOT
//   editable (semantics open); x/c2/c3 fixed (shape-checked); id ANY u8
//   (value-edits only, same discipline as wave type/age).
// - Shared targets stay in sync: setEntityId updates every area with the
//   same target, and serializeLayouts dedups by target.
export const FQENT_BANK = 5;
export const FQENT_TABLE_OFF = 0x0974;
export const FQENT_COUNT = 7;
export const FQENT_ROWS = 8;
export const FQENT_HDR_WORDS = 8;
export const FQENT_LAYOUT_LEN = 48;
export const FQENT_TARGETS = [0x8982, 0x8A4F, 0x8B18, 0x8BF1, 0x8CC2, 0x8CC2, 0x8CC2];
function u8(n) { return Number.isInteger(n) && n >= 0 && n <= 255; }
export function targetFileOff(cpu) { return (cpu | 0) - 0x8000; }
export function parseEntities(bank) {
  const errors = [];
  if (!(bank instanceof Uint8Array) || bank.length !== 16384) return { ok: false, errors: ['bad-bank'] };
  const targets = [];
  for (let i = 0; i < FQENT_COUNT; i++) {
    const lo = bank[FQENT_TABLE_OFF + i * 2], hi = bank[FQENT_TABLE_OFF + i * 2 + 1];
    targets.push((hi << 8) | lo);
  }
  for (let i = 0; i < FQENT_COUNT; i++) {
    if (targets[i] !== FQENT_TARGETS[i]) errors.push('t' + i + ':off');
  }
  if (errors.length) return { ok: false, errors };
  const areas = [];
  for (let ai = 0; ai < FQENT_COUNT; ai++) {
    const cpu = targets[ai];
    const fo = targetFileOff(cpu);
    if (fo < 0 || fo + FQENT_LAYOUT_LEN > bank.length) { errors.push('a' + ai + ':range'); continue; }
    const header = [];
    for (let w = 0; w < FQENT_HDR_WORDS; w++) header.push(bank[fo + w * 2] | (bank[fo + w * 2 + 1] << 8));
    const rows = [];
    for (let ri = 0; ri < FQENT_ROWS; ri++) {
      const off = fo + 16 + ri * 4;
      const x = bank[off], id = bank[off + 1], c2 = bank[off + 2], c3 = bank[off + 3];
      if (x !== 8 * (ri + 1)) errors.push('a' + ai + 'r' + ri + ':x');
      if (c2 !== 0x00) errors.push('a' + ai + 'r' + ri + ':c2');
      if (c3 !== 0x08) errors.push('a' + ai + 'r' + ri + ':c3');
      rows.push({ x, id, c2, c3, off });
    }
    areas.push({ area: ai, target: cpu, fo, header, rows });
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], targets, areas };
}
export function layoutBytes(area) {
  const out = new Uint8Array(FQENT_LAYOUT_LEN);
  for (let w = 0; w < FQENT_HDR_WORDS; w++) {
    out[w * 2] = area.header[w] & 255;
    out[w * 2 + 1] = (area.header[w] >> 8) & 255;
  }
  for (let ri = 0; ri < FQENT_ROWS; ri++) {
    const r = area.rows[ri];
    out[16 + ri * 4] = r.x & 255;
    out[16 + ri * 4 + 1] = r.id & 255;
    out[16 + ri * 4 + 2] = r.c2 & 255;
    out[16 + ri * 4 + 3] = r.c3 & 255;
  }
  return out;
}
export function serializeLayouts(areas) {
  const seen = {};
  const out = [];
  for (const a of areas) {
    if (seen[a.target]) continue;
    seen[a.target] = true;
    out.push({ target: a.target, fo: a.fo, bytes: layoutBytes(a) });
  }
  return out;
}
export function setEntityId(areas, ai, ri, id) {
  if (!u8(id)) return false;
  if (!Array.isArray(areas) || ai < 0 || ai >= areas.length) return false;
  if (ri < 0 || ri >= FQENT_ROWS) return false;
  const area = areas[ai];
  if (!area || !area.rows || !area.rows[ri]) return false;
  const target = area.target;
  for (const a of areas) {
    if (a.target === target && a.rows && a.rows[ri]) a.rows[ri].id = id;
  }
  return true;
}
