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
// ---- NG stats override (editor-driven; hook pattern like FQ siteovr) ----
// The static recomp bakes the kind-indexed HP table reads (LDA $B530,Y,
// 16x bank7 spawn sites) + the single contact-damage SBC $B560,Y + the
// two hit-resolution SBC #$01 decrements (b7_LDEB3 + b7_LDF1F) into wasm. The vendor rewrite
// (tools/ng_vendor.py) turns each spawn HP read into ng_kind_hp(Y, STOCK),
// the damage-table SBC operand into ng_kind_dmg(Y, STOCK), and the sword
// decrement into an ng_sword_dmg loop (stock defaults => bit-identical
// with no pack). Keyed by enemy KIND (00-49): NG tables are kind-indexed,
// so class-wide overrides are faithful here (unlike FQ where HP bytes
// double as enemy state). Sticky config, NOT reset in ng_boot (host calls
// ng_stats_reset at spawn; headless scripts call it explicitly).
#define NG_KIND_N 50
static uint8_t ng_hp_has[NG_KIND_N];
static uint8_t ng_hp_val[NG_KIND_N];
static uint8_t ng_dmg_has[NG_KIND_N];
static uint8_t ng_dmg_val[NG_KIND_N];
static uint8_t ng_sword_dmg = 1;
static uint8_t ng_kind_hp(uint8_t kind, uint8_t stock) {
  if (kind < NG_KIND_N && ng_hp_has[kind]) return ng_hp_val[kind];
  return stock;
}
static uint8_t ng_kind_dmg(uint8_t kind, uint8_t stock) {
  if (kind < NG_KIND_N && ng_dmg_has[kind]) return ng_dmg_val[kind];
  return stock;
}
void ng_stats_reset(void) {
  uint8_t i;
  for (i = 0; i < NG_KIND_N; i++) { ng_hp_has[i] = 0; ng_dmg_has[i] = 0; }
  ng_hp_val[0] = 0; ng_dmg_val[0] = 0;
  ng_sword_dmg = 1;
}
void ng_kind_set(int kind, int hp, int dmg) {
  if (kind < 0 || kind >= NG_KIND_N) return;
  if (hp < 0 || hp > 255) { ng_hp_has[kind] = 0; } else { ng_hp_has[kind] = 1; ng_hp_val[kind] = (uint8_t)hp; }
  if (dmg < 0 || dmg > 255) { ng_dmg_has[kind] = 0; } else { ng_dmg_has[kind] = 1; ng_dmg_val[kind] = (uint8_t)dmg; }
}
void ng_stats_set_sword(int n) {
  if (n >= 1 && n <= 16) ng_sword_dmg = (uint8_t)n;
}
// ---- NG AFC6 area-seed staging log (stock-identical observer) ----
// The 5 bank7 area-load paths (LC0A6 game-start, LE409/E429 death-return,
// LE4F6/E511, E526, LE8A8) all stage A=[0xAFC6+X] (X=$6D) into RAM $0600
// (bank3 enemy-slot base; consumed same-frame, so frame-boundary reads
// always see 0). The vendor rewrite logs every staging as (pc,X,A);
// game state is untouched, boots stay bit-identical.
static uint8_t ng_afc6_n;
static uint16_t ng_afc6_pc[16];
static uint8_t ng_afc6_x[16];
static uint8_t ng_afc6_a[16];
static void ng_afc6_log(uint16_t pc, uint8_t x, uint8_t a) {
  if (ng_afc6_n < 16) { ng_afc6_pc[ng_afc6_n] = pc; ng_afc6_x[ng_afc6_n] = x; ng_afc6_a[ng_afc6_n] = a; }
  if (ng_afc6_n < 255) ng_afc6_n++;
}
void ng_afc6_reset(void) { ng_afc6_n = 0; }
int ng_afc6_n_get(void) { return ng_afc6_n; }
int ng_afc6_pc_get(int i) { return (i >= 0 && i < 16) ? ng_afc6_pc[i] : -1; }
int ng_afc6_x_get(int i) { return (i >= 0 && i < 16) ? ng_afc6_x[i] : -1; }
int ng_afc6_a_get(int i) { return (i >= 0 && i < 16) ? ng_afc6_a[i] : -1; }
static int ng_spf_n; static uint8_t ng_spf_x[512]; static uint8_t ng_spf_y[512]; static uint8_t ng_spf_f0[512]; static uint8_t ng_spf_f1[512];
static void ng_spfetch_log(uint8_t x, uint8_t y, uint8_t f0, uint8_t f1) { if (ng_spf_n < 512) { ng_spf_x[ng_spf_n]=x; ng_spf_y[ng_spf_n]=y; ng_spf_f0[ng_spf_n]=f0; ng_spf_f1[ng_spf_n]=f1; } ng_spf_n++; }
void ng_spf_reset(void) { ng_spf_n = 0; }
int ng_spf_n_get(void) { return ng_spf_n; }
int ng_spf_x_get(int i) { return (i>=0&&i<512)?ng_spf_x[i]:-1; }
int ng_spf_y_get(int i) { return (i>=0&&i<512)?ng_spf_y[i]:-1; }
int ng_spf_f0_get(int i) { return (i>=0&&i<512)?ng_spf_f0[i]:-1; }
int ng_spf_f1_get(int i) { return (i>=0&&i<512)?ng_spf_f1[i]:-1; }
static int ng_spr_n; static uint8_t ng_spr_b[512];
static void ng_sprec_log(uint8_t b) { if (ng_spr_n < 512) ng_spr_b[ng_spr_n]=b; ng_spr_n++; }
void ng_spr_reset(void) { ng_spr_n = 0; }
int ng_spr_n_get(void) { return ng_spr_n; }
int ng_spr_b_get(int i) { return (i>=0&&i<512)?ng_spr_b[i]:-1; }
// ---- NG $77 write PC log (stock-identical observer) ----
// Every WR $77 in bank7 (11 sites) logs (nmi_pc, A); game state untouched.
static int ng_w77_n; static uint16_t ng_w77_pc[64]; static uint8_t ng_w77_a[64];
static void ng_w77_log(uint16_t pc, uint8_t a) { if (ng_w77_n < 64) { ng_w77_pc[ng_w77_n]=pc; ng_w77_a[ng_w77_n]=a; } ng_w77_n++; }
void ng_w77_reset(void) { ng_w77_n = 0; }
int ng_w77_n_get(void) { return ng_w77_n; }
int ng_w77_pc_get(int i) { return (i>=0&&i<64)?ng_w77_pc[i]:-1; }
int ng_w77_a_get(int i) { return (i>=0&&i<64)?ng_w77_a[i]:-1; }
static void ng_pce_log(uint16_t pc, uint8_t v);
#include "combined_ng.c"
// ---- harness state (same pattern as fq_api.c) ----
static uint8_t stage[131072];
uint8_t framebuf[256 * 240 * 4];
static uint8_t bg_opaque[256 * 240];
static void render(void);
uint32_t ng_hash(void);
__attribute__((import_module("env"))) __attribute__((import_name("host_frame"))) void host_frame(int frame);
static int apu_tail;
static int ng_frame_no;
// ---- NG PC/write event log: f8941/f8942 attribution + mid-frame order (stock-identical) ----
// ng_pce_log records (nmi_pc, frame, value); game state untouched. Frame window
// (ng_pce_win, default 0 = log everything) keeps per-frame entry PCs affordable.
static int ng_pce_n; static int ng_pce_win;
static uint16_t ng_pce_pc[4096]; static int ng_pce_fr[4096]; static uint8_t ng_pce_v[4096];
static void ng_pce_log(uint16_t pc, uint8_t v) {
  if (ng_frame_no < ng_pce_win) return;
  if (ng_pce_n < 4096) { ng_pce_pc[ng_pce_n]=pc; ng_pce_fr[ng_pce_n]=ng_frame_no; ng_pce_v[ng_pce_n]=v; }
  ng_pce_n++;
}
void ng_pce_reset(void) { ng_pce_n = 0; }
void ng_pce_win_set(int f) { ng_pce_win = f < 0 ? 0 : f; }
int ng_pce_n_get(void) { return ng_pce_n; }
int ng_pce_pc_get(int i) { return (i>=0&&i<4096)?ng_pce_pc[i]:-1; }
int ng_pce_fr_get(int i) { return (i>=0&&i<4096)?ng_pce_fr[i]:-1; }
int ng_pce_v_get(int i) { return (i>=0&&i<4096)?ng_pce_v[i]:-1; }

