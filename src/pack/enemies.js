// src/pack/enemies.js -- bank-3 spawn-list parser/serializer. Pure, no DOM.
// Layout (PROVEN headless, research 6.1 + P3 survey):
// R1 (bank-rel 0, 16xLE CPU) -> R1[1] = area spawn-list table (16xLE:
// A0-A7 serve levels 9-16 ($14 0-7), B0-B7 serve levels 1-8 ($14 8-15).
// (Palette-proven 2026-11-24: warp_raw(k) loads the level map whose bg
// palette matches level k<8?k+9:k-7; $14 6 excluded, stock init trap.)
// Each subpointer aims at a 6-byte triplet [type[]][x[]][y[]] (CPU addrs)
// followed immediately by the arrays: type[n+1] (type[n] is the $FF scan
// terminator on stock), x[n], y[n]. n = x-segment length; y is capped at
// n so a divergent tail (B7: y runs into the $BF53 stub, which has no
// bank-3 callers) is never touched.
// Record i spawns via CA89 as a slot ($403=xhi, $405=yhi, sprite base
// LCB51/LCB7C[type[i]], actor id via the bank6 vector[0] init); dormant
// slots (byte0=1) convert near the camera (~32px band, 813C test).
// serializeSpawns only supports same-size (in-place) edits; use
// rebuildSpawns (P3b) for add/remove: zero-sum compacting rebuild.
export const SPAWN_BANK = 3;
export const BANK_SIZE = 16384, CPU_BASE = 0x8000;
export const R1_REL = 0, R1_SPAWN_INDEX = 1;
export const SUB_KEYS = [];
for (let i = 0; i < 8; i++) SUB_KEYS.push('A' + i);
for (let i = 0; i < 8; i++) SUB_KEYS.push('B' + i);
export function subLevel(key) {
  const i = key.charCodeAt(1) - 48;
  return key[0] === 'A' ? i + 9 : i + 1;
}
export function subMode(key) { return key[0] === 'A' ? 'overhead' : 'tank'; }
// Palette-proven 2026-11-24 (warp_raw(k) bg-palette == level-map palette):
// editor levels 1-8 are $14 8-15 (B0-B7), levels 9-16 are $14 0-7 (A0-A7).
export function keyForLevel(level) {
  if (!Number.isInteger(level) || level < 1 || level > 16) return null;
  return level <= 8 ? 'B' + (level - 1) : 'A' + (level - 9);
}
export function levelForKey(key) {
  if (typeof key !== 'string' || key.length !== 2) return null;
  const i = key.charCodeAt(1) - 48;
  if (!(i >= 0 && i <= 7) || (key[0] !== 'A' && key[0] !== 'B')) return null;
  return key[0] === 'A' ? i + 9 : i + 1;
}
function u16le(b, o) { return b[o] | (b[o + 1] << 8); }
export function parseSpawns(bankBytes) {
  const errors = [];
  if (!(bankBytes instanceof Uint8Array) || bankBytes.length !== BANK_SIZE) {
    return { ok: false, errors: ['bad-bank-bytes'] };
  }
  const r1 = [];
  for (let i = 0; i < 16; i++) r1.push(u16le(bankBytes, R1_REL + i * 2));
  const listRel = r1[R1_SPAWN_INDEX] - CPU_BASE;
  if (listRel < 32 || listRel + 32 > BANK_SIZE) {
    return { ok: false, errors: ['bad-spawn-list-ptr:' + r1[R1_SPAWN_INDEX].toString(16)] };
  }
  const raw = [];
  for (let i = 0; i < 16; i++) {
    const tri = u16le(bankBytes, listRel + i * 2) - CPU_BASE;
    if (tri < 32 || tri + 6 > BANK_SIZE) { errors.push(SUB_KEYS[i] + ':bad-tri-ptr'); continue; }
    const tb = u16le(bankBytes, tri) - CPU_BASE;
    const xb = u16le(bankBytes, tri + 2) - CPU_BASE;
    const yb = u16le(bankBytes, tri + 4) - CPU_BASE;
    raw.push({ key: SUB_KEYS[i], tri, tb, xb, yb });
  }
  if (errors.length) return { ok: false, errors };
  const byTri = raw.slice().sort((a, b) => a.tri - b.tri);
  const lists = [];
  for (let k = 0; k < byTri.length; k++) {
    const r = byTri[k];
    const end = k + 1 < byTri.length ? byTri[k + 1].tri : BANK_SIZE;
    if (!(r.tri + 6 <= r.tb && r.tb < r.xb && r.xb < r.yb && r.yb <= end)) {
      errors.push(r.key + ':bad-order'); continue;
    }
    const xn = r.yb - r.xb;
    const yn = Math.min(end - r.yb, xn);
    if (xn <= 0 || yn <= 0) { errors.push(r.key + ':empty-arrays'); continue; }
    if (r.tb + xn + 1 > r.xb) { errors.push(r.key + ':type-array-short'); continue; }
    lists.push({
      key: r.key, mode: subMode(r.key), level: subLevel(r.key),
      tri: r.tri, tb: r.tb, xb: r.xb, yb: r.yb, n: yn,
      types: bankBytes.slice(r.tb, r.tb + yn + 1),
      xs: bankBytes.slice(r.xb, r.xb + yn),
      ys: bankBytes.slice(r.yb, r.yb + yn),
    });
  }
  if (errors.length) return { ok: false, errors };
  lists.sort((a, b) => SUB_KEYS.indexOf(a.key) - SUB_KEYS.indexOf(b.key));
  return { ok: true, errors: [], bank: SPAWN_BANK, bytes: bankBytes.slice(), lists };
}
// edited: {key: {types?, xs?, ys?}} -- same lengths as parsed (n+1 types).
// Record types must be <0x80 (engine treats >=0x80 as scan control flow);
// the terminator byte types[n] is immutable (byte-equal to parsed).
export function serializeSpawns(parsed, edited) {
  const errors = [];
  if (!parsed || !parsed.ok || !(parsed.bytes instanceof Uint8Array)) {
    return { ok: false, errors: ['bad-parsed'] };
  }
  const out = new Uint8Array(BANK_SIZE);
  out.set(parsed.bytes);
  const byKey = {};
  for (const L of parsed.lists) byKey[L.key] = L;
  for (const key of Object.keys(edited || {})) {
    const L = byKey[key];
    if (!L) { errors.push(key + ':bad-key'); continue; }
    const e = edited[key] || {};
    const t = e.types || L.types, x = e.xs || L.xs, y = e.ys || L.ys;
    if (!(t instanceof Uint8Array) || t.length !== L.n + 1) { errors.push(key + ':types-len'); continue; }
    if (!(x instanceof Uint8Array) || x.length !== L.n) { errors.push(key + ':xs-len'); continue; }
    if (!(y instanceof Uint8Array) || y.length !== L.n) { errors.push(key + ':ys-len'); continue; }
    for (let i = 0; i < L.n; i++) {
      if (t[i] >= 0x80) { errors.push(key + ':type-control-byte:' + i); break; }
    }
    if (t[L.n] !== L.types[L.n]) errors.push(key + ':terminator-changed');
    if (errors.length) continue;
    out.set(t, L.tb);
    out.set(x, L.xb);
    out.set(y, L.yb);
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], bytes: out };
}

