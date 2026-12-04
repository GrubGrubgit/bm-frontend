// NG room/area/spawn tables (RE.md D3 CLOSED + D4 CLOSED): PRG bank 2,
// 16 KiB. Pure model; no DOM, no engine change.
//
// LAYOUT (file offsets within bank 2, headerless PRG slice [2*16384,+16K)):
// - Room pointer tables: room r base = r*0x200, 2-byte LE entries, capacity
//   256, 0xFFFF-terminated. Stage 1-1 uses entries 0..79
//   (t0[79]=0x927F, t1[79]=0x99C5). Entry i -> CPU ptr P; pool offset =
//   P-0x8000 (null when P==0xFFFF or out of range).
// - Room0 pool records: 1-byte tag N + N*3 bytes (N=1..14 observed; len 4..43 step 3/
//   16/19/22). Verified by pointer differences (t0[11] len4 tag01,
//   t0[03] len7 tag02, t0[21] len10 tag03, t0[00] len13 tag04,
//   t0[02] len16 tag05, t0[07] len19 tag06, t0[15] len22 tag07, t0[70] len34 tag0B, t0[69] len37 tag0C, t0[72] len40 tag0D, t0[83] len43 tag0E). Later entries (69+) run larger tags.
//   Records feed the F10F OAM walker ($30/$31 pool ptrs); group bytes are
//   sprite/OAM data (data-safe, never executed).
// - Room1 pool at +0x17FA is NOT this encoding (tiny tile/collision
//   values) - exposed as opaque bytes, not records.
// - Area tables: +0x0600 pointer table -> entries of (delay,tableIdx)
//   pairs terminated by (0,0). LE254 loads pair -> $420/$438. E.g.
//   area ptr 0x8970 = (0E 05)(0E 06)(0E 05)(0E 07) 00 00.
// - Spawn pools (LE595/LE5B3/LE5E2, Y-indexed triples): thresholds table
//   +0x07C0 ($96), positions +0x0820 ($98), kinds +0x0880 ($9A). Spawn
//   fires when scroll-cursor $00 == thr[Y]; slot gets pos[Y] ($460,
//   $480=pos&F0) and kind[Y] ($400). E.g. area0: 0x9D7A/0x9D95/0x9DB0,
//   len 27 ($B4=0x1B): Y=0..2 -> kinds 03, Y=4 -> kind 09. Kinds are the
//   D1/D2 kind space: safe range is 0..43 (44-49 unused/FF, 50+
//   unmapped and may crash the kind dispatcher).
// - Sprite frame tables: +0x0400/+0x0500 kind-indexed 2-byte ptrs into
//   data blocks (+0x0B38 first: kind k block; +0x0B52/+0x0B62 later
//   entries). Blocks use the same N*3+1 record shape (first byte count).
//   E.g. +0x0400[0]=0x8B38 tag4, [2]=0x8B52 tag5.
export const NGROOM_BANK = 2;
export const NGROOM_BANK_LEN = 16384;
export const NGROOM_STRIDE = 0x200;
export const NGROOM_CAP = 256;
export const NGROOM_STAGE11_N = 80;
export const NGROOM0_BASE = 0x0000;
export const NGROOM1_BASE = 0x0200;
export const NGSPR0_BASE = 0x0400;
export const NGSPR1_BASE = 0x0500;
export const NGAREA_PTR_BASE = 0x0600;
export const NGTHR_TBL = 0x07C0;
export const NGPOS_TBL = 0x0820;
export const NGKIND_TBL = 0x0880;
export const NGROOM1_POOL = 0x17FA;
export const NGROOM1_POOL_LEN = 0x100;
export const NGKIND_MAX_SAFE = 43;
function u16le(b, o) { return b[o] | (b[o + 1] << 8); }
function needBank2(bank2) {
  return bank2 instanceof Uint8Array && bank2.length === NGROOM_BANK_LEN;
}
export function roomTable(bank2, room) {
  const errors = [];
  if (!needBank2(bank2)) { errors.push("bank2:need-16K"); return { ok: false, entries: null, errors }; }
  if (room !== 0 && room !== 1) { errors.push("room:range"); return { ok: false, entries: null, errors }; }
  const base = room === 0 ? NGROOM0_BASE : NGROOM1_BASE;
  const entries = [];
  for (let i = 0; i < NGROOM_CAP; i++) {
    const ptr = u16le(bank2, base + i * 2);
    const off = (ptr === 0xFFFF || ptr < 0x8000) ? null : ptr - 0x8000;
    entries.push({ ptr, off });
  }
  return { ok: true, entries, errors };
}
export function room0Records(bank2, entries, maxN) {
  const errors = [];
  if (!needBank2(bank2)) { errors.push("bank2:need-16K"); return { ok: false, records: null, errors }; }
  if (!Array.isArray(entries)) { errors.push("entries:need-array"); return { ok: false, records: null, errors }; }
  const n = Math.min(maxN | 0 || NGROOM_STAGE11_N, entries.length);
  const records = [];
  for (let i = 0; i < n; i++) {
    const e = entries[i];
    if (!e || e.off === null) break;
    if (e.off < 0 || e.off >= bank2.length) { errors.push("rec:range:" + i); break; }
    const tag = bank2[e.off];
    if (tag < 1 || tag > 14) { errors.push("rec:tag:" + i + "=" + tag); break; }
    const len = 1 + tag * 3;
    if (e.off + len > bank2.length) { errors.push("rec:overrun:" + i); break; }
    const groups = [];
    for (let g = 0; g < tag; g++) groups.push([bank2[e.off + 1 + g * 3], bank2[e.off + 2 + g * 3], bank2[e.off + 3 + g * 3]]);
    records.push({ i, off: e.off, tag, groups });
  }
  return { ok: errors.length === 0, records, errors };
}
export function serializeRoom0Pool(records) {
  if (!Array.isArray(records)) throw new Error("rooms:records");
  let total = 0;
  for (const r of records) {
    if (!r || r.tag < 1 || r.tag > 14 || !Array.isArray(r.groups) || r.groups.length !== r.tag) throw new Error("rooms:rec");
    total += 1 + r.tag * 3;
  }
  const o = new Uint8Array(total);
  let p = 0;
  for (const r of records) {
    o[p++] = r.tag;
    for (const g of r.groups) {
      if (!Array.isArray(g) || g.length !== 3) throw new Error("rooms:group");
      for (let k = 0; k < 3; k++) { const v = g[k] | 0; if (v < 0 || v > 255) throw new Error("rooms:range"); o[p++] = v; }
    }
  }
  return o;
}
export function isSafeRoomTag(t) { return Number.isInteger(t) && t >= 1 && t <= 14; }
export function isSafeRoomByte(v) { return Number.isInteger(v) && v >= 0 && v <= 255; }
export function isSafeSpawnKind(k) { return Number.isInteger(k) && k >= 0 && k <= NGKIND_MAX_SAFE; }
export function areaPtrTable(bank2, count) {
  const errors = [];
  if (!needBank2(bank2)) { errors.push("bank2:need-16K"); return { ok: false, ptrs: null, errors }; }
  const n = count | 0;
  if (n <= 0 || NGAREA_PTR_BASE + n * 2 > bank2.length) { errors.push("count:range"); return { ok: false, ptrs: null, errors }; }
  const ptrs = [];
  for (let i = 0; i < n; i++) ptrs.push(u16le(bank2, NGAREA_PTR_BASE + i * 2));
  return { ok: true, ptrs, errors };
}
export function parseAreaEntry(bank2, ptr, cap) {
  const errors = [];
  if (!needBank2(bank2)) { errors.push("bank2:need-16K"); return { ok: false, pairs: null, errors }; }
  let off = (ptr | 0) - 0x8000;
  if (off < 0 || off >= bank2.length) { errors.push("ptr:range"); return { ok: false, pairs: null, errors }; }
  const lim = Math.min(cap | 0 || 64, 256);
  const pairs = [];
  for (let i = 0; i < lim; i++) {
    if (off + 2 > bank2.length) { errors.push("entry:overrun"); break; }
    const d = bank2[off], t = bank2[off + 1];
    off += 2;
    if (d === 0 && t === 0) return { ok: errors.length === 0, pairs, errors, endOff: off };
    pairs.push([d, t]);
  }
  errors.push("entry:unterminated");
  return { ok: false, pairs, errors, endOff: off };
}
export function serializeAreaEntry(pairs) {
  if (!Array.isArray(pairs)) throw new Error("rooms:pairs");
  const o = new Uint8Array(pairs.length * 2 + 2);
  let p = 0;
  for (const pr of pairs) {
    if (!Array.isArray(pr) || pr.length !== 2) throw new Error("rooms:pair");
    for (let k = 0; k < 2; k++) { const v = pr[k] | 0; if (v < 0 || v > 255) throw new Error("rooms:range"); o[p++] = v; }
  }
  o[p++] = 0; o[p++] = 0;
  return o;
}
export function spawnTablePtr(bank2, tableOff, idx) {
  if (!needBank2(bank2)) return { ptr: -1, off: null };
  const i = idx | 0;
  if (i < 0 || tableOff + i * 2 + 2 > bank2.length) return { ptr: -1, off: null };
  const ptr = u16le(bank2, tableOff + i * 2);
  const off = (ptr === 0xFFFF || ptr < 0x8000) ? null : ptr - 0x8000;
  return { ptr, off };
}
export function parseSpawnTriples(bank2, thrOff, posOff, kindOff, len) {
  const errors = [];
  if (!needBank2(bank2)) { errors.push("bank2:need-16K"); return { ok: false, triples: null, errors }; }
  const n = len | 0;
  if (n <= 0 || n > 256) { errors.push("len:range"); return { ok: false, triples: null, errors }; }
  const triples = [];
  for (let i = 0; i < n; i++) {
    if (thrOff + i >= bank2.length || posOff + i >= bank2.length || kindOff + i >= bank2.length) { errors.push("triple:overrun:" + i); break; }
    const thr = bank2[thrOff + i], pos = bank2[posOff + i], kind = bank2[kindOff + i];
    const t = { thr, pos, kind };
    if (!isSafeSpawnKind(kind)) t.kindUnsafe = true;
    triples.push(t);
  }
  return { ok: errors.length === 0, triples, errors };
}
export function spritePtr(bank2, table, kind) {
  if (!needBank2(bank2)) return { ptr: -1, off: null };
  const base = table === 0 ? NGSPR0_BASE : NGSPR1_BASE;
  const k = kind | 0;
  if (k < 0 || k > 255 || base + k * 2 + 2 > bank2.length) return { ptr: -1, off: null };
  const ptr = u16le(bank2, base + k * 2);
  const off = (ptr === 0xFFFF || ptr < 0x8000) ? null : ptr - 0x8000;
  return { ptr, off };
}
export function spriteBlock(bank2, off, capGroups) {
  const errors = [];
  if (!needBank2(bank2)) { errors.push("bank2:need-16K"); return { ok: false, block: null, errors }; }
  if (off === null || off < 0 || off >= bank2.length) { errors.push("off:range"); return { ok: false, block: null, errors }; }
  const tag = bank2[off];
  if (tag < 1 || tag > 14) { errors.push("tag:" + tag); return { ok: false, block: null, errors }; }
  const cap = Math.min(capGroups | 0 || 8, 8);
  if (tag > cap) { errors.push("tag:cap"); return { ok: false, block: null, errors }; }
  const len = 1 + tag * 3;
  if (off + len > bank2.length) { errors.push("overrun"); return { ok: false, block: null, errors }; }
  const groups = [];
  for (let g = 0; g < tag; g++) groups.push([bank2[off + 1 + g * 3], bank2[off + 2 + g * 3], bank2[off + 3 + g * 3]]);
  return { ok: true, block: { off, tag, groups, len }, errors };
}
//
// D7 follower timelines (CLOSED 2026-12-04): bank2 +0x0600 id->ptr table,
// ids 0x00..0x6C (0x6D+ read $FFFF = end of table). Entries are
// (delay,tableIdx) pairs consumed by two interpreters over the same bytes:
// area driver LE625 tick ($80 area, $81 cursor, $82 countdown, $83 tableIdx,
// $84 bit3 active; LF62D area switch) and follower slots (LE254 load on
// $428[X] change into $420 delay / $438 tableIdx / $430 cursor; DFE9 tick:
// dec $420, on zero advance cursor, on zero-delay pair restart from head).
// Interpreter difference: area ENDs on delay 00 (LE64F clears $80) and
// RESTARTs on delay bit7 set (LE660 reload, e.g. id 0 $FF markers);
// followers RESTART on any delay 00 pair (LDFF2/LD010) and treat $FF as a
// long delay (e.g. ids 0x6B/0x6C). Channel C ($C2 idx, $C3 countdown,
// $C4 tableIdx, $C5 cursor, LD9EB tick, 4 slots under $C0 mask) shares the
// same table and cursor discipline.
// tableIdx consumers: $B300 hitbox widths (LDE7B/LDECF/LE07B/LE144),
// sprite pointer select (F10F), score/collect sentinel 0x44 (DD6C: id 0x3C
// runs (01,44) then collects when $420 hits 0),
// branch sentinels 0x4C/0x4D (CDFE via linked slot $4A0; id 0x3E/0x40 run
// (30,4C)(60,4D)). Single-pair (00,XX) programs (0x42/0x43/0x44) are steady
// states ($438 pinned, $420 reads 0 forever).
export const NGFOLLOW_TBL_BASE = 0x0600;
export const NGFOLLOW_MAX_ID = 0x6C;
export const NGFOLLOW_END_ID = 0x6D;
export const NGSENT_SCORE = 0x44;
export const NGSENT_BR0 = 0x4C;
export const NGSENT_BR1 = 0x4D;
export function followerEntry(bank2, id) {
  const errors = [];
  if (!needBank2(bank2)) { errors.push("bank2:need-16K"); return { ok: false, id, ptr: -1, off: null, pairs: null, loop: false, errors }; }
  const i = id | 0;
  if (i < 0 || i > NGFOLLOW_MAX_ID) { errors.push("id:range:" + i); return { ok: false, id: i, ptr: -1, off: null, pairs: null, loop: false, errors }; }
  const ptr = u16le(bank2, NGFOLLOW_TBL_BASE + i * 2);
  const off = (ptr === 0xFFFF || ptr < 0x8000) ? null : ptr - 0x8000;
  if (off === null || off < 0 || off >= bank2.length) { errors.push("ptr:range:" + ptr.toString(16)); return { ok: false, id: i, ptr, off, pairs: null, loop: false, errors }; }
  const pairs = [];
  let p = off;
  for (let k = 0; k < 256; k++) {
    if (p + 2 > bank2.length) { errors.push("entry:overrun"); break; }
    const d = bank2[p], t = bank2[p + 1];
    p += 2;
    pairs.push([d, t]);
    if (d === 0) return { ok: errors.length === 0, id: i, ptr, off, pairs, loop: true, errors, endOff: p };
  }
  errors.push("entry:no-loop-marker");
  return { ok: false, id: i, ptr, off, pairs, loop: false, errors, endOff: p };
}
export function serializeFollowerTimeline(pairs) {
  if (!Array.isArray(pairs)) throw new Error("rooms:pairs");
  const o = new Uint8Array(pairs.length * 2);
  let p = 0;
  for (const pr of pairs) {
    if (!Array.isArray(pr) || pr.length !== 2) throw new Error("rooms:pair");
    for (let k = 0; k < 2; k++) { const v = pr[k] | 0; if (v < 0 || v > 255) throw new Error("rooms:range"); o[p++] = v; }
  }
  return o;
}
export function isSafeTableIdx(t) { return Number.isInteger(t) && t >= 0 && t <= 255; }
