// src/pack/ngchr.js -- NG CHR bank roles (static RE model, read-only).
// D9 CLOSED 2026-12-03: boot/title/game windows + commit owners.
// boot chr0/chr1 = 0/0; title = 0/16; f605 window = 27/17;
// stage 1-1 gameplay chr1 stable 16 (K3350, only 3 transitions, all 16).
// Commit sites: F5BE in b7_LF5A7 = main-thread sprite0-split path,
// F9BF in b7_LF98B = NMI vblank path. Both commit chr0 and chr1.
// Per-area roles CLOSED 2026-12-12 (forced-visit snap census, trap-free det x2):
// chr1 = 16 every area (sprite bank); chr0 staged per area (bg bank), settled by
// f9600, stable through f10100; mmc = 0x30 constant. f9000 shows transitional
// room-1 bank 8 (staging completes post-entry). Death-transits keep stale banks
// (area-15 -> (14,27) keeps 12; area-7 -> (6,11) keeps 8): commits happen at
// genuine entry only. CHR is plain 2bpp 8x8, 32x4KB.
export const NG_CHR_BOOT = { chr0: 0, chr1: 0 };
export const NG_CHR_TITLE = { chr0: 0, chr1: 16 };
export const NG_CHR_GAMEWIN = { chr0: 27, chr1: 17 };
export const NG_CHR_STAGE11 = { chr1: 16 };
export const NG_CHR_COMMIT_SITES = { split: 'F5BE', vblank: 'F9BF' };
export function ngChrRole(b) {
  b |= 0;
  if (b < 0 || b > 31) return null;
  if (b === 0) return 'boot chr0/chr1 + title chr0 + bg bank: areas 0,2,14,17 (1-1/2-1/5-3/6-2, proven live)';
  if (b === 16) return 'sprite bank: title + all 22 areas (proven live)';
  if (b === 27) return 'game chr0 (f605 window)';
  if (b === 17) return 'game chr1 (f605 window)';
  if (b === 2) return 'bg bank: areas 3,5,6,8 (2-2/3-1/3-2/4-1, proven live)';
  if (b === 4) return 'bg bank: areas 16,18 (6-1/6-3, proven live)';
  if (b === 6) return 'bg bank: areas 9,10,12,13 (4-2/4-3/5-1/5-2, proven live)';
  if (b === 8) return 'bg bank: areas 1,7 (1-2 bar/3-3 boss, proven live)';
  if (b === 10) return 'bg bank: areas 4,11 (2-3/4-4 bosses, proven live)';
  if (b === 12) return 'bg bank: areas 15,19 (5-4/6-4, proven live)';
  if (b === 14) return 'bg bank: areas 20,21 (6-4/6-5, proven live)';
  return 'unused (no live role observed)';
}
export function ngChrBankLabel(b) {
  const r = ngChrRole(b);
  return 'bank ' + (b | 0) + ' (' + r + ')';
}
export const NGCHR_MMC = 0x30;
export const NGCHR_AREA = [
  { chr0: 0, chr1: 16 },
  { chr0: 8, chr1: 16 },
  { chr0: 0, chr1: 16 },
  { chr0: 2, chr1: 16 },
  { chr0: 10, chr1: 16 },
  { chr0: 2, chr1: 16 },
  { chr0: 2, chr1: 16 },
  { chr0: 8, chr1: 16 },
  { chr0: 2, chr1: 16 },
  { chr0: 6, chr1: 16 },
  { chr0: 6, chr1: 16 },
  { chr0: 10, chr1: 16 },
  { chr0: 6, chr1: 16 },
  { chr0: 6, chr1: 16 },
  { chr0: 0, chr1: 16 },
  { chr0: 12, chr1: 16 },
  { chr0: 4, chr1: 16 },
  { chr0: 0, chr1: 16 },
  { chr0: 4, chr1: 16 },
  { chr0: 12, chr1: 16 },
  { chr0: 14, chr1: 16 },
  { chr0: 14, chr1: 16 },
];
