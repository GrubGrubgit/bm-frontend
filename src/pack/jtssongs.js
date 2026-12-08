// src/pack/jtssongs.js -- JTS song tables (pointer-remap editor model, BM/NG parity).
//
// S7 CLOSED 2026-12-10 (device probes on stock ROM, trap-free + determinism x2):
// - Song table: bank5 CPU $BEFB/$BEFC split lo/hi, stride-1 X-indexed
//   (b5_L80AC: A<<1->X, lo=$BEFB+X -> $E1, hi=$BEFC+X -> $E2, Y=0).
//   Plain LE table at file 0x3EFB, 43 entries ($BEFB-$BF50). Ends exactly
//   where the DMC table starts ($BF51) -- same clean-table-to-next-table
//   extent as FQ (73 entries $BDAB-$BE3D). Shared headers like FQ/NG:
//   songs 2/4/6 share $A684, 10/11 share $9807, 31/42 share $BB52.
// - Song select b5_entry_80A5 (CPU $80A5): A==$FF -> b5_entry_8045 (stop);
//   else L80AC (table lookup). Header reader b5_entry_80BA: (E1),Y,
//   bit7 set -> L80A4 RTS (end of voice list); else X=A voice id,
//   SEC/SBC #8, BCS -> L8116 (type-B, 3B: id>=8) else L80D7 path
//   (type-A, 4B: id<8). Verified by header walk: 5-voice music
//   (00,01,02,03 + 08, 20B incl $FF: songs 0-13,34,36,37), 1-voice
//   jingles (04/05/06/07, 5B incl $FF: songs 14-29,31,39-42), 2-voice
//   (9B incl $FF: songs 30,32,33,35,38). Terminator is $FF in all 43.
// - Header voice bytes: type-A (id<8): [id, b1->071A, b2->070A(E1 lo),
//   b3->0712(E2 hi)]; type-B (id>=8): [id, b1->07DC, b2->07DE(E1/E2)].
//   Stream ptrs (b3:b2 or b2:b1) all land in [$8000,$C000) for all 43.
//   Example: song0 voices AB4A/AA1C/ACFD/AF7F/B0F8; song14 voice BA94;
//   song5 voice0 B58B (live f1200), song2 voice0 A744 (live f500).
// - Stream dispatch (3 sites, FQ-parallel): site1 commands $E0-$FF (32,
//   code-stream $82BB/$829B, all OK) via 81B3; site2 commands $F5-$FF (11,
//   byte tables $847F/$8474, all OK) via 81F5; site3 commands subset of
//   $80-$FF (61/128 plausible via $86A3/$8693) via 8726. Opcodes observed
//   live (EC=2B, FB=3B, F0=1B, FA=4B) but full 104-command length map is
//   OPEN -- stream bytes stay opaque in v1 (NG precedent: track bytes
//   opaque, ptrs only). Same-size stream edits deferred.
// - DMC table: bank5 CPU $BF51, 4B records -> $4010/$4011/$4012/$4013
//   (b5_L874B: Y=A<<2, 4 bytes BF51+Y). 28 records (112B $BF51-$BFC0)
//   then FF pad to near bank end + 14B tail (unattributed). PROVISIONAL
//   bound (first FF run), read-only in v1 (FQ precedent).
// - Request sites: no static JSR-80A5 callers in lifted banks (engine calls
//   via fixed-bank LC6ED cross-bank helper, immediates baked into wasm).
//   Site list OPEN (NG precedent: stage map OPEN). All 43 songs remappable
//   via table pointer-word copy (BM songPtr precedent).
// - Live proof (stock tape Start 240/900 + Right 940, trap-free + det x2):
//   f500 voice0 base A744 (songs 2/4/6); f1200 voice0 base B58B (song5).
//   Table remap (table[2] A684->AA08, song0 header) shifts f500 voice
//   bases to song0 streams (AB4A-family), trap-free, determinism x2,
//   voice-RAM hash differs. e2e via makePatch+applyOverlay.
// Pure model, no DOM, no engine change.
export const JTSSONG_BANK = 5;
export const JTSSONG_TABLE_OFF = 0x3EFB;
export const JTSSONG_COUNT = 43;
export const JTSSONG_LO = 0x8000;
export const JTSSONG_HI = 0xC000;
export const JTSSONG_BANK_LEN = 16384;
export const JTSDMC_TABLE_OFF = 0x3F51;
export const JTSDMC_COUNT = 28;
export const JTSDMC_PROVISIONAL = true;
export const JTSSONG_SITES = [];
export function songPtr(bank5, id) {
  if (!(bank5 instanceof Uint8Array) || bank5.length !== JTSSONG_BANK_LEN) return -1;
  if (!(id >= 0 && id < JTSSONG_COUNT && (id | 0) === id)) return -1;
  const o = JTSSONG_TABLE_OFF + id * 2;
  const p = bank5[o] | (bank5[o + 1] << 8);
  if (p < JTSSONG_LO || p >= JTSSONG_HI) return -1;
  return p;
}
function headerWalk(bank5, ptr) {
  const voices = [];
  let pos = ptr - JTSSONG_LO;
  for (let n = 0; n < 16; n++) {
    if (pos < 0 || pos >= JTSSONG_BANK_LEN) return { ok: false };
    const id = bank5[pos];
    if (id === 0xFF) return { ok: true, voices, len: pos - (ptr - JTSSONG_LO) + 1 };
    if (id < 8) {
      if (pos + 3 >= JTSSONG_BANK_LEN) return { ok: false };
      const b1 = bank5[pos + 1], b2 = bank5[pos + 2], b3 = bank5[pos + 3];
      const sp = (b3 << 8) | b2;
      if (sp < JTSSONG_LO || sp >= JTSSONG_HI) return { ok: false };
      voices.push({ id, b1, b2, b3, stream: sp });
      pos += 4;
    } else if (id < 0x80) {
      if (pos + 2 >= JTSSONG_BANK_LEN) return { ok: false };
      const b1 = bank5[pos + 1], b2 = bank5[pos + 2];
      const sp = (b2 << 8) | b1;
      if (sp < JTSSONG_LO || sp >= JTSSONG_HI) return { ok: false };
      voices.push({ id, b1, b2, stream: sp });
      pos += 3;
    } else {
      return { ok: false };
    }
  }
  return { ok: false };
}
export function parseSongs(bank5) {
  if (!(bank5 instanceof Uint8Array) || bank5.length !== JTSSONG_BANK_LEN) return { ok: false };
  const songs = [];
  for (let id = 0; id < JTSSONG_COUNT; id++) {
    const ptr = songPtr(bank5, id);
    if (ptr < 0) return { ok: false, at: id };
    const h = headerWalk(bank5, ptr);
    if (!h.ok) return { ok: false, at: id };
    songs.push({ id, ptr, len: h.len, voices: h.voices });
  }
  return { ok: true, bank: bank5.slice(), songs };
}
export function songHeaderBytes(P, id) {
  if (!P || !P.ok || !(id >= 0 && id < JTSSONG_COUNT)) return null;
  const s = P.songs[id];
  return P.bank.slice(s.ptr - JTSSONG_LO, s.ptr - JTSSONG_LO + s.len);
}
export function setSongPtr(P, id, newPtr) {
  if (!P || !P.ok) return false;
  if (!(id >= 0 && id < JTSSONG_COUNT && (id | 0) === id)) return false;
  if (!(newPtr >= JTSSONG_LO && newPtr < JTSSONG_HI && (newPtr | 0) === newPtr)) return false;
  const h = headerWalk(P.bank, newPtr);
  if (!h.ok) return false;
  const o = JTSSONG_TABLE_OFF + id * 2;
  P.bank[o] = newPtr & 0xFF;
  P.bank[o + 1] = (newPtr >> 8) & 0xFF;
  return true;
}
export function songsPatches(stockBank5, P) {
  const out = [];
  if (!P || !P.ok) return out;
  const o = JTSSONG_TABLE_OFF;
  const ref = stockBank5.slice(o, o + JTSSONG_COUNT * 2);
  const cur = P.bank.slice(o, o + JTSSONG_COUNT * 2);
  let start = -1;
  for (let i = 0; i <= cur.length; i++) {
    const same = i < cur.length && cur[i] === ref[i];
    if (i < cur.length && !same && start < 0) start = i;
    if ((same || i === cur.length) && start >= 0) {
      out.push({ bank: JTSSONG_BANK, off: o + start, bytes: cur.slice(start, i) });
      start = -1;
    }
  }
  return out;
}
export function dmcRecord(bank5, i) {
  if (!(bank5 instanceof Uint8Array) || bank5.length !== JTSSONG_BANK_LEN) return null;
  if (!(i >= 0 && i < JTSDMC_COUNT && (i | 0) === i)) return null;
  return bank5.slice(JTSDMC_TABLE_OFF + i * 4, JTSDMC_TABLE_OFF + i * 4 + 4);
}
export function sharedGroups(P) {
  const m = {};
  if (!P || !P.ok) return m;
  for (const s of P.songs) {
    const k = s.ptr.toString(16);
    if (!m[k]) m[k] = [];
    m[k].push(s.id);
  }
  const out = {};
  for (const k in m) if (m[k].length > 1) out[k] = m[k];
  return out;
}
