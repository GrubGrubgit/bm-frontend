 // cv2_api.c -- CV2 thin C adapter (freestanding wasm32) over the lifted CV2 TU.
 // Phase A: boot + pad + NMI stepping + render + pixels (mirrors FQ Phase-A).
 // No shell changes: driven headless from node (tools/verify-cv2-a.mjs).
 // render()/NESPAL/cv2_hash() are verbatim copies of the game-independent PPU
 // raster + FNV hash in fq_api.c (MMC1-aware: chr0/chr1/mmc_ctrl, same mapper).
 // Build (tools/build_cv2.sh): live TU from cv2-recomp (mkpilot.sh) copied to
 // build/vendor_cv2, honest-trap stubs rewritten to cv2_trap (record + abort,
 // like FQ cv2_trap: parity runs must be trap-free; any trap aborts loudly).
 // NOT yet wired (deferred, documented): APU ring (CV2 runtime WR drops
 // $4000-$4017; needs a runtime-side ring like apu_vendor.py, Phase-B),
 // stats/site hooks (FQ fq_vendor.py pattern, Phase-B editor value).
#include <stdint.h>
#include <stdio.h>
#include <string.h>
FILE *stderr = 0;
int fprintf(FILE *s, const char *f, ...) { (void)s; (void)f; return 0; }
int printf(const char *f, ...) { (void)f; return 0; }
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
static char cv2_trap_name[64];
static int cv2_trap_seen;
void cv2_trap(const char *name) {
  if (!cv2_trap_seen) {
    int i;
    cv2_trap_seen = 1;
    cv2_trap_name[0] = 0;
    if (name) {
      i = 0;
      while (i < 63 && name[i]) { cv2_trap_name[i] = name[i]; i++; }
      cv2_trap_name[i] = 0;
    }
  }
  __builtin_trap();
}
int cv2_trap_flag(void) { return cv2_trap_seen; }
int cv2_trap_namep(void) { return (int)(intptr_t)cv2_trap_name; }
// ---- CV2 stats overrides (pack/editor, sticky; stock defaults = bit-identical) ----
// Wired by tools/cv2_vendor.py (H-HP/H-33/H-WHIP/H-SUB/H-T88/H-NIB/H-DMG).
// Tables mirror src/pack/cv2stats.js STOCK (ROM bank1 bytes); unset = stock.
static uint8_t cv2_whip_ovr[8]; static uint8_t cv2_whip_has[8];
static uint8_t cv2_sub_ovr[10]; static uint8_t cv2_sub_has[10];
static uint8_t cv2_hp_ovr[64]; static uint8_t cv2_hp_has[64];
static uint8_t cv2_tch_ovr[64]; static uint8_t cv2_tch_has[64];
static uint8_t cv2_touch_type;

static uint8_t cv2_tab8(uint8_t i, uint8_t n, uint8_t *h, uint8_t *v, uint8_t s) {
  return (i < n && h[i]) ? v[i] : s;
}
uint8_t cv2_whip_dmg(uint8_t i, uint8_t stock) { return cv2_tab8(i, 8, cv2_whip_has, cv2_whip_ovr, stock); }
uint8_t cv2_sub_dmg(uint8_t i, uint8_t stock) { return cv2_tab8(i, 10, cv2_sub_has, cv2_sub_ovr, stock); }
uint8_t cv2_kind_hp(uint8_t t, uint8_t stock) { return cv2_tab8(t, 64, cv2_hp_has, cv2_hp_ovr, stock); }
uint8_t cv2_touch_dmg(uint8_t t, uint8_t stock) { return cv2_tab8(t, 64, cv2_tch_has, cv2_tch_ovr, stock); }
void cv2_stats_reset(void) {
  uint8_t i;
  for (i = 0; i < 8; i++) cv2_whip_has[i] = 0;
  for (i = 0; i < 10; i++) cv2_sub_has[i] = 0;
  for (i = 0; i < 64; i++) { cv2_hp_has[i] = 0; cv2_tch_has[i] = 0; }
}
static void cv2_setovr(uint8_t i, uint8_t n, uint8_t *h, uint8_t *v, int val) {
  if (i >= n) return;
  if (val < 0 || val > 255) h[i] = 0;
  else { h[i] = 1; v[i] = (uint8_t)val; }
}
void cv2_whip_set(int i, int v) { if (i >= 0 && i < 8) cv2_setovr((uint8_t)i, 8, cv2_whip_has, cv2_whip_ovr, v); }
void cv2_sub_set(int i, int v) { if (i >= 0 && i < 10) cv2_setovr((uint8_t)i, 10, cv2_sub_has, cv2_sub_ovr, v); }
void cv2_kind_set(int t, int v) { if (t >= 0 && t < 64) cv2_setovr((uint8_t)t, 64, cv2_hp_has, cv2_hp_ovr, v); }
void cv2_touch_set(int t, int v) { if (t >= 0 && t < 64) cv2_setovr((uint8_t)t, 64, cv2_tch_has, cv2_tch_ovr, v); }

