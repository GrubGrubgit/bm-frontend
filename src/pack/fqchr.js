// src/pack/fqchr.js -- FQ CHR/PRG bank tables (static RE model, read-only).
// The MMC1 init path (bank7 C968, called from the C37x init chain) maps the
// mode index Y = RAM $D8 to banks when Y != 0 (Y == 0 keeps boot banks):
// CHR1 (second 4KB) = ROM bank7 $C99A[Y] (5 serial writes to $BFFF),
// PRG ($8000 window) = ROM bank7 $C9AC[Y] (5 serial writes to $DFFF, & 7).
// CHR0 (first 4KB) is NOT tabled: four call sites set immediates via the
// C9BE 5-write block ($9FFF): LC1AC=$1E, C26E=$1D, LCAB6=$1C, E17B-path=$1D.
// All CHR0 values have bit 4 set, so FQ always runs with WRAM disabled
// (reads 0, writes dropped -- S1 cart semantics; FQ has no battery).
// $D8 sources: E17B boot (d8=3, ec=2); LCAFD ($D2D5[X] table, overridden to
// {0,1,2} when X != 0); LCAB6 ($CF21[X], 6 entries); LC29D ($C360[X]).
// Observed live $D8 values: {5,3,1} (title/mode cycling on Start taps).
// OPEN: table extents past gameplay reach (transitions unobserved -- the
// engine stops yielding NMI edges ~1000-2000f on every tape tried, input or
// not; same wall as FQ-C2 "later waves unobserved"); X bounds for the
// $CF21/$C360 tables; which CHR0 site serves which mode.
export const FQ_BANK_TABLES = { chr1Addr: 0xC99A, prgAddr: 0xC9AC, chr1Len: 18, prgLen: 18 };
export const FQ_CHR1 = [0x00,0x10,0x10,0x05,0x05,0x07,0x09,0x14,0x00,0x11,0x12,0x18,0x15,0x16,0x00,0x0D,0x00,0x00];
export const FQ_PRG = [0x00,0x00,0x01,0x05,0x02,0x06,0x08,0x13,0x1A,0x03,0x04,0x19,0x17,0x17,0x0A,0x0E,0x0B,0x0C];
export const FQ_CHR0_SITES = { LC1AC: 0x1E, C26E: 0x1D, LCAB6: 0x1C, E17B: 0x1D };
export const FQ_D8_TABLES = { CF21: [0x0B,0x0C,0x0D,0x0D,0x0C,0x0C], D2D5: [0x01,0x09,0x0A,0x09,0x0F,0x00], C360head: [0x01,0x09,0x0A,0x09] };
export function fqBankFor(y) {
  y |= 0;
  if (y <= 0) return { chr1: 0, prg: 0, boot: true };
  if (y > FQ_BANK_TABLES.chr1Len || y > FQ_BANK_TABLES.prgLen) return null;
  return { chr1: FQ_CHR1[y - 1], prg: FQ_PRG[y - 1] & 7, boot: false };
}
export function fqChr0For(site) {
  if (Object.prototype.hasOwnProperty.call(FQ_CHR0_SITES, site)) return FQ_CHR0_SITES[site];
  return null;
}
export function fqChrRole(b) {
  b |= 0;
  if (b < 0 || b > 31) return null;
  const ys = [];
  for (let y = 1; y <= FQ_CHR1.length; y++) if (FQ_CHR1[y - 1] === b) ys.push(y);
  const sites = [];
  for (const k of Object.keys(FQ_CHR0_SITES)) if (FQ_CHR0_SITES[k] === b) sites.push(k);
  if (!ys.length && !sites.length) return "unused";
  let s = "";
  if (ys.length) s += "CHR1 Y=" + ys.join(",");
  if (sites.length) s += (s ? "; " : "") + "CHR0 " + sites.join(",");
  return s;
}
export function fqChrBankLabel(b) {
  const r = fqChrRole(b);
  return "bank " + (b | 0) + " (" + r + ")";
}
