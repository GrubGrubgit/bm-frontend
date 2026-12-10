// RE ground truth (device probes 2026-12-10, lift bank4 + live boot + fetch tracer):
// - Scene entry b4_L80BE (A=scene, ASL A, X=A): $0A=RD($8EE0+X), $0B=RD($8EE1+X)
//   = LE script word ptr; clears $0304/$0303/$0301/$0302/$0305/$030A/$0313/$030C/
//   $031D; JSR L8328(A=$0F); then the L80EC per-frame task loop (JSR L823B frame
//   counter; $0305->L87A0 countdown task; $030A->L880F; $0313/$030C gfx uploads).
// - Scene table @bank4 $8EE0: 14 word entries scenes 0-13, strictly increasing
//   (scripts contiguous): 8EFC 91D7 93B1 9606 99E7 9A21 9C40 9CE8 9D52 9F5B A14F
//   A254 A78F A7BB. Entries 14-15 ($00EF $1E05) INVALID (not scenes). Redux-identical.
// - Boot (no pads) runs scene 0 ONLY: L80BE fires once (f2, $0A/$0B=$FC/$8E);
//   689-fetch tracer log covers script $8EFC->$91AD by f4600 (scene E still
//   running; scene-1 ptr $91D7 not yet reached). Boot A-E are L83CA steps WITHIN
//   scene 0 ($0388 segment counter: reset 0 by L83CA, INC per palette command).
// - Stepper b4_entry_83F5: B=fetch(($0A)+Ycursor $0304, $0B++ on Y-wrap); X=B+1
//   then X=B&$3F; A=B&$C0: CMP $40, BCC->L840A X-chain (bytes $00-$3F: L86C1/
//   L8301/L841C+L86D2/L8430->L868D palette/L8439/L844C($0600=fetch)/L8454($E8)/
//   L8470/L847E/L8484/L8499($038B fill)/L84B2->L84E7(8 sels)); else L852A:
//   CMP $80, BCS->L8572($033C=X, L8584 $0390 + L8591 OAM x$033C + L85EB), else
//   A=X: zero->L8192(PPU), nonzero->L8537($0336=X, fill->$038B, 3 sels->$038D-8F,
//   vec->($E4)=[$8EA0+vec*2], gfx, LBF98 banked upload).
// - $8EA0 (64B=32 words, redux-identical): RAM $2xxx staging-data pointers for
//   LBF98 uploads (NOT code, NOT ROM). $88AF (32B, redux-identical): identity
//   00-1F, no-op map for the L868D palette index (byte>>2)&$1F.
// - Pinned stream facts (scene-0 offsets from $8EFC, zero-byte surgery,
//   trap-free, det-x2 in verifier): off146=scene-B fill ($01); off147/148/149=
//   scene-B sels 1,2,3 ($01,$02,$03->$038D-38F); off210=scene-C wait ($FF, ->0
//   skips to scene-D palette by f2300). off145 ($41)/off152 ($82): command
//   reroutes, chaotic but trap-free. off215 ($FF): load-bearing, zero TRAPS.
// - Redirect survey (entry0->scene-k ptr, boot 4600f, ALL trap-free, DISTINCT
//   palettes): s4 loops 58B x~8, s6 partial repeats, s9 500B, s12 44B x~19,
//   s13 30B x~7 (end $A7D9 = ff-RLE-data start). Gaps (s0/s1/s2/s3/s5/s8/s11
//   ends before next ptr) = scripts unfinished in the 4600f window or ended.
// - Pack shape: value-edits only (in-place 1B diffs over bank 4). Table slots:
//   ptr $8000-$BFFF. Script bytes: any 00-FF (editor warns on $FF-wait bytes).
// src/pack/ngscene.js -- NG cinema scene table + script ranges (bank 4).
// Pure model, no DOM.
export const NGSCENE_BANK = 4;
export const NGSCENE_TAB_OFF = 0xEE0;
export const NGSCENE_TAB_LEN = 28;
export const NGSCENE_N = 14;
export const NGSCENE_END = 0x27D9;
export const NGSCENE_VEC_OFF = 0xEA0;
export const NGSCENE_VEC_LEN = 64;
export const NGSCENE_IDT_OFF = 0x8AF;
export const NGSCENE_IDT_LEN = 32;
export const NGSCENE_TAB_GOLD = 'fc8ed791b1930696e799219a409ce89c529d5b9f4fa154a28fa7bba7ef00051e';
export const NGSCENE_VEC_GOLD = '8020002180224024c420d021ce210c210821482100258024002404214825142114250a21c0208024cc25c02408258c229821cc24a421c02104250c250a254c21';
export const NGSCENE_CONSUMED = ['91ad','93a8','94ca','9716','9a21','9c0f','9ce8','9d52','9f3e','a14f','a254','a358','a7bb','a7d9'];
export function isScenePtr(a) {
  a |= 0;
  return a >= 0x8000 && a < 0xC000;
}
export function parseScenes(bank4) {
  const errors = [];
  if (!(bank4 instanceof Uint8Array) || bank4.length !== 16384)
    return { ok: false, ptrs: null, errors: ['ngscene:need-16K'] };
  const ptrs = [];
  for (let i = 0; i < NGSCENE_N; i++) {
    const a = bank4[NGSCENE_TAB_OFF + 2 * i] | (bank4[NGSCENE_TAB_OFF + 2 * i + 1] << 8);
    ptrs.push(a);
    if (!isScenePtr(a)) errors.push('ptr' + i);
    if (i && a <= ptrs[i - 1]) errors.push('order' + i);
  }
  if (errors.length) return { ok: false, ptrs: null, errors };
  return { ok: true, ptrs, errors };
}
export function sceneRangeBank(ptrs, i) {
  const s = (ptrs[i] | 0) - 0x8000;
  const e = (i + 1 < NGSCENE_N) ? ((ptrs[i + 1] | 0) - 0x8000) : NGSCENE_END;
  return [s, e];
}
export function serializeSceneTable(ptrs) {
  if (!Array.isArray(ptrs) || ptrs.length !== NGSCENE_N) throw new Error('ngscene:count');
  const out = new Uint8Array(NGSCENE_TAB_LEN);
  for (let i = 0; i < NGSCENE_N; i++) {
    const a = ptrs[i] | 0;
    if (!isScenePtr(a)) throw new Error('ngscene:ptr' + i);
    out[2 * i] = a & 0xFF; out[2 * i + 1] = (a >> 8) & 0xFF;
  }
  return out;
}
export function ngSceneRole() {
  return 'cinema scenes (proven live: table + redirects + stream pins)';
}
