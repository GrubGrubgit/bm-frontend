// NG song tables (RE.md songs DECODED): PRG bank 3 driver + bank 2/3 data.
// Pure model; no DOM, no engine change.
//
// LAYOUT:
// - Song table: bank3 +0x077D, 32 LE entries -> CPU header ptr ($8000-mapped
//   bank3). Index (Y-1)*2 (b3_L8243: Y=(Y-1)<<1). Song 2 (index 1) = $882B
//   = TITLE song (corrected 2026-12-12: installed f221/224/419 title phase + f666;
//   stage 1-1 gameplay music = area-0 seed stream $8844, installed E526 f667).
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
// - Stage map (area -> song stream) + title song: CLOSED (see STAGE MAP block below).
//   (Old note retired: title-phase installs f221/224/419 + f666 observed live;
//   jukebox unneeded -- entry installs + APU digests close it.)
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
// - STAGE MAP + TITLE SONG CLOSED 2026-12-12 (live, trap-free, det x2).
//   Area A installs stream table[AFC6[A]-1] at entry (exact f8942, all 22
//   areas + natural room-1; X=0 slot0, Y=(seed-1)*2): the install selects the
//   area's music stream. Same-stream areas share IDENTICAL pulse/tri
//   ($4000-$400B) APU digests over f8960-9200 idle windows; different
//   streams never collide (11 distinct digests for 11 distinct streams).
//   Title song = song 2 ($882B, idx1): installed f221/224/419 (title phase)
//   + f666 (game-start frame); title-phase audio f400-660 precedes any area
//   stream (area-0's $8844 installs at E526 f667). $9F4F (idx41) = menu
//   one-shot: single install f421, never reinstalled/looped.
//   The $877D table is shared with spawn records (ngspawn.js, 85 entries);
//   songs occupy the first 32. $8F73 (idx7) = shared jingle/silence.
// Area -> music stream (seed = AFC6[A], idx = seed-1, ptr = table[idx]).
export const NGSONG_STAGE = [
  { seed: 3, idx: 2, ptr: 0x8844 },   // A=0  (0,0)  1-1
  { seed: 6, idx: 5, ptr: 0x8F7A },   // A=1  (1,1)  1-2 bar
  { seed: 4, idx: 3, ptr: 0x8B08 },   // A=2  (2,2)  2-1
  { seed: 5, idx: 4, ptr: 0x8DCB },   // A=3  (3,6)  2-2
  { seed: 6, idx: 5, ptr: 0x8F7A },   // A=4  (4,9)  2-3 boss
  { seed: 45, idx: 44, ptr: 0xAD68 }, // A=5  (5,10) 3-1
  { seed: 11, idx: 10, ptr: 0x9494 }, // A=6  (6,11) 3-2
  { seed: 6, idx: 5, ptr: 0x8F7A },   // A=7  (7,12) 3-3 boss
  { seed: 5, idx: 4, ptr: 0x8DCB },   // A=8  (8,13) 4-1
  { seed: 12, idx: 11, ptr: 0x96D5 }, // A=9  (9,16) 4-2 transit-arena
  { seed: 48, idx: 47, ptr: 0xA6E9 }, // A=10 (10,17) 4-3
  { seed: 6, idx: 5, ptr: 0x8F7A },   // A=11 (11,21) 4-4 boss
  { seed: 7, idx: 6, ptr: 0x91F3 },   // A=12 (12,22) 5-1 transit
  { seed: 3, idx: 2, ptr: 0x8844 },   // A=13 (13,23) 5-2
  { seed: 49, idx: 48, ptr: 0xA811 }, // A=14 (14,27) 5-3
  { seed: 7, idx: 6, ptr: 0x91F3 },   // A=15 (15,34) 5-4 ambush
  { seed: 4, idx: 3, ptr: 0x8B08 },   // A=16 (16,35) 6-1
  { seed: 11, idx: 10, ptr: 0x9494 }, // A=17 (17,36) 6-2
  { seed: 3, idx: 2, ptr: 0x8844 },   // A=18 (18,41) 6-3
  { seed: 43, idx: 42, ptr: 0x9FBC }, // A=19 (19,45) 6-4 boss
  { seed: 6, idx: 5, ptr: 0x8F7A },   // A=20 (20,46) 6-4 boss
  { seed: 7, idx: 6, ptr: 0x91F3 },   // A=21 (21,47) 6-5 final
];
export const NGSONG_TITLE = { idx: 1, ptr: 0x882B };
export const NGSONG_MENU_JINGLE = { idx: 41, ptr: 0x9F4F };
export function ngSongAreas(idx) {
  const out = [];
  for (let a = 0; a < NGSONG_STAGE.length; a++) if (NGSONG_STAGE[a].idx === idx) out.push(a);
  return out;
}
