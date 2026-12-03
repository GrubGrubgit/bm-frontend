// fq_enhance.c -- FQ engine enhancements (E1/E2/E3/E5/E8 + death-continue #3).
// Port of BM bm_api.c systems, adapted to FQ mode bytes (see scratch/FQ_DESIGN.md).
// Included at the end of fq_api.c (same TU: sees TU globals + fq_ harness vars).
// Gates: gameplay = ram[0x11]==0x03 && ram[0x13] in {0x00,0x01};
//          cinematic = ram[0x11]==0x08; menu/inv = ram[0x10]==0x56 && ram[0x11]==0x01.
// No stdlib use (freestanding, like fq_api.c). No backslashes used anywhere.
static int fq_enhanced = 0;
static int fq_saving = 0;
static int fq_map_show = 1;
static int fq_setting_volume = 8;
static int fq_setting_mute = 0;
static int fq_setting_scale = 0;
static int fq_setting_filter = 0;
void fq_enhanced_set(int v) { fq_enhanced = v ? 1 : 0; }
int fq_enhanced_get(void) { return fq_enhanced; }
void fq_saving_set(int v) { fq_saving = v ? 1 : 0; }
int fq_saving_get(void) { return fq_saving; }
void fq_map_show_set(int v) { fq_map_show = v ? 1 : 0; }
int fq_map_show_get(void) { return fq_map_show; }
int fq_setting_get(int id) {
  if (id == 0) return fq_setting_volume;
  if (id == 1) return fq_setting_mute;
  if (id == 2) return fq_setting_scale;
  if (id == 3) return fq_setting_filter;
  return -1;
}
void fq_setting_set(int id, int v) {
  if (id == 0) { if (v < 0) v = 0; if (v > 10) v = 10; fq_setting_volume = v; }
  else if (id == 1) fq_setting_mute = v ? 1 : 0;
  else if (id == 2) { if (v < 0) v = 0; if (v > 3) v = 3; fq_setting_scale = v; }
  else if (id == 3) fq_setting_filter = v ? 1 : 0;
}
#define FQ_SAVE_MAGIC 0x46515346u
#define FQ_SAVE_VERSION 2u
#define FQ_SAVE_MAX 65536u
#define FQ_SRAM_SLOTS 8
static uint8_t fq_save_stage[FQ_SAVE_MAX];
static uint8_t fq_thaw_stage[FQ_SAVE_MAX + 12];
static int fq_thaw_flag;
static int fq_thaw_result;
#define FQ_WAIT_PC0 0xC004u
#define FQ_WAIT_PC1 0xC006u
static int fq_wait_ok(uint32_t pc) { return pc == FQ_WAIT_PC0 || pc == FQ_WAIT_PC1; }
static int fq_boot_done = 0;
static int fq_just_thawed = 0;
static int fq_last_int_pc;
static uint32_t fq_save_len;
static void fq_w32(uint8_t *d, uint32_t *o, uint32_t v) { d[(*o)++] = (uint8_t)v; d[(*o)++] = (uint8_t)(v >> 8); d[(*o)++] = (uint8_t)(v >> 16); d[(*o)++] = (uint8_t)(v >> 24); }
static void fq_w64(uint8_t *d, uint32_t *o, uint64_t v) { fq_w32(d, o, (uint32_t)v); fq_w32(d, o, (uint32_t)(v >> 32)); }
static uint32_t fq_r32(const uint8_t *d, uint32_t *o) { uint32_t v = d[*o] | ((uint32_t)d[*o+1] << 8) | ((uint32_t)d[*o+2] << 16) | ((uint32_t)d[*o+3] << 24); *o += 4; return v; }
static uint64_t fq_r64(const uint8_t *d, uint32_t *o) { uint64_t lo = fq_r32(d, o), hi = fq_r32(d, o); return lo | (hi << 32); }
static void fq_visit_snapshot(uint8_t *d, uint32_t *o);
static void fq_trail_snapshot(uint8_t *d, uint32_t *o);
static void fq_trail_clear(void);
static void fq_visit_restore(const uint8_t *d, uint32_t *o, uint32_t ver);
static void fq_visit_mark(void);
static void fq_transit_note(void);
// ---- E8 exploration tracking (visited cells per $10 zone) ----
// zone = ram[0x10] (256 zones max); cell = (scrollX>>4 & 31, scrollY>>4 & 31).
// scrollX = ram[0xDB]:ram[0xDA], scrollY = ram[0xDD]:ram[0xDC] (DD const 03 short walks).
static uint8_t fq_visit_bits[256][128];
static int8_t fq_trail_slot[256];
static int fq_trail_cx, fq_trail_cy, fq_trail_valid;
static int fq_trail_prevzone = -1, fq_trail_prevcell = -1;
static int fq_th_area = -1, fq_th_x = 0, fq_th_y = 0, fq_th_hold = 0, fq_th_timer = 0;
static int fq_gameplay_now(void) {
  if (ram[0x11] != 0x03) return 0;
  if (ram[0x13] != 0x00 && ram[0x13] != 0x01) return 0;
  return 1;
}
static int fq_zone_now(void) { return ram[0x10] & 255; }
static int fq_cell_now(int *sx, int *sy) {
  int x = (ram[0xDB] << 8) | ram[0xDA];
  int y = (ram[0xDD] << 8) | ram[0xDC];
  *sx = (x >> 4) & 31; *sy = (y >> 4) & 31;
  return 1;
}
static void fq_trail_clear(void) {
  int i;
  for (i = 0; i < 256; i++) fq_trail_slot[i] = -1;
  fq_trail_cx = 8; fq_trail_cy = 8; fq_trail_valid = 0;
  fq_trail_prevzone = -1; fq_trail_prevcell = -1;
}
static void fq_trail_reseed(int zone) {
  int c, cx, cy, any = 0, i;
  for (i = 0; i < 256; i++) fq_trail_slot[i] = -1;
  for (c = 0; c < 1024; c++) {
    if (!((fq_visit_bits[zone][c >> 3] >> (c & 7)) & 1)) continue;
    cx = c & 31; cy = (c >> 5) & 31;
    { int si = ((cy >> 1) + 4) * 16 + ((cx >> 1) + 4); if (si < 0) si = 0; if (si > 255) si = 255; fq_trail_slot[si] = (int8_t)((cy >> 1) * 16 + (cx >> 1)); } /*TRAILCLAMP*/
    any = 1;
  }
  fq_trail_valid = any;
  fq_trail_cx = 8; fq_trail_cy = 8;
  fq_trail_prevzone = zone; fq_trail_prevcell = -1;
}
static void fq_trail_note(int zone, int cell) {
  int cx = cell & 31, cy = (cell >> 5) & 31;
  int qx = cx >> 1, qy = cy >> 1, qc = qy * 16 + qx;
  int i, fx = -1, fy = -1;
  if (zone != fq_trail_prevzone) { fq_trail_reseed(zone); }
  if (!fq_trail_valid) {
    fq_trail_slot[8 * 16 + 8] = (int8_t)qc;
    fq_trail_cx = 8; fq_trail_cy = 8; fq_trail_valid = 1;
  } else if (fq_trail_prevcell >= 0 && fq_trail_prevcell != qc) {
    int ox = fq_trail_prevcell & 15, oy = (fq_trail_prevcell >> 4) & 15;
    int dx = qx - ox, dy = qy - oy, stepx = 0, stepy = 0;
    if (dx >= -1 && dx <= 1 && dy >= -1 && dy <= 1) { stepx = dx; stepy = dy; }
    else if (oy == qy) stepx = (dx < 0) ? 1 : -1;
    else if (ox == qx) stepy = (dy < 0) ? 1 : -1;
    else { stepx = (dx < 0) ? 1 : -1; stepy = (dy < 0) ? 1 : -1; }
    { int nx = fq_trail_cx + stepx, ny = fq_trail_cy + stepy;
      if (nx < 0) nx = 0; if (nx > 15) nx = 15;
      if (ny < 0) ny = 0; if (ny > 15) ny = 15;
      fq_trail_slot[ny * 16 + nx] = (int8_t)qc;
      fq_trail_cx = nx; fq_trail_cy = ny; }
  } else if (fq_trail_prevcell < 0) {
    for (i = 0; i < 256; i++) if (fq_trail_slot[i] == qc) { fx = i & 15; fy = i >> 4; break; }
    if (fx >= 0) { fq_trail_cx = fx; fq_trail_cy = fy; }
    else if (fq_trail_slot[fq_trail_cy * 16 + fq_trail_cx] == -1) { fq_trail_slot[fq_trail_cy * 16 + fq_trail_cx] = (int8_t)qc; }
    else {
      int rr, x, y, done = 0;
      for (rr = 0; rr < 16 && !done; rr++) for (y = 0; y < 16 && !done; y++) for (x = 0; x < 16 && !done; x++) {
        int ddx = x - 8; if (ddx < 0) ddx = -ddx;
        int ddy = y - 8; if (ddy < 0) ddy = -ddy;
        if (ddx + ddy != rr) continue;
        if (fq_trail_slot[y * 16 + x] == -1) { fq_trail_slot[y * 16 + x] = (int8_t)qc; fq_trail_cx = x; fq_trail_cy = y; done = 1; }
      }
    }
  }
  fq_trail_prevcell = qc; fq_trail_prevzone = zone;
}
static void fq_trail_snapshot(uint8_t *d, uint32_t *o) {
  uint32_t i;
  for (i = 0; i < 256u; i++) d[(*o)++] = (uint8_t)fq_trail_slot[i];
  d[(*o)++] = (uint8_t)fq_trail_cx; d[(*o)++] = (uint8_t)fq_trail_cy;
  d[(*o)++] = (uint8_t)fq_trail_valid;
}
static void fq_trail_restore(const uint8_t *d, uint32_t *o) {
  uint32_t i;
  for (i = 0; i < 256u; i++) fq_trail_slot[i] = (int8_t)d[(*o)++];
  fq_trail_cx = d[(*o)++]; fq_trail_cy = d[(*o)++]; fq_trail_valid = d[(*o)++];
  fq_trail_prevzone = -1; fq_trail_prevcell = -1;
}
static void fq_transit_note(void) {
  int sx, sy, x, y, dx, dy;
  int zone = fq_zone_now();
  if (!fq_cell_now(&sx, &sy)) return;
  x = sx; y = sy;
  if (fq_th_area < 0) { fq_th_area = zone; fq_th_x = x; fq_th_y = y; return; }
  if (zone != fq_th_area) { fq_th_hold = 1; fq_th_timer = 0; fq_th_area = zone; fq_th_x = x; fq_th_y = y; return; }
  if (fq_th_hold) {
    dx = x - fq_th_x; if (dx < 0) dx = -dx;
    dy = y - fq_th_y; if (dy < 0) dy = -dy;
    if (dx + dy > 4) fq_th_hold = 0;
    else if (++fq_th_timer > 300) fq_th_hold = 0;
  }
  fq_th_x = x; fq_th_y = y;
}
int fq_visit_held(void) { return fq_th_hold; }
static void fq_visit_mark(void) {
  int zone, sx, sy, cell;
  fq_cell_now(&sx, &sy);
  zone = fq_zone_now();
  cell = sy * 32 + sx;
  fq_visit_bits[zone][cell >> 3] |= (uint8_t)(1 << (cell & 7));
  fq_trail_note(zone, cell);
}
static void fq_visit_snapshot(uint8_t *d, uint32_t *o) {
  uint32_t i;
  for (i = 0; i < 32768u; i++) d[(*o)++] = ((const uint8_t *)fq_visit_bits)[i];
}
static void fq_visit_restore(const uint8_t *d, uint32_t *o, uint32_t ver) {
  uint32_t i;
  if (ver >= 1u) { for (i = 0; i < 32768u; i++) ((uint8_t *)fq_visit_bits)[i] = d[(*o)++]; }
  else { for (i = 0; i < 32768u; i++) ((uint8_t *)fq_visit_bits)[i] = 0; }
  if (ver >= 1u) fq_trail_restore(d, o);
  else fq_trail_clear();
  fq_th_area = -1; fq_th_hold = 0; fq_th_timer = 0;
}
int fq_visit_ptr(void) { return (int)(intptr_t)fq_visit_bits; }
int fq_visit_size(void) { return 32768; }
int fq_visit_get(int zone, int sx, int sy) {
  int cell;
  if (zone < 0 || zone > 255 || sx < 0 || sx > 31 || sy < 0 || sy > 31) return -1;
  cell = sy * 32 + sx;
  return (fq_visit_bits[zone][cell >> 3] >> (cell & 7)) & 1;
}
void fq_visit_set(int zone, int sx, int sy, int v) {
  uint8_t m;
  int cell;
  if (zone < 0 || zone > 255 || sx < 0 || sx > 31 || sy < 0 || sy > 31) return;
  cell = sy * 32 + sx;
  m = (uint8_t)(1 << (cell & 7));
  if (v) fq_visit_bits[zone][cell >> 3] |= m;
  else fq_visit_bits[zone][cell >> 3] &= (uint8_t)~m;
}
int fq_visit_cur(void) {
  int sx, sy;
  if (!fq_gameplay_now()) return -1;
  if (fq_th_hold) return -1;
  if (!fq_cell_now(&sx, &sy)) return -1;
  return fq_zone_now() * 1024 + sy * 32 + sx;
}
void fq_visit_reset(void) {
  uint32_t i;
  for (i = 0; i < 32768u; i++) ((uint8_t *)fq_visit_bits)[i] = 0;
  fq_trail_clear(); fq_th_area = -1; fq_th_hold = 0; fq_th_timer = 0;
}
// ---- freeze/thaw (exact-state blobs; FQ layout, magic FQSF v1) ----
static uint32_t fq_save_write(uint8_t *d, uint32_t int_pc) {
  uint32_t o = 0;
  uint32_t i;
  fq_w32(d, &o, FQ_SAVE_MAGIC); fq_w32(d, &o, FQ_SAVE_VERSION); fq_w32(d, &o, 0);
  fq_w32(d, &o, (uint32_t)fq_frame_no);
  fq_w32(d, &o, int_pc);
  fq_w64(d, &o, wall_no); fq_w64(d, &o, pad_wall); fq_w64(d, &o, cycles);
  fq_w32(d, &o, (uint32_t)_cycpp); fq_w32(d, &o, nmi_pc); fq_w64(d, &o, nmi_next_edge);
  fq_w32(d, &o, (uint32_t)nmi_armed); fq_w32(d, &o, (uint32_t)in_nmi);
  fq_w32(d, &o, A); fq_w32(d, &o, X); fq_w32(d, &o, Y); fq_w32(d, &o, S); fq_w32(d, &o, P);
  fq_w32(d, &o, pad_bits); fq_w32(d, &o, (uint32_t)pad_pos1); fq_w32(d, &o, (uint32_t)pad_pos2); fq_w32(d, &o, (uint32_t)strobe);
  fq_w32(d, &o, (uint32_t)mmc_shift); fq_w32(d, &o, (uint32_t)mmc_count); fq_w32(d, &o, mmc_ctrl);
  fq_w32(d, &o, scx); fq_w32(d, &o, scy); fq_w32(d, &o, (uint32_t)sc_latch);
  fq_w32(d, &o, ppu_addr); fq_w32(d, &o, (uint32_t)ppu_latch); fq_w32(d, &o, ppu_buf);
  fq_w32(d, &o, oam_addr); fq_w32(d, &o, reg2000); fq_w32(d, &o, reg2001);
  fq_w32(d, &o, chr0); fq_w32(d, &o, chr1); fq_w32(d, &o, ppu_openbus);
  fq_w32(d, &o, pad_latch1); fq_w32(d, &o, pad_latch2);
  fq_w32(d, &o, (uint32_t)ppu_scan); fq_w32(d, &o, (uint32_t)ppu_dot); fq_w32(d, &o, ppu_frame);
  fq_w32(d, &o, vblank_on); fq_w32(d, &o, cpu_nmi); fq_w32(d, &o, cpu_nmi_prev);
  fq_w32(d, &o, need_nmi); fq_w32(d, &o, prevent_vbl);
  fq_w64(d, &o, vbl_ack_wall); fq_w64(d, &o, ppu_mclk); fq_w64(d, &o, mcpu_clk); fq_w64(d, &o, synced_cyc);
  fq_w32(d, &o, frame_pad); fq_w32(d, &o, polled_pad); fq_w64(d, &o, last_poll_cyc);
  fq_w64(d, &o, max_poll_gap); fq_w64(d, &o, max_gap_wall); fq_w64(d, &o, max_gap_cyc);
  fq_w32(d, &o, (uint32_t)trim_L6CD); fq_w32(d, &o, (uint32_t)trim_8C00);
  fq_w32(d, &o, (uint32_t)(swbank - prg[0]) / 0x4000u);
  fq_w32(d, &o, (uint32_t)apu_head); fq_w32(d, &o, (uint32_t)apu_tail);
  fq_w32(d, &o, (uint32_t)b5_unwind); fq_w32(d, &o, (uint32_t)b6_tailchain);
  fq_w32(d, &o, (uint32_t)uw_abort); fq_w32(d, &o, (uint32_t)uw_888C); fq_w32(d, &o, (uint32_t)uw_9488); fq_w32(d, &o, (uint32_t)uw_9434);
  fq_w32(d, &o, (uint32_t)uw_9007);
  for (i = 0; i < 2048u; i++) d[o++] = ram[i];
  for (i = 0; i < 2048u; i++) d[o++] = vram[i];
  for (i = 0; i < 32u; i++) d[o++] = pal[i];
  for (i = 0; i < 256u; i++) d[o++] = oam[i];
  for (i = 0; i < 8192u; i++) d[o++] = wram[i];
  for (i = 0; i < 256u; i++) { fq_w32(d, &o, apu_ring[i].a); fq_w32(d, &o, apu_ring[i].v); fq_w32(d, &o, apu_ring[i].c); }
  fq_visit_snapshot(d, &o);
  fq_trail_snapshot(d, &o);
  d[8] = (uint8_t)o; d[9] = (uint8_t)(o >> 8); d[10] = (uint8_t)(o >> 16); d[11] = (uint8_t)(o >> 24);
  return o;
}
static void fq_save_read(const uint8_t *d) {
  uint32_t o = 12;
  uint32_t i;
  uint64_t w;
  fq_frame_no = (int)fq_r32(d, &o); o += 4;
  wall_no = fq_r64(d, &o); pad_wall = fq_r64(d, &o); cycles = fq_r64(d, &o);
  _cycpp = (uint16_t)fq_r32(d, &o); nmi_pc = (uint16_t)fq_r32(d, &o); nmi_next_edge = fq_r64(d, &o);
  nmi_armed = (int)fq_r32(d, &o); in_nmi = (int)fq_r32(d, &o);
  A = (uint8_t)fq_r32(d, &o); X = (uint8_t)fq_r32(d, &o); Y = (uint8_t)fq_r32(d, &o); S = (uint8_t)fq_r32(d, &o); P = (uint8_t)fq_r32(d, &o);
  pad_bits = (uint8_t)fq_r32(d, &o); pad_pos1 = (int)fq_r32(d, &o); pad_pos2 = (int)fq_r32(d, &o); strobe = (int)fq_r32(d, &o);
  mmc_shift = (int)fq_r32(d, &o); mmc_count = (int)fq_r32(d, &o); mmc_ctrl = (uint8_t)fq_r32(d, &o);
  scx = (uint8_t)fq_r32(d, &o); scy = (uint8_t)fq_r32(d, &o); sc_latch = (int)fq_r32(d, &o);
  ppu_addr = (uint16_t)fq_r32(d, &o); ppu_latch = (int)fq_r32(d, &o); ppu_buf = (uint8_t)fq_r32(d, &o);
  oam_addr = (uint8_t)fq_r32(d, &o); reg2000 = (uint8_t)fq_r32(d, &o); reg2001 = (uint8_t)fq_r32(d, &o);
  chr0 = (uint8_t)fq_r32(d, &o); chr1 = (uint8_t)fq_r32(d, &o); ppu_openbus = (uint8_t)fq_r32(d, &o);
  pad_latch1 = (uint8_t)fq_r32(d, &o); pad_latch2 = (uint8_t)fq_r32(d, &o);
  ppu_scan = (int)fq_r32(d, &o); ppu_dot = (int)fq_r32(d, &o); ppu_frame = fq_r32(d, &o);
  vblank_on = (uint8_t)fq_r32(d, &o); cpu_nmi = (uint8_t)fq_r32(d, &o); cpu_nmi_prev = (uint8_t)fq_r32(d, &o);
  need_nmi = (uint8_t)fq_r32(d, &o); prevent_vbl = (uint8_t)fq_r32(d, &o);
  vbl_ack_wall = fq_r64(d, &o); ppu_mclk = fq_r64(d, &o); mcpu_clk = fq_r64(d, &o); synced_cyc = fq_r64(d, &o);
  frame_pad = (uint8_t)fq_r32(d, &o); polled_pad = (uint8_t)fq_r32(d, &o); last_poll_cyc = fq_r64(d, &o);
  max_poll_gap = fq_r64(d, &o); max_gap_wall = fq_r64(d, &o); max_gap_cyc = fq_r64(d, &o);
  trim_L6CD = (int)fq_r32(d, &o); trim_8C00 = (int)fq_r32(d, &o);
  w = fq_r32(d, &o); swbank = prg[w & 7u];
  apu_head = (int)fq_r32(d, &o); apu_tail = (int)fq_r32(d, &o);
  b5_unwind = (int)fq_r32(d, &o); b6_tailchain = (int)fq_r32(d, &o);
  uw_abort = (int)fq_r32(d, &o); uw_888C = (int)fq_r32(d, &o); uw_9488 = (int)fq_r32(d, &o); uw_9434 = (int)fq_r32(d, &o);
  uw_9007 = (int)fq_r32(d, &o);
  for (i = 0; i < 2048u; i++) ram[i] = d[o++];
  for (i = 0; i < 2048u; i++) vram[i] = d[o++];
  for (i = 0; i < 32u; i++) pal[i] = d[o++];
  for (i = 0; i < 256u; i++) oam[i] = d[o++];
  for (i = 0; i < 8192u; i++) wram[i] = d[o++];
  for (i = 0; i < 256u; i++) { apu_ring[i].a = fq_r32(d, &o); apu_ring[i].v = fq_r32(d, &o); apu_ring[i].c = fq_r32(d, &o); }
  fq_visit_restore(d, &o, 1u);
  for (i = 0; i < 2048u; i++) presnap2_ram[i] = ram[i];
  presnap2_cyc = cycles;
  presnap2_S = S; presnap2_P = P; presnap2_A = A; presnap2_X = X; presnap2_Y = Y; presnap2_pc = nmi_pc;
  presnap2_wall = wall_no;
}
static void fq_save_stage_freeze(void) {
  fq_save_len = fq_save_write(fq_save_stage, (uint32_t)fq_last_int_pc);
}
void fq_thaw_maybe(void) {
  uint32_t f0;
  fq_last_int_pc = (int)nmi_pc;
  if (!fq_boot_done && fq_gameplay_now()) fq_boot_done = 1;
  f0 = fq_thaw_stage[0] | ((uint32_t)fq_thaw_stage[1] << 8) | ((uint32_t)fq_thaw_stage[2] << 16) | ((uint32_t)fq_thaw_stage[3] << 24);
  if (f0) {
    const uint8_t *d = fq_thaw_stage + 12;
    uint32_t o = 0, len;
    fq_thaw_flag = 0;
    fq_thaw_result = -1;
    len = fq_thaw_stage[8] | ((uint32_t)fq_thaw_stage[9] << 8) | ((uint32_t)fq_thaw_stage[10] << 16) | ((uint32_t)fq_thaw_stage[11] << 24);
    if (len < 64 || len > FQ_SAVE_MAX) { fq_thaw_result = -1; goto fq_tw_fail; }
    if (fq_r32(d, &o) != FQ_SAVE_MAGIC) { fq_thaw_result = -2; goto fq_tw_fail; }
    { uint32_t blobver = fq_r32(d, &o); if (blobver != FQ_SAVE_VERSION) { fq_thaw_result = -3; goto fq_tw_fail; } }
    if (fq_r32(d, &o) != len) { fq_thaw_result = -4; goto fq_tw_fail; }
    { (void)fq_r32(d, &o); uint32_t frozen_pc = fq_r32(d, &o);
      if (!fq_wait_ok(frozen_pc)) { fq_thaw_result = -5; goto fq_tw_keep; }
      if (!fq_wait_ok((uint32_t)nmi_pc)) { fq_thaw_result = -6; goto fq_tw_keep; }
      if (!fq_boot_done) { fq_thaw_result = -7; goto fq_tw_keep; } }
    fq_save_read(d);
    fq_just_thawed = 1;
    fq_thaw_result = 1;
    fq_thaw_stage[0] = fq_thaw_stage[1] = fq_thaw_stage[2] = fq_thaw_stage[3] = 0;
    goto fq_tw_done;
  fq_tw_fail:
    fq_thaw_stage[0] = fq_thaw_stage[1] = fq_thaw_stage[2] = fq_thaw_stage[3] = 0;
    goto fq_tw_done;
  fq_tw_keep:
  fq_tw_done:
    fq_thaw_stage[4] = (uint8_t)fq_thaw_result; fq_thaw_stage[5] = (uint8_t)((uint32_t)fq_thaw_result >> 8); fq_thaw_stage[6] = (uint8_t)((uint32_t)fq_thaw_result >> 16); fq_thaw_stage[7] = (uint8_t)((uint32_t)fq_thaw_result >> 24);
  } else {
    if (fq_wait_ok((uint32_t)nmi_pc)) fq_save_stage_freeze();
  }
}
int fq_savestate_ptr(void) { return (int)(intptr_t)fq_save_stage; }
int fq_savestate_len(void) { return (int)fq_save_len; }
int fq_thaw_staging_ptr(void) { return (int)(intptr_t)fq_thaw_stage; }
int fq_last_int_pc_get(void) { return fq_last_int_pc; }
int fq_thaw_result_get(void) { return fq_thaw_result; }
void fq_ram_wr(int a, int v) { ram[a & 0x7FF] = (uint8_t)(v & 0xFF); }
int fq_ram_ptr(void) { return (int)(intptr_t)ram; }
int fq_vram_ptr(void) { return (int)(intptr_t)vram; }
// ---- E1 in-engine SRAM (exact-state slots, no passwords) ----
// 8 manual slots (shared with E5-style shell shuttle) + 1 silent-auto slot
// (E5 doorway autosaves; #3 death-continue source). Sticky across resets.
static uint8_t fq_sram_blob[FQ_SRAM_SLOTS][FQ_SAVE_MAX];
static uint32_t fq_sram_len[FQ_SRAM_SLOTS];
static int fq_sram_occ[FQ_SRAM_SLOTS];
static int fq_sram_zone[FQ_SRAM_SLOTS], fq_sram_sx[FQ_SRAM_SLOTS], fq_sram_sy[FQ_SRAM_SLOTS];
static int fq_sram_frame[FQ_SRAM_SLOTS];
static uint32_t fq_sram_crc[FQ_SRAM_SLOTS];
static int fq_sram_last = -1;
static uint8_t fq_auto_blob[FQ_SAVE_MAX];
static uint32_t fq_auto_len;
static int fq_auto_occ = 0;
static int fq_auto_zone, fq_auto_sx, fq_auto_sy, fq_auto_frame;
static int fq_sram_valid_blob(const uint8_t *d, uint32_t len) {
  uint32_t o = 0;
  if (len < 64 || len > FQ_SAVE_MAX) return -1;
  if (fq_r32(d, &o) != FQ_SAVE_MAGIC) return -2;
  { uint32_t blobver = fq_r32(d, &o); if (blobver != FQ_SAVE_VERSION) return -3; }
  if (fq_r32(d, &o) != len) return -4;
  return 0;
}
static void fq_cur_meta(int *zone, int *sx, int *sy, int *frame) {
  int cx = 0, cy = 0;
  fq_cell_now(&cx, &cy);
  *zone = fq_zone_now(); *sx = cx; *sy = cy; *frame = fq_frame_no;
}
int fq_sram_save(int slot, uint32_t crc) {
  uint32_t i;
  if (slot < 0 || slot >= FQ_SRAM_SLOTS) return -1;
  if (fq_sram_valid_blob(fq_save_stage, fq_save_len) != 0) return -2;
  for (i = 0; i < fq_save_len; i++) fq_sram_blob[slot][i] = fq_save_stage[i];
  fq_sram_len[slot] = fq_save_len;
  fq_cur_meta(&fq_sram_zone[slot], &fq_sram_sx[slot], &fq_sram_sy[slot], &fq_sram_frame[slot]);
  fq_sram_crc[slot] = crc; fq_sram_occ[slot] = 1; fq_sram_last = slot;
  return 0;
}
int fq_sram_save_auto(void) {
  uint32_t i;
  if (fq_sram_valid_blob(fq_save_stage, fq_save_len) != 0) return -2;
  for (i = 0; i < fq_save_len; i++) fq_auto_blob[i] = fq_save_stage[i];
  fq_auto_len = fq_save_len;
  fq_cur_meta(&fq_auto_zone, &fq_auto_sx, &fq_auto_sy, &fq_auto_frame);
  fq_auto_occ = 1;
  return 0;
}
int fq_sram_store(int slot, uint32_t crc) {
  const uint8_t *d = fq_thaw_stage + 12;
  uint32_t len = fq_thaw_stage[8] | ((uint32_t)fq_thaw_stage[9] << 8) | ((uint32_t)fq_thaw_stage[10] << 16) | ((uint32_t)fq_thaw_stage[11] << 24);
  uint32_t i;
  if (slot < 0 || slot >= FQ_SRAM_SLOTS) return -1;
  if (fq_sram_valid_blob(d, len) != 0) return -2;
  for (i = 0; i < len; i++) fq_sram_blob[slot][i] = d[i];
  fq_sram_len[slot] = len;
  fq_sram_frame[slot] = 0; fq_sram_zone[slot] = 0; fq_sram_sx[slot] = 0; fq_sram_sy[slot] = 0;
  fq_sram_crc[slot] = crc; fq_sram_occ[slot] = 1; fq_sram_last = slot;
  return 0;
}
static int fq_stage_thaw_blob(const uint8_t *d, uint32_t len) {
  uint32_t i;
  if (fq_sram_valid_blob(d, len) != 0) return -2;
  for (i = 0; i < len; i++) fq_thaw_stage[12 + i] = d[i];
  fq_thaw_stage[8] = (uint8_t)(len & 255); fq_thaw_stage[9] = (uint8_t)((len >> 8) & 255);
  fq_thaw_stage[10] = (uint8_t)((len >> 16) & 255); fq_thaw_stage[11] = (uint8_t)((len >> 24) & 255);
  fq_thaw_stage[0] = 1; fq_thaw_stage[1] = fq_thaw_stage[2] = fq_thaw_stage[3] = 0;
  return 1;
}
int fq_sram_load(int slot, uint32_t crc) {
  if (slot < 0 || slot >= FQ_SRAM_SLOTS) return -1;
  if (!fq_sram_occ[slot]) return -2;
  if (fq_sram_crc[slot] != crc) return -3;
  return fq_stage_thaw_blob(fq_sram_blob[slot], fq_sram_len[slot]);
}
int fq_sram_info(int slot, int field) {
  if (slot < 0 || slot >= FQ_SRAM_SLOTS) return -1;
  if (!fq_sram_occ[slot] && field != 0) return -2;
  if (field == 0) return fq_sram_occ[slot];
  if (field == 1) return fq_sram_zone[slot];
  if (field == 2) return fq_sram_sx[slot];
  if (field == 3) return fq_sram_sy[slot];
  if (field == 4) return fq_sram_frame[slot];
  if (field == 5) return (int)fq_sram_crc[slot];
  return -1;
}
int fq_sram_last_get(void) { return fq_sram_last; }
int fq_sram_blob_ptr(int slot) {
  if (slot < 0 || slot >= FQ_SRAM_SLOTS || !fq_sram_occ[slot]) return 0;
  return (int)(intptr_t)fq_sram_blob[slot];
}
int fq_sram_blob_len(int slot) {
  if (slot < 0 || slot >= FQ_SRAM_SLOTS || !fq_sram_occ[slot]) return 0;
  return (int)fq_sram_len[slot];
}
int fq_auto_info(int field) {
  if (field == 0) return fq_auto_occ;
  if (!fq_auto_occ) return -2;
  if (field == 1) return fq_auto_zone;
  if (field == 2) return fq_auto_sx;
  if (field == 3) return fq_auto_sy;
  if (field == 4) return fq_auto_frame;
  if (field == 6) return (int)fq_auto_len;
  return -1;
}
int fq_auto_blob_ptr(void) { return fq_auto_occ ? (int)(intptr_t)fq_auto_blob : 0; }
int fq_thaw_newest(void) {
  int best = -1, i;
  if (fq_auto_occ) best = -2;
  for (i = 0; i < FQ_SRAM_SLOTS; i++) {
    if (!fq_sram_occ[i]) continue;
    if (best == -2) { if (fq_sram_frame[i] > fq_auto_frame) best = i; }
    else if (best < 0 || fq_sram_frame[i] > fq_sram_frame[best]) best = i;
  }
  if (best == -2) return fq_stage_thaw_blob(fq_auto_blob, fq_auto_len);
  if (best >= 0) return fq_stage_thaw_blob(fq_sram_blob[best], fq_sram_len[best]);
  return -1;
}
int fq_has_save(void) {
  int i;
  if (fq_auto_occ) return 1;
  for (i = 0; i < FQ_SRAM_SLOTS; i++) if (fq_sram_occ[i]) return 1;
  return 0;
}
// ---- menu state (names match fq_api.c render() modal switch) ----
static int menu_phase = 0;
static int menu_cursor = 0;
static int menu_cooldown = 0;
static int menu_swallow = 0;
static int pmenu_phase = 0;
static int pmenu_cursor = 0;
static int pmenu_cooldown = 0;
static int pmenu_swallow = 0;
static int pmenu_pending_load = -1;
static int pmenu_swallow_cd = 0;
static int pmenu_in_map = 0;
static int pmenu_map_zone = 0;
static int ev5_phase = 0;
static int ev5_snap_taken = 0;
static int fq_fn_prev = 0;
static int fq_tick_prev = 0;
static int fq_swallow_cd = 0;
static int fq_newgame_taps = 0;
static int fq_prev10 = -1, fq_prev11 = -1;
static int fq_death_arm = 0;
static int fq_death_age = 0;
static int fq_did_thaw_tick = 0;

