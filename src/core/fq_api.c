// fq_api.c -- FQ thin C adapter (freestanding wasm32) over the frozen FQ engine TU.
// Phase A (multi-game program): boot + pad + NMI stepping + render + pixels.
// No shell changes: driven headless from node (tools/verify-fq-a.mjs).
// render()/NESPAL/fq_hash() are verbatim copies of the game-independent PPU
// raster + FNV hash in bm_api.c (spans noted below; re-sync by copying).
// Build (tools/build_fq.sh): frozen TU copied from fq-recomp, honest-trap
// stubs rewritten to fq_trap (record + unreachable, like BM bm_trap:
// parity runs must be trap-free; any trap aborts the run loudly).
#include <stdint.h>
#include <stdio.h>
#include <string.h>
FILE *stderr = 0;
int fprintf(FILE *s, const char *f, ...) { (void)s; (void)f; return 0; }
void *memset(void *d, int c, size_t n) {
  unsigned char *p = (unsigned char *)d;
  while (n--) *p++ = (unsigned char)c;
  return d;
}
void *memcpy(void *d, const void *s, size_t n) {
  unsigned char *p = (unsigned char *)d;
  const unsigned char *q = (const unsigned char *)s;
  while (n--) *p++ = *q++;
  return d;
}
void *memmove(void *d, const void *s, size_t n) { return memcpy(d, s, n); }
// Trap recorder (parity runs must be trap-free): record first site, then abort.
static char fq_trap_name[64];
static int fq_trap_seen;
void fq_trap(const char *name) {
  if (!fq_trap_seen) {
    int i;
    fq_trap_seen = 1;
    fq_trap_name[0] = 0;
    if (name) {
      i = 0;
      while (i < 63 && name[i]) { fq_trap_name[i] = name[i]; i++; }
      fq_trap_name[i] = 0;
    }
  }
  __builtin_trap();
}
int fq_trap_flag(void) { return fq_trap_seen; }
int fq_trap_namep(void) { return (int)(intptr_t)fq_trap_name; }
// ---- FQ stats override (editor-driven; hook pattern like BM siteovr) ----
// Static recomp bakes spawn-HP immediates (LDA #imm -> STA $11) + the 6x
// DEC $030D,X damage sites into wasm. The vendor rewrite
// (tools/fq_vendor.py) turns each lifted spawn LDA into
// fq_site_hp(BANK, REL, STOCK) + each damage DEC into an fq_enemy_dmg loop
// (stock defaults => bit-identical with no pack). Applied at spawn from the
// pack stats map (host.js); sticky config, NOT reset in fq_boot.
// Per-site keyed by ROM (bank, file offset): FQ reuses HP bytes as enemy
// state at some sites, so class-wide changes can destabilize gameplay;
// unedited sites always read stock, so stock behavior is preserved exactly.
#define FQ_SITE_MAX 160
static uint8_t fq_site_bank[FQ_SITE_MAX];
static uint16_t fq_site_rel[FQ_SITE_MAX];
static uint8_t fq_site_val[FQ_SITE_MAX];
static uint8_t fq_site_has[FQ_SITE_MAX];
static uint8_t fq_site_n = 0;
static uint8_t fq_enemy_dmg = 1;
static uint8_t fq_site_hp(int bank, int rel, uint8_t stock) {
  uint8_t i;
  for (i = 0; i < fq_site_n; i++) {
    if (fq_site_bank[i] == bank && fq_site_rel[i] == rel) return fq_site_val[i];
  }
  return stock;
}
void fq_stats_reset(void) { fq_site_n = 0; fq_enemy_dmg = 1; }
void fq_site_set(int bank, int rel, int val) {
  uint8_t i;
  if (bank < 0 || bank > 7 || rel < 0 || rel > 0x3FFF) return;
  for (i = 0; i < fq_site_n; i++) {
    if (fq_site_bank[i] == bank && fq_site_rel[i] == rel) {
      if (val < 0 || val > 255) { fq_site_n--; fq_site_bank[i] = fq_site_bank[fq_site_n]; fq_site_rel[i] = fq_site_rel[fq_site_n]; fq_site_val[i] = fq_site_val[fq_site_n]; fq_site_has[i] = fq_site_has[fq_site_n]; }
      else fq_site_val[i] = (uint8_t)val;
      return;
    }
  }
  if (val < 0 || val > 255 || fq_site_n >= FQ_SITE_MAX) return;
  fq_site_bank[fq_site_n] = (uint8_t)bank;
  fq_site_rel[fq_site_n] = (uint16_t)rel;
  fq_site_val[fq_site_n] = (uint8_t)val;
  fq_site_has[fq_site_n] = 1;
  fq_site_n++;
}
void fq_stats_set_dmg(int dmg) {
  if (dmg >= 0 && dmg <= 16) fq_enemy_dmg = (uint8_t)dmg;
}
#include "combined_fq.c"
// ---- harness state (same pattern as bm_api.c) ----
static uint8_t stage[131072];
uint8_t chr[131072];
uint8_t framebuf[256 * 240 * 4];
static uint8_t bg_opaque[256 * 240];
uint8_t fq_pad_filter(uint64_t f, uint8_t live);
void fq_thaw_maybe(void);
void fq_menu_tick(void);
void fq_menu_draw(void);
static void fq_map_blits(void);
void fq_frozen_restore(void);
static void fq_menu_boot_reset(void);
void fq_boot_clear(void);
static int menu_phase, pmenu_phase, ev5_phase, ev5_snap_taken;
static void render(void);
__attribute__((import_module("env"))) __attribute__((import_name("host_frame"))) void host_frame(int frame);
static int apu_tail;
static int fq_frame_no;
static uint8_t fq_pad;
static uint8_t fq_tape[131072];
// Live pad OR tape replay: headless verify scripts load fq_tape and never call
// fq_set_pad (fq_pad stays 0, so tape replay is bit-exact); the shipped shell
// never writes fq_tape (zeros, so the live pad passes through untouched).
// Previously fq_pad was write-only and all live input died here.
static uint8_t fq_pad_fn(uint64_t f) { uint8_t live = (f < 131072 ? fq_tape[(int)f] : 0) | fq_pad; return fq_pad_filter(f, live); }
// NOTE (maintainer): the enhance frame work below (thaw/menu/draw/map + pad_filter)
// intentionally alters input semantics vs the pure engine (auto-newgame START taps,
// title/pmenu interception and swallow). A TAS movie recorded on an unenhanced
// emulator therefore validates against the NATIVE pure build (trace_fq pre-dumps vs
// the Mesen oracle: 84/84 stack-only through the full 70845f movie), never against
// this wasm with enhance active. Headless verify scripts keep fq_enhanced=0, in
// which case pad_filter is pure passthrough and menu_tick/draw/map_blits no-op.
static void fq_nmi_frame(void) {
  fq_thaw_maybe();
  fq_frozen_restore();
  b7_entry_C364();
  fq_menu_tick();
  fq_menu_draw();
  render();
  fq_map_blits();
  host_frame(fq_frame_no++);
}
void fq_boot(void) {
  memset(ram, 0x00, sizeof ram);
  memset(vram, 0, sizeof vram);
  memset(pal, 0, sizeof pal);
  memset(oam, 0, sizeof oam);
  A = 0; X = 0; Y = 0; S = 0xFD; P = 0x24;
  pad_bits = 0; pad_pos1 = 8; pad_pos2 = 8; strobe = 0; pad_latch1 = 0; pad_latch2 = 0;
  cycles = 0; scx = 0; scy = 0; sc_latch = 0; ppu_addr = 0; ppu_latch = 0;
  ppu_buf = 0; oam_addr = 0; reg2000 = 0; reg2001 = 0; ppu_openbus = 0; chr0 = 0; chr1 = 0;
  mmc_shift = 0; mmc_count = 0; mmc_ctrl = 0x0C; swbank = prg[0];
  wall_no = 0; ppu_frame = 1; synced_cyc = 0; mcpu_clk = 0; ppu_mclk = 0;
  in_nmi = 0; nmi_armed = 1; nmi_pc = 0; nmi_next_edge = 0;
  fq_frame_no = 0; fq_pad = 0;
  apu_head = 0; apu_tail = 0;
  fq_trap_seen = 0; fq_trap_name[0] = 0;
  fq_menu_boot_reset();
  fq_boot_clear();
  pad_sample_fn = fq_pad_fn;
  nmi_fire_fn = fq_nmi_frame;
  b7_entry_FFF3();
}
int fq_tape_ptr(void) { return (int)(intptr_t)fq_tape; }
int fq_stage_ptr(void) { return (int)(intptr_t)stage; }
void fq_load_prg(void) { memcpy(prg, stage, sizeof prg); }
void fq_load_chr(void) { memcpy(chr, stage, sizeof chr); }
int fq_video_ptr(void) { return (int)(intptr_t)framebuf; }
int fq_oam_ptr(void) { return (int)(intptr_t)oam; }
int fq_frame_no_get(void) { return fq_frame_no; }
void fq_set_pad(int m) { fq_pad = (uint8_t)(m & 0xFF); }