// Spawn sprite tables (fixed bank 7, bank-rel $B51/$B7C, 43/45 bytes;
// CA89 slot-fill picks A when $FF bit5 set else B, indexed by type[i].
// $0150 snapshot values (B1 area-1: type0->$54) confirm table B live.
export const SPR_A = [0x24,0x26,0x28,0x2B,0x2E,0x30,0x32,0x35,0x37,0x39,0x3B,0x3D,0x3F,0x41,0x44,0x46,
  0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0x5A,0x1A,0x1B,0x1C,0x1D,0x1E,0x1F,0x20,0x21,0x22,0x68];
export const SPR_B = [0x54,0x56,0x58,0x5B,0x5D,0x5F,0x62,0x64,0x66,0x68,0x6A,0x6C,0x6E,0x70,0x72,0x74,
  0x76,0x78,0x7A,0x4E,0x50,0x7E,0x80,0x82,0x85,0x52,0x88,0x8A,0x8C,0x8D,0,0,
  0x90,0x2C,0x2D,0x30,0x31,0x2E,0x2F,0x32,0x33,0x34,0x24,0x26,0x28];
export function spriteFor(type) {
  return { a: type < SPR_A.length ? SPR_A[type] : -1, b: type < SPR_B.length ? SPR_B[type] : -1 };
}
// Live OAM-observed actor sprites (PROVEN headless 2026-11-27).
// The staged SPR_A/SPR_B bytes above are spawn-time only: CA89 slot-fill
// stages one byte into $0150, but actor behaviors overwrite OAM every
// frame, so the staged byte NEVER describes what is on screen (tank $45
// stages $44 but shows $4c+$ad-$cf; dungeon $55 stages $54 but shows
// $c2/$d2; live subpalettes are 1-2, never the staged 0). Markers MUST use
// this table. Key = actor id. Missing key = live appearance UNOBSERVED
// (marker shows an honest dot); explicit null = proven to emit no OAM
// (honest dot + note). tiles[] = widest observed frame; a = OAM attr,
// dx/dy = px offsets from the cluster min-x/min-y, w/h = composite px.
// tank entries are 8x16 (even tiles chr0 = bank16, odd tiles chr1 = level
// BG bank); dungeon entries are 8x8 from sprite chr0. Probes:
// probe-oam.mjs (stock drive) + probe-sweep.mjs + probe-sweep2.mjs
// (cooked all-same-type packs, still + drive, all dynamics x2).
// Live OAM-observed actor sprites (PROVEN headless 2026-11-27 + 2026-11-28 sweep).
// Staged SPR_A/SPR_B bytes (CA89 slot-fill into $0150) are spawn-time only --
// behaviors overwrite OAM every frame (tank $45 staged $44 but shows $4c+$ad-$cf;
// dungeon $55 staged $54 but shows $c2/$d2; live subpalettes mostly 1-2, some 0).
// Markers MUST use this table. Key = actor id; value = per-mode spec ({tank,
// dun} -- same id can look different per mode: $27 tank pair+$4c vs dun 2x2;
// $63 tank boss pair sub2 vs dun c1/d1 pairs sub1; $4f tank $4e single vs dun
// invisible). Missing key = live appearance UNOBSERVED (marker shows an honest
// dot); explicit null = proven to emit no OAM in that mode (honest dot + note).
// tiles[] = widest observed frame; a = OAM attr (provenance; the marker renders
// with spec.sub); dx/dy = px offsets from the cluster min; w/h = composite px
// (tank 8x16: each OAM tile renders a pair, so OAM-row dy step 16, h = maxDy+16;
// dun 8x8: dy step 8, h = maxDy+8). frames[] (when present) lists every observed
// animation frame as a complete tiles[] array in display order; tiles[] remains
// frame A, so markers are unchanged. Probes: probe-oam (stock drive) +
// probe-sweep/sweep2 (cooked still+drive, all dynamics x2) + sweep-ovh/dun/ext
// (cooked same-type per unobserved actor, still+drive to f2300, native-area
// re-probes for area-gated t23/t19/t20) -- OAM via bm_oam_ptr, slots via $0400.
export const ACTOR_SPRITES = {
  0x02: { tank: null,
    dun: { sub: 1, w: 16, h: 16, tiles: [
      { t: 0xf9, a: 0x8d, dx: 0, dy: 0 }, { t: 0xe9, a: 0x8d, dx: 8, dy: 0 },
      { t: 0xfb, a: 0x9d, dx: 0, dy: 8 }, { t: 0xeb, a: 0x9d, dx: 8, dy: 8 } ],
      note: 'shared with $59 frame B; state-dependent' } },
  0x23: { tank: { sub: 1, w: 16, h: 16, tiles: [
    { t: 0x80, a: 0x01, dx: 0, dy: 0 }, { t: 0x90, a: 0x01, dx: 8, dy: 0 } ] } },
  0x27: { tank: { sub: 1, w: 16, h: 34, tiles: [
    { t: 0xb7, a: 0x5d, dx: 0, dy: 0 }, { t: 0xa7, a: 0x5d, dx: 8, dy: 0 },
    { t: 0x4c, a: 0x01, dx: 4, dy: 18 } ],
    note: 'trailer $4c ~18px below the pair' },
    dun: { sub: 1, w: 16, h: 16, tiles: [
      { t: 0x8e, a: 0x01, dx: 0, dy: 0 }, { t: 0x9e, a: 0x01, dx: 8, dy: 0 },
      { t: 0x8f, a: 0x01, dx: 0, dy: 8 }, { t: 0x9f, a: 0x01, dx: 8, dy: 8 } ] } },
  0x29: { dun: { sub: 1, w: 16, h: 16, tiles: [
    { t: 0x8e, a: 0x01, dx: 0, dy: 0 }, { t: 0x9e, a: 0x01, dx: 8, dy: 0 },
    { t: 0x8f, a: 0x01, dx: 0, dy: 8 }, { t: 0x9f, a: 0x01, dx: 8, dy: 8 } ] } },
  0x2a: { tank: { sub: 2, w: 24, h: 32, tiles: [
    { t: 0xe5, a: 0x02, dx: 0, dy: 0 }, { t: 0xd5, a: 0x02, dx: 8, dy: 0 },
    { t: 0xe5, a: 0x42, dx: 16, dy: 0 }, { t: 0xe7, a: 0x1e, dx: 0, dy: 16 },
    { t: 0xf7, a: 0x1e, dx: 8, dy: 16 }, { t: 0xe7, a: 0x5e, dx: 16, dy: 16 } ],
    note: '3x2; spawns $4d children (single $4e, no marker)' } },
  0x31: { tank: { sub: 1, w: 16, h: 16, tiles: [
    { t: 0xc7, a: 0x1d, dx: 0, dy: 0 }, { t: 0xd7, a: 0x1d, dx: 8, dy: 0 } ],
    note: 'frame A; frame B is $c5/$d5' } },
  0x33: { tank: null },
  0x38: { tank: { sub: 1, w: 24, h: 32, tiles: [
    { t: 0xe9, a: 0x01, dx: 0, dy: 0 }, { t: 0xd9, a: 0x01, dx: 8, dy: 0 },
    { t: 0xe9, a: 0x41, dx: 16, dy: 0 }, { t: 0xeb, a: 0x1d, dx: 0, dy: 16 },
    { t: 0xfb, a: 0x1d, dx: 8, dy: 16 }, { t: 0xeb, a: 0x5d, dx: 16, dy: 16 } ],
    note: 'frame B top-mid $f9; spawns $4f children (single $4e)' } },
  0x3a: { tank: { sub: 1, w: 24, h: 32, tiles: [
    { t: 0xc9, a: 0x4d, dx: 0, dy: 0 }, { t: 0xd9, a: 0x0d, dx: 8, dy: 0 },
    { t: 0xc9, a: 0x0d, dx: 16, dy: 0 }, { t: 0xcb, a: 0x5d, dx: 0, dy: 16 },
    { t: 0xdb, a: 0x1d, dx: 8, dy: 16 }, { t: 0xcb, a: 0x1d, dx: 16, dy: 16 } ],
    note: 'frame B $a9/$b9/$ab/$bb; spawns $51 children (single $4e)' } },
  0x3c: { tank: { sub: 1, w: 16, h: 16, tiles: [
    { t: 0xa7, a: 0x9d, dx: 0, dy: 0 }, { t: 0xb7, a: 0x9d, dx: 8, dy: 0 } ],
    note: 'frame B $a5/$b5; shown for t10 ($02 slots stay dark)' } },
  0x3e: { tank: { sub: 1, w: 16, h: 16, tiles: [
    { t: 0xa7, a: 0x9d, dx: 0, dy: 0 }, { t: 0xb7, a: 0x9d, dx: 8, dy: 0 } ],
    note: 'frame B $a5/$b5' } },
  0x40: { tank: { sub: 1, w: 16, h: 16, tiles: [
    { t: 0xa3, a: 0x01, dx: 0, dy: 0 }, { t: 0xc3, a: 0x11, dx: 8, dy: 0 } ] } },
  0x42: { tank: { sub: 1, w: 24, h: 32, tiles: [
    { t: 0xa9, a: 0x01, dx: 0, dy: 0 }, { t: 0xc9, a: 0x01, dx: 8, dy: 0 },
    { t: 0xa9, a: 0x41, dx: 16, dy: 0 }, { t: 0xab, a: 0x1d, dx: 0, dy: 16 },
    { t: 0xbb, a: 0x1d, dx: 8, dy: 16 }, { t: 0xab, a: 0x5d, dx: 16, dy: 16 } ] } },
  0x45: { tank: { sub: 1, w: 24, h: 59, tiles: [
    { t: 0xad, a: 0x1d, dx: 0, dy: 0 }, { t: 0xbd, a: 0x1d, dx: 8, dy: 0 },
    { t: 0xcd, a: 0x1d, dx: 16, dy: 0 }, { t: 0xaf, a: 0x1d, dx: 0, dy: 16 },
    { t: 0xbf, a: 0x1d, dx: 8, dy: 16 }, { t: 0xcf, a: 0x1d, dx: 16, dy: 16 },
    { t: 0x4c, a: 0x01, dx: 8, dy: 43 } ],
    note: 'frame B; frame A is $dd-$ff; $4c trails 19-43px below the body' } },
  0x47: { tank: { sub: 1, w: 16, h: 16, tiles: [
    { t: 0xc7, a: 0x1c, dx: 0, dy: 0 }, { t: 0xd7, a: 0x1c, dx: 8, dy: 0 } ],
    note: 'frame B $c5/$d5' } },
  0x4f: { tank: { sub: 0, w: 8, h: 16, tiles: [
    { t: 0x4e, a: 0x00, dx: 0, dy: 0 } ],
    note: 'transient single; gone by f1150' },
    dun: null },
  0x5b: { tank: null },
  0x5d: { tank: null },
  0x63: { tank: { sub: 2, w: 16, h: 16, tiles: [
    { t: 0xa7, a: 0x02, dx: 0, dy: 0 }, { t: 0xb7, a: 0x02, dx: 8, dy: 0 } ],
    note: 'boss: 11 such pairs spread wide; marker shows one' },
    dun: { sub: 1, w: 16, h: 8, tiles: [
      { t: 0xc1, a: 0x1c, dx: 0, dy: 0 }, { t: 0xd1, a: 0x1c, dx: 8, dy: 0 } ],
      note: 'alt pair $c0/$d0; 3 slots per record' } },
  0x6a: { tank: { sub: 1, w: 24, h: 16, tiles: [
    { t: 0xa1, a: 0x01, dx: 0, dy: 0 }, { t: 0xb1, a: 0x01, dx: 8, dy: 0 },
    { t: 0xc1, a: 0x01, dx: 16, dy: 0 } ] } },
  0x6c: { tank: { sub: 2, w: 8, h: 16, tiles: [
    { t: 0x7d, a: 0x02, dx: 0, dy: 0 } ] } },
  0x70: { tank: { sub: 2, w: 16, h: 32, tiles: [
    { t: 0xcd, a: 0x02, dx: 0, dy: 0 }, { t: 0xdd, a: 0x02, dx: 8, dy: 0 },
    { t: 0x6f, a: 0x02, dx: 0, dy: 16 }, { t: 0x7f, a: 0x02, dx: 8, dy: 16 } ] } },
  0x72: { tank: { sub: 2, w: 16, h: 16, tiles: [
    { t: 0xe7, a: 0x02, dx: 0, dy: 0 }, { t: 0xf7, a: 0x02, dx: 8, dy: 0 } ] } },
  0x74: { tank: { sub: 0, w: 8, h: 16, tiles: [
    { t: 0x11, a: 0x0c, dx: 0, dy: 0 } ],
    note: 't48 splits: $5f swarm (c7/d7 core + c9/cb/d9/db) alongside' } },
  0x10: { dun: { sub: 0, w: 24, h: 24, tiles: [
    { t: 0x15, a: 0x00, dx: 0, dy: 7 }, { t: 0x10, a: 0x00, dx: 8, dy: 7 },
    { t: 0x20, a: 0x10, dx: 16, dy: 7 }, { t: 0x30, a: 0x10, dx: 0, dy: 16 },
    { t: 0x0c, a: 0x00, dx: 8, dy: 15 }, { t: 0x40, a: 0x10, dx: 16, dy: 16 } ],
    note: 't53 walker (frame B $50; same 3x2 component as $03); bottom-right alternates $50/$40 ~10f; bottom-left attr flips $10/$50; flip variant {50,0c,30}; static behind-BG 3x3 $19 block (attrs $20/$30, invisible on HW) excluded; converts $10->$11 ~f980; head roams -1px/f from spawn (dy7/dy15 = screen rounding)' } },
  0x03: { dun: { sub: 0, w: 24, h: 16, tiles: [
    { t: 0x20, a: 0x50, dx: 0, dy: 0 }, { t: 0x10, a: 0x40, dx: 8, dy: 0 },
    { t: 0x15, a: 0x40, dx: 16, dy: 0 }, { t: 0x30, a: 0x10, dx: 0, dy: 8 },
    { t: 0x0c, a: 0x40, dx: 8, dy: 8 }, { t: 0x40, a: 0x10, dx: 16, dy: 8 } ],
    frames: [
      { name: 'A', tiles: [
        { t: 0x20, a: 0x50, dx: 0, dy: 0 }, { t: 0x10, a: 0x40, dx: 8, dy: 0 },
        { t: 0x15, a: 0x40, dx: 16, dy: 0 }, { t: 0x30, a: 0x10, dx: 0, dy: 8 },
        { t: 0x0c, a: 0x40, dx: 8, dy: 8 }, { t: 0x40, a: 0x10, dx: 16, dy: 8 } ] },
      { name: 'B', tiles: [
        { t: 0x20, a: 0x50, dx: 0, dy: 0 }, { t: 0x10, a: 0x40, dx: 8, dy: 0 },
        { t: 0x15, a: 0x40, dx: 16, dy: 0 }, { t: 0x40, a: 0x10, dx: 0, dy: 8 },
        { t: 0x0c, a: 0x40, dx: 8, dy: 8 }, { t: 0x30, a: 0x50, dx: 16, dy: 8 } ] },
      { name: 'C', tiles: [
        { t: 0x20, a: 0x50, dx: 0, dy: 0 }, { t: 0x10, a: 0x40, dx: 8, dy: 0 },
        { t: 0x15, a: 0x40, dx: 16, dy: 0 }, { t: 0x30, a: 0x50, dx: 0, dy: 8 },
        { t: 0x0c, a: 0x40, dx: 8, dy: 8 }, { t: 0x50, a: 0x10, dx: 16, dy: 8 } ] },
      { name: 'D', tiles: [
        { t: 0x20, a: 0x50, dx: 0, dy: 0 }, { t: 0x10, a: 0x40, dx: 8, dy: 0 },
        { t: 0x15, a: 0x40, dx: 16, dy: 0 }, { t: 0x50, a: 0x10, dx: 0, dy: 8 },
        { t: 0x0c, a: 0x40, dx: 8, dy: 8 }, { t: 0x30, a: 0x10, dx: 16, dy: 8 } ] } ],
    note: 't57 walker A/B/C/D; display order A->B->C->D; top row fixed $20/$50 $10/$40 $15/$40; bottom row A $30/$10 $0c/$40 $40/$10, B $40/$10 $0c/$40 $30/$50, C $30/$50 $0c/$40 $50/$10, D $50/$10 $0c/$40 $30/$10; raw dy7/8/9 OAM-row shear normalized to dy8' } },
  0x10: { dun: { sub: 0, w: 24, h: 24, tiles: [
    { t: 0x15, a: 0x00, dx: 0, dy: 7 }, { t: 0x10, a: 0x00, dx: 8, dy: 7 },
    { t: 0x20, a: 0x10, dx: 16, dy: 7 }, { t: 0x30, a: 0x10, dx: 0, dy: 16 },
    { t: 0x0c, a: 0x00, dx: 8, dy: 15 }, { t: 0x40, a: 0x10, dx: 16, dy: 16 } ],
    note: 't53 walker (frame B $50; same 3x2 component as $03); bottom-right alternates $50/$40 ~10f; bottom-left attr flips $10/$50; flip variant {50,0c,30}; static behind-BG 3x3 $19 block (attrs $20/$30, invisible on HW) excluded; converts $10->$11 ~f980; head roams -1px/f from spawn (dy7/dy15 = screen rounding)' } },
  0x55: { dun: { sub: 1, w: 16, h: 8, tiles: [
    { t: 0xd2, a: 0x5d, dx: 0, dy: 0 }, { t: 0xc2, a: 0x5d, dx: 8, dy: 0 } ],
    note: 'frame $c2/$d2; also $c0/$d0' } },
  0x59: { dun: { sub: 1, w: 16, h: 16, tiles: [
    { t: 0xee, a: 0x81, dx: 0, dy: 0 }, { t: 0xfc, a: 0x81, dx: 8, dy: 0 },
    { t: 0xef, a: 0x81, dx: 0, dy: 8 }, { t: 0xfd, a: 0x91, dx: 8, dy: 8 } ],
    note: 'frame A; frame B is $e9/$f9/$eb/$fb' } },
  0x5c: { dun: { sub: 0, w: 40, h: 16, tiles: [
    { t: 0xc9, a: 0x0c, dx: 0, dy: 0 }, { t: 0xcb, a: 0x0c, dx: 8, dy: 0 },
    { t: 0xd9, a: 0x0c, dx: 16, dy: 0 }, { t: 0xdb, a: 0x0c, dx: 24, dy: 0 },
    { t: 0xe9, a: 0x0c, dx: 32, dy: 0 }, { t: 0xca, a: 0x0c, dx: 0, dy: 8 },
    { t: 0xcc, a: 0x0c, dx: 8, dy: 8 }, { t: 0xda, a: 0x0c, dx: 16, dy: 8 },
    { t: 0xdc, a: 0x0c, dx: 24, dy: 8 }, { t: 0xea, a: 0x0c, dx: 32, dy: 8 } ],
    note: 'frame corners $c1/$d1/$c2/$d2; record also spawns $63 pairs' } },
  0x5e: { dun: { sub: 1, w: 24, h: 24, tiles: [
    { t: 0xc5, a: 0x11, dx: 0, dy: 8 },
    { t: 0xc0, a: 0x0d, dx: 8, dy: 0 }, { t: 0xc1, a: 0x0d, dx: 8, dy: 8 },
    { t: 0xc2, a: 0x0d, dx: 8, dy: 16 }, { t: 0xd0, a: 0x0d, dx: 16, dy: 0 },
    { t: 0xd1, a: 0x0d, dx: 16, dy: 8 }, { t: 0xd2, a: 0x0d, dx: 16, dy: 16 } ],
    note: 't4 (B6 native 12 recs) + converts to $02; X-flip variant d-col left c5 right (B6 attrs $4d/$51)' } },
  0x5e: { dun: { sub: 1, w: 24, h: 24, tiles: [
    { t: 0xc5, a: 0x11, dx: 0, dy: 8 },
    { t: 0xc0, a: 0x0d, dx: 8, dy: 0 }, { t: 0xc1, a: 0x0d, dx: 8, dy: 8 },
    { t: 0xc2, a: 0x0d, dx: 8, dy: 16 }, { t: 0xd0, a: 0x0d, dx: 16, dy: 0 },
    { t: 0xd1, a: 0x0d, dx: 16, dy: 8 }, { t: 0xd2, a: 0x0d, dx: 16, dy: 16 } ],
    note: 't4 (B6 native 12 recs) + converts to $02; X-flip variant d-col left c5 right (B6 attrs $4d/$51)' } },
  0x60: { dun: { sub: 1, w: 16, h: 24, tiles: [
    { t: 0xab, a: 0x0d, dx: 0, dy: 0 }, { t: 0xbb, a: 0x0d, dx: 8, dy: 0 },
    { t: 0xac, a: 0x0d, dx: 0, dy: 8 }, { t: 0xbc, a: 0x0d, dx: 8, dy: 8 },
    { t: 0xae, a: 0x1d, dx: 0, dy: 16 }, { t: 0xbe, a: 0x1d, dx: 8, dy: 16 } ] } },
  0x65: { dun: { sub: 1, w: 16, h: 8, tiles: [
    { t: 0xc9, a: 0x5d, dx: 0, dy: 0 }, { t: 0xd9, a: 0x5d, dx: 8, dy: 0 } ] } },
  0x67: { dun: { sub: 1, w: 16, h: 16, tiles: [
    { t: 0xe2, a: 0x8d, dx: 0, dy: 0 }, { t: 0xf2, a: 0x8d, dx: 8, dy: 0 },
    { t: 0xe0, a: 0x8d, dx: 0, dy: 8 }, { t: 0xf0, a: 0x8d, dx: 8, dy: 8 } ],
    note: 'frame B $e1/$f1; spawns $4b 2x2 ($35-$38, sub0)' } },
  0x6b: { dun: { sub: 1, w: 24, h: 16, tiles: [
    { t: 0xc5, a: 0x0d, dx: 0, dy: 0 }, { t: 0xd5, a: 0x0d, dx: 8, dy: 0 },
    { t: 0xe5, a: 0x0d, dx: 16, dy: 0 }, { t: 0xc6, a: 0x1d, dx: 0, dy: 8 },
    { t: 0xd6, a: 0x1d, dx: 8, dy: 8 }, { t: 0xe6, a: 0x1d, dx: 16, dy: 8 } ],
    note: 'converts to $02' } },
  0x6d: { dun: { sub: 1, w: 16, h: 16, tiles: [
    { t: 0xa4, a: 0x0d, dx: 0, dy: 0 }, { t: 0xb4, a: 0x0d, dx: 8, dy: 0 },
    { t: 0xa5, a: 0x1d, dx: 0, dy: 8 }, { t: 0xb5, a: 0x1d, dx: 8, dy: 8 } ] } },
  0x6f: { dun: { sub: 1, w: 16, h: 16, tiles: [
    { t: 0xa8, a: 0x4d, dx: 0, dy: 0 }, { t: 0xb8, a: 0x4d, dx: 8, dy: 0 },
    { t: 0xaa, a: 0x41, dx: 0, dy: 8 }, { t: 0xb9, a: 0x51, dx: 8, dy: 8 } ],
    note: 'alt corner $ba; converts to $02' } },
  0x71: { dun: { sub: 1, w: 16, h: 16, tiles: [
    { t: 0xc3, a: 0x0d, dx: 0, dy: 0 }, { t: 0xd3, a: 0x0d, dx: 8, dy: 0 },
    { t: 0xc4, a: 0x1d, dx: 0, dy: 8 }, { t: 0xd4, a: 0x1d, dx: 8, dy: 8 } ],
    note: 'alt top-right $e4; converts to $02' } },
  0x73: { dun: { sub: 1, w: 16, h: 16, tiles: [
    { t: 0xa2, a: 0x9d, dx: 0, dy: 0 }, { t: 0xb2, a: 0x9d, dx: 8, dy: 0 },
    { t: 0xa2, a: 0x0d, dx: 0, dy: 8 }, { t: 0xb2, a: 0x0d, dx: 8, dy: 8 } ],
    note: 'converts to $02' } },
  0x77: { dun: { sub: 1, w: 16, h: 16, tiles: [
    { t: 0xa8, a: 0x4d, dx: 0, dy: 0 }, { t: 0xb8, a: 0x4d, dx: 8, dy: 0 },
    { t: 0xa9, a: 0x5d, dx: 0, dy: 8 }, { t: 0xb9, a: 0x5d, dx: 8, dy: 8 } ],
    note: 'converts to $02' } },
  0x79: { dun: { sub: 1, w: 16, h: 16, tiles: [
    { t: 0xa0, a: 0x4d, dx: 0, dy: 0 }, { t: 0xb0, a: 0x4d, dx: 8, dy: 0 },
    { t: 0xa0, a: 0xdd, dx: 0, dy: 8 }, { t: 0xb0, a: 0xdd, dx: 8, dy: 8 } ],
    note: 'converts to $02' } },
  0x7b: { dun: { sub: 1, w: 16, h: 24, tiles: [
    { t: 0xab, a: 0x0d, dx: 0, dy: 0 }, { t: 0xbb, a: 0x0d, dx: 8, dy: 0 },
    { t: 0xac, a: 0x0d, dx: 0, dy: 8 }, { t: 0xbc, a: 0x0d, dx: 8, dy: 8 },
    { t: 0xad, a: 0x1d, dx: 0, dy: 16 }, { t: 0xbd, a: 0x1d, dx: 8, dy: 16 } ],
    note: 'converts to $02' } },
  0x7c: { dun: { sub: 0, w: 16, h: 16, tiles: [
    { t: 0xd8, a: 0x0c, dx: 0, dy: 0 }, { t: 0xc8, a: 0x0c, dx: 8, dy: 0 },
    { t: 0xd7, a: 0x0c, dx: 0, dy: 8 }, { t: 0xc7, a: 0x0c, dx: 8, dy: 8 } ],
    note: 't19 child: shown as the t19 marker (record $4f has no OAM)' } },
  0x7d: { dun: { sub: 1, w: 16, h: 16, tiles: [
    { t: 0xd8, a: 0xdd, dx: 0, dy: 0 }, { t: 0xc8, a: 0xdd, dx: 8, dy: 0 },
    { t: 0xd7, a: 0xdd, dx: 0, dy: 8 }, { t: 0xc7, a: 0xdd, dx: 8, dy: 8 } ],
    note: 't20 child: shown as the t20 marker (record $51 has no OAM)' } },
  0x81: { dun: { sub: 1, w: 16, h: 16, tiles: [
    { t: 0xf6, a: 0x5d, dx: 0, dy: 0 }, { t: 0xe6, a: 0x5d, dx: 8, dy: 0 },
    { t: 0xf7, a: 0x5d, dx: 0, dy: 8 }, { t: 0xe7, a: 0x5d, dx: 8, dy: 8 } ],
    note: 'frame B $e4/$e5/$f4/$f5; converts to $02' } },
  0x83: { dun: { sub: 1, w: 16, h: 8, tiles: [
    { t: 0xc6, a: 0x41, dx: 0, dy: 0 }, { t: 0xd6, a: 0x51, dx: 8, dy: 0 } ],
    note: 'alt right $d5; area-8 dormant, area-12 native' } },
  0x86: { dun: { sub: 1, w: 16, h: 16, tiles: [
    { t: 0xe4, a: 0x1d, dx: 0, dy: 0 }, { t: 0xf4, a: 0x1d, dx: 8, dy: 0 },
    { t: 0xe5, a: 0x1d, dx: 0, dy: 8 }, { t: 0xf5, a: 0x1d, dx: 8, dy: 8 } ],
    note: 'frame B $e0/$e1/$f0/$f1; converts to $02' } },
  0x89: { dun: { sub: 1, w: 24, h: 16, tiles: [
    { t: 0xeb, a: 0x01, dx: 0, dy: 0 }, { t: 0xfb, a: 0x01, dx: 8, dy: 0 },
    { t: 0xed, a: 0x11, dx: 16, dy: 0 }, { t: 0xec, a: 0x01, dx: 0, dy: 8 },
    { t: 0xfc, a: 0x01, dx: 8, dy: 8 }, { t: 0xee, a: 0x01, dx: 16, dy: 8 } ],
    note: 'converts to $02' } },
  0x8b: { dun: { sub: 1, w: 16, h: 16, tiles: [
    { t: 0xbc, a: 0x4d, dx: 0, dy: 0 }, { t: 0xac, a: 0x4d, dx: 8, dy: 0 },
    { t: 0xbe, a: 0x5d, dx: 0, dy: 8 }, { t: 0xae, a: 0x5d, dx: 8, dy: 8 } ],
    note: 'frame B bottom $af/$bf; converts to $02' } },
  0x8e: { dun: { sub: 0, w: 16, h: 16, tiles: [
    { t: 0xe9, a: 0x0c, dx: 0, dy: 0 }, { t: 0xf9, a: 0x0c, dx: 8, dy: 0 },
    { t: 0xeb, a: 0x1c, dx: 0, dy: 8 }, { t: 0xfb, a: 0x1c, dx: 8, dy: 8 } ],
    note: 'alt form $ee/$fc/$ef/$fd; brief $8f pre-form; converts to $02' } },
  0x91: { dun: { sub: 2, w: 16, h: 48, tiles: [
    { t: 0xb6, a: 0x42, dx: 0, dy: 0 }, { t: 0xc6, a: 0x42, dx: 8, dy: 0 },
    { t: 0xb7, a: 0x42, dx: 0, dy: 8 }, { t: 0xc7, a: 0x42, dx: 8, dy: 8 },
    { t: 0xb8, a: 0x42, dx: 0, dy: 16 }, { t: 0xc8, a: 0x42, dx: 8, dy: 16 },
    { t: 0xb9, a: 0x42, dx: 0, dy: 24 }, { t: 0xc9, a: 0x42, dx: 8, dy: 24 },
    { t: 0xbc, a: 0x42, dx: 0, dy: 32 }, { t: 0xcc, a: 0x42, dx: 8, dy: 32 },
    { t: 0xbd, a: 0x42, dx: 0, dy: 40 }, { t: 0xcd, a: 0x42, dx: 8, dy: 40 } ],
    note: 't32 column: shown as the t32 marker (record unmapped in area-9 RE)' } },
  0x25: { dun: null },
  0x35: { dun: { sub: 1, w: 16, h: 16, tiles: [
    { t: 0x60, a: 0x01, dx: 0, dy: 0 }, { t: 0x70, a: 0x01, dx: 8, dy: 0 },
    { t: 0x61, a: 0x01, dx: 0, dy: 8 }, { t: 0x71, a: 0x01, dx: 8, dy: 8 } ] } },
};