static int fq_frozen_ok = 0;
static uint8_t fq_frozen[FQ_SAVE_MAX];
static uint32_t fq_frozen_len = 0;
static int fq_e2_dismiss_cd = 0;
// ---- FQ pixel font: menus render as framebuffer pixels AFTER render().
// CHR banks are area-dependent and no one page holds a full ASCII font
// (page 1 has A-Z but junk space/digits/pipe; old bb=7 force is graphics).
// Pixel text is bank-independent and can never corrupt game art. A-Z are
// copied at boot from CHR page 1 (verified letterforms); digits/punct
// are hand-drawn below. fq_menu_text keeps its row/col cell API so all
// draw_* callers are unchanged; output now lands in the post-render pass
// (fq_menu_text_px, called from fq_map_blits after render()). ----
static void fq_px(int x, int y, uint8_t r, uint8_t g, uint8_t b);
static uint8_t fq_glyph[96][8];
static int fq_font_ready = 0;
static void fq_font_init(void) {
  int t, y;
  static const uint8_t dig[10][8] = {
    {60,102,102,102,102,102,60,0},
    {16,48,16,16,16,16,56,0},
    {60,102,6,12,24,48,126,0},
    {60,102,6,28,6,102,60,0},
    {12,28,60,102,126,12,12,0},
    {126,96,124,6,6,102,60,0},
    {60,96,96,124,102,102,60,0},
    {126,6,12,24,24,24,24,0},
    {60,102,102,60,102,102,60,0},
    {60,102,102,62,6,6,60,0}
  };
  static const uint8_t gt[8] = {128,64,32,16,32,64,128,0};
  static const uint8_t qm[8] = {60,102,6,12,24,0,24,0};
  static const uint8_t az[26][8] = {
    {24,60,102,102,126,102,102,0},
    {126,102,102,124,102,102,126,0},
    {60,102,96,96,96,102,60,0},
    {120,108,102,102,102,108,120,0},
    {126,96,96,120,96,96,126,0},
    {126,96,96,120,96,96,96,0},
    {60,102,96,110,102,102,62,0},
    {102,102,102,126,102,102,102,0},
    {60,24,24,24,24,24,60,0},
    {30,12,12,12,12,108,56,0},
    {102,108,120,112,120,108,102,0},
    {96,96,96,96,96,102,126,0},
    {99,119,127,107,99,99,99,0},
    {102,118,126,126,110,102,102,0},
    {60,102,102,102,102,102,60,0},
    {124,102,102,124,96,96,96,0},
    {60,102,102,102,102,60,14,0},
    {124,102,102,124,120,108,102,0},
    {60,102,96,60,6,102,60,0},
    {126,24,24,24,24,24,24,0},
    {102,102,102,102,102,102,60,0},
    {102,102,102,102,102,60,24,0},
    {99,99,99,107,127,119,99,0},
    {102,102,60,24,60,102,102,0},
    {102,102,102,60,24,24,24,0},
    {126,6,12,24,48,96,126,0}
  };
  if (fq_font_ready) return;
  for (t = 0; t < 96; t++) for (y = 0; y < 8; y++) fq_glyph[t][y] = 0;
  for (t = 0; t < 26; t++) for (y = 0; y < 8; y++) fq_glyph[33 + t][y] = az[t][y];
  for (t = 0; t < 10; t++) for (y = 0; y < 8; y++) fq_glyph[16 + t][y] = dig[t][y];
  for (y = 0; y < 8; y++) { fq_glyph[30][y] = gt[y]; fq_glyph[31][y] = qm[y]; }
  fq_font_ready = 1;
}
static void fq_text_px(int row, int col, const char *s, uint8_t r, uint8_t g, uint8_t b) {
  int i = 0;
  fq_font_init();
  while (s[i] && col < 32) {
    int c = s[i] & 127;
    int gi = (c >= 32 && c < 128) ? c - 32 : 63;
    if (c != 32) {
      int y, x, yy, empty = 1;
      for (yy = 0; yy < 8; yy++) if (fq_glyph[gi][yy]) { empty = 0; break; }
      if (empty) gi = 31;
      for (y = 0; y < 8; y++) {
        uint8_t bits = fq_glyph[gi][y];
        if (!bits) continue;
        for (x = 0; x < 8; x++) if (bits & (128 >> x)) {
          fq_px(col * 8 + x + 1, row * 8 + y + 1, 4, 4, 6);
          fq_px(col * 8 + x, row * 8 + y, r, g, b);
        }
      }
    }
    col++; i++;
  }
}
static void fq_menu_text(int row, int col, const char *s) {
  fq_text_px(row, col, s, 225, 225, 235);
}
static void fq_menu_num2(int row, int col, int v) {
  char s[3];
  if (v < 0) v = 0; if (v > 99) v = 99;
  if (v >= 10) { s[0] = 48 + v / 10; s[1] = 48 + v % 10; s[2] = 0; }
  else { s[0] = 48 + v; s[1] = 0; }
  fq_text_px(row, col, s, 225, 225, 235);
}
static void fq_menu_num4(int row, int col, int v) {
  int d;
  char s[5];
  fq_font_init();
  if (v < 0) v = 0; if (v > 9999) v = 9999;
  d = v / 1000; s[0] = 48 + d; v -= d * 1000;
  d = v / 100; s[1] = 48 + d; v -= d * 100;
  s[2] = 48 + v / 10; s[3] = 48 + v % 10; s[4] = 0;
  fq_text_px(row, col, s, 225, 225, 235);
}
static void fq_menu_box(void) {
  int i;
  for (i = 0; i < 1024; i++) vram[i] = 0;
  for (i = 0; i < 64; i++) vram[960 + i] = 0;
  pal[0] = 0x0F; pal[1] = 0x30; pal[2] = 0x30; pal[3] = 0x30;
  scx = 0; scy = 0;
  reg2000 = (uint8_t)(reg2000 & 0xFC);
  for (i = 0; i < 256; i += 4) oam[i] = 0xFF;
}
static void fq_menu_cursor_at(int row, int col, int cur, int idx) {
  if (cur == idx) fq_text_px(row, col, ">", 255, 205, 80);
}
// ---- E2 main menu (injected at boot cinematic; FQ has no stock title) ----
// Items: START always; CONTINUE if any save; LOAD; SETTINGS. Actions 0..3.
static int fq_e2_count(void) {
  int n = 2;
  if (fq_has_save()) n++;
  n++;
  return n;
}
static int fq_e2_action(int idx) {
  int i = 0;
  if (idx == 0) return 0;
  i = 1;
  if (fq_has_save()) { if (idx == i) return 1; i++; }
  if (idx == i) return 2;
  return 3;
}
static const char *fq_e2_label(int a) {
  if (a == 0) return "START";
  if (a == 1) return "CONTINUE";
  if (a == 2) return "LOAD";
  return "SETTINGS";
}
static void fq_menu_adjust_at(int cur, int dir) {
  if (cur == 0) fq_setting_set(0, fq_setting_volume + dir);
  else if (cur == 1) fq_setting_set(1, fq_setting_mute ? 0 : 1);
  else if (cur == 2) { int v = fq_setting_scale + dir; if (v < 0) v = 3; if (v > 3) v = 0; fq_setting_set(2, v); }
  else if (cur == 3) fq_setting_set(3, fq_setting_filter ? 0 : 1);
  else if (cur == 4) fq_map_show_set(fq_map_show ? 0 : 1);
}
static void fq_draw_e2_main(void) {
  int idx, row;
  int n = fq_e2_count();
  fq_menu_text(4, 8, "FESTERS QUEST");
  row = 8;
  for (idx = 0; idx < n; idx++) {
    fq_menu_cursor_at(row, 9, menu_cursor, idx);
    fq_menu_text(row, 11, fq_e2_label(fq_e2_action(idx)));
    row += 2;
  }
}
static void fq_draw_load_at(int cur) {
  int s, row;
  fq_menu_text(4, 14, "LOAD");
  row = 7;
  for (s = 0; s < 8; s++) {
    fq_menu_cursor_at(row, 8, cur, s);
    fq_menu_text(row, 10, "SLOT ");
    fq_menu_num2(row, 15, s + 1);
    if (fq_sram_occ[s]) { fq_menu_text(row, 17, "ZONE "); fq_menu_num2(row, 22, fq_sram_zone[s]); }
    else fq_menu_text(row, 17, "EMPTY");
    row++;
  }
  fq_menu_cursor_at(16, 8, cur, 8);
  fq_menu_text(16, 10, "BACK");
}
static void fq_draw_settings_at(int cur) {
  fq_menu_text(4, 12, "SETTINGS");
  fq_menu_cursor_at(8, 8, cur, 0);
  fq_menu_text(8, 10, "VOLUME "); fq_menu_num2(8, 17, fq_setting_volume);
  fq_menu_cursor_at(10, 8, cur, 1);
  fq_menu_text(10, 10, "MUTE ");
  fq_menu_text(10, 15, fq_setting_mute ? "ON" : "OFF");
  fq_menu_cursor_at(12, 8, cur, 2);
  fq_menu_text(12, 10, "SCALE ");
  fq_menu_text(12, 16, fq_setting_scale == 0 ? "INTEGER" : (fq_setting_scale == 1 ? "FIT" : (fq_setting_scale == 2 ? "FILL" : "STRETCH")));
  fq_menu_cursor_at(14, 8, cur, 3);
  fq_menu_text(14, 10, "FILTER ");
  fq_menu_text(14, 17, fq_setting_filter ? "BILINEAR" : "NEAREST");
  fq_menu_cursor_at(16, 8, cur, 4);
  fq_menu_text(16, 10, "MAP ");
  fq_menu_text(16, 14, fq_map_show ? "ON" : "OFF");
  fq_menu_cursor_at(18, 8, cur, 5);
  fq_menu_text(18, 10, "BACK");
}
static void fq_draw_pmenu_main(void) {
  int row;
  fq_menu_text(4, 12, "PAUSE");
  row = 8;
  fq_menu_cursor_at(row, 9, pmenu_cursor, 0); fq_menu_text(row, 11, "CONTINUE"); row += 2;
  fq_menu_cursor_at(row, 9, pmenu_cursor, 1); fq_menu_text(row, 11, "LOAD"); row += 2;
  fq_menu_cursor_at(row, 9, pmenu_cursor, 2); fq_menu_text(row, 11, "MAP"); row += 2;
  fq_menu_cursor_at(row, 9, pmenu_cursor, 3); fq_menu_text(row, 11, "SETTINGS"); row += 2;
  fq_menu_cursor_at(row, 9, pmenu_cursor, 4); fq_menu_text(row, 11, "QUIT"); row += 2;
}
static void fq_draw_pmenu_map(void) {
  fq_menu_text(4, 10, "MAP ZONE ");
  fq_menu_num2(4, 19, fq_zone_now());
  fq_menu_text(6, 8, "LEFT RIGHT ZONE");
  fq_menu_text(26, 8, "B BACK");
}
void fq_menu_draw(void) {
  if (!menu_phase && !pmenu_phase) return;
  fq_menu_box();
}
static void fq_menu_panel_px(void) {
  int x, y;
  for (y = 0; y < 240; y++) for (x = 0; x < 256; x++) fq_px(x, y, 3, 3, 12);
  for (y = 16; y < 224; y++) for (x = 32; x < 224; x++) fq_px(x, y, 12, 12, 34);
  for (x = 32; x < 224; x++) { fq_px(x, 16, 170, 170, 185); fq_px(x, 223, 170, 170, 185); }
  for (y = 16; y < 224; y++) { fq_px(32, y, 170, 170, 185); fq_px(223, y, 170, 170, 185); }
}
static void fq_menu_text_px(void) {
  fq_menu_panel_px();
  if (menu_phase == 1) fq_draw_e2_main();
  else if (menu_phase == 2) fq_draw_load_at(menu_cursor);
  else if (menu_phase == 3) fq_draw_settings_at(menu_cursor);
  else if (pmenu_phase == 1) fq_draw_pmenu_main();
  else if (pmenu_phase == 2) fq_draw_load_at(pmenu_cursor);
  else if (pmenu_phase == 3) fq_draw_settings_at(pmenu_cursor);
  else if (pmenu_phase == 4) fq_draw_pmenu_map();
}
// ---- E8 pixel blits (run after render(), into framebuf RGBA) ----
static void fq_px(int x, int y, uint8_t r, uint8_t g, uint8_t b) {
  uint8_t *px;
  if (x < 0 || x >= 256 || y < 0 || y >= 240) return;
  px = &framebuf[(y * 256 + x) * 4];
  px[0] = r; px[1] = g; px[2] = b; px[3] = 255;
}
static void fq_blit_zone(int x0, int y0, int ppc, int zone, int dot) {
  int cx, cy, x, y;
  int i;
  for (i = 0; i <= 32 * ppc + 1; i++) {
    fq_px(x0 - 1, y0 - 1 + i, 200, 200, 200); fq_px(x0 + 32 * ppc, y0 - 1 + i, 200, 200, 200);
    fq_px(x0 - 1 + i, y0 - 1, 200, 200, 200); fq_px(x0 - 1 + i, y0 + 32 * ppc, 200, 200, 200);
  }
  for (cy = 0; cy < 32; cy++) for (cx = 0; cx < 32; cx++) {
    int cell = cy * 32 + cx;
    int on = (fq_visit_bits[zone][cell >> 3] >> (cell & 7)) & 1;
    uint8_t r = on ? 90 : 18, g = on ? 160 : 26, b = on ? 90 : 30;
    for (y = 0; y < ppc; y++) for (x = 0; x < ppc; x++) fq_px(x0 + cx * ppc + x, y0 + cy * ppc + y, r, g, b);
  }
  if (dot) {
    int sx = 0, sy = 0;
    if (fq_cell_now(&sx, &sy)) {
      int dx, dy;
      for (dy = 0; dy < ppc; dy++) for (dx = 0; dx < ppc; dx++) fq_px(x0 + sx * ppc + dx, y0 + sy * ppc + dy, 255, 255, 255);
    }
  }
}
static void fq_map_blits(void) {
  if (fq_enhanced && (menu_phase || pmenu_phase)) fq_menu_text_px();
  if (!fq_enhanced || !fq_map_show) return;
  if (pmenu_phase == 4) {
    fq_blit_zone(64, 56, 4, pmenu_map_zone, pmenu_map_zone == fq_zone_now());
  } else if (!menu_phase && !pmenu_phase && fq_gameplay_now() && !fq_th_hold) {
    fq_blit_zone(188, 4, 2, fq_zone_now(), 1);
  }
}
// ---- E5 silent doorway autosave state ----
static int fq_ev5_lastzone = -1;
static int fq_ev5_stable = 0;
static int fq_ev5_lastkey = -1;
static void fq_menu_boot_reset(void) {
  menu_phase = 0; menu_cursor = 0; menu_cooldown = 0; menu_swallow = 0;
  pmenu_phase = 0; pmenu_cursor = 0; pmenu_cooldown = 0; pmenu_swallow = 0;
  pmenu_pending_load = -1; pmenu_swallow_cd = 0; pmenu_in_map = 0; pmenu_map_zone = 0;
  ev5_phase = 0; ev5_snap_taken = 0;
  fq_fn_prev = 0; fq_tick_prev = 0; fq_swallow_cd = 0;
  fq_prev10 = -1; fq_prev11 = -1; fq_did_thaw_tick = 0; fq_frozen_ok = 0; fq_frozen_len = 0; fq_death_arm = 0; fq_death_age = 0;
  fq_ev5_lastzone = -1; fq_ev5_stable = 0; fq_ev5_lastkey = -1;
}
void fq_boot_clear(void) {
  fq_boot_done = 0; fq_just_thawed = 0;
  fq_thaw_stage[0] = fq_thaw_stage[1] = fq_thaw_stage[2] = fq_thaw_stage[3] = 0; fq_thaw_flag = 0;
}
void fq_engine_reset_to_boot(void) {
  int i;
  fq_menu_boot_reset();
  fq_boot_done = 0; fq_just_thawed = 0;

  for (i = 0; i < 2048; i++) ram[i] = 0;
  for (i = 0; i < 2048; i++) vram[i] = 0;
  for (i = 0; i < 32; i++) pal[i] = 0;
  for (i = 0; i < 256; i++) oam[i] = 0;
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
  fq_visit_reset();
  for (i = 0; i < 12; i++) fq_thaw_stage[i] = 0;
  fq_thaw_flag = 0; fq_thaw_result = 0;
  for (i = 0; i < 8192; i++) wram[i] = 0; /*EXACTRESET: mirror fresh boot*/
  _cycpp = 0;
  uw_abort = 0; uw_888C = 0; uw_9488 = 0; uw_9434 = 0; uw_9007 = 0; uw_caller = 0; uw_callee = 0;
  for (i = 0; i < 256; i++) { apu_ring[i].a = 0; apu_ring[i].v = 0; apu_ring[i].c = 0; }
  trim_L6CD = 0; trim_8C00 = 0; b5_unwind = 0; b6_tailchain = 0;
  pad_wall = 0;
  vbl_ack_wall = (uint64_t)-1;
  ppu_scan = -1; ppu_dot = 340;
  vblank_on = 0; cpu_nmi = 0; cpu_nmi_prev = 0; need_nmi = 0; prevent_vbl = 0; frame_pad = 0; polled_pad = 0;
  presnap2_wall = (uint64_t)-1; presnap2_cyc = 0;
  for (i = 0; i < 2048; i++) presnap2_ram[i] = 0;
  presnap2_S = 0; presnap2_P = 0; presnap2_A = 0; presnap2_X = 0; presnap2_Y = 0; presnap2_pc = 0; presnap2_scan = 0; presnap2_dot = 0; presnap2_vbl = 0;
  last_poll_cyc = 9; max_poll_gap = 0; max_gap_site = "none"; max_gap_wall = 0; max_gap_cyc = 0;
  pad_sample_fn = fq_pad_fn;
  nmi_fire_fn = fq_nmi_frame;

  b7_entry_FFF3();

}
static uint8_t fq_live_pad(void) { return (fq_frame_no < 131072 ? fq_tape[(int)fq_frame_no] : 0) | fq_pad; }
void fq_menu_tick(void) {
  int gp = fq_live_pad();
  int e = (gp ^ fq_tick_prev) & gp;
  int gpplay = fq_gameplay_now();
  fq_did_thaw_tick = 0;
  if (!fq_enhanced) {
    fq_menu_boot_reset();
    fq_tick_prev = gp;
    fq_prev10 = ram[0x10] & 255; fq_prev11 = ram[0x11] & 255;
    return;
  }
  if (fq_just_thawed) { fq_did_thaw_tick = 1; fq_just_thawed = 0; }
  if (gpplay && !menu_phase && !pmenu_phase) {
    fq_transit_note();
    if (!fq_th_hold) fq_visit_mark();
  }
  if (fq_saving && gpplay && !menu_phase && !pmenu_phase) {
    int zone = fq_zone_now();
    int doorcell = (ram[0x11] == 0x9F || ram[0x11] == 0x9D || ram[0x11] == 0xA1 || ram[0x11] == 0xA0 || ram[0x13] == 0xBC);
    int warp = (ram[0x10] == 0xE0);
    if (zone != fq_ev5_lastzone) { fq_ev5_lastzone = zone; fq_ev5_stable = 0; }
    else if (fq_ev5_stable < 100) fq_ev5_stable++;
    if (fq_ev5_stable == 6 && zone != fq_ev5_lastkey) { fq_sram_save_auto(); fq_ev5_lastkey = zone; }
    if (doorcell && fq_ev5_lastkey != (0x1000 + ((ram[0x11] << 8) | ram[0x10]))) { fq_sram_save_auto(); fq_ev5_lastkey = 0x1000 + ((ram[0x11] << 8) | ram[0x10]); }
    if (warp && fq_ev5_lastkey != (0x2000 + zone)) { fq_sram_save_auto(); fq_ev5_lastkey = 0x2000 + zone; }
  }
  if (!menu_phase && !pmenu_phase) {
    if (ram[0x10] == 0x56 && ram[0x11] == 0x01) {
      if (ram[0x4E5] == 0) { fq_death_arm = 1; fq_death_age = 0; }
    } else {
      if (fq_prev10 == 0x56 && fq_prev11 == 0x01 && fq_death_arm && ram[0x10] == 0x07 && ram[0x11] == 0x00) {
        if (fq_has_save()) { fq_thaw_newest(); }
      }
      fq_death_arm = 0; fq_death_age = 0;
    }
    if (fq_death_arm && ++fq_death_age > 1500) { fq_death_arm = 0; fq_death_age = 0; }
  }
  if (menu_phase == 1) {
    int n = fq_e2_count();
    if (menu_cursor >= n) menu_cursor = n - 1;
    if (e & 32) menu_cursor = (menu_cursor + 1) % n;
    if (e & 16) menu_cursor = (menu_cursor + n - 1) % n;
    if (e & (8 | 1)) {
      int a = fq_e2_action(menu_cursor);
      if (a == 0) { fq_newgame_taps = 1;
 fq_engine_reset_to_boot(); menu_phase = 0; menu_cursor = 0; menu_swallow = 0; fq_swallow_cd = 12; }
      else if (a == 1) { fq_thaw_newest(); menu_phase = 0; menu_cursor = 0; menu_swallow = 0; menu_cooldown = 1; fq_swallow_cd = 12; }
      else if (a == 2) { menu_phase = 2; menu_cursor = 0; }
      else { menu_phase = 3; menu_cursor = 0; }
    }
  } else if (menu_phase == 2) {
    if (e & 32) menu_cursor = (menu_cursor + 1) % 9;
    if (e & 16) menu_cursor = (menu_cursor + 8) % 9;
    if (e & 2) { menu_phase = 1; menu_cursor = 0; }
    else if (e & (8 | 1)) {
      if (menu_cursor == 8) { menu_phase = 1; menu_cursor = 0; }
      else if (menu_cursor >= 0 && menu_cursor < 8 && fq_sram_occ[menu_cursor]) {
        fq_sram_load(menu_cursor, fq_sram_crc[menu_cursor]);
        menu_phase = 0; menu_cursor = 0; menu_swallow = 0; menu_cooldown = 1; fq_swallow_cd = 12;
      }
    }
  } else if (menu_phase == 3) {
    if (e & 32) menu_cursor = (menu_cursor + 1) % 6;
    if (e & 16) menu_cursor = (menu_cursor + 5) % 6;
    if (e & 64) fq_menu_adjust_at(menu_cursor, -1);
    if (e & 128) fq_menu_adjust_at(menu_cursor, 1);
    if (e & 2) { menu_phase = 1; menu_cursor = 0; }
    else if (e & (8 | 1)) { if (menu_cursor == 5) { menu_phase = 1; menu_cursor = 0; } }
  }
  if (pmenu_phase == 1) {
    if (pmenu_cursor > 4) pmenu_cursor = 4;
    if (e & 32) pmenu_cursor = (pmenu_cursor + 1) % 5;
    if (e & 16) pmenu_cursor = (pmenu_cursor + 4) % 5;
    if (e & (8 | 1)) {
      if (pmenu_cursor == 0) { pmenu_phase = 0; pmenu_cursor = 0; pmenu_swallow = 0; fq_swallow_cd = 12; }
      else if (pmenu_cursor == 1) { pmenu_phase = 2; pmenu_cursor = 0; }
      else if (pmenu_cursor == 2) { pmenu_phase = 4; pmenu_cursor = 0; pmenu_in_map = 1; pmenu_map_zone = fq_zone_now(); }
      else if (pmenu_cursor == 3) { pmenu_phase = 3; pmenu_cursor = 0; }
      else { fq_engine_reset_to_boot(); pmenu_phase = 0; pmenu_cursor = 0; pmenu_swallow = 0; fq_swallow_cd = 12; }
    }
    else if (e & 2) { pmenu_phase = 0; pmenu_cursor = 0; pmenu_swallow = 0; fq_swallow_cd = 12; }
  } else if (pmenu_phase == 2) {
    if (e & 32) pmenu_cursor = (pmenu_cursor + 1) % 9;
    if (e & 16) pmenu_cursor = (pmenu_cursor + 8) % 9;
    if (e & 2) { pmenu_phase = 1; pmenu_cursor = 0; }
    else if (e & (8 | 1)) {
      if (pmenu_cursor == 8) { pmenu_phase = 1; pmenu_cursor = 0; }
      else if (pmenu_cursor >= 0 && pmenu_cursor < 8 && fq_sram_occ[pmenu_cursor]) {
        fq_sram_load(pmenu_cursor, fq_sram_crc[pmenu_cursor]);
        pmenu_phase = 0; pmenu_cursor = 0; pmenu_swallow = 0; pmenu_cooldown = 1; fq_swallow_cd = 12;
      }
    }
  } else if (pmenu_phase == 3) {
    if (e & 32) pmenu_cursor = (pmenu_cursor + 1) % 6;
    if (e & 16) pmenu_cursor = (pmenu_cursor + 5) % 6;
    if (e & 64) fq_menu_adjust_at(pmenu_cursor, -1);
    if (e & 128) fq_menu_adjust_at(pmenu_cursor, 1);
    if (e & 2) { pmenu_phase = 1; pmenu_cursor = 0; }
    else if (e & (8 | 1)) { if (pmenu_cursor == 5) { pmenu_phase = 1; pmenu_cursor = 0; } }
  } else if (pmenu_phase == 4) {
    if (e & 2) { pmenu_phase = 1; pmenu_cursor = 2; pmenu_in_map = 0; }
    else if (e & 64) { pmenu_map_zone = (pmenu_map_zone + 255) & 255; }
    else if (e & 128) { pmenu_map_zone = (pmenu_map_zone + 1) & 255; }
  }
  if (!menu_phase && fq_gameplay_now()) menu_cooldown = 0;
  if (!pmenu_phase && fq_gameplay_now()) pmenu_cooldown = 0;
  if (fq_swallow_cd > 0) fq_swallow_cd--;
  if (pmenu_phase && !fq_frozen_ok) {
    fq_frozen_len = fq_save_write(fq_frozen, (uint32_t)nmi_pc);
    fq_frozen_ok = 1;
  }
  if (!pmenu_phase) fq_frozen_ok = 0;
  fq_tick_prev = gp;
  fq_prev10 = ram[0x10] & 255; fq_prev11 = ram[0x11] & 255;

}

