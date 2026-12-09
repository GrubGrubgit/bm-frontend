// JTS maps v2: title-screen stream-program decoder (PRG bank 0 + bank7-fixed tables).
// Pure model; no DOM, no engine change.
//
// RE ground truth (device probes jts-map-probe.wasm v5, all trap-free + det x2):
// - Outer loop b7 D38F/D3AD: per command byte A from the ($00) stream,
//   ($02) = ($40/$41) + (A<<2) [16-bit]; stream bytes A = RD(($02)+Y)
//   staged to $0101+X. Window formula 990/990, payload bytes 990/990.
// - Band = one D376 visit: ($00) = ($3E/$3F) + ((($3C)+$0F)<<2);
//   ($3E/$3F) = bank7 table D2A7+X, ($40/$41) = bank7 table D2BD+X
//   (file off = cpu-0xC000; X = 2*$170 screen index).
//   Title (screen X=0, boot fill f299-308): se=0x8390, sc=0x8010,
//   db=0x8570. cmdPtr formula 270/270 bands.
// - Row = 9 bands: oF B..B+7 (2 cmds each = 4 payloads) + B (1 cmd,
//   1 read: $0E exhausts mid-band) = 17 cmds, 33 payloads.
//   B(r) = r<2 ? 56 : 48-8*((r-2)>>2). Reads: row even Y=2,3,2,3;
//   row odd Y=0,1,0,1. CMD fetch Y49: row-pair even (0,1), odd (2,3).
// - Placement: row r (bottom-up) NT0[rowBase-r*0x20 .. +32] =
//   payloads[33r .. 33r+31]; payload[33r+32] -> NT1 mirror byte.
//   30 rows (PPU rows 29..0) verified 30/30 byte-exact vs live vram.
// - Upper/lower row pairs share the same 4-byte records: even rows read
//   bytes[2,3], odd rows bytes[0,1] of the same windows. Editing one
//   record byte visibly affects TWO rows (both halves).
// - Attrs: per-row flush-time 8B values captured live (attrAddr =
//   0x23C0 + (tileRow>>2)*8; final values differ per row-pair flush).
//   ROM-source mechanism ($0520+Y via ($42)->$0A/$09, LD6xx flush): open.
// - Generalization to other screens: same replay with that screen X
//   (se/db from jtsscreens entry; sc + oF program from ($DA) bitstream;
//   row count/base from ($44) row records): open, tables ready in ROM.
export const JTSSTR_SE = 0x8390;
export const JTSSTR_SC = 0x8010;
export const JTSSTR_DB = 0x8570;
export const JTSSTR_ROWS = 30;
export const JTSSTR_ROWBASE = 0x23A0;
export const JTSSTR_BANK = 0;
export function jtsBandBase(r) { r |= 0; return (r < 2) ? 56 : 48 - 8 * (((r - 2) >> 2)); }
export function jtsRowAddr(r) { return (JTSSTR_ROWBASE - (r | 0) * 0x20) & 0xFFFF; }
export function jtsAttrAddr(tileRow) { return (0x23C0 + ((tileRow >> 2) & 7) * 8) & 0xFFFF; }
export function jtsCmdPtr(scByte) { return (JTSSTR_SE + (((scByte | 0) << 2) & 0x3FF)) & 0xFFFF; }
export function jtsWindow(cmd) { return (JTSSTR_DB + (((cmd | 0) << 2) & 0x3FF)) & 0xFFFF; }
function needBank0(b) { return (b instanceof Uint8Array) && b.length === 16384; }
function hx2(v) { v &= 255; return ((v < 16 ? "0" : "") + v.toString(16)); }
export function decodeTitleRows(bank0) {
  var errors = [];
  if (!needBank0(bank0)) { errors.push("bank0:need-16K"); return { ok: false, rows: null, errors: errors }; }
  var rows = [];
  for (var r = 0; r < JTSSTR_ROWS; r++) {
    var B = jtsBandBase(r);
    var y49p = (((r >> 1) % 2 === 0)) ? [0, 1] : [2, 3];
    var y0 = ((r % 2 === 0)) ? 2 : 0;
    var row = new Uint8Array(32);
    var at = null;
    var k = 0;
    for (var bi = 0; bi < 9; bi++) {
      var oF = (bi < 8) ? B + bi : B;
      var scb = bank0[JTSSTR_SC - 0x8000 + oF];
      var cp = jtsCmdPtr(scb);
      var ncmd = (bi < 8) ? 2 : 1;
      for (var c = 0; c < ncmd; c++) {
        var cmd = bank0[cp - 0x8000 + y49p[c]];
        var win = jtsWindow(cmd);
        var b0 = bank0[win - 0x8000 + y0];
        if (k < 32) row[k] = b0;
        k++;
        if (ncmd === 2) { var b1 = bank0[win - 0x8000 + y0 + 1]; if (k < 32) row[k] = b1; k++; }
      }
    }
    rows.push(row);
  }
  return { ok: errors.length === 0, rows: rows, errors: errors };
}
export function titleAttrForRow(r) { r |= 0; if (r < 0 || r >= 30) return null; return JTSSTR_TITLE_ATTRS[r]; }
export function jtsPayloadLoc(bank0, r, c) {
  r |= 0; c |= 0;
  if (!needBank0(bank0)) return null;
  if (r < 0 || r >= JTSSTR_ROWS || c < 0 || c >= 32) return null;
  var B = jtsBandBase(r);
  var y49p = (((r >> 1) % 2 === 0)) ? [0, 1] : [2, 3];
  var y0 = ((r % 2 === 0)) ? 2 : 0;
  var bi = (c >> 2), k = (c & 3);
  var oF = (bi < 8) ? B + bi : B;
  var scb = bank0[JTSSTR_SC - 0x8000 + oF];
  var cp = jtsCmdPtr(scb);
  var ci = (k >> 1), y49 = y49p[ci];
  var cmd = bank0[cp - 0x8000 + y49];
  var win = jtsWindow(cmd);
  var y = y0 + (k & 1);
  return { oF: oF, bi: bi, cmdPtr: cp, cmdOff: cp - 0x8000 + y49, cmd: cmd,
    win: win, winOff: win - 0x8000 + y, y: y, val: bank0[win - 0x8000 + y],
    mateRow: (r % 2 === 0) ? r + 1 : r - 1 };
}
export const JTSSTR_TITLE_GOLD = [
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
  "1000000001000100000000000000110010000000010001000000000000001100"
];
export const JTSSTR_TITLE_ATTRS = [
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
  "0000000000000000"
];
export function goldRowsEqual(rows) {
  if (!Array.isArray(rows) || rows.length !== JTSSTR_TITLE_GOLD.length) return false;
  for (var i = 0; i < rows.length; i++) {
    var g = JTSSTR_TITLE_GOLD[i], row = rows[i];
    if (!(row instanceof Uint8Array) || row.length !== 32) return false;
    for (var k = 0; k < 32; k++) if (hx2(row[k]) !== g.slice(k * 2, k * 2 + 2)) return false;
  }
  return true;
}
