// src/pack/ngchr.js -- NG CHR bank roles (static RE model, read-only).
// D9 CLOSED 2026-12-03: boot/title/game windows + commit owners.
// boot chr0/chr1 = 0/0; title = 0/16; f605 window = 27/17;
// stage 1-1 gameplay chr1 stable 16 (K3350, only 3 transitions, all 16).
// Commit sites: F5BE in b7_LF5A7 = main-thread sprite0-split path,
// F9BF in b7_LF98B = NMI vblank path. Both commit chr0 and chr1.
// Per-area roles beyond title/stage1-1 OPEN (stage-animated banks may
// alternate; verify on longer runs). CHR is plain 2bpp 8x8, 32x4KB.
export const NG_CHR_BOOT = { chr0: 0, chr1: 0 };
export const NG_CHR_TITLE = { chr0: 0, chr1: 16 };
export const NG_CHR_GAMEWIN = { chr0: 27, chr1: 17 };
export const NG_CHR_STAGE11 = { chr1: 16 };
export const NG_CHR_COMMIT_SITES = { split: 'F5BE', vblank: 'F9BF' };
export function ngChrRole(b) {
  b |= 0;
  if (b < 0 || b > 31) return null;
  if (b === 0) return 'boot chr0/chr1 + title chr0';
  if (b === 16) return 'title chr1 + stage 1-1 chr1';
  if (b === 27) return 'game chr0 (f605 window)';
  if (b === 17) return 'game chr1 (f605 window)';
  return 'unused/OPEN (per-area roles beyond title/stage1-1 unmapped)';
}
export function ngChrBankLabel(b) {
  const r = ngChrRole(b);
  return 'bank ' + (b | 0) + ' (' + r + ')';
}