// ---- game-independent APU event drain (same 8-byte event layout as BM) ----
// The vendored runtime.h (tools/apu_vendor.py) logs every $4000-$4017 WR into
// apu_ring with a cycles timestamp; host.js audioFrame drains via this export
// (optional per-game: present here so FQ is no longer silent).
int fq_audio_read(int dst_ptr, int max) {
  uint8_t *dst = (uint8_t *)(intptr_t)dst_ptr;
  int n = 0;
  while (apu_tail < apu_head && n < max) {
    ApuEv *e = &apu_ring[(apu_tail++) & 255];
    dst[0] = (uint8_t)(e->a & 0xFF); dst[1] = (uint8_t)(e->a >> 8);
    dst[2] = e->v; dst[3] = 0;
    dst[4] = (uint8_t)(e->c & 0xFF); dst[5] = (uint8_t)((e->c >> 8) & 0xFF);
    dst[6] = (uint8_t)((e->c >> 16) & 0xFF); dst[7] = (uint8_t)(e->c >> 24);
    dst += 8; n++;
  }
  return n;
}

int fq_ram_rd(int a) { return ram[a & 0x7FF]; }
int fq_wram_ptr(void) { return (int)(intptr_t)wram; }
int fq_wram_size(void) { return 8192; }
void fq_snap(void) {
  uint8_t *d = stage; int bi, bidx = 0, i;
  memcpy(d, presnap2_ram, 2048); d += 2048;
  memcpy(d, vram, 2048); d += 2048;
  memcpy(d, pal, 32);
  d[32] = scx; d[33] = scy; d[34] = reg2000; d[35] = chr0; d[36] = chr1; d[37] = mmc_ctrl;
  d[38] = (uint8_t)(nmi_pc & 0xFF); d[39] = (uint8_t)(nmi_pc >> 8);
  d[40] = A; d[41] = X; d[42] = Y; d[43] = S; d[44] = P;
  for (bi = 0; bi < 8; bi++) if (swbank == prg[bi]) bidx = bi;
  d[45] = (uint8_t)bidx;
  d[46] = (uint8_t)(fq_frame_no & 0xFF); d[47] = (uint8_t)((fq_frame_no >> 8) & 0xFF);
  for (i = 48; i < 64; i++) d[i] = 0;
}

