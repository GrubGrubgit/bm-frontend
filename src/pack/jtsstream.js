// JTS maps v3: multi-screen stream-program decoder (PRG bank 0 + bank7 screen tables).
// Pure model; no DOM, no engine change.
//
// RE ground truth (device probes jts-map-probe.wasm v5 + entry-transplant runs
// jtsMapTrans.mjs N=0..4, all trap-free + det x2):
// - Outer loop b7 D38F/D3AD: per command byte A from the ($00) stream,
//   ($02) = ($40/$41) + (A<<2) [16-bit]; stream bytes A = RD(($02)+Y)
//   staged to $0101+X. Window formula 990/990, payload bytes 990/990 (x5 screens).
// - Band = one D376 visit: ($00) = ($3E/$3F) + ((scb)<<2) where
//   scb = bank0[($3C/$3D) + $0F]; ($3E/$3F) = bank7 table D2A7+X (file
//   off cpu-0xC000; X = 2*$170 screen index). cmdPtr formula 270/270 (x5).
// - Per-screen params from the C2 screen-setup entry (jtsscreens.js):
//   SE = a3e3f[i] -> ($3E/$3F), DB = base[i] -> ($40/$41),
//   D9 = d9da[i] -> ($D9/$DA), SA = a3a3b[i] -> ($3A/$3B) stream.
//   Measured live (transplant entry words into entry-0 slots, boot fill):
//   ($3E/$3F)=a3e3f and ($40/$41)=base hold for i=0..4; ($3C/$3D) is NOT
//   the d9da word (except i=0,1,3,4): it is recomputed by b7 D566
//   (called 2x/row via LD41E at $0D==0: end of band 8 and end of band 9;
//   $0D trajectory 32,28,...,4,1 is identical on all probed screens):
//     ($3C) = ROR2(B0) + $D9 (mod 256, carry C1),
//     ($3D) = $DA + (B0>>2) + C1 (mod 256),
//     B0 = bank0[SA + Y], ROR2(B0) = ((B0&3)<<6),
//   with Y = 0 at setup + row-end runs, Y = 1 at mid-row runs (inferred from
//   exact output match on all 5 screens; mechanism: D566 Y from $4A/($00).
//   Re-probe Y directly if entries 5+ are ever decoded).
//   Consequences: rowbase (bands 0-7) = D566(D9, stream[0]); 9th-band SCW =
//   D566(D9, stream[1]). Screen 2: stream = 21... -> rowbase 0x9A3D (not d9da).
//   Verified per band: ($3C/$3D) 270/270 + ($00) 270/270 + payload 990/990 (x5).
// - Row = 9 bands: B..B+7 (2 cmds each = 4 payloads) + 9th (1 cmd, 1 read:
//   $0E=33/row exhausts mid-band). B(r) = r<2 ? 56 : 48-8*((r-2)>>2)
//   (identical rowB on all 5 screens; routine-driven via $0F, pinned per
//   screen). Reads: row even Y=2,3,2,3; row odd Y=0,1,0,1. CMD fetch Y49:
//   row-pair even (0,1), odd (2,3). $0E countdown 33/row identical (x5).
// - Placement: row r (bottom-up) NT0[rowBase-r*0x20 .. +32] =
//   payloads[33r .. 33r+31]; payload[33r+32] -> NT1 mirror byte (1/row;
//   stale-SCW rule would corrupt it: pinned per screen via mirror goldens).
//   30 rows (PPU rows 29..0) verified 30/30 byte-exact vs live vram (x5).
// - Upper/lower row pairs share 4-byte records: even rows read bytes[2,3],
//   odd rows bytes[0,1] of the same windows. Editing one record byte visibly
//   affects TWO rows (both halves).
// - Attrs: per-row flush-time 8B golden in JTSSTR_ATTRS (probe-measured) + final
//   VRAM image in JTSSTR_VRAM_ATTRS (shipped-build, proven 5/5: zero-init f299 +
//   30 flushes last-wins == shipped VRAM, all screens). ROM-source MAPPED:
//   per band visit b7 D38F does JSR D636 (ROM b7 file off 0x138F: 20 36 D6):
//   Y=$49 (CMD fetch Y); cmd=($00+Y); $0A=bank0[c42+cmd] (OR-mask; c42 =
//   jtsscreens c42 word, bank0-resident, same switch window as streams);
//   $09=b7ROM[D673+Y49], D673=FC F3 CF 3F (b7 file off 0x1673);
//   $0A<<=2*$49 (D64E ASL loop); slot=$0F (+$40 if $08.4; $08=$4A per band,
//   $0F init from $4A/$4C per D363-D374); staged=staged&$09|$0A.
//   Row end ($0E==0)->LD41B->LD677 packet build->PPU ($05A1 packets from
//   $0520+Y/$0540+Y via LD74F loop X+=5/Y+=8). Remaining: per-byte forward
//   simulator (slot/$08 trajectories + packet addr map) if editor ever needs
//   attr editing from ROM streams (grayscale canvas ignores attrs today).
// - Entries 5-10 (p54 filler / past-table p46, never reached on probed routes):
//   params compute from ROM but are NOT live-proven; editor offers 0-4 only.
export const JTSSTR_SE = 0x8390;
export const JTSSTR_SC = 0x8010;
export const JTSSTR_DB = 0x8570;
export const JTSSTR_ROWS = 30;
export const JTSSTR_ROWBASE = 0x23A0;
export const JTSSTR_BANK = 0;
export const JTSSTR_PROBED_SCREENS = 5;
export function jtsBandBase(r) { r |= 0; return (r < 2) ? 56 : 48 - 8 * (((r - 2) >> 2)); }
export function jtsRowAddr(r) { return (JTSSTR_ROWBASE - (r | 0) * 0x20) & 0xFFFF; }
export function jtsAttrAddr(tileRow) { return (0x23C0 + ((tileRow >> 2) & 7) * 8) & 0xFFFF; }
export function jtsCmdPtr(scByte) { return (JTSSTR_SE + (((scByte | 0) << 2) & 0x3FF)) & 0xFFFF; }
export function jtsWindow(cmd) { return (JTSSTR_DB + (((cmd | 0) << 2) & 0x3FF)) & 0xFFFF; }
// b7 D566 recompute of ($3C/$3D): ($3C) = ROR2(B0)+$D9, ($3D) = $DA+(B0>>2)+C1.
export function jtsD566(D9, B0) {
  D9 &= 65535; B0 &= 255;
  var R = ((B0 & 3) << 6) & 255;
  var s = R + (D9 & 255);
  var C1 = s > 255 ? 1 : 0;
  var lo = s & 255;
  var hi = (((D9 >> 8) & 255) + ((B0 >> 2) & 255) + C1) & 255;
  return ((hi << 8) | lo) & 65535;
}
// Screen params from a C2 screen-setup entry {d9da, a3a3b, a3e3f, base}
// (jtsscreens.js entry) + bank0 stream bytes. Returns null on bad input.
export function jtsScreenParams(bank0, entry) {
  if (!(bank0 instanceof Uint8Array) || bank0.length !== 16384) return null;
  if (!entry) return null;
  var se = entry.a3e3f & 65535, db = entry.base & 65535;
  var d9 = entry.d9da & 65535, sa = entry.a3a3b & 65535;
  if (!(se >= 32768 && se < 49152 && db >= 32768 && db < 49152)) return null;
  if (!(sa >= 32768 && sa < 49152)) return null;
  var rowbase = jtsD566(d9, bank0[sa - 32768]);
  var scw9 = jtsD566(d9, bank0[sa - 32768 + 1]);
  return { se: se, db: db, d9: d9, sa: sa, rowbase: rowbase, scw9: scw9 };
}
// Title-screen (entry 0) params: rowbase = scw9 = 0x8010 (stream bytes 00 00).
export const JTSSTR_TITLE_P = { se: 0x8390, db: 0x8570, d9: 0x8010, sa: 0x8000, rowbase: 0x8010, scw9: 0x8010 };
function needBank0(b) { return (b instanceof Uint8Array) && b.length === 16384; }
function hx2(v) { v &= 255; return ((v < 16 ? "0" : "") + v.toString(16)); }
// Multi-screen decode: P = jtsScreenParams() (or JTSSTR_TITLE_P).
// Returns {ok, rows[30 x Uint8Array(32)], mirrors[30], errors}.
export function decodeScreenRows(bank0, P) {
  var errors = [];
  if (!needBank0(bank0)) { errors.push("bank0:need-16K"); return { ok: false, rows: null, mirrors: null, errors: errors }; }
  if (!P || !(P.se >= 32768 && P.se < 49152) || !(P.db >= 32768 && P.db < 49152)) { errors.push("params:need-se-db"); return { ok: false, rows: null, mirrors: null, errors: errors }; }
  var SE = P.se & 65535, DB = P.db & 65535;
  var RB = P.rowbase & 65535, S9 = (P.scw9 === undefined ? P.rowbase : P.scw9) & 65535;
  var rows = [], mirrors = [];
  for (var r = 0; r < JTSSTR_ROWS; r++) {
    var B = jtsBandBase(r);
    var y49p = (((r >> 1) % 2 === 0)) ? [0, 1] : [2, 3];
    var y0 = ((r % 2 === 0)) ? 2 : 0;
    var row = new Uint8Array(32);
    var at = null;
    var k = 0;
    for (var bi = 0; bi < 9; bi++) {
      var oF = (bi < 8) ? B + bi : B;
      var SCW = (bi < 8) ? RB : S9;
      if (SCW < 32768 || SCW >= 49152) { errors.push("row" + r + ":scw-range"); return { ok: false, rows: null, mirrors: null, errors: errors }; }
      var scb = bank0[SCW - 32768 + oF];
      var cp = (SE + ((scb << 2) & 1023)) & 65535;
      var ncmd = (bi < 8) ? 2 : 1;
      for (var c = 0; c < ncmd; c++) {
        var cmd = bank0[cp - 32768 + y49p[c]];
        var win = (DB + ((cmd << 2) & 1023)) & 65535;
        var b0 = bank0[win - 32768 + y0];
        if (k < 32) row[k] = b0;
        else at = b0;
        k++;
        if (ncmd === 2) { var b1 = bank0[win - 32768 + y0 + 1]; if (k < 32) row[k] = b1; else at = b1; k++; }
      }
    }
    rows.push(row);
    mirrors.push(at === null ? 0 : at);
  }
  return { ok: errors.length === 0, rows: rows, mirrors: mirrors, errors: errors };
}
export function decodeTitleRows(bank0) {
  var d = decodeScreenRows(bank0, JTSSTR_TITLE_P);
  return { ok: d.ok, rows: d.rows, errors: d.errors };
}
export function titleAttrForRow(r) { r |= 0; if (r < 0 || r >= 30) return null; return JTSSTR_TITLE_ATTRS[r]; }
export function screenAttrForRow(i, r) { i |= 0; r |= 0; if (i < 0 || i >= JTSSTR_ATTRS.length || r < 0 || r >= 30) return null; return JTSSTR_ATTRS[i][r]; }
// Click-to-source: NT0 cell (r, c) -> bank0 stream byte. P defaults to title.
export function jtsPayloadLoc(bank0, r, c, P) {
  r |= 0; c |= 0;
  if (!needBank0(bank0)) return null;
  if (r < 0 || r >= JTSSTR_ROWS || c < 0 || c >= 32) return null;
  P = P || JTSSTR_TITLE_P;
  var SE = P.se & 65535, DB = P.db & 65535;
  var RB = P.rowbase & 65535, S9 = (P.scw9 === undefined ? P.rowbase : P.scw9) & 65535;
  var B = jtsBandBase(r);
  var y49p = (((r >> 1) % 2 === 0)) ? [0, 1] : [2, 3];
  var y0 = ((r % 2 === 0)) ? 2 : 0;
  var bi = (c >> 2), k = (c & 3);
  var oF = (bi < 8) ? B + bi : B;
  var SCW = (bi < 8) ? RB : S9;
  var scb = bank0[SCW - 32768 + oF];
  var cp = (SE + ((scb << 2) & 1023)) & 65535;
  var ci = (k >> 1), y49 = y49p[ci];
  var cmd = bank0[cp - 32768 + y49];
  var win = (DB + ((cmd << 2) & 1023)) & 65535;
  var y = y0 + (k & 1);
  return { oF: oF, bi: bi, cmdPtr: cp, cmdOff: cp - 32768 + y49, cmd: cmd,
    win: win, winOff: win - 32768 + y, y: y, val: bank0[win - 32768 + y],
    mateRow: (r % 2 === 0) ? r + 1 : r - 1 };
}
// auto-generated by statpay/jtsMapGoldX2.mjs (probe-measured, replay-verified 990/990 x5)
export const JTSSTR_GOLD = [
  [ // screen 0
    "8090b5929292929228389292929292928090b592929292922838929292929292",
    "8090b592829282922a3a8292829282928090b592829282922a3a829282928292",
    "8090b5928292829229398292829282928090b592829282922939829282928292",
    "a2b2b5b2a2b2a2b2a2b2a2b2a2b2a2b2a2b2b5b2a2b2a2b2a2b2a2b2a2b2a2b2",
    "0000000000000000000000000000000000000000000000000000000000000000",
    "8493939484939383849383948493939384939394849393838493839484939393",
    "6878889868788898687888986878889868788898687888986878889868788898",
    "6777879767778797677787976777879767778797677787976777879767778797",
    "8898687888986878889868788898687888986878889868788898687888986878",
    "8797677787976777879767778797677787976777879767778797677787976777",
    "6878889868788898687888986878889868788898687888986878889868788898",
    "6777879767778797677787976777879767778797677787976777879767778797",
    "6676869648588696667686967b8b9bab66768696869666768696869686968696",
    "2333435347574353051525357a8a9aaa23334454435305154353455543534353",
    "425222324757223204142434798999a942522232425204144252223242522232",
    "4151213146562131213141514151213141512131415121314151213141512131",
    "2030405020304050203040502030405020304050203040502030405020304050",
    "0000000000000000000000000000000000000000000000000000000000000000",
    "0000000000000000000000000000000000000000000000000000000000000000",
    "c6d6e6f6c6d6e6f6c6d6e6f6c6d6e6f6c6d6e6f6c6d6e6f6c6d6e6f6c6d6e6f6",
    "c5d5e5f5c5d5e5f5c5d5e5f5c5d5e5f5c5d5e5f5c5d5e5f5c5d5e5f5c5d5e5f5",
    "c4d4e4f4c4d4e4f4c4d4e4f4c4d4e4f4c4d4e4f4c4d4e4f4c4d4e4f4c4d4e4f4",
    "c3d3e3f3c3d3e3f3c3d3e3f3c3d3e3f3c3d3e3f3c3d3e3f3c3d3e3f3c3d3e3f3",
    "c2d2e2f2c2d2e2f2c2d2e2f2c2d2e2f2c2d2e2f2c2d2e2f2c2d2e2f2c2d2e2f2",
    "c1d1e1f1c1d1e1f1c1d1e1f1c1d1e1f1c1d1e1f1c1d1e1f1c1d1e1f1c1d1e1f1",
    "c0d0e0f0c0d0e0f0c0d0e0f0c0d0e0f0c0d0e0f0c0d0e0f0c0d0e0f0c0d0e0f0",
    "1000110100000000000000001101000010001101000000000000000011010000",
    "0000010000000000000000000100000000000100000000000000000001000000",
    "0011000011011101000000000000100000110000110111010000000000001000",
    "1000000001000100000000000000110010000000010001000000000000001100",
  ],
  [ // screen 1
    "0000000000000000000000000000000000000000000000000000000000000000",
    "0000000000000000000000000000000000000000000000000000000000000000",
    "97a797a797a797a797a797a797a797a797a797a797a797a797a797a797a797a7",
    "4777477747774777477747774777477747774777477747774777477747774777",
    "4676467646764676467646764676467646764676467646764676467646764676",
    "abbbabbbabbbabbbabbbabbbabbbabbbabbbabbbabbbabbbabbbabbbabbbabbb",
    "dbcbafbfdbcbdbcb0d1d2d3dcddd00cbefffefffefffefff00cbdbcbdbcbafbf",
    "dacadfdedacadaca0c1c2c3cccdcbacaeefeeefeeefeeefebacadacadacadfde",
    "dbcbafbfdbcbdbcb0b1b2b3bdbcbdbcbedfdedfdedfdedfd00cbdbcbdbcbafbf",
    "dacadfdedacadaca0b1b2b3bdacadacaecfcecfcecfcecfcbacadacadacadfde",
    "dbcbafbfdbcbdbcb0a1a2a3adbcbdbcbdbcbdbcbdbcbdbcbdbcbdbcbdbcbafbf",
    "dacadfdedacadaca09192939dacadacadacadacadacadacadacadacadacadfde",
    "dbcbafbfdbcbdbcbdbcbdbcbdbcbdbcbdbcbdbcbdbcbdbcbdbcbdbcbdbcbafbf",
    "dacadfdedacadacadacadacadacadacadacadacadacadacadacadacadacadfde",
    "dbcbafbfdbcbdbcbdbcbdbcbdbcbdbcbdbcbdbcbdbcbdbcbdbcbdbcbdbcbafbf",
    "dacadfdedacadacadacadacadacadacadacadacadacadacadacadacadacadfde",
    "dbcbafbfdbcbdbcbdbcbdbcbdbcbdbcbadbddbcbdbcbdbcbdbcbdbcbdbcbafbf",
    "dacadfde7916f9f9f9f938f9f9f9f9f9acbcf9f9f9f938f9f9f9f9f9f9f9dfde",
    "dbcbafbfdbcbdbcbdbcbdbcbdbcbdbcbdbcbdbcbdbcbdbcbdbcbdbcbdbcbafbf",
    "0000aebe0000000000000000000000000000bacadacadacadacadacadacadfde",
    "59596c59595959595959595959596c59596900cbdbcbdbcbdbcbdbcbdbcbafbf",
    "8b8b6d8b8b8b8b8b8b8b8b8b8b8b6d8b9b48000000000000000000000000aebe",
    "c7d7e7e7e7e7e7e7e7e7e7f7c7d7e7e7e7e7e7e7e7e7e7f7c7d7e7e7e7e7e7e7",
    "99c6d6d6d6d6d6d6d6d6e6f699c6d6d6d6d6d6d6d6d6e6f699c6d6d6d6d6d6d6",
    "99c6d6d6d6d6d6d6d6d6e6f699c6d6d6d6d6d6d6d6d6e6f699c6d6d6d6d6d6d6",
    "99c6d6d6d6d6d6d6d6d6e6f699c6d6d6d6d6d6d6d6d6e6f699c6d6d6d6d6d6d6",
    "b7c5d5d5d5d5d5d5d5d5e5f5b7c5d5d5d5d5d5d5d5d5e5f5b7c5d5d5d5d5d5d5",
    "d4e4e4e4e4e4e4e4e4e4e4f4d4e4e4e4e4e4e4e4e4e4e4f4d4e4e4e4e4e4e4e4",
    "0000000000000000000000000000000000000000000000000000000000000000",
    "0000000000000000000000000000000000000000000000000000000000000000",
  ],
  [ // screen 2
    "abbb8898abbb88980d1d2d3d68788898c3d3a3b3abbb8898c3d3213168788898",
    "aaba8393aaba83930c1c2c3c63738393c3d3a3b3aaba8393c3d3213163738393",
    "cfdfefff2131ebfb5353435321310000535343532131000081918191ccdcccdc",
    "cedeeefe2131eafa5252425221310000525242522131000080908090ccdcccdc",
    "000000002131ebfb5b4b5b5b000000005b4b5b5b0000000053534353ccdcccdc",
    "000000002131cada5a5a4a5a000000005a5a4a5a0000000052524252ccdcccdc",
    "0000000000000000abbb88982131a3b30000000068788898abbb88982131a3b3",
    "0000000000000000aaba83932131a3b30000000063738393aaba83932131a3b3",
    "0000000000000000c5d583932131a3b30000000063738393c5d583932131a3b3",
    "0000000000000000c4d482922131a3b30000000062728292c4d482922131a3b3",
    "0000000000000000abbb8898abbb88980000000068788898abbb8898abbb8898",
    "0000000000000000aaba8393aaba83930000000063738393aaba8393aaba8393",
    "0000000000000000c5d58393c5d583930000000063738393c5d58393c5d58393",
    "0000000000000000c4d48292c4d482920000000062728292c4d48292c4d48292",
    "115343534f4f4f4f0d1d2d3d535343536070020368788898abbb8898abbb8898",
    "105242524f4f4f4f0c1c2c3c525242526070020363738393aaba8393aaba8393",
    "a9b9a9b94f4f4f4f0d1d2d3da9b9a9b96070020363738393c5d58393c5d58393",
    "a8b8a8b84f4f4f4f0c1c2c3ca8b8a8b86070020362728292c4d48292c4d48292",
    "eafa213181918191eafa213181918191000000004f4f4f4f5353535353534353",
    "ebfb213180908090ebfb213180908090000000004f4f4f4f5252525252524252",
    "cbdb213111534353cbdb213111534353000021314f4f4f4fa9b9a9b9a9b9a9b9",
    "00002131105242520000213110524252000020304f4f4f4fa8b8a8b8a8b8a8b8",
    "11534353a1b1c1d15353435335faebfba1b1c1d1a1b1c1d1a1b1c1d1a1b1c1d1",
    "10524252a0b0c0d05252425234fbeafaa0b0c0d0a0b0c0d0a0b0c0d0a0b0c0d0",
    "6b7b5b5ba1b1c1d15b4b5b5b35faebfba1b1c1d1a1b1c1d1a1b1c1d1a1b1c1d1",
    "6a7a4a5aa0b0c0d05a5a4a5a34fbeafaa0b0c0d0a0b0c0d0a0b0c0d0a0b0c0d0",
    "cfdfefff2131ebfbcfdfefff2131ebfb4f4fa9b9a1b1c1d11153435335faebfb",
    "cedeeefe2131eafacedeeefe2131eafa4f4fa8b8a0b0c0d01052425234fbeafa",
    "000000002131ebfb000000002131ebfb4f4fa9b9a1b1c1d16b7b5b5b35faebfb",
    "000000002131cada000000002131cada4f4fa8b8a0b0c0d06a7a4a5a34fbeafa",
  ],
  [ // screen 3
    "e3f3bacad5bacad5e3f3bacae3f3bacae3f3bacad5bacad5e3f3bacad5bacad5",
    "e2f2bacac5bacac5e2f2bacae2f2bacae2f2bacac5bacac5e2f2bacac5bacac5",
    "2737273727372737273727372737273727372737273727372737273727372737",
    "2636263626362636263626362636263626362636263626362636263626362636",
    "6171213151515151617121315151515161712131515151516171213151515151",
    "6070203050505050607020305050505060702030505050506070203050505050",
    "8292c0d0e1c0d0e18292c0d08292c0d08292c0d0e1c0d0e18292c0d0e1c0d0e1",
    "8292c0d0e1c0d0e18292c0d08292c0d08292c0d0e1c0d0e18292c0d0e1c0d0e1",
    "8292c0d0e1c0d0e18292c0d08292c0d08292c0d0e1c0d0e18292c0d0e1c0d0e1",
    "8292c0d0e1c0d0e18292c0d08292c0d08292c0d0e1c0d0e18292c0d0e1c0d0e1",
    "8292ac10e1ac10e18292ac108292ac108292ac10e1ac10e18292ac10e1ac10e1",
    "8292ac10e1ac10e18292ac108292ac108292ac10e1ac10e18292ac10e1ac10e1",
    "82922452e1c1d1e1829224528292245282922452e1c1d1e182922452e1c1d1e1",
    "82922452e1c1d1e1829224528292245282922452e1c1d1e182922452e1c1d1e1",
    "82922452e1c1d1e1829224528292245282922452e1c1d1e182922452e1c1d1e1",
    "82922452e1c1d1e1829224528292245282922452e1c1d1e182922452e1c1d1e1",
    "82922452e1c1d1e1829224528292245282922452e1c1d1e182922452e1c1d1e1",
    "82922452e1c1d1e1829224528292245282922452e1c1d1e182922452e1c1d1e1",
    "82922452e1c1d1e1829224528292245282922452e1c1d1e182922452e1c1d1e1",
    "82922452e1c1d1e1829224528292245282922452e1c1d1e182922452e1c1d1e1",
    "82922452e1c1d1e1829224528292245282922452e1c1d1e182922452e1c1d1e1",
    "82922452e1c1d1e1829224528292245282922452e1c1d1e182922452e1c1d1e1",
    "82922452e1c1d1e1829224528292245282922452e1c1d1e182922452e1c1d1e1",
    "8292b8c8e1a9b9e18292b8c88292b8c88292b8c8e1a9b9e18292b8c8e1a9b9e1",
    "8292adf1e1adf1e18292adf18292adf18292adf1e1adf1e18292adf1e1adf1e1",
    "8292ac10e1ac10e18292ac108292ac108292ac10e1ac10e18292ac10e1ac10e1",
    "82922452e1c1d1e1829224528292245282922452e1c1d1e182922452e1c1d1e1",
    "82922452e1c1d1e1829224528292245282922452e1c1d1e182922452e1c1d1e1",
    "82922452e1c1d1e1829224528292245282922452e1c1d1e182922452e1c1d1e1",
    "82922452e1c1d1e1829224528292245282922452e1c1d1e182922452e1c1d1e1",
  ],
  [ // screen 4
    "7e7f5e5e5e5e6f5e5e5e6f5e5e5e0f1f1f1f1f1f1f1f1f2f000000007e7f6f5e",
    "7e7f5f5f5f5f6e5f5f5f7e7f5f5f0f1f1f1f1f1f1f1f1f2f000000007e7f6e5f",
    "5e5e0f2f3f4f4f4f6f5e5e5e5e5e0f1f1f1f1f1f1f1f1f2f000000006f5e5e5e",
    "5f5f0f2f3e4e4e4e6f5e5e5e5e5e0e1e1e1e1e1e1e1e1e2e000000006f5e5f5f",
    "5e5e0f2f7e7f5e5e5e5e8797a7b75e5e5e5e6f5e5e5e5757000000006f5e0f2f",
    "5e5e0f2f7e7f5e5e5e5e8696a6b65e5e5e5e6f5e5e5e5757000000006f5e0f2f",
    "5f5f0e2e6e5f5f5f5f5f5f5f5f5f5f5f5f5f6e5f5f5f5f5f000000006f5e0f2f",
    "5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a47000000006f5e0f2f",
    "fefefefefefefefefefefefefefefefefede8f9f48580000000000006e5f0e2e",
    "cececececececeffcececececececececece8e9e48580000000000004a5a5a5a",
    "eeeeeeeeeeeeeeeeeeeeeeefeeeeeeeeafbf0000485800000000000000000000",
    "cececeffcececececececececeffceceaebe0000485800000000000000000000",
    "fefefefefefefefefefefefefefefefefede8f9f485800000000000000000000",
    "cececececececeffcececececececececece8e9e485800000000000000000000",
    "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeafbf0000485800000000000000000000",
    "ceffcecececececececececececececeaebe0000485800000000000000000000",
    "fefefefefefefefefefefefefefefefefede8f9f485800000000000000000000",
    "cececececececeffcececececececececece8e9e485800000000000000000000",
    "eeeeeeeeeeeeeeeeeeeeeeefeeeeeeeeafbf0000485800000000000000000000",
    "cececeffcececececececececeffceceaebe0000485800000000000000000000",
    "fefefefefefefefefefefefefefefefefede8f9f485800000000000000000000",
    "cececececececeffcececececececececece8e9e485800000000000000000000",
    "0000000000000000000000000000000000000000071700000000000000000000",
    "0000000000000000000000000000000000000000370000000000000000000000",
    "c7d7e7f71323c7d7e7f71323c7d7e7f71323c7d7e7f70c1c0000000000000000",
    "c6d6e6f62d3cc6d6e6f62d3cc6d6e6f62d3cc6d6e6f65e3d0000000000000000",
    "7b396b7b4d5d296b7b7b4d5d7b396b7b4d5d296b7b7b4d3d0000000000000000",
    "6b386a7a4c5c287b6b6b4c5c6b386a7a4c5c287b6b6b4c3d0000000000000000",
    "0d0d0d0d4b5b0d0d0d0d4b5b0d0d0d0d4b5b0d0d0d0d4b3d0000000000000000",
    "5e5e5e5e4b5b5e5e5e5e4b5b5e5e5e5e4b5b5e5e5e5e4b3d0000000000000000",
  ],
];
export const JTSSTR_MIRROR = [
  "808080a2008468678887686766234241200000c6c5c4c3c2c1c010000010", // screen 0
  "0000974746abdbdadbdadbdadbdadbdadbf9db004948e7d6d6d6d5e40000", // screen 1
  "abaacfce000000000000000000001110a9a8eaebcb0011106b6acfce0000", // screen 2
  "e3e2272661608282828282828282828282828282e3e20b0a090809080908", // screen 3
  "5e5f3f3e7e7e6f6f6e5a0000000000000000000000000000000000000000", // screen 4
];
export const JTSSTR_ATTRS = [
  [ // screen 0
    "0000000000000000",
    "0000000000000000",
    "0000000000000000",
    "0000000000000000",
    "0a0a0a0a0a0a0a0a",
    "0a0a0a0a0a0a0a0a",
    "5050505050505050",
    "5050505050505050",
    "5555555555555555",
    "5555555555555555",
    "5050505050505050",
    "5050505050505050",
    "5555555555555555",
    "5555555555555555",
    "5050505050505050",
    "5050505050505050",
    "5555555555555555",
    "5555555555555555",
    "0000000000000000",
    "0000000000000000",
    "0000000000000000",
    "0000000000000000",
    "0000000000000000",
    "0000000000000000",
    "0000000000000000",
    "0000000000000000",
    "0000000000000000",
    "0000000000000000",
    "0000000000000000",
    "0000000000000000",
  ],
  [ // screen 1
    "0000000000000000",
    "0000000000000000",
    "f0f0f0f0f0f0f0f0",
    "f0f0f0f0f0f0f0f0",
    "ffffffffffffffff",
    "ffffffffffffffff",
    "0000a000f0f00000",
    "0000a000f0f00000",
    "0000aa00ffff0000",
    "0000aa00ffff0000",
    "0000a00000000000",
    "0000a00000000000",
    "0000a00000000000",
    "0000a00000000000",
    "0000000000000000",
    "0000000000000000",
    "0000000001000000",
    "0000000001000000",
    "0000000000000000",
    "0000000000000000",
    "0a0a0a0a02000000",
    "0a0a0a0a02000000",
    "f0f0f0f0f0f0f0f0",
    "f0f0f0f0f0f0f0f0",
    "ffffffffffffffff",
    "ffffffffffffffff",
    "f0f0f0f0f0f0f0f0",
    "f0f0f0f0f0f0f0f0",
    "f0f0f0f0f0f0f0f0",
    "f0f0f0f0f0f0f0f0",
  ],
  [ // screen 2
    "05050a0505050505",
    "05050a0505050505",
    "50505000500050f0",
    "50505000500050f0",
    "50555500550050ff",
    "50555500550050ff",
    "0000505000005050",
    "0000505000005050",
    "0000555500005555",
    "0000555500005555",
    "0000505000005050",
    "0000505000005050",
    "0000555500005555",
    "0000555500005555",
    "00005000d0005050",
    "00005000d0005050",
    "00005500dd005555",
    "00005500dd005555",
    "1050105000000000",
    "1050105000000000",
    "1150115000000000",
    "1150115000000000",
    "5050005040404040",
    "5050005040404040",
    "5555005544444444",
    "5555005544444444",
    "5050505000500050",
    "5050505000500050",
    "5055505500550055",
    "5055505500550055",
  ],
  [ // screen 3
    "0505050505050505",
    "0505050505050505",
    "f0f0f0f0f0f0f0f0",
    "f0f0f0f0f0f0f0f0",
    "ffffffffffffffff",
    "ffffffffffffffff",
    "5050505050505050",
    "5050505050505050",
    "5555555555555555",
    "5555555555555555",
    "5050505050505050",
    "5050505050505050",
    "5555555555555555",
    "5555555555555555",
    "5050505050505050",
    "5050505050505050",
    "5555555555555555",
    "5555555555555555",
    "5050505050505050",
    "5050505050505050",
    "5555555555555555",
    "5555555555555555",
    "5050505050505050",
    "5050505050505050",
    "5555555555555555",
    "5555555555555555",
    "5050505050505050",
    "5050505050505050",
    "5555555555555555",
    "5555555555555555",
  ],
  [ // screen 4
    "0a0a0a0a0a0a000a",
    "0a0a0a0a0a0a000a",
    "a0f0a0a0a0a000a0",
    "a0f0a0a0a0a000a0",
    "aafaaaaaaaaa00aa",
    "aafaaaaaaaaa00aa",
    "a0a0a0a0a0a000a0",
    "a0a0a0a0a0a000a0",
    "a0a0a0a0a0a200aa",
    "a0a0a0a0a0a200aa",
    "0000000000200000",
    "0000000000200000",
    "0000000000220000",
    "0000000000220000",
    "0000000000200000",
    "0000000000200000",
    "0000000000220000",
    "0000000000220000",
    "0000000000200000",
    "0000000000200000",
    "0000000000220000",
    "0000000000220000",
    "0000000000200000",
    "0000000000200000",
    "0a0a0a0a0a2a0000",
    "0a0a0a0a0a2a0000",
    "f0e0b0f0e0b00000",
    "f0e0b0f0e0b00000",
    "faeabafaeaba0000",
    "faeabafaeaba0000",
  ],
];export const JTSSTR_TITLE_GOLD = JTSSTR_GOLD[0];
export const JTSSTR_TITLE_ATTRS = JTSSTR_ATTRS[0];
export function goldRowsEqual(rows) {
  return screenGoldEqual(rows, 0);
}
export function screenGoldEqual(rows, i) {
  i |= 0;
  if (i < 0 || i >= JTSSTR_GOLD.length) return false;
  var G = JTSSTR_GOLD[i];
  if (!Array.isArray(rows) || rows.length !== G.length) return false;
  for (var k = 0; k < rows.length; k++) {
    var g = G[k], row = rows[k];
    if (!(row instanceof Uint8Array) || row.length !== 32) return false;
    for (var j = 0; j < 32; j++) if (hx2(row[j]) !== g.slice(j * 2, j * 2 + 2)) return false;
  }
  return true;
}
// Attr ROM-source ground truth (mapped 2026-12-09, see header).
// D673 AND-mask table (b7 ROM file off 0x1673): field position -> clear mask.
export const JTSSTR_ATTR_MASKS = [0xFC, 0xF3, 0xCF, 0x3F];
// Attr merge primitive (b7 D636/D64E): position one 2-bit field from the
// ($42)-stream OR-mask byte into its slot field (caller ANDs D673[$49]
// and ORs this into the $0520/$0540 staging byte).
export function jtsAttrField(orMask, p49) {
  p49 &= 3;
  return (((orMask & 255) << (2 * p49)) & 255);
}
// Shipped-build final VRAM attr images ($23C0-$23FF, 64B hex) per screen 0-4
// (entry-transplant title runs in shipped jts.wasm, trap-free; determinism
// via full-snap det-x2 pins; proven == zero-init + 30 flushes last-wins 5/5).
export const JTSSTR_VRAM_ATTRS = [
  "0000000000000000000000000000000000000000000000005555555555555555555555555555555555555555555555550a0a0a0a0a0a0a0a0000000000000000", // screen 0
  "f0f0f0f0f0f0f0f0ffffffffffffffff0a0a0a0a0200000000000000010000000000a000000000000000aa00ffff0000ffffffffffffffff0000000000000000", // screen 1
  "50555055005500555555005544444444115011500000000000005500dd0055550000555500005555000055550000555550555500550050ff05050a0505050505", // screen 2
  "555555555555555555555555555555555555555555555555555555555555555555555555555555555555555555555555ffffffffffffffff0505050505050505", // screen 3
  "faeabafaeaba00000a0a0a0a0a2a0000000000000022000000000000002200000000000000220000a0a0a0a0a0a200aaaafaaaaaaaaa00aa0a0a0a0a0a0a000a", // screen 4
]
export function screenVramAttrEqual(vram64, i) {
  i |= 0;
  if (i < 0 || i >= JTSSTR_VRAM_ATTRS.length) return false;
  if (!(vram64 instanceof Uint8Array) || vram64.length !== 64) return false;
  var want = JTSSTR_VRAM_ATTRS[i];
  for (var k = 0; k < 64; k++) if (hx2(vram64[k]) !== want.slice(k * 2, k * 2 + 2)) return false;
  return true;
}
export function screenMirrorEqual(mirrors, i) {
  i |= 0;
  if (i < 0 || i >= JTSSTR_MIRROR.length) return false;
  var want = JTSSTR_MIRROR[i];
  if (!Array.isArray(mirrors) || mirrors.length !== 30) return false;
  for (var k = 0; k < 30; k++) if (hx2(mirrors[k]) !== want.slice(k * 2, k * 2 + 2)) return false;
  return true;
}