export function actorFor(isTank, type) {
  const t = type | 0;
  if (t < 0 || t > 127) return null;
  if (isTank) {
    if (t in TANK_TYPE_ACTOR) return TANK_TYPE_ACTOR[t];
    if (powerupSubtype(t) >= 0) return 0x23;
    return null;
  }
  if (powerupSubtype(t) >= 0) return 0x35;
  if (t in TYPE_ACTOR) return TYPE_ACTOR[t];
  return null;
}
export const ACTOR_SPRITE_NOTES = {
  0x5b: 'egg invisible until hatch (emits no OAM as $5b)',
  0x5a: 'live layout unobserved (8-sprite, state-dependent)',
  0x33: 't6 spawner: emits no OAM (still + drive to f2300); transient $34 (e7/f7 or e5/f5 pair)',
  0x5d: 't47: slots present, no OAM in still (2 snaps)',
  0x02: 't10 $02 slots emit no OAM (to f2300 + drive); marker shows the $3c pair (band-dependent)',
  0x4f: 'dungeon t19: $4f emits no OAM (f950-1550); visible as $7c children (marker shows $7c)',
  0x51: 'dungeon t20: $51 emits no OAM (f950-1550); visible as $7d children (marker shows $7d)',
  0x25: 'dungeon t42: slots present, no OAM f950-1550',
};
// Record types whose marker shows a DIFFERENT actor than actorFor names
// (all headless-proven 2026-11-28): the named actor stably emits no OAM but
// its slots stably show the visible form (spawner/child or band-dependent).
// Dungeon t32 B0-only (area 8); t19/t20 verified in native areas too (B6 area
// 14, B2 area 10). Overhead t10: $02 never shows to f2300+drive, $3c pair stable.
export const VISIBLE_AS = {
  tank: { 10: 0x3c },
  dun: { 19: 0x7c, 20: 0x7d, 32: 0x91 },
};
export function actorSpriteFor(isTank, type) {
  const mode = isTank ? 'tank' : 'dun';
  const t = type | 0;
  const vmap = VISIBLE_AS[mode];
  const a = vmap && t in vmap ? vmap[t] : actorFor(isTank, t);
  if (a == null) return undefined;
  const e = ACTOR_SPRITES[a];
  if (!e) return undefined;
  const s = e[mode];
  return s === undefined ? undefined : s;
}
export function liveSpriteSummary(isTank, type) {
  const mode = isTank ? 'tank' : 'dun';
  const t = type | 0;
  const vmap = VISIBLE_AS[mode];
  const va = vmap && t in vmap ? vmap[t] : null;
  const a = va == null ? actorFor(isTank, t) : va;
  if (a == null) return 'no actor (unmapped type)';
  const s = actorSpriteFor(isTank, t);
  if (s === undefined) {
    const n = ACTOR_SPRITE_NOTES[a];
    return 'actor $' + a.toString(16) + ' live unobserved' + (n ? ' (' + n + ')' : '');
  }
  if (s === null) return ACTOR_SPRITE_NOTES[a] || ('actor $' + a.toString(16) + ' emits no OAM');
  const tiles = s.tiles.map(function (e) { return '$' + e.t.toString(16); }).join(',');
  let r = s.tiles.length + 'spr ' + tiles + ' sub' + s.sub + ' ' + s.w + 'x' + s.h;
  if (va != null) {
    const ra = actorFor(isTank, t);
    r += ra == null ? ' (record unmapped; shown: $' + va.toString(16) + ')' : ' (record $' + ra.toString(16) + ' has no OAM; shown: $' + va.toString(16) + ')';
  }
  if (s.note) r += ' [' + s.note + ']';
  return r;
}