static uint32_t dbg_f2000, dbg_f2001, dbg_f2005, dbg_fmmc;
int ng_ppu_dbg(void) {
  unsigned d0 = dbg_f2000 & 0xFFu;
  unsigned d1 = dbg_f2001 & 0xFFu;
  unsigned d5 = dbg_f2005 & 0xFFu;
  unsigned dm = dbg_fmmc & 0xFFu;
  return (int)(d0 | (d1 << 8) | (d5 << 16) | (dm << 24));
}
int ng_ev_ptr(void) { return (int)(intptr_t)ppu_ev; }
int ng_ev_size(void) { return (int)sizeof(PpuEv); }
int ng_ev_total(void) { return (int)ppu_ev_total; }
int ng_ev_renders(void) { return (int)ppu_ev_renders; }
int ng_wall_get(void) { return (int)(wall_no & 0xFFFFFFFFu); }
int ng_ppu_ev(void) { return (int)((ppu_ev_last & 0xFFFFu) | ((ppu_ev_ovf & 0xFFFFu) << 16)); }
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
  dbg_f2000 = dbg_ppu_w2000;
  dbg_f2001 = dbg_ppu_w2001;
  dbg_f2005 = dbg_ppu_w2005;
  dbg_fmmc = dbg_mmc_commit;
  dbg_ppu_w2000 = 0;
  dbg_ppu_w2001 = 0;
  dbg_ppu_w2005 = 0;
  dbg_mmc_commit = 0;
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
  ppu_ev_reset();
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
static uint8_t r2000[240], r2001[240], rscx[240], rscy[240], rctrl[240], rcc0[240], rcc1[240];
/* replay the frame's PPU event ring into per-scanline reg state.
   Row y sees the frame-base values plus every event with scan < y
   (an event at scan s fires while row s is drawing, so rows below it
   are the first affected). vblank-setup events (scan 241+) never touch
   a visible row; they become next frame's base at the wall wrap.
   (2026-12-04 fix: previous-wall vblank setups ARE this image base;
   same-wall setups target the NEXT wall. Skip-walls leave splits tagged
   behind the render wall, so scan tags (not wall tags) place splits;
   collapsing to first=0 painted split scroll/CHR over the whole frame
   and shifted the playfield 8px vs Mesen.) */