#include "combined_cv2.c"
// ---- harness state (same pattern as fq_api.c) ----
static uint8_t stage[131072];
uint8_t chr[131072];
uint8_t framebuf[256 * 240 * 4];
static uint8_t bg_opaque[256 * 240];
static void render(void);
__attribute__((import_module("env"))) __attribute__((import_name("host_frame"))) void host_frame(int frame);
static int apu_tail;
static int cv2_frame_no;
static uint8_t cv2_pad;
// Live pad OR tape replay: headless verify scripts load cv2_tape and never call
// cv2_set_pad (cv2_pad stays 0, so tape replay is bit-exact); the shipped shell
// never writes cv2_tape (zeros, so the live pad passes through untouched).
static uint8_t cv2_tape[65536];
static uint8_t cv2_pad_fn(uint64_t f) { return (f < 65536 ? cv2_tape[(int)f] : 0) | cv2_pad; }
static void cv2_nmi_frame(void) {
  b7_entry_C046();
  render();
  host_frame(cv2_frame_no++);
}
void cv2_boot(void) {
  memset(ram, 0x00, sizeof ram);
  memset(sram, 0x00, sizeof sram);
  memset(vram, 0, sizeof vram);
  memset(pal, 0, sizeof pal);
  memset(oam, 0, sizeof oam);
  A = 0; X = 0; Y = 0; S = 0xFD; P = 0x24;
  pad_bits = 0; pad_pos1 = 8; pad_pos2 = 8; strobe = 0; pad_latch1 = 0; pad_latch2 = 0;
  cycles = 0; wall_no = 0; ppu_frame = 1;
  swbank = prg[0]; synced_cyc = 0; mcpu_clk = 0; ppu_mclk = 0; mmc_shift = 0; mmc_count = 0; mmc_ctrl = 0x0C;
  reg2000 = 0; reg2001 = 0; ppu_openbus = 0; chr0 = 0; chr1 = 0;
  scx = 0; scy = 0; sc_latch = 0; ppu_addr = 0; ppu_latch = 0;
  ppu_buf = 0; oam_addr = 0;
  ppu_scan = -1; ppu_dot = 340; vbl_ack_wall = (uint64_t)-1; vblank_on = 0;
  cpu_nmi = 0; cpu_nmi_prev = 0; need_nmi = 0; prevent_vbl = 0; frame_pad = 0;
  presnap2_wall = (uint64_t)-1; polled_pad = 0; pad_wall = 0; pad_frame = 0;
  last_poll_cyc = 9; max_poll_gap = 0;
  in_nmi = 0; nmi_armed = 1; nmi_pc = 0; nmi_next_edge = 0;
  uw_abort = 0;
  cv2_frame_no = 0; cv2_pad = 0;
  apu_head = 0; apu_tail = 0;
  cv2_trap_seen = 0; cv2_trap_name[0] = 0;
  nmi_log_fn = 0; uw_local_fn = 0;
  pad_sample_fn = cv2_pad_fn; nmi_fire_fn = cv2_nmi_frame;
  b7_entry_C000();
}
int cv2_tape_ptr(void) { return (int)(intptr_t)cv2_tape; }
int cv2_stage_ptr(void) { return (int)(intptr_t)stage; }
void cv2_load_prg(void) { memcpy(prg, stage, sizeof prg); }
void cv2_load_chr(void) { memcpy(chr, stage, sizeof chr); }
int cv2_video_ptr(void) { return (int)(intptr_t)framebuf; }
int cv2_oam_ptr(void) { return (int)(intptr_t)oam; }
int cv2_frame_no_get(void) { return cv2_frame_no; }
void cv2_set_pad(int m) { cv2_pad = (uint8_t)(m & 0xFF); }
// ---- game-independent APU event drain (same 8-byte event layout as BM/FQ) ----
// The runtime logs every $4000-$4017 WR into apu_ring with a cycles timestamp
// (see runtime.h); host.js audioFrame drains through this export (Phase-B shell).
int cv2_audio_read(int dst_ptr, int max) {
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
int cv2_apu_head(void) { return apu_head; }
int cv2_ram_rd(int a) { return ram[a & 0x7FF]; }
int cv2_sram_ptr(void) { return (int)(intptr_t)sram; }
int cv2_sram_size(void) { return 8192; }
// Battery aliases (FQ pattern): host save/load drives wram_*; CV2 battery is sram.
int cv2_wram_ptr(void) { return (int)(intptr_t)sram; }
int cv2_wram_size(void) { return 8192; }
// Snap record (4160B) mirrors the native engine dump_snap: live ram 2048 +
// vram 2048 + 64B footer. host_frame fires post-NMI like nmi_hook, and the
// raster below only reads PPU state, so bytes match the native record exactly.
void cv2_snap(void) {
  uint8_t *d = stage; int bi, bidx = 0, i;
  memcpy(d, ram, 2048); d += 2048;
  memcpy(d, vram, 2048); d += 2048;
  memcpy(d, pal, 32);
  d[32] = scx; d[33] = scy; d[34] = reg2000; d[35] = chr0; d[36] = chr1; d[37] = mmc_ctrl;
  d[38] = (uint8_t)(nmi_pc & 0xFF); d[39] = (uint8_t)(nmi_pc >> 8);
  d[40] = A; d[41] = X; d[42] = Y; d[43] = S; d[44] = P;
  for (bi = 0; bi < 8; bi++) if (swbank == prg[bi]) bidx = bi;
  d[45] = (uint8_t)bidx;
  d[46] = (uint8_t)(cv2_frame_no & 0xFF); d[47] = (uint8_t)((cv2_frame_no >> 8) & 0xFF);
  for (i = 48; i < 64; i++) d[i] = 0;
}

// ---- game-independent PPU raster (verbatim from fq_api.c) ----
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
      {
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
  }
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

// ---- FNV hash (verbatim from fq_api.c, renamed) ----
uint32_t cv2_hash(void) {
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
