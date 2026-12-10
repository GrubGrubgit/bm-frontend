// src/pack/ngspawn.js -- NG bank3 seed->spawn pointer table ($877D, 85 entries).
// RE ground truth (lift bank3 + live probe 2026-12-10): b3_entry_8000 slot loop
// (X=5..0): Y=[$0600+X]; 0=skip; $25=clear-path ($40 to $06C7..$06D6 + slot
// clear); else spawn path win_L8243: WR $F0/$F1=[$877D+Y] with Y=(seed-1)*2,
// then L825A stream parse (L8266 consumes 3B rec chunks -> $0627/$0628/$062C/
// $0630/$0607+X; L82AC bit-shifts into $0606; L82B9 ANDs rec[5] w/ $CF; L82CD
// indirects through ($F4)). Table index i <-> kind k=i+1; all 85 in-bank
// $8000-$BFFF, identical both ROMs incl. redux. Records are variable-length
// stream programs: POINTER edits only (kind3<->kind4 swap proven live); record
// bodies are READ-ONLY preview (stream language OPEN).
// Pure model, no DOM.
export const NGSPAWN_BANK = 3;
export const NGSPAWN_TAB_OFF = 0x77D;
export const NGSPAWN_N = 85;
export const NGSPAWN_TAB_LEN = 170;
export const NGSPAWN_END = 0x8827;
export const NGSPAWN_TAB_GOLD = '70bf2b884488088bcb8d7a8ff391738f738f738f9494d596738f4ab9ccb751b661b6cbb6f8b637b76cb7b5b742b6dbb7f3b72ab851b865b8b2b8efb8738f21b95fb998b934bacdba278853a1ae9a029ee1a04f9fbc9fb19e68ad79a3f8a5e9a611a8d099a7a98aaa40bb03bb29bbf4ba5fbb738f80bb738f51bba9bbe3bb05bc18bc4bbc76bc738f738f44be5fbe4bae4baea2aee9afc7b244b499b52b882b882b882b882b882b882b88';
export function isSpawnPtr(a) {
  a |= 0;
  return a >= 0x8000 && a < 0xC000;
}
export function parseSpawns(bank3) {
  const errors = [];
  if (!(bank3 instanceof Uint8Array) || bank3.length !== 16384)
    return { ok: false, ptrs: null, errors: ['ngspawn:need-16K'] };
  const ptrs = [];
  for (let i = 0; i < NGSPAWN_N; i++) {
    const a = bank3[NGSPAWN_TAB_OFF + 2 * i] | (bank3[NGSPAWN_TAB_OFF + 2 * i + 1] << 8);
    ptrs.push(a);
    if (!isSpawnPtr(a)) errors.push('ptr' + i);
  }
  if (errors.length) return { ok: false, ptrs: null, errors };
  return { ok: true, ptrs, errors };
}
export function serializeSpawnTable(ptrs) {
  if (!Array.isArray(ptrs) || ptrs.length !== NGSPAWN_N) throw new Error('ngspawn:count');
  const out = new Uint8Array(NGSPAWN_TAB_LEN);
  for (let i = 0; i < NGSPAWN_N; i++) {
    const a = ptrs[i] | 0;
    if (!isSpawnPtr(a)) throw new Error('ngspawn:ptr' + i);
    out[2 * i] = a & 0xFF; out[2 * i + 1] = (a >> 8) & 0xFF;
  }
  return out;
}
export function spawnRecPreview(bank3, ptr) {
  const bo = (ptr | 0) - 0x8000;
  if (!(bank3 instanceof Uint8Array) || bo < 0 || bo + 8 > bank3.length) return null;
  return bank3.slice(bo, bo + 8);
}
export function ngSpawnRole() {
  return 'kind->record pointers (proven live: per-seed fetch + swap redirect)';
}
