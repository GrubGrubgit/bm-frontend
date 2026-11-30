// src/pack/jtschr.js -- JTS CHR/PRG bank tables (static RE model + entry-0 dynamics).
// The screen-setup ZP pair ($D2,$D3) = (PRG,CHR1) is staged by bank7 from
// $170-indexed tables, then consumed at area init by C18E/C190 (PRG = $D2)
// and C193/C195 (CHR1 = $D3):
//   CHR1 = ROM bank7 $DCD0[Y], Y = RAM $170, 6 entries {08,09,0a,0b,08,08},
//     staged by LDCAC (Y = $170; $D0 = 1; $153 != 0 takes the LDCC3 tail).
//   PRG = ROM bank7 $DA2A[Y], 10 entries {10,11,...,19}, staged by LD7A3.
// CHR0 (first 4KB) is NOT tabled: immediates through MMC1 5-write blocks to
// $9FFF: bank1 B6D1 = $1E, bank1 B6E7 = $1F, bank7 C6D7 = $1E. Other $1E/$1F
// loads exist (bank1 9E40; bank7 LC013/C8E2/D41E/D4F2) -- unattributed, OPEN.
// All CHR0 values have bit 4 set, so JTS always runs with WRAM disabled
// (reads 0, writes dropped -- S1 cart semantics; JTS has no battery).
// $170 advance machine: bank7 C21F ($DB != 0 -> clear $153/$DB, INC $170,
// wrap 6 -> 0 via LC258) fed ONLY by bank6 B1A7 ($170 == 4 -> $DB = $FF;
// else JSR EA67, $DB untouched). B1A7 has no direct-JSR callers in ROM
// (the five raw 20 A7 B1 hits are data bytes per the disassembly; bank6 has
// no vector dispatcher), so entries 1-10 are unreached on every tape tried.
// Observed live (jts_start tape): boot banks (chr0,chr1) = (0,0); entry 0
// staged at f4580-81 (D3 = 8, D2 = 16); Right-drive oscillates D2 0/16
// (LC013 clear vs table stage); $170 = $153 = 0, MMC1 (0,0) through 24000f.
export const JTS_BANK_TABLES = { chr1Addr: 0xDCD0, prgAddr: 0xDA2A, chr1Len: 6, prgLen: 10 };
export const JTS_CHR1 = [0x08, 0x09, 0x0A, 0x0B, 0x08, 0x08];
export const JTS_PRG = [0x10, 0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17, 0x18, 0x19];
export const JTS_CHR0_SITES = { B6D1: 0x1E, B6E7: 0x1F, C6D7: 0x1E };
export function jtsChr1For(y) {
  y |= 0;
  if (y < 0 || y >= JTS_BANK_TABLES.chr1Len) return null;
  return JTS_CHR1[y];
}
export function jtsPrgFor(y) {
  y |= 0;
  if (y < 0 || y >= JTS_BANK_TABLES.prgLen) return null;
  return JTS_PRG[y];
}
export function jtsChr0For(site) {
  if (Object.prototype.hasOwnProperty.call(JTS_CHR0_SITES, site)) return JTS_CHR0_SITES[site];
  return null;
}

export function jtsChrRole(b) {
  b |= 0;
  if (b < 0 || b > 31) return null;
  const ys = [];
  for (let y = 0; y < JTS_CHR1.length; y++) if (JTS_CHR1[y] === b) ys.push(y);
  const sites = [];
  for (const k of Object.keys(JTS_CHR0_SITES)) if (JTS_CHR0_SITES[k] === b) sites.push(k);
  if (!ys.length && !sites.length) return "unused";
  let s = "";
  if (ys.length) s += "CHR1 Y=" + ys.join(",");
  if (sites.length) s += (s ? "; " : "") + "CHR0 " + sites.join(",");
  return s;
}
export function jtsChrBankLabel(b) {
  const r = jtsChrRole(b);
  return "bank " + (b | 0) + " (" + r + ")";
}