// ---- 6.1b: per-type stat table (bank6, overhead areas) ----
// 30 entries x 4 bytes at CPU $A36A (bank-rel $236A), ends $A3E1; code
// resumes $A3E2 (JMP $A40A). Proven headless (verify-pack-6.1b, 25 green):
// byte0 = max HP (slot $040D), byte1 = contact/attack damage ($44 -> $7E
// grid, D697 subtract; $40 = L898D fallback constant, not table-driven).
// statidx = record type for types 0-29 EXCEPT type1->e2 (shares actor $59
// with type2); types 30+ have no entry (HP stays $20 spawn default).
// Tank areas (bank4 actors) do NOT use this table (6.1c: $B326 table).
export const STAT_BANK = 6;
export const STAT_TABLE_CPU = 0xA36A;
export const STAT_TABLE_REL = 0x236A;
export const STAT_ENTRY_LEN = 4;
export const STAT_COUNT = 30;
export function statIdxFor(type) {
  if (type === 1) return 2;
  if (type >= 0 && type < STAT_COUNT) return type;
  return -1;
}
export function statByteRel(idx, field) {
  return STAT_TABLE_REL + idx * STAT_ENTRY_LEN + field;
}
// ---- P3c: per-type attribute read/serialize (bank-6 stat table) ----
// Table: 30 entries x 4 bytes at STAT_TABLE_REL; byte0 = max HP, byte1 =
// damage; bytes 2-3 UNIDENTIFIED (never written by the editor). Overhead
// areas only (bank6 actor inits); tank areas use bank-4 actors (6.1c closed).
// edited: {idx: {hp?, dmg?}} with integers 0-255. No-op serializes
// byte-identical (base = active pack bytes, so prior custom edits survive).
export function getStatEntry(bank6, idx) {
  if (!(bank6 instanceof Uint8Array) || bank6.length !== BANK_SIZE) return null;
  if (!(idx >= 0 && idx < STAT_COUNT && (idx | 0) === idx)) return null;
  const o = statByteRel(idx, 0);
  return { hp: bank6[o], dmg: bank6[o + 1] };
}
export function serializeStats(bank6, edited) {
  const errors = [];
  if (!(bank6 instanceof Uint8Array) || bank6.length !== BANK_SIZE) {
    return { ok: false, errors: ['bad-bank6'] };
  }
  const out = new Uint8Array(BANK_SIZE);
  out.set(bank6);
  const keys = Object.keys(edited || {});
  for (let i = 0; i < keys.length; i++) {
    const idx = +keys[i];
    if (!(idx >= 0 && idx < STAT_COUNT && (idx | 0) === idx)) {
      errors.push(keys[i] + ':bad-idx');
      continue;
    }
    const e = edited[keys[i]] || {};
    const fields = [['hp', 0], ['dmg', 1]];
    for (let f = 0; f < fields.length; f++) {
      const v = e[fields[f][0]];
      if (v === undefined) continue;
      if (!Number.isInteger(v) || v < 0 || v > 255) {
        errors.push(keys[i] + ':' + fields[f][0] + '-range');
        continue;
      }
      out[statByteRel(idx, fields[f][1])] = v;
    }
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], bytes: out };
}
// ---- 6.1c: tank-side stat table (bank4, tank areas) ----
// 16 entries x 4 bytes at CPU $B326 (bank-rel $3326), ends $B366; code
// resumes JMP $B392. Proven headless (verify-pack-6.1c, 21 green):
// byte0 = max HP (matches alone-method sweep 16/16), byte1 = shot/ranged
// damage (walk-right run: control hits 16/16/16 -> patched e1.byte1 48
// gives 16/48/16 at identical frames; first hit is CONTACT on a separate
// fixed path, T1 = 16 regardless of byte1). Bytes 2-3 UNIDENTIFIED (never
// written). statidx = record type for types 0-15; types 16-31 are empty
// (actor 01, no entry), 32+ are special (egg/powerup/splitter/boss/
// dormant -- HP from other paths; T49 boss HP = $80, source unknown).
export const TANK_STAT_BANK = 4;
export const TANK_STAT_TABLE_CPU = 0xB326;
export const TANK_STAT_TABLE_REL = 0x3326;
export const TANK_STAT_ENTRY_LEN = 4;
export const TANK_STAT_COUNT = 16;
export function tankStatIdxFor(type) {
  if (type >= 0 && type < TANK_STAT_COUNT) return type;
  return -1;
}
export function tankStatByteRel(idx, field) {
  return TANK_STAT_TABLE_REL + idx * TANK_STAT_ENTRY_LEN + field;
}
// edited: {idx: {hp?, dmg?}} with integers 0-255. No-op serializes
// byte-identical (base = active pack bytes, so prior custom edits survive).
export function getTankStatEntry(bank4, idx) {
  if (!(bank4 instanceof Uint8Array) || bank4.length !== BANK_SIZE) return null;
  if (!(idx >= 0 && idx < TANK_STAT_COUNT && (idx | 0) === idx)) return null;
  const o = tankStatByteRel(idx, 0);
  return { hp: bank4[o], dmg: bank4[o + 1] };
}
export function serializeTankStats(bank4, edited) {
  const errors = [];
  if (!(bank4 instanceof Uint8Array) || bank4.length !== BANK_SIZE) {
    return { ok: false, errors: ['bad-bank4'] };
  }
  const out = new Uint8Array(BANK_SIZE);
  out.set(bank4);
  const keys = Object.keys(edited || {});
  for (let i = 0; i < keys.length; i++) {
    const idx = +keys[i];
    if (!(idx >= 0 && idx < TANK_STAT_COUNT && (idx | 0) === idx)) {
      errors.push(keys[i] + ':bad-idx');
      continue;
    }
    const e = edited[keys[i]] || {};
    const fields = [['hp', 0], ['dmg', 1]];
    for (let f = 0; f < fields.length; f++) {
      const v = e[fields[f][0]];
      if (v === undefined) continue;
      if (!Number.isInteger(v) || v < 0 || v > 255) {
        errors.push(keys[i] + ':' + fields[f][0] + '-range');
        continue;
      }
      out[tankStatByteRel(idx, fields[f][1])] = v;
    }
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], bytes: out };
}
// Empirical tank type->actor map (area-0 alone-method sweep, all 64 types,
// determinism x2; slot8 read at warp+250). Single-actor entries below;
// specials: 8:0x38 plus 4x 0x4F spawner children, 32:0x5B egg,
// 33-41:0x23 powerup (subtype = type-33 in slot byte10, see
// powerupSubtype), 48:0x74 PAIR (splitter, two spawns one record),
// 49:0x63 boss (HP $80, source unknown, NOT table-driven).
export const TANK_TYPE_ACTOR = {
  1: 0x27, 2: 0x2A, 5: 0x31, 6: 0x33, 8: 0x38, 9: 0x3A, 10: 0x02,
  11: 0x3E, 12: 0x40, 13: 0x42, 14: 0x45, 15: 0x47, 32: 0x5B,
  46: 0x5B, 47: 0x5D, 48: 0x74, 49: 0x63, 53: 0x6A, 54: 0x6C,
  56: 0x70, 57: 0x72, 58: 0x74, 62: 0x4F,
};
// Tank types that trap at activation (deterministic x2) or yield no actor:
// 16-31 empty (actor 01); 43/45/63 dormant-forever (actor 00, HP $20
// spawn default). Validity proven area-0 only -- editor must validate
// types per area before packing.
export const TANK_TRAP_TYPES = new Set([
  0, 3, 4, 7, 42, 44, 50, 51, 52, 55, 59, 60, 61,
]);
export const TANK_DORMANT_TYPES = new Set([43, 45, 63]);
export function tankEmptyType(type) {
  return type >= 16 && type <= 31;
}
// Empirical type->actor map (area-9 overhead sweep, 64 values; trap +
// no-actor outcomes excluded -- editor must validate per area before pack).
export const TYPE_ACTOR = {
  0: 0x55, 1: 0x59, 2: 0x59, 3: 0x5C, 4: 0x5E, 5: 0x60, 6: 0x63, 7: 0x65,
  8: 0x67, 10: 0x6B, 11: 0x6D, 12: 0x6F, 13: 0x71, 14: 0x73, 16: 0x77,
  17: 0x79, 18: 0x7B, 19: 0x4F, 20: 0x51, 22: 0x81, 23: 0x83, 24: 0x86,
  26: 0x89, 27: 0x8B, 28: 0x8E, 32: 0x32, 42: 0x25, 43: 0x27, 44: 0x29,
  53: 0x10, 55: 0x60, 57: 0x03, 58: 0x86, 62: 0x86,
};
// Types 33-41 -> actor 0x35 (powerup, subtype = type-33 in slot byte10).
export function powerupSubtype(type) {
  return type >= 33 && type <= 41 ? type - 33 : -1;
}
// Types that trap (area-9, activation-time, deterministic x2) or yield no
// actor (00 empty / 01 dormant-forever). Do not pack without per-area proof.
export const INVALID_TYPES = new Set([
  9, 15, 21, 25, 29, 30, 31, 45, 46, 47, 48, 49, 50, 51, 52, 54, 56,
  59, 60, 61, 63,
]);