// ---- game-independent PPU raster (verbatim from bm_api.c) ----
static const uint8_t NESPAL[64][3] = {
{0x75,0x75,0x75},{0x27,0x1B,0x8F},{0x00,0x00,0xAB},{0x47,0x00,0x9F},{0x8F,0x00,0x77},{0xAB,0x00,0x13},{0xA7,0x00,0x00},{0x7F,0x0B,0x00},{0x43,0x2B,0x00},{0x00,0x47,0x00},{0x00,0x51,0x00},{0x00,0x3A,0x6B},{0x00,0x00,0x00},{0x00,0x00,0x00},{0x00,0x00,0x00},{0x00,0x00,0x00},
{0xBC,0xBC,0xBC},{0x00,0x78,0xF8},{0x00,0x58,0xF8},{0x68,0x44,0xFC},{0xD8,0x00,0xCC},{0xE4,0x00,0x58},{0xF8,0x38,0x00},{0xE4,0x5C,0x10},{0xAC,0x7C,0x00},{0x00,0xB8,0x00},{0x00,0xA8,0x00},{0x00,0xA8,0x44},{0x00,0x88,0x88},{0x00,0x00,0x00},{0x00,0x00,0x00},{0x00,0x00,0x00},
{0xF8,0xF8,0xF8},{0x3C,0xBC,0xFC},{0x68,0x88,0xFC},{0x98,0x78,0xF8},{0xF8,0x78,0xF8},{0xF8,0x58,0x98},{0xF8,0x78,0x58},{0xFC,0xA0,0x44},{0xF8,0xB8,0x00},{0xB8,0xF8,0x18},{0x58,0xD8,0x54},{0x58,0xF8,0x98},{0x00,0xE8,0xD8},{0x78,0x78,0x78},{0x00,0x00,0x00},{0x00,0x00,0x00},
{0xFC,0xFC,0xFC},{0xA4,0xE4,0xFC},{0xB8,0xB8,0xF8},{0xD8,0xB8,0xF8},{0xF8,0xB8,0xF8},{0xF8,0xA8,0xC0},{0xF0,0xD0,0xB0},{0xFC,0xE0,0xA8},{0xF8,0xD8,0x78},{0xD8,0xF8,0x78},{0xB8,0xF8,0xB8},{0xB8,0xF8,0xD8},{0x00,0xFC,0xFC},{0xF8,0xD8,0xF8},{0x00,0x00,0x00},{0x00,0x00,0x00}};
static void render(void) {
  int mode8k = !(mmc_ctrl & 0x10);
  int b0 = mode8k ? (chr0 & 0xFE) : chr0;
  int b1 = mode8k ? (chr0 & 0xFE) : chr1;
  int bb = (reg2000 & 0x10) ? b1 : b0;
  if (menu_phase || pmenu_phase || (ev5_phase && ev5_snap_taken)) bb = 7; /* modal NT is cleared+text-only: neutral bank for cleared modal NT (menu text is post-render pixels) */
  int sb = (reg2000 & 0x08) ? b1 : b0;
  int spr16 = (reg2000 & 0x20) ? 1 : 0;
  int bg_en = reg2001 & 0x08;
  int spr_en = reg2001 & 0x10;
  int bg_left = reg2001 & 0x02;
  int spr_left = reg2001 & 0x04;
  int back_idx = pal[0] & 0x3F;
  int mir = mmc_ctrl & 3;
  int base = reg2000 & 3;
  int base_x = base & 1;
  int x, y;
  for (y = 0; y < 240; y++) {
    for (x = 0; x < 256; x++) {
      int vx, vy, nt, tx, ty, base_vram;
      if (mir == 2) {
        vx = (base_x * 256 + scx + x) % 512;
        vy = (scy + y) % 240;
        nt = (vx >= 256) ? 1 : 0;
        tx = (vx & 255) >> 3; ty = vy >> 3;
        base_vram = nt ? 0x400 : 0x000;
      } else if (mir == 3) {
        int base_y = (base >> 1) & 1;
        vx = (scx + x) & 255;
        vy = (base_y * 240 + scy + y) % 480;
        nt = (vy >= 240) ? 1 : 0;
        tx = vx >> 3; ty = (nt ? (vy - 240) : vy) >> 3;
        base_vram = nt ? 0x400 : 0x000;
      } else if (mir == 1) {
        vx = (scx + x) & 255; vy = (scy + y) % 240;
        tx = vx >> 3; ty = vy >> 3; base_vram = 0x400;
      } else {
        vx = (scx + x) & 255; vy = (scy + y) % 240;
        tx = vx >> 3; ty = vy >> 3; base_vram = 0x000;
      }
      int t = vram[base_vram + ty * 32 + tx];
      int ax = vram[base_vram + 0x3C0 + (ty >> 2) * 8 + (tx >> 2)];
      int sh = ((ty & 2) ? 4 : 0) + ((tx & 2) ? 2 : 0);
      int palhi = (ax >> sh) & 3;
      int off = bb * 0x1000 + t * 16;
      int row = vy & 7;
      int col = vx & 7;
      int lo = chr[off + row], hi = chr[off + row + 8];
      int bit = ((lo >> (7 - col)) & 1) | (((hi >> (7 - col)) & 1) << 1);
      int pix_on = bg_en && (bit != 0) && (bg_left || x >= 8);
      int idx = pix_on ? (pal[palhi * 4 + bit] & 0x3F) : back_idx;
      uint8_t *px = &framebuf[(y * 256 + x) * 4];
      px[0] = NESPAL[idx][0]; px[1] = NESPAL[idx][1]; px[2] = NESPAL[idx][2]; px[3] = 255;
      bg_opaque[y * 256 + x] = pix_on ? 1 : 0;
    }
  }
  /* NES 8-sprites-per-scanline limit (HW-faithful, 2026-11-28): on each
     scanline only the first 8 sprites in OAM order with Y in range are
     drawn; later ones drop. The game never reads $2002 sprite bits, so
     only the draw cutoff is emulated (no flag effects). */
  if (spr_en) {
    int s;
    for (s = 63; s >= 0; s--) {
      int oy = oam[s * 4];
      int ti, at, ox;
      int hh, palb, fx, fy, r;
      if (oy >= 0xEF) continue;
      ti = oam[s * 4 + 1];
      at = oam[s * 4 + 2];
      ox = oam[s * 4 + 3];
      hh = spr16 ? 16 : 8;
      palb = at & 3; fx = at & 0x40; fy = at & 0x80;
      for (r = 0; r < hh; r++) {
        int rr = fy ? (hh - 1 - r) : r;
        int t2, off, lo, hi, yy, q;
        if (spr16) {
          int bank4k;
          if (mode8k) bank4k = (chr0 & 0xFE) + (ti & 1);
          else bank4k = (ti & 1) ? chr1 : chr0;
          t2 = (ti & 0xFE) + (rr >> 3);
          off = bank4k * 0x1000 + t2 * 16;
        } else {
          t2 = ti;
          off = sb * 0x1000 + t2 * 16;
        }
        lo = chr[off + (rr & 7)]; hi = chr[off + (rr & 7) + 8];
        yy = oy + 1 + r;
        if (yy < 0 || yy >= 240) continue;
        {
          int t, cnt8 = 0;
          for (t = 0; t < s; t++) {
            int oy2 = oam[t * 4];
            if (oy2 >= 0xEF) continue;
            if (yy >= oy2 + 1 && yy < oy2 + 1 + hh && ++cnt8 >= 8) break;
          }
          if (cnt8 >= 8) continue;
        }
        for (q = 0; q < 8; q++) {
          int cc = fx ? (7 - q) : q;
          int v = ((lo >> (7 - cc)) & 1) | ((((hi >> (7 - cc)) & 1) << 1));
          int xx = ox + q;
          if (v && xx >= 0 && xx < 256 && (spr_left || xx >= 8)) {
            if ((at & 0x20) && bg_opaque[yy * 256 + xx]) continue;
            {
              int idx2 = pal[16 + palb * 4 + v] & 0x3F;
              uint8_t *px2 = &framebuf[(yy * 256 + xx) * 4];
              px2[0] = NESPAL[idx2][0]; px2[1] = NESPAL[idx2][1]; px2[2] = NESPAL[idx2][2];
            }
          }
        }
      }
    }
  }
}

