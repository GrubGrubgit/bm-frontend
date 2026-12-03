// NG song tables (RE.md songs DECODED): PRG bank 3 driver + bank 2/3 data.
// Pure model; no DOM, no engine change.
//
// LAYOUT:
// - Song table: bank3 +0x077D, 32 LE entries -> CPU header ptr ($8000-mapped
//   bank3). Index (Y-1)*2 (b3_L8243: Y=(Y-1)<<1). Song 2 (index 1) = $882B
//   = stage 1-1 song (live-verified: 8251/8256 install at walls 301+306).
//   $8F73 shared by songs 8,9,10,13,31 (0-based 7,8,9,12,30): jingle/silence.
// - Pulse track table: bank2 +0x0600, 109 LE entries ($88xx-$93xx range),
//   0xFFFF-terminated. [13] = $8933 (stage lead lick).
// - Second track table: bank3 +0x05B1, 23 LE entries ($85xx-$8Exx).
//   [0]=$85DF (descending runs), [4]=$8637, [6]=$8663. Data follows at
//   +0x05DF (02 0f 02 0e ... descending pitch pairs, ff 00 terminated).
// - Driver (bank3 80xx): $F0 header ptr, $F2 voice idx, $F6/$F7 track ptr
//   (header[2,3]); voice slots RAM $0627+X (X=$F4<<4, 8 voices); per-voice
//   loop $F0+=$10 (b3_L809C). 8251/8256 install the ROM header base.
// - Voice headers (16B RAM slots): [0,1] pulse track ptr, [7,8] second
//   track ptr. Stage-1 song voices 0-2: $8845/$854D; voice 3: $8845/$8004
//   (second ptr unresolved - possibly disabled voice); voices 4-5:
//   $8843/$8663 and $8843/$8637.
// - Stage map (area -> song byte): OPEN. Title song header: OPEN (no ROM
//   $F0 install in 400 title walls; jukebox harness is the clean closer:
//   write song idx to $0600+X and record apu_ring per song).
export const NGSONG_TBL = 0x077D;
export const NGSONG_N = 32;
export const NGPULSE_TBL = 0x0600;
export const NGPULSE_N = 109;
export const NGTRI_TBL = 0x05B1;
export const NGTRI_N = 23;
export const NGSONG_BANK = 3;
export const NGPULSE_BANK = 2;
export const NGSTAGE11_SONG = 1; // 0-based index into song table (song 2)
export const NGSTAGE11_HDR = 0x882B;
function u16le(b, o) { return b[o] | (b[o + 1] << 8); }
function needBank(b, bank, len) {
  return b instanceof Uint8Array && b.length === (len || 16384);
}
export function songTable(bank3) {
  const errors = [];
  if (!needBank(bank3)) { errors.push("bank3:need-16K"); return { ok: false, entries: null, errors }; }
  const entries = [];
  for (let i = 0; i < NGSONG_N; i++) {
    const ptr = u16le(bank3, NGSONG_TBL + i * 2);
    const off = (ptr < 0x8000 || ptr >= 0xC000) ? null : ptr - 0x8000;
    entries.push({ idx: i, ptr, off });
  }
  return { ok: true, entries, errors };
}
export function pulseTable(bank2) {
  const errors = [];
  if (!needBank(bank2)) { errors.push("bank2:need-16K"); return { ok: false, entries: null, errors }; }
  const entries = [];
  for (let i = 0; i < NGPULSE_N; i++) {
    const ptr = u16le(bank2, NGPULSE_TBL + i * 2);
    entries.push({ idx: i, ptr, off: ptr - 0x8000 });
  }
  return { ok: true, entries, errors };
}
export function triTable(bank3) {
  const errors = [];
  if (!needBank(bank3)) { errors.push("bank3:need-16K"); return { ok: false, entries: null, errors }; }
  const entries = [];
  for (let i = 0; i < NGTRI_N; i++) {
    const ptr = u16le(bank3, NGTRI_TBL + i * 2);
    entries.push({ idx: i, ptr, off: ptr - 0x8000 });
  }
  return { ok: true, entries, errors };
}
export function serializeSongTable(entries) {
  const out = new Uint8Array(NGSONG_N * 2);
  for (let i = 0; i < NGSONG_N; i++) {
    out[i * 2] = entries[i].ptr & 0xFF;
    out[i * 2 + 1] = (entries[i].ptr >> 8) & 0xFF;
  }
  return out;
}
