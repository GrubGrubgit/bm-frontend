// ng_api.c -- Ninja Gaiden thin C adapter (freestanding wasm32) over the
// pilot NG engine TU (banks 3-7 + runtime; banks 0-2 are data).
// Pattern mirrors fq_api.c/jts_api.c: boot + pad + NMI stepping + render +
// pixels. No shell changes: driven headless from node (tools/verify-ng-a.mjs).
// render()/NESPAL/ng_hash() are the game-independent PPU raster + FNV hash.
// Build (tools/build_ng.sh): combined TU from ng-recomp lift outputs, honest
// trap stubs rewritten to ng_trap (record + unreachable, like ng_trap:
// parity runs must be trap-free; any trap aborts the run loudly).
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
static char ng_trap_name[64];
static int ng_trap_seen;
void ng_trap(const char *name) {
  if (!ng_trap_seen) {
    int i;
    ng_trap_seen = 1;
    ng_trap_name[0] = 0;
    if (name) {
      i = 0;
      while (i < 63 && name[i]) { ng_trap_name[i] = name[i]; i++; }
      ng_trap_name[i] = 0;
    }
  }
  __builtin_trap();
}
int ng_trap_flag(void) { return ng_trap_seen; }
int ng_trap_namep(void) { return (int)(intptr_t)ng_trap_name; }
#include "combined_ng.c"
// ---- harness state (same pattern as fq_api.c) ----
static uint8_t stage[131072];
uint8_t chr[131072];
uint8_t framebuf[256 * 240 * 4];
static uint8_t bg_opaque[256 * 240];
static void render(void);
uint32_t ng_hash(void);
__attribute__((import_module("env"))) __attribute__((import_name("host_frame"))) void host_frame(int frame);
static int apu_tail;
static int ng_frame_no;
static uint8_t ng_pad;
static uint8_t ng_tape[131072];
// Live pad OR tape replay: headless verify scripts load ng_tape and never call
// ng_set_pad (ng_pad stays 0, so tape replay is bit-exact); the shipped shell
// never writes ng_tape (zeros, so the live pad passes through untouched).
static uint8_t ng_pad_fn(uint64_t f) { return (f < 131072 ? ng_tape[(int)f] : 0) | ng_pad; }
static void b7_entry_FFDA(void);
static void b7_entry_F91A(void);
static void ng_nmi_frame(void) {
  b7_entry_F91A();
  render();
  host_frame(ng_frame_no++);
}
void ng_boot(void) {
  memset(ram, 0x00, sizeof ram);
  memset(sram, 0x00, sizeof sram);
  memset(vram, 0, sizeof vram);
  memset(pal, 0, sizeof pal);
  memset(oam, 0, sizeof oam);
  A = 0; X = 0; Y = 0; S = 0xFD; P = 0x24;
  pad_bits = 0; pad_pos1 = 8; pad_pos2 = 8; strobe = 0; pad_latch1 = 0; pad_latch2 = 0;
  cycles = 0; scx = 0; scy = 0; sc_latch = 0; ppu_addr = 0; ppu_latch = 0;
  ppu_buf = 0; oam_addr = 0; reg2000 = 0; reg2001 = 0; ppu_openbus = 0; chr0 = 0; chr1 = 0;
  mmc_shift = 0; mmc_count = 0; mmc_ctrl = 0x0C; swbank = prg[0];
  wall_no = 0; ppu_frame = 1; synced_cyc = 0; mcpu_clk = 108; ppu_mclk = 0;
  in_nmi = 0; nmi_armed = 1; nmi_pc = 0; nmi_next_edge = 0;
  ng_frame_no = 0; ng_pad = 0;
  apu_head = 0; apu_tail = 0;
  ng_trap_seen = 0; ng_trap_name[0] = 0;
  pad_sample_fn = ng_pad_fn;
  nmi_fire_fn = ng_nmi_frame;
  nmi_log_fn = 0;
  tweaks_from_rom();
  b7_entry_FFDA();
}
int ng_tape_ptr(void) { return (int)(intptr_t)ng_tape; }
int ng_stage_ptr(void) { return (int)(intptr_t)stage; }
void ng_load_prg(void) { memcpy(prg, stage, sizeof prg); }
void ng_load_chr(void) { memcpy(chr, stage, sizeof chr); }
int ng_video_ptr(void) { return (int)(intptr_t)framebuf; }
int ng_oam_ptr(void) { return (int)(intptr_t)oam; }
int ng_frame_no_get(void) { return ng_frame_no; }
void ng_set_pad(int m) { ng_pad = (uint8_t)(m & 0xFF); }
// ---- Redux / tweak flags (4 mapped bytes; lift runtime holds the values) ----
// Boot auto-detects from the loaded ROM (base or Redux). Shell toggle:
// ON = force Redux values now; OFF = re-adopt the ROM bytes.
void ng_tweaks_from_rom(void) { tweaks_from_rom(); }
void ng_redux_set(int on) { if (on) tweaks_apply_redux(); else tweaks_apply_base(); }
int ng_redux_get(void) {
  return tw_bird == 0x01 && tw_knock == 0x00 && tw_drift == 0x01 && tw_wrap == 0x12;
}
int ng_tw_get(int i) {
  if (i == 0) return tw_bird;
  if (i == 1) return tw_knock;
  if (i == 2) return tw_drift;
  return tw_wrap;
}
void ng_tw_set(int i, int v) {
  uint8_t b = (uint8_t)(v & 0xFF);
  if (i == 0) { tw_bird = b; prg[0][0xB56B - 0x8000] = b; }
  else if (i == 1) tw_knock = b;
  else if (i == 2) tw_drift = b;
  else tw_wrap = b;
}
// ---- game-independent APU event drain (same 8-byte event layout as BM/FQ) ----
int ng_audio_read(int dst_ptr, int max) {
  uint8_t *dst = (uint8_t *)(intptr_t)dst_ptr;
  int n = 0;
  while (apu_tail < apu_head && n < max) {
    ApuEv *e = &apu_ring[(apu_tail++) & 255];
    dst[0] = (uint8_t)(e->a & 0xFF); dst[1] = (uint8_t)(e->a >> 8);
    dst[2] = e->v; dst[3] = 0;
    dst[4] = (uint8_t)(e->c & 0xFFFFFFFFu); dst[5] = (uint8_t)((e->c >> 8) & 0xFFFFFFFFu);
    dst[6] = (uint8_t)((e->c >> 16) & 0xFFFFFFFFu); dst[7] = (uint8_t)((e->c >> 24) & 0xFFFFFFFFu);
    dst += 8; n++;
  }
  return n;
}
int ng_ram_rd(int a) { return ram[a & 0x7FF]; }
void ng_ram_wr(int a, int v) { ram[a & 0x7FF] = (uint8_t)(v & 0xFF); }
void ng_snap(void) {
  uint8_t *d = stage; int bi, bidx = 0, i;
  memcpy(d, presnap2_ram, 2048); d += 2048;
  memcpy(d, vram, 2048); d += 2048;
  memcpy(d, pal, 32);
  d[32] = scx; d[33] = scy; d[34] = reg2000; d[35] = chr0; d[36] = chr1; d[37] = mmc_ctrl;
  d[38] = (uint8_t)(nmi_pc & 0xFF); d[39] = (uint8_t)(nmi_pc >> 8);
  d[40] = A; d[41] = X; d[42] = Y; d[43] = S; d[44] = P;
  for (bi = 0; bi < 8; bi++) if (swbank == prg[bi]) bidx = bi;
  d[45] = (uint8_t)bidx;
  d[46] = (uint8_t)(ng_frame_no & 0xFF); d[47] = (uint8_t)((ng_frame_no >> 8) & 0xFF);
  for (i = 48; i < 64; i++) d[i] = 0;
}
// ---- game-independent PPU raster (verbatim from fq_api.c, no menu hooks) ----
static const uint8_t NESPAL[64][3] = {
{0x75,0x75,0x75},{0x27,0x1B,0x8F},{0x00,0x00,0xAB},{0x47,0x00,0x9F},{0x8F,0x00,0x77},{0xAB,0x00,0x13},{0xA7,0x00,0x00},{0x7F,0x0B,0x00},{0x43,0x2B,0x00},{0x00,0x47,0x00},{0x00,0x51,0x00},{0x00,0x3A,0x6B},{0x00,0x00,0x00},{0x00,0x00,0x00},{0x00,0x00,0x00},{0x00,0x00,0x00},
{0xBC,0xBC,0xFC},{0x00,0x78,0xF8},{0x00,0x58,0xF8},{0x68,0x44,0xFC},{0xD8,0x00,0xCC},{0xE4,0x00,0x58},{0xF8,0x38,0x00},{0xE4,0x5C,0x10},{0xAC,0x7C,0x00},{0x00,0xB8,0x00},{0x00,0xA8,0x00},{0x00,0xA8,0x44},{0x00,0x88,0x88},{0x00,0x00,0x00},{0x00,0x00,0x00},{0x00,0x00,0x00},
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
// ---- FNV hash (same shape as fq_hash, ng state) ----
uint32_t ng_hash(void) {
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
