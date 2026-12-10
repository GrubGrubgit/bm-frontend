// src/pack/ngcine.js -- NG cinema triple pool (bank 4). Pure model, no DOM.
//
// RE ground truth (device probes 2026-12-10, lift bank4 + live boot-cinema):
// - Cinema palettes are staged per scene by the bank4 script engine: 8
//   triple-selectors in RAM $038C (filled from the cinema script stream via
//   win_L867F; $038B = per-scene fill byte, also script-set: 01 scene B,
//   02 scene C, 0f scenes D/E) select 8 subpalette triples (bg0-3, sp0-3)
//   from a 120-triple pool @bank4 0x8BB8 (360B, 0x8BB8-0x8D1F, every byte
//   <0x40 on both ROMs incl. redux, identical). b4_L8340 stages them to the
//   $03A3+ palette shadow (X=0 bg pass, X=0x11 sp pass, X&3 strided dests),
//   win_L822F uploads the shadow to PPU pal RAM (ground truth).
// - Selector k (bit7 = pool bank): triple index = (k&0x7F) + (k&0x80?85:0).
//   ptr0 base (Y=0 path) = pool triple 0 @0x8BB8 (Lo/Hi $8BB4/$8BB5); ptr1
//   base (Y=2 path) = pool triple 85 @0x8CB7 (Lo/Hi $8BB6/$8BB7).
//   Valid k: k<0x80 always (idx<128, pool has 120: k<120 used in practice)
//   or 0x80<=k<0xA3 (idx 85..119). k>=0xA3 indexes past the pool (OPEN:
//   never staged by any observed scene; editor rejects).
// - Boot-cinema scenes (no pads, PPU pal RAM ground truth, det-x2; full
//   survey in work/ng-cine-survey.log): A (f1400-1800, animated selectors)
//   -> B (f1850-2150, sels [0,1,2,3,5,4,0,0] fill 01, == old row0) -> C
//   (f2200-3100, sels [0,3,0x96,0,5,0x11,0x1b,0x96] fill 02) -> blank
//   (f3150-3200, all 0f transition) -> D (f3300-3950, sels
//   [0,18,19,20,21,0,0,0] fill 0f) -> E (f4000+, sels [0,14,0,0,15,0,0,0]
//   fill 0f). All 32 scene subpalettes == pool triples at selector index
//   (live-proven). Scene A selectors animate (mid-fill samples); pins use
//   stable scenes B-E only.
// - Script engine internals stay OPEN (scene table @0x8EE0 entry = script
//   ptr via L80BE, script bytes @~0x8FFC+, jump table @0x8EA0, $0388 scene
//   counter, win_LBF98 gfx upload): code, not asset tables. The editable
//   asset is the pool (value-edits only, same discipline as ngpal/fqpal).
// - Pack shape: value-edits only (in-place 1B diffs over bank 4).
//   Slot maximum: pool byte <0x40 (palette).
export const NGCINE_BANK = 4;
export const NGCINE_POOL_OFF = 0xBB8;
export const NGCINE_TRIPLES = 120;
export const NGCINE_POOL_LEN = 360;
export function isSafeCineByte(v) {
  v |= 0;
  return v >= 0 && v < 0x40;
}
export function cineTripleIdx(k) {
  k |= 0;
  return (k & 0x7F) + ((k & 0x80) ? 85 : 0);
}
export function isSafeCineSel(k) {
  k |= 0;
  if (k < 0 || k > 255) return false;
  return cineTripleIdx(k) < NGCINE_TRIPLES;
}
function needBank4(bank4) {
  return bank4 instanceof Uint8Array && bank4.length === 16384;
}
export function parseCine(bank4) {
  const errors = [];
  if (!needBank4(bank4)) return { ok: false, pool: null, errors: ['ngcine:need-16K'] };
  const pool = Array.from(bank4.slice(NGCINE_POOL_OFF, NGCINE_POOL_OFF + NGCINE_POOL_LEN));
  for (let i = 0; i < NGCINE_POOL_LEN; i++) if (!isSafeCineByte(pool[i])) errors.push('pool:' + i);
  if (errors.length) return { ok: false, pool: null, errors };
  return { ok: true, pool, errors };
}
export function serializeCine(pool) {
  if (!Array.isArray(pool) || pool.length !== NGCINE_POOL_LEN) throw new Error('ngcine:count');
  const out = new Uint8Array(NGCINE_POOL_LEN);
  for (let i = 0; i < NGCINE_POOL_LEN; i++) {
    const v = pool[i] | 0;
    if (!isSafeCineByte(v)) throw new Error('ngcine:byte:' + i);
    out[i] = v;
  }
  return out;
}
export function cineTriple(pool, idx) {
  const o = (idx | 0) * 3;
  return [pool[o], pool[o + 1], pool[o + 2]];
}
// Observed boot-cinema scene goldens (selectors + fill; pools supply triples).
export const NGCINE_SCENES = {
  B: { sels: [0, 1, 2, 3, 5, 4, 0, 0], fill: 0x01 },
  C: { sels: [0, 3, 0x96, 0, 5, 0x11, 0x1b, 0x96], fill: 0x02 },
  D: { sels: [0, 18, 19, 20, 21, 0, 0, 0], fill: 0x0f },
  E: { sels: [0, 14, 0, 0, 15, 0, 0, 0], fill: 0x0f },
};
// Full 32B staged palette for a scene (slot0 = fill), like areaCanonical32.
export function cineScene32(pool, sceneKey) {
  const sc = NGCINE_SCENES[sceneKey];
  const out = new Uint8Array(32);
  for (let k = 0; k < 8; k++) {
    const t = cineTriple(pool, cineTripleIdx(sc.sels[k]));
    const o = k < 4 ? k * 4 : 16 + (k - 4) * 4;
    out[o] = sc.fill; out[o + 1] = t[0]; out[o + 2] = t[1]; out[o + 3] = t[2];
  }
  return out;
}
export function ngCineRole() {
  return 'cinema pool (proven live: scenes B-E)';
}