// ---- FNV hash (verbatim from bm_api.c, renamed) ----
uint32_t fq_hash(void) {
  uint32_t h = 2166136261u;
  int i;
  h ^= (uint32_t)(cycles & 0xFFFFFFFFu); h *= 16777619u;
  h ^= (uint32_t)((cycles >> 32) & 0xFFFFFFFFu); h *= 16777619u;
  for (i = 0; i < 0x800; i++) { h ^= ram[i]; h *= 16777619u; }
  for (i = 0; i < 0x800; i++) { h ^= vram[i]; h *= 16777619u; }
  for (i = 0; i < 32; i++) { h ^= pal[i]; h *= 16777619u; }
  for (i = 0; i < 0x100; i++) { h ^= oam[i]; h *= 16777619u; }
  h ^= A; h *= 16777619u; h ^= X; h *= 16777619u; h ^= Y; h *= 16777619u;
  h ^= S; h *= 16777619u; h ^= P; h *= 16777619u;
  h ^= scx; h *= 16777619u; h ^= scy; h *= 16777619u; h ^= reg2000; h *= 16777619u; h ^= reg2001; h *= 16777619u;
  h ^= chr0; h *= 16777619u; h ^= chr1; h *= 16777619u; h ^= mmc_ctrl; h *= 16777619u;
  return h;
}
#include "fq_enhance.c"