uint8_t fq_pad_filter(uint64_t f, uint8_t live) {
  if (!fq_enhanced) { fq_fn_prev = live; return live; }


  if (fq_newgame_taps && (f == 6 || f == 10 || f == 14)) live = (uint8_t)(live | 8);
  if (f > 20) fq_newgame_taps = 0;
  if (menu_phase || pmenu_phase) { fq_fn_prev = live; return 0; }
  if (fq_swallow_cd > 0) { fq_fn_prev = live; return 0; }
  if (!menu_phase && !menu_cooldown && !fq_newgame_taps && (ram[0x11] & 255) == 0x08) {
    if ((live & 8) && !(fq_fn_prev & 8)) {
      menu_phase = 1; menu_cursor = 0; menu_swallow = 1;
      fq_fn_prev = live; fq_tick_prev = live;
      return 0;
    }
  }
  if (!menu_phase && !pmenu_phase && !pmenu_cooldown && fq_gameplay_now()) {
    if ((live & 4) && !(fq_fn_prev & 4)) {
      pmenu_phase = 1; pmenu_cursor = 0; pmenu_swallow = 1;
      fq_fn_prev = live; fq_tick_prev = live;
      return 0;
    }
  }
  fq_fn_prev = live;
  return live;
}
void fq_frozen_restore(void) {
  int saved_frame = fq_frame_no;
  if (!pmenu_phase || !fq_frozen_ok) return;
  fq_save_read(fq_frozen);
  fq_frame_no = saved_frame;
}
int fq_menu_dbg(void) { return (menu_phase & 255) | ((menu_cursor & 255) << 8) | ((fq_fn_prev & 255) << 16) | ((menu_cooldown & 255) << 24); }
int fq_menu_dbg2(void) { return ((int)fq_pad & 255) | ((menu_swallow & 255) << 8); }
int fq_pmenu_dbg(void) { return (pmenu_phase & 255) | ((pmenu_cursor & 255) << 8) | ((fq_tick_prev & 255) << 16) | ((pmenu_cooldown & 255) << 24); }
int fq_e5_dbg(void) { return (fq_ev5_stable & 255) | ((fq_ev5_lastzone & 255) << 8) | ((fq_ev5_lastkey & 65535) << 16); }
int fq_auto_dbg(void) { return fq_auto_occ | ((fq_auto_zone & 255) << 8); }
int fq_auto_frame_get(void) { return fq_auto_occ ? fq_auto_frame : -1; }
int fq_did_thaw_get(void) { return fq_did_thaw_tick; }
int fq_wall_no_get(void) { return (int)wall_no; }
int fq_newgame_taps_get(void) { return fq_newgame_taps; }