// ---- 6.3: tank boss linkage (boss egg type $20, kill chain, $03FB bits) ----
// One type-$20 record per tank area (static ROM census, all 8 areas). In
// 7/8 areas it is proven to spawn actor $5B (boss egg) when in the camera
// band (A0/A1/A2/A3/A4/A7 headless, verify-pack-6.3; A5 needs stacking onto
// an active spawner; A6 honest-open: warp_raw(6) traps on stock and the
// cooked-warp spawn trajectory never covers its egg, so A6 rests on the
// static unique-type fact + the 7-area pattern).
// Chain (bank4): $20 -> $5B egg -> per-frame $51 countdown (~192f, set $C0
// on spawn while boss alive) -> morph to the area boss (observed A0->0x63,
// A5->0x5F; L9FE6 table reads 62 5E 60 5C 64 5E 5C 66, i.e. observed = table
// +1, micro-item open). Killing the boss (HP->0) runs A07B: $03FD counts to
// $80, then LA100 sets the $03FB area bit (LBF8A masks 01..80) + actor $5A;
// re-entering then spawns $68/$6A ($68 if area==7), or jumps LC14A/D804 when
// the $03FC area bit is set ($03FC is normally $00: sole direct writer is
// new-game clear; gameplay sets bits via the hidden jsr-A072/ora/sta $03FC
// setter after L9FE6; readers in prg4/6/7 gate upgrades/variants).
// C742/LC76A picks the area-7/15 variant (boss bit7: level $0A else table
// 05 03 06 04 07 03 04 09); door-path only, static-proven, no headless door
// driver exists so dynamic is open. Editor rule: NEVER delete/retype/move
// the boss record far (kill sets $03FB; the egg needs its camera band: CA89
// 28/27px gate, $8E cursor is scratch and raw warps do not reset it).
export const BOSS_TYPE = 0x20;
export const BOSS_REC = { A0: 29, A1: 125, A2: 164, A3: 3, A4: 186, A5: 19, A6: 42, A7: 122 };
export function isBossRecord(key, idx) {
  return BOSS_REC[key] === idx;
}
export function areaBitFor(area) {
  return 1 << (area & 7);
}