static void replay_ppu(void) {
  int y; unsigned i; int pass;
  uint64_t wnow = wall_no;
  uint64_t fc = fc_of(cycles);
  /* wall whose visible interval we render: the current wall when we render
     during its vblank; the previous wall if the NMI fired very late. */
  uint32_t fw = (uint32_t)wnow;
  if (fc < (uint64_t)VBLANK_START && fw > 0) fw--;
  for (y = 0; y < 240; y++) {
    r2000[y] = b_reg2000; r2001[y] = b_reg2001; rscx[y] = b_scx; rscy[y] = b_scy;
    rctrl[y] = b_ctrl; rcc0[y] = b_chr0; rcc1[y] = b_chr1;
  }
  for (pass = 0; pass < 2; pass++)
  for (i = 0; i < ppu_ev_head && i < 256u; i++) {
    int s = ppu_ev[i].scan, yy, first;
    uint32_t ew = ppu_ev[i].wall;
    uint8_t a = ppu_ev[i].a, b = ppu_ev[i].b;
    if (ew > fw) continue;
    if (s >= 239) {
      /* vblank setup: previous-wall writes are this image base
         (pass 1); same-wall writes target the NEXT wall, ignore. */
      if (ew == fw) continue;
      if (pass) continue;
      first = 0;
    } else {
      /* visible split (scan-tagged; skip-wall companions share it). */
      if (!pass) continue;
      first = s + 1; if (first < 0) first = 0;
    }
    switch (ppu_ev[i].kind) {
      case 0: for (yy = first; yy < 240; yy++) r2000[yy] = a; break;
      case 1: for (yy = first; yy < 240; yy++) r2001[yy] = a; break;
      case 2: for (yy = first; yy < 240; yy++) { rscx[yy] = a; if (!pass) rscy[yy] = b; } break; /* Loopy Y: mid-frame Y writes never affect the current frame */
      case 3: for (yy = first; yy < 240; yy++) rcc0[yy] = a; break;
      case 4: for (yy = first; yy < 240; yy++) rcc1[yy] = a; break;
      case 5: for (yy = first; yy < 240; yy++) rctrl[yy] = a; break;
      default: break;
    }
  }
  b_reg2000 = reg2000; b_reg2001 = reg2001; b_scx = scx; b_scy = scy;
  b_chr0 = chr0; b_chr1 = chr1; b_ctrl = mmc_ctrl;
  ppu_ev_last = ppu_ev_head;
  ppu_ev_head = 0;
  ppu_ev_renders++;
}
static void render(void) {
  replay_ppu();
  int mode8k = !(mmc_ctrl & 0x10);
  int b0 = mode8k ? (chr0 & 0xFE) : chr0;
  int b1 = mode8k ? (chr0 & 0xFE) : chr1;
  int bb = (reg2000 & 0x10) ? b1 : b0;
  int bg_en = reg2001 & 0x08;
  int spr_en = reg2001 & 0x10;
  int bg_left = reg2001 & 0x02;
  int back_idx = pal[0] & 0x3F;
  int mir = mmc_ctrl & 3;
  int base = reg2000 & 3;
  int base_x = base & 1;
  int x, y;
  for (y = 0; y < 240; y++) {
    mode8k = !(rctrl[y] & 0x10);
    b0 = mode8k ? (rcc0[y] & 0xFE) : rcc0[y];
    b1 = mode8k ? (rcc0[y] & 0xFE) : rcc1[y];
    bb = (r2000[y] & 0x10) ? b1 : b0;
    mir = rctrl[y] & 3;
    base = r2000[y] & 3;
    base_x = base & 1;
    bg_en = r2001[y] & 0x08;
    bg_left = r2001[y] & 0x02;
    for (x = 0; x < 256; x++) {
      int vx, vy, nt, tx, ty, base_vram;
      if (mir == 2) {
        vx = (base_x * 256 + rscx[y] + x) % 512;
        vy = (rscy[y] + y) % 240;
        nt = (vx >= 256) ? 1 : 0;
        tx = (vx & 255) >> 3; ty = vy >> 3;
        base_vram = nt ? 0x400 : 0x000;
      } else if (mir == 3) {
        int base_y = (base >> 1) & 1;
        vx = (rscx[y] + x) & 255;
        vy = (base_y * 240 + rscy[y] + y) % 480;
        nt = (vy >= 240) ? 1 : 0;
        tx = vx >> 3; ty = (nt ? (vy - 240) : vy) >> 3;
        base_vram = nt ? 0x400 : 0x000;
      } else if (mir == 1) {
        vx = (rscx[y] + x) & 255; vy = (rscy[y] + y) % 240;
        tx = vx >> 3; ty = vy >> 3; base_vram = 0x400;
      } else {
        vx = (rscx[y] + x) & 255; vy = (rscy[y] + y) % 240;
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
      int hh, palb, fx, fy, r, h_entry;
      if (oy >= 0xEF) continue;
      ti = oam[s * 4 + 1];
      at = oam[s * 4 + 2];
      ox = oam[s * 4 + 3];
      { int orow = oy + 1; if (orow < 0) orow = 0; if (orow > 239) orow = 239; hh = (r2000[orow] & 0x20) ? 16 : 8; }
      h_entry = hh;
      palb = at & 3; fx = at & 0x40; fy = at & 0x80;
      for (r = 0; r < h_entry; r++) {
        int yy = oy + 1 + r;
        int hh_row, rr, t2, off, lo, hi, q;
        if (yy < 0 || yy >= 240) continue;
        hh_row = (r2000[yy] & 0x20) ? 16 : 8;
        rr = fy ? (hh_row - 1 - r) : r;
        if (r2000[yy] & 0x20) {
          int bank4k, m8 = !(rctrl[yy] & 0x10);
          int rb0 = m8 ? (rcc0[yy] & 0xFE) : rcc0[yy];
          int rb1 = m8 ? (rcc0[yy] & 0xFE) : rcc1[yy];
          if (m8) bank4k = rb0 + (ti & 1);
          else bank4k = (ti & 1) ? rb1 : rb0;
          t2 = (ti & 0xFE) + (rr >> 3);
          off = bank4k * 0x1000 + t2 * 16;
        } else {
          int m8 = !(rctrl[yy] & 0x10);
          int sb0 = m8 ? (rcc0[yy] & 0xFE) : rcc0[yy];
          int sb1 = m8 ? (rcc0[yy] & 0xFE) : rcc1[yy];
          t2 = ti;
          off = (((r2000[yy] & 0x08) ? sb1 : sb0)) * 0x1000 + t2 * 16;
        }
        lo = chr[off + (rr & 7)]; hi = chr[off + (rr & 7) + 8];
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
          if (v && xx >= 0 && xx < 256 && ((r2001[yy] & 0x04) || xx >= 8)) {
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
int ng_apu_head(void) { return (int)apu_head; }