// ---- P3b: add/remove records via compacting rebuild (zero-sum bank) ----
// Bank 3 spawn region is EXACTLY full: triplets + arrays pack [0x219B,
// 0x3CA5) contiguously with zero slack (measured 2026-11-24: arrays need
// 6826 + triplets 96 = region 6922). The tail [0x3CA5,0x4000) is live
// code/data and the gap [0x2194,0x219B) is live bytes, so growth is strictly
// zero-sum: every added record (+3 bytes: type+x+y) must be funded by
// removals. (Candidate future space: 79x-FF run at 0x3F93 -- UNPROVEN, do
// not use without reference analysis.)
// rebuildSpawns lays triplets + arrays out compactly from TRIS_BASE in ROM
// order (SUB_KEYS order == triplet order, verified). The A174 list table
// stays FIXED (entries rewritten to the new triplet addresses); each
// triplet's 3 array pointers are rewritten. Shrinks leave dead bytes before
// ARRAY_END (unreferenced). Stock-with-no-edits rebuilds byte-identical.
// Invariants: types <0x80, terminator FF, non-empty, exactly one type-20
// per TANK list (boss census -- removing/retyping the boss fails loudly).
// BOSS_REC indices are STOCK-layout-only; after structural edits locate the
// boss dynamically (the single 0x20 in a tank list).
export const TABLE_REL = 0x2174;
export const TRIS_BASE = 0x219B;
export const ARRAY_END = 0x3CA5;
export const TRIPLET_BYTES = 96;
function normArr(a) {
  if (a instanceof Uint8Array) return a.slice();
  if (Array.isArray(a)) return Uint8Array.from(a.map(function (v) { return v & 0xFF; }));
  return null;
}
export function spawnBudget(parsed, edited) {
  if (!parsed || !parsed.ok) return { ok: false, free: 0 };
  var byKey = {};
  for (var i = 0; i < parsed.lists.length; i++) byKey[parsed.lists[i].key] = parsed.lists[i];
  var need = TRIPLET_BYTES;
  for (var k = 0; k < SUB_KEYS.length; k++) {
    var L = byKey[SUB_KEYS[k]];
    if (!L) return { ok: false, free: 0 };
    var e = (edited && edited[SUB_KEYS[k]]) || {};
    var x = e.xs ? normArr(e.xs) : null;
    var n = x ? x.length : L.n;
    need += (n + 1) + n + n;
  }
  var cap = ARRAY_END - TRIS_BASE;
  return { ok: true, free: cap - need, cap: cap, need: need };
}
export function rebuildSpawns(parsed, edited) {
  var errors = [];
  if (!parsed || !parsed.ok || !(parsed.bytes instanceof Uint8Array)) {
    return { ok: false, errors: ['bad-parsed'] };
  }
  var byKey = {};
  for (var i = 0; i < parsed.lists.length; i++) byKey[parsed.lists[i].key] = parsed.lists[i];
  if (edited) for (var uk of Object.keys(edited)) {
    if (!byKey[uk]) errors.push(uk + ':bad-key');
  }
  var specs = [];
  for (var s = 0; s < SUB_KEYS.length; s++) {
    var key = SUB_KEYS[s];
    var L = byKey[key];
    if (!L) { errors.push(key + ':missing-list'); continue; }
    var e = (edited && edited[key]) || {};
    var t = e.types ? normArr(e.types) : L.types.slice();
    var x = e.xs ? normArr(e.xs) : L.xs.slice();
    var y = e.ys ? normArr(e.ys) : L.ys.slice();
    if (!t || !x || !y) { errors.push(key + ':bad-arrays'); continue; }
    if (t.length !== x.length + 1 || x.length !== y.length) {
      errors.push(key + ':len-mismatch');
      continue;
    }
    var n = x.length;
    if (n <= 0) { errors.push(key + ':empty-list'); continue; }
    var bad = false;
    for (var j = 0; j < n; j++) {
      if (t[j] >= 0x80) { errors.push(key + ':type-control-byte:' + j); bad = true; break; }
    }
    if (bad) continue;
    if (t[n] !== 0xFF) { errors.push(key + ':terminator-not-FF'); continue; }
    if (key[0] === 'A') {
      var bosses = 0;
      for (var bi = 0; bi < n; bi++) if (t[bi] === BOSS_TYPE) bosses++;
      if (bosses !== 1) { errors.push(key + ':boss-count=' + bosses); continue; }
    }
    specs.push({ key: key, idx: s, n: n, t: t, x: x, y: y });
  }
  if (errors.length) return { ok: false, errors: errors };
  var need = TRIPLET_BYTES;
  for (var q = 0; q < specs.length; q++) need += (specs[q].n + 1) + specs[q].n + specs[q].n;
  var cap = ARRAY_END - TRIS_BASE;
  if (need > cap) {
    return { ok: false, errors: ['over-budget:' + (need - cap)] };
  }
  var out = new Uint8Array(BANK_SIZE);
  out.set(parsed.bytes);
  var setU16 = function (o, v) { out[o] = v & 0xFF; out[o + 1] = (v >> 8) & 0xFF; };
  var cur = TRIS_BASE;
  for (var w = 0; w < specs.length; w++) {
    var sp = specs[w];
    var tri = cur, tb = tri + 6, xb = tb + sp.n + 1, yb = xb + sp.n;
    out.set(sp.t, tb);
    out.set(sp.x, xb);
    out.set(sp.y, yb);
    setU16(tri, CPU_BASE + tb);
    setU16(tri + 2, CPU_BASE + xb);
    setU16(tri + 4, CPU_BASE + yb);
    setU16(TABLE_REL + sp.idx * 2, CPU_BASE + tri);
    cur = yb + sp.n;
  }
  return { ok: true, errors: [], bytes: out };
}
// ---- editor-gap batch: pure spawn-type validation (no DOM) ----
// Closes the 6.1 per-area-validation follow-up for proven-harmful types.
// Trap sets are proven in area-0 (tank) / area-9 (overhead) only; unmapped
// types pass with warn (validity elsewhere NOT proven, needs per-area proof).
export function spawnTypeAllowed(isTank, type) {
  const t = type | 0;
  if (t < 0 || t > 127) return { ok: false, reason: "range" };
  if (isTank) {
    if (TANK_TRAP_TYPES.has(t)) return { ok: false, reason: "trap" };
    if (t === 32) return { ok: true, warn: "boss" };
    if (TANK_DORMANT_TYPES.has(t)) return { ok: true, warn: "dormant" };
    if (tankEmptyType(t)) return { ok: true, warn: "empty" };
    if (!(t in TANK_TYPE_ACTOR) && powerupSubtype(t) < 0) return { ok: true, warn: "unmapped" };
    return { ok: true };
  };
  if (INVALID_TYPES.has(t)) return { ok: false, reason: "trap" };
  if (powerupSubtype(t) >= 0) return { ok: true };
  if (!(t in TYPE_ACTOR)) return { ok: true, warn: "unmapped" };
  return { ok: true };
}
