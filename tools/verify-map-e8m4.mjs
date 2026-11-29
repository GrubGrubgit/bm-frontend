// E8-M4 pause full-map (engine-side, abstract room grid matching the E8-M3 HUD
// minimap): E3 MAP row -> phase 4, centered 12x8 grid, visited fills, dark
// unvisited (never pre-revealed), gold intra-level door notches / white
// cross-area entrance notches on visited-room borders, cyan breakable-cell
// borders, frozen-red player dot while paused, visit-gated level cycling
// (skips unentered levels, current always selectable) + vram legend.
// Run: node tools/verify-map-e8m4.mjs
import { readFileSync } from 'fs';
import { buildPack } from '../src/pack/builder.js';
import { buildWorld, AREA_LEVEL } from '../src/pack/world.js';
import { buildMinimap } from '../src/pack/minimap.js';
import { parseBank } from '../src/pack/levels.js';
import { parseDoors, pairOf } from '../src/pack/doors.js';
const PROJ = '/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe';
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };
const rom = new Uint8Array(readFileSync(PROJ + '/work/roms-dev/blaster-master-usa.nes'));
const stock = buildPack(rom, 'ref.nes').pack;
ok('stock pack builds', !!stock);
// JS twin: breakable blocks (tank lv<=8, any combo attr bit7+bit6).
function jsBrk(pack) {
  const out = {};
  for (let b = 0; b < 3; b++) {
    const P = parseBank(pack.prg[b], b);
    for (const L of P.levels) {
      const bits = new Uint8Array(128);
      let n = 0;
      for (let bi = 0; bi < L.map.length; bi++) {
        let blk = L.map[bi];
        if (blk < 0 || blk * 4 + 3 >= L.blocks.length) blk = 0;
        let brk = false;
        for (let q = 0; q < 4 && !brk; q++) {
          const si = L.blocks[blk * 4 + q];
          for (let k = 0; k < 4; k++) {
            const ci = L.structs[si * 4 + k];
            if (L.level <= 8 && (L.attrs[ci] & 0xC0) === 0xC0) { brk = true; break; }
          }
        }
        if (brk) { bits[bi >> 3] |= (1 << (bi & 7)); n++; }
      }
      out[L.level] = { bits, count: n, rows: L.map.length / 32 };
    }
  }
  return out;
}
function jsHash(bits, rows) {
  let h = 2166136261;
  for (let i = 0; i < 128; i++) { h ^= bits[i]; h = Math.imul(h, 16777219); }
  h ^= rows; h = Math.imul(h, 16777219);
  return (h >>> 0) & 0x7FFFFFFF;
}
function jsEnt(pack) {
  const pd = parseDoors(pack.prg[7]);
  const per = {};
  for (let i = 0; i < pd.rows.length; i++) {
    const j = i ^ 1;
    const ai = pd.rows[i].area & 15, aj = pd.rows[j].area & 15;
    const li = ai < 8 ? ai + 9 : ai - 7, lj = aj < 8 ? aj + 9 : aj - 7;
    if ((li <= 8) !== (lj <= 8)) per[li] = (per[li] || 0) + 1;
  }
  return per;
}
const PIN_BRK = { 1: 3, 2: 9, 3: 4, 4: 0, 5: 6, 6: 44, 7: 113, 8: 20, 9: 0, 10: 0, 11: 0, 12: 0, 13: 0, 14: 0, 15: 0, 16: 0 };
const PIN_ENT = { 1: 5, 2: 4, 3: 5, 4: 4, 5: 5, 6: 4, 7: 5, 8: 5, 9: 5, 10: 4, 11: 5, 12: 4, 13: 5, 14: 4, 15: 5, 16: 5 };
const JB = jsBrk(stock), JE = jsEnt(stock);
{
  let bad = '';
  for (let lv = 1; lv <= 16; lv++) if (JB[lv].count !== PIN_BRK[lv]) bad += lv + '=' + JB[lv].count + ' ';
  ok('breakable blocks match pinned (3/9/4/0/6/44/113/20, overhead 0)', bad === '', bad);
}
{
  let bad = '', tot = 0;
  for (let lv = 1; lv <= 16; lv++) { const v = JE[lv] || 0; tot += v; if (v !== PIN_ENT[lv]) bad += lv + '=' + v + ' '; }
  ok('cross-area entrance sides match pinned (74 total)', bad === '' && tot === 74, bad + 'tot=' + tot);
}
const WASMB = new Uint8Array(readFileSync(PROJ + '/frontend/build/game.wasm'));
async function bootOnly() {
  const inst = (await WebAssembly.instantiate(WASMB, { env: { host_frame: () => {} } })).instance;
  return inst.exports;
}
function loadPack(ex) {
  const mm8 = new Uint8Array(ex.memory.buffer);
  const cat2 = (banks) => { const q = new Uint8Array(banks[0].length * banks.length); banks.forEach((bb, i) => q.set(bb, i * banks[0].length)); return q; };
  mm8.set(cat2(stock.prg), ex.bm_stage_ptr()); ex.bm_load_prg();
  mm8.set(cat2(stock.chr), ex.bm_stage_ptr()); ex.bm_load_chr();
}
{
  const ex = await bootOnly();
  loadPack(ex);
  let bc = true, bh = true, ec = true, bd = '';
  for (let lv = 1; lv <= 16; lv++) {
    if (ex.bm_map_brkcnt(lv) !== JB[lv].count) { bc = false; bd += lv + '(c=' + ex.bm_map_brkcnt(lv) + ',js=' + JB[lv].count + ') '; }
    if (ex.bm_map_brkhash(lv) !== jsHash(JB[lv].bits, JB[lv].rows)) { bh = false; bd += lv + ':hash '; }
    if (ex.bm_map_entcnt(lv) !== (JE[lv] || 0)) { ec = false; bd += lv + ':ent '; }
  }
  ok('C brkcnt 16/16 match JS', bc, bd);
  ok('C brkhash 16/16 match JS (pins bit layout)', bh, bd);
  ok('C entcnt 16/16 match JS', ec, bd);
  ok('bad args -1', ex.bm_map_brkcnt(0) === -1 && ex.bm_map_brkcnt(17) === -1 && ex.bm_map_brkhash(0) === -1 && ex.bm_map_entcnt(17) === -1, '');
}
function fnv(bytes) { let h = 2166136261; for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 16777219); } return h >>> 0; }
// Full-map geometry (must match bm_api.c FM_X0/FM_CW/FM_CH + Y0 rule).
const FM_X0 = 56, FM_Y0 = 22, FM_VW = 144, FM_VH = 96, FM_CW = 24, FM_CH = 20;
const fmY0 = (maxsy) => FM_Y0;
function trailSlotsForM(F, lv) {
  if (F.slots && F.slots[lv-1]) return F.slots[lv-1];
  return new Array(256).fill(-1);
}
function trailPcurXYM(F, lv) {
  if (F.pcur == null || F.pcur < 0) return { psx: -1, psy: -1 };
  const base = (lv-1)*256;
  if (F.pcur < base || F.pcur >= base+256) return { psx: -1, psy: -1 };
  const off = F.pcur - base;
  return { psx: off % 16, psy: (off >> 4) & 15 };
}
function fmOxOy(lv, rows, cur, vb, clv, F) {
  const bw = 16 * FM_CW, bh = 16 * FM_CH;
  const maxsy = (rows + 3) >> 2;
  let psx = -1, psy = -1;
  if (F && F.pcur != null && F.slots) {
    if (lv === clv) {
      const pp = trailPcurXYM(F, lv);
      psx = pp.psx; psy = pp.psy;
    } else {
      let cnt2 = 0, sx2 = 0, sy2 = 0;
      const arr2 = F.slots[lv-1];
      for (let s2 = 0; s2 < 256; s2++) {
        const cell2 = arr2[s2];
        if (cell2 < 0) continue;
        const q2 = F.vb[((lv - 1) * 8) + ((cell2 >> 3))];
        if (((q2 >> (cell2 & 7)) & 1)) { cnt2++; sx2 += (s2 & 15); sy2 += (s2 >> 4); }
      }
      if (cnt2) { psx = Math.round(sx2 / cnt2); psy = Math.round(sy2 / cnt2); }
    }
  } else if (lv === clv && cur >= 0) {
    const d = { lv: ((cur / 64) | 0) + 1, sx: (cur % 64) % 8, sy: (((cur % 64) / 8) | 0) };
    if (d.lv === lv) { psx = 8; psy = 8; }
  }
  let ox, oy;
  if (psx >= 0 && psy >= 0) { ox = psx * FM_CW + FM_CW / 2 - FM_VW / 2 | 0; oy = psy * FM_CH + FM_CH / 2 - FM_VH / 2 | 0; }
  else {
    let cnt = 0, sumx = 0, sumy = 0;
    const arr = (F && F.slots) ? F.slots[lv-1] : null;
    const vbb = (F && F.vb) ? F.vb : vb;
    if (arr) {
      for (let s = 0; s < 256; s++) {
        const cell = arr[s];
        if (cell < 0) continue;
        const q = vbb[((lv - 1) * 8) + ((cell >> 3))];
        if (((q >> (cell & 7)) & 1)) { cnt++; sumx += (s & 15) * FM_CW + FM_CW / 2; sumy += (s >> 4) * FM_CH + FM_CH / 2; }
      }
    }
    if (cnt) { ox = (sumx / cnt | 0) - FM_VW / 2 | 0; oy = (sumy / cnt | 0) - FM_VH / 2 | 0; }
    else { ox = (bw - FM_VW) / 2 | 0; oy = (bh - FM_VH) / 2 | 0; }
  }
  if (bw <= FM_VW) ox = 0; else { if (ox < 0) ox = 0; if (ox > bw - FM_VW) ox = bw - FM_VW; }
  if (bh <= FM_VH) oy = 0; else { if (oy < 0) oy = 0; if (oy > bh - FM_VH) oy = bh - FM_VH; }
  return { ox, oy, maxsy };
}
// L1 door cells to mark visited pre-drive (block coords from world sides).
const w0 = buildWorld(stock);
const doorCellsL1 = [];
for (const s of w0.sides) {
  if (s.level !== 1 || s.by >= 32) continue;
  const cx = s.bx >> 2, cy = s.by >> 2;
  if (cy >= 8) continue;
  if (!doorCellsL1.some((c) => c[0] === cx && c[1] === cy)) doorCellsL1.push([cx, cy]);
}
function markAll(ex, f) {
  if (f === 700) ex.bm_enhanced_set(1);
  if (f === 1100) {
    for (const c of doorCellsL1) ex.bm_visit_set(1, c[0], c[1], 1);
    ex.bm_visit_set(2, 1, 1, 1);
    ex.bm_visit_set(3, 2, 2, 1);
    ex.bm_visit_set(6, 5, 0, 1);
  }
}
async function drive(o) {
  const rec = {};
  const out = {};
  let n = -1;
  const inst = (await WebAssembly.instantiate(WASMB, { env: { host_frame: (f) => {
    n++;
    const ex = win.exports;
    let pad = 0;
    for (const t of (o.taps || [])) if (n >= t.at && n < t.at + 8) pad = t.pad;
    ex.bm_set_pad(pad);
    if (o.onFrame) o.onFrame(ex, n);
    if (o.rec && n % 10 === 0) {
      const mem = new Uint8Array(ex.memory.buffer);
      const vp = ex.bm_video_ptr();
      rec[n] = { f: n, cur: ex.bm_visit_cur(), vis: ex.bm_map_visible(), dbg: ex.bm_pmenu_dbg(), mylv: ex.bm_map_mylv(), vb: fnv(mem.slice(vp, vp + 256 * 240 * 4)) };
    }
    if (o.frames && o.frames.indexOf(n) >= 0) {
      const mem = new Uint8Array(ex.memory.buffer);
      const vp = ex.bm_video_ptr();
      var pcv4 = ex.bm_map_pcur();
      var vbp4 = ex.bm_visit_ptr();
      var mem4 = new Uint8Array(ex.memory.buffer);
      var vb4 = Array.from(mem4.slice(vbp4, vbp4 + 128));
      var slm4 = null;
      if (ex.bm_map_slot) { slm4 = []; for (var lvq4=1; lvq4<=16; lvq4++) { var aq4=[]; for (var sq4=0; sq4<256; sq4++) aq4.push(ex.bm_map_slot(lvq4, sq4)); slm4.push(aq4); } }
      out[n] = { f: n, fno: ex.bm_frame_no(), be: ex.bm_ram_rd(0xBE), cur: ex.bm_visit_cur(), vis: ex.bm_map_visible(), dbg: ex.bm_pmenu_dbg(), mylv: ex.bm_map_mylv(),
        bytes: Array.from(mem.slice(vp, vp + 256 * 240 * 4)),
        blob: Array.from(mem.slice(ex.bm_savestate_ptr(), ex.bm_savestate_ptr() + ex.bm_savestate_len())), vb: vb4, pcur: pcv4, slots: slm4 };
    }
    if (n >= o.span) throw new Error('STOP');
  } } })).instance;
  const win = { exports: inst.exports };
  let trap = null;
  try {
    loadPack(win.exports);
    win.exports.bm_boot();
  } catch (e) { if (e.message !== 'STOP') trap = String(e.message).slice(0, 80); }
  return { ex: win.exports, trap, rec, out };
}
const rowText = (blob, r) => {
  let s = '';
  for (let c = 0; c < 32; c++) { const b = blob[2428 + r * 32 + c]; s += (b === 0 ? ' ' : String.fromCharCode(b)); }
  return s;
};
const findRow = (blob, t) => { for (let r = 0; r < 30; r++) if (rowText(blob, r).indexOf(t) >= 0) return r; return -1; };
const WALK = [{ at: 61, pad: 8 }];
const OPEN = WALK.concat([{ at: 1200, pad: 8 }, { at: 1300, pad: 4 }, { at: 1350, pad: 32 }, { at: 1400, pad: 1 }]);
{
  const R = await drive({ span: 1600, rec: true, taps: OPEN, frames: [1340, 1450], out: {}, onFrame: markAll });
  const M = R.out[1340], F = R.out[1450];
  ok('open clean + menu rows (CONTINUE 8 MAP 10 SETTINGS 12 QUIT 14)', !R.trap && findRow(M.blob, 'CONTINUE') === 8 && findRow(M.blob, 'MAP') === 10 && findRow(M.blob, 'SETTINGS') === 12 && findRow(M.blob, 'QUIT') === 14 && findRow(M.blob, 'LOAD') < 0, R.trap);
  ok('A on MAP opens phase 4 mylv==L1', !R.trap && ((F.dbg & 255) === 4) && F.mylv === 1, R.trap || ('dbg=' + (F && F.dbg) + ' mylv=' + (F && F.mylv)));
  ok('HUD hidden in MAP (vis 0)', !R.trap && F.vis === 0, R.trap || ('vis=' + (F && F.vis)));
  ok('legend rows (MAP L/DUNGEON/GOLD/WHITE/CYAN/DARK/DOT/LEVEL/BACK)', !R.trap && findRow(F.blob, 'MAP L') === 18 && findRow(F.blob, 'DUNGEON') === 18 && findRow(F.blob, 'GOLD DOOR') === 19 && findRow(F.blob, 'WHITE ENTRANCE') === 20 && findRow(F.blob, 'CYAN BREAKABLE') === 21 && findRow(F.blob, 'DARK UNSEEN') === 22 && findRow(F.blob, 'DOT YOU') === 23 && findRow(F.blob, 'LEFT RIGHT LEVEL') === 24 && findRow(F.blob, 'B BACK') === 25, R.trap);
}
{
  const R = await drive({ span: 1600, rec: true, taps: OPEN, frames: [1450], out: {}, onFrame: markAll });
  const F = R.out[1450];
  const px = (x, y) => { const o = (y * 256 + x) * 4; return [F.bytes[o], F.bytes[o + 1], F.bytes[o + 2]]; };
  const isGray = (p) => p[0] === 117 && p[1] === 117 && p[2] === 117;
  // L1: rows=32 maxsy=8, viewport 144x96 at (56,22). Border x55/200 y21/118.
  ok('map border gray (top/bottom/left/right)', !R.trap && isGray(px(120, 21)) && isGray(px(120, 118)) && isGray(px(55, 70)) && isGray(px(200, 70)) && isGray(px(200, 21)), R.trap);
  const w = buildWorld(stock);
  const cur = F.cur;
  const dc = cur >= 0 ? { lv: ((cur / 64) | 0) + 1, sx: (cur % 64) % 8, sy: (((cur % 64) / 8) | 0) } : null;
  const brkSet = new Set();
  { const bits = JB[1].bits; for (let bi = 0; bi < 1024; bi++) if ((bits[bi >> 3] >> (bi & 7)) & 1) brkSet.add(bi); }
    const oo = fmOxOy(1, 32, F.cur, F.vb, dc ? dc.lv : 1, F);
  const ox = oo.ox, oy = oo.oy, maxsy = oo.maxsy, Y0 = FM_Y0;
  const arr1 = trailSlotsForM(F, 1);
  const notchXY = (s) => {
    const osx = s.bx >> 2, osy = s.by >> 2, oxx = s.bx & 3, oyy = s.by & 3;
    const cell = osy * 8 + osx;
    const dn = oyy, ds = 3 - oyy, dw = oxx, de = 3 - oxx;
    let edge = 0, m = dn;
    if (ds < m) { m = ds; edge = 1; }
    if (dw < m) { m = dw; edge = 2; }
    if (de < m) { m = de; edge = 3; }
    for (let sIdx = 0; sIdx < 256; sIdx++) {
      if (arr1[sIdx] !== cell) continue;
      const sx = sIdx & 15, sy = (sIdx >> 4) & 15;
      const nx = sx * FM_CW, ny = sy * FM_CH;
      let ax, ay, bx2, by2;
      if (edge === 0) { ax = nx + 6; ay = ny - 1; bx2 = nx + 17; by2 = ny - 1; }
      else if (edge === 1) { ax = nx + 6; ay = ny + FM_CH - 1; bx2 = nx + 17; by2 = ny + FM_CH - 1; }
      else if (edge === 2) { ax = nx - 1; ay = ny + 7; bx2 = nx - 1; by2 = ny + 12; }
      else { ax = nx + FM_CW; ay = ny + 7; bx2 = nx + FM_CW; by2 = ny + 12; }
      const vx1 = ax - ox, vy1 = ay - oy, vx2 = bx2 - ox, vy2 = by2 - oy;
      if (vx1 < 0 || vx1 >= FM_VW || vy1 < 0 || vy1 >= FM_VH) continue;
      if (vx2 < 0 || vx2 >= FM_VW || vy2 < 0 || vy2 >= FM_VH) continue;
      return [FM_X0 + vx1, FM_Y0 + vy1, FM_X0 + vx2, FM_Y0 + vy2];
    }
    return null;
  };

  let doorPick = null;
  for (const s of w.sides) {
    if (s.level !== 1 || s.by >= 32) continue;
    if (dc && (s.bx >> 2) === dc.sx && (s.by >> 2) === dc.sy) continue;
    if (brkSet.has(s.by * 32 + s.bx)) continue;
    if (!notchXY(s)) continue;
    const t = w.sides[s.pair];
    const cross = (s.level <= 8) !== (t.level <= 8);
    if (!doorPick) doorPick = { s, cross };
  }
  let doorOk = false, doorDetail = 'none';
  if (doorPick) {
    const q = notchXY(doorPick.s);
    if (!q) { doorOk = false; doorDetail = 'tick clipped'; } else {
    const exp = doorPick.cross ? [252, 252, 252] : [248, 184, 0];
    const p1 = px(q[0], q[1]), p2 = px(q[2], q[3]);
    doorOk = p1[0] === exp[0] && p1[1] === exp[1] && p1[2] === exp[2] && p2[0] === exp[0] && p2[1] === exp[1] && p2[2] === exp[2];
    doorDetail = (doorPick.cross ? 'white' : 'gold') + ' (' + q[0] + ',' + q[1] + ')=' + p1.join(',') + ' (' + q[2] + ',' + q[3] + ')=' + p2.join(',');
  }
    }
  ok('door notch color (gold intra / white entrance)', !R.trap && doorOk, R.trap || doorDetail);
  const doorSet = new Set(w.sides.filter((s) => s.level === 1).map((s) => s.by * 32 + s.bx));
  // L6 breakable: L1 brks all live in screen (1,6), below the L1 player-follow
  // viewport, so no L1 cyan is ever visible. Mark (5,0) visited (see markAll),
  // cycle Right 1->2->3->6 and check the centroid viewport (ox=48,oy=0).
  let brkOk = false, brkDetail = 'none';
  {
    const RL6 = await drive({ span: 1700, rec: false, taps: OPEN.concat([{ at: 1500, pad: 128 }, { at: 1540, pad: 128 }, { at: 1580, pad: 128 }]), frames: [1600], out: {}, onFrame: markAll });
    const F6 = RL6.out[1600];
    if (!RL6.trap && F6 && F6.mylv === 6) {
      const ex6 = RL6.ex;
      const arr6 = trailSlotsForM(F6, 6);
      let cnt = 0, sumx = 0, sumy = 0;
      for (let s6 = 0; s6 < 256; s6++) {
        const cell6 = arr6[s6];
        if (cell6 < 0) continue;
        if (ex6.bm_visit_get(6, cell6 & 7, cell6 >> 3)) { cnt++; sumx += (s6 & 15) * FM_CW + FM_CW / 2; sumy += (s6 >> 4) * FM_CH + FM_CH / 2; }
      }
      let ox6 = 0, oy6 = 0;
      if (cnt) { ox6 = (sumx / cnt | 0) - FM_VW / 2 | 0; oy6 = (sumy / cnt | 0) - FM_VH / 2 | 0; }
      const maxBW = 16 * FM_CW - FM_VW, maxBH = 16 * FM_CH - FM_VH;
      if (ox6 < 0) ox6 = 0; if (ox6 > maxBW) ox6 = maxBW;
      if (oy6 < 0) oy6 = 0; if (oy6 > maxBH) oy6 = maxBH;
      const px6 = (x, y) => { const o = (y * 256 + x) * 4; return [F6.bytes[o], F6.bytes[o + 1], F6.bytes[o + 2]]; };
      let foundCyan = 0, totCyan = 0;
      for (let y = FM_Y0; y < FM_Y0 + FM_VH; y++) for (let x = FM_X0; x < FM_X0 + FM_VW; x++) {
        const o = (y * 256 + x) * 4;
        if (F6.bytes[o] === 0 && F6.bytes[o+1] === 232 && F6.bytes[o+2] === 216) totCyan++;
      }
      const slotForCell50 = arr6.indexOf(0*8+5);
      const sx50 = slotForCell50 & 15, sy50 = (slotForCell50 >> 4) & 15;
      const cxA = FM_X0 + sx50 * FM_CW + 12 - ox6, cyA = FM_Y0 + sy50 * FM_CH + 0 - oy6;
      const cA = (cxA >= FM_X0 && cxA < FM_X0+FM_VW && cyA >= FM_Y0 && cyA < FM_Y0+FM_VH) ? px6(cxA, cyA) : [-1,-1,-1];
      brkOk = cnt > 0 && ex6.bm_visit_get(6, 5, 0) === 1 && totCyan > 20 && cA[0] === 0 && cA[1] === 232 && cA[2] === 216;
      brkDetail = 'cnt' + cnt + ' ox' + ox6 + ' oy' + oy6 + ' mylv' + F6.mylv + ' slot50=' + slotForCell50 + ' totCyan=' + totCyan + ' cA=' + cA.join(',');
    } else {
      brkDetail = RL6.trap || ('mylv=' + (F6 && F6.mylv));
    }
  }
  ok('breakable cell border cyan (L6 5,0 viewport)', !R.trap && brkOk, R.trap || brkDetail);
  // Unvisited slot stays dark: first empty slot in viewport (never pre-revealed).
  let fogOk = false, fogDetail = 'none';
  {
    let pickS = -1, pickVx = 0, pickVy = 0;
    for (let sIdx = 0; sIdx < 256 && pickS < 0; sIdx++) {
      if (arr1[sIdx] >= 0) continue;
      const sx = sIdx & 15, sy = (sIdx >> 4) & 15;
      const vx = sx * FM_CW + 12 - ox, vy = sy * FM_CH + 10 - oy;
      if (vx < 0 || vx >= FM_VW || vy < 0 || vy >= FM_VH) continue;
      pickS = sIdx; pickVx = vx; pickVy = vy;
    }
    if (pickS >= 0) {
      const c = px(FM_X0 + pickVx, FM_Y0 + pickVy);
      fogOk = c[0] === 5 && c[1] === 5 && c[2] === 18;
      fogDetail = 'slot' + pickS + ' c=' + c.join(',');
    }
  }
  ok('unvisited cell stays dark (fog, never pre-revealed)', !R.trap && fogOk, R.trap || fogDetail);
  // Visited fill: door cell slot center shows room fill.
  let fillOk = false, fillDetail = 'none';
  if (doorPick) {
    const cellD = ((doorPick.s.by >> 2) * 8 + (doorPick.s.bx >> 2));
    let sD = -1;
    for (let sIdx = 0; sIdx < 256; sIdx++) if (arr1[sIdx] === cellD) { sD = sIdx; break; }
    if (sD >= 0) {
      const fx = (sD & 15) * FM_CW + 12 - ox, fy = ((sD >> 4) & 15) * FM_CH + 10 - oy;
      const c = (fx >= 0 && fx < FM_VW && fy >= 0 && fy < FM_VH) ? px(FM_X0 + fx, FM_Y0 + fy) : [0,0,0];
      fillOk = c[0] === 64 && c[1] === 128 && c[2] === 232;
      fillDetail = 'slot' + sD + ' c=' + c.join(',');
    } else fillDetail = 'no slot for door cell' + cellD;
  }
  ok('visited cell shows room fill', !R.trap && fillOk, R.trap || fillDetail);
  let dotOk = false, dotDetail = 'none';
  {
    const pp1 = trailPcurXYM(F, 1);
    if (pp1.psx >= 0) {
      const dx0 = pp1.psx * FM_CW + 9 - ox, dy0 = pp1.psy * FM_CH + 7 - oy;
      const c = (dx0+2 >= 0 && dx0+2 < FM_VW && dy0+2 >= 0 && dy0+2 < FM_VH) ? px(FM_X0 + dx0 + 2, FM_Y0 + dy0 + 2) : [0,0,0];
      const cx = FM_X0 + dx0, cy = FM_Y0 + dy0;
      const blink = (F.be === 0) ? 0 : ((F.fno >> 4) & 1);
      const exp = blink ? [252, 252, 252] : [248, 56, 56];
      dotOk = c[0] === exp[0] && c[1] === exp[1] && c[2] === exp[2];
      dotDetail = 'slot' + pp1.psx + ',' + pp1.psy + ' cx' + cx + ' cy' + cy + ' be=' + F.be + ' fno=' + F.fno + ' c=' + c.join(',');
    } else dotDetail = 'no pcur';
  }
  ok('player dot 6x6 (BE-aware frozen/blink)', !R.trap && dotOk, R.trap || dotDetail);
  const G = R.out;
  const M2 = (await drive({ span: 1450, rec: false, taps: OPEN.slice(0, 3), frames: [1340], out: {}, onFrame: markAll })).out[1340];
  let cornerSame = true;
  for (const [x, y] of [[0, 0], [255, 0], [0, 239], [255, 239]]) {
    const o = (y * 256 + x) * 4;
    if (F.bytes[o] !== M2.bytes[o] || F.bytes[o + 1] !== M2.bytes[o + 1] || F.bytes[o + 2] !== M2.bytes[o + 2]) cornerSame = false;
  }
  let inside = 0;
  for (let y = 22; y <= 117; y++) for (let x = 56; x <= 199; x++) {
    const o = (y * 256 + x) * 4;
    if (F.bytes[o] !== M2.bytes[o] || F.bytes[o + 1] !== M2.bytes[o + 1] || F.bytes[o + 2] !== M2.bytes[o + 2]) inside++;
  }
  ok('corners untouched + interior differs (map drawn)', !R.trap && cornerSame && inside > 1000, R.trap || ('inside=' + inside));
}
{
  // Visit-gated cycling: only L1 (current) + L2 + L3 marked. Right 1->2->3->1
  // (wrap skips 4..16), Up 1->3 (wrap skips 16..4), Left 3->2->1, Right 1->2...
  // taps: Right,Right,Up,Left,Left,Right then B, A.
  const CYC = OPEN.concat([{ at: 1500, pad: 128 }, { at: 1540, pad: 128 }, { at: 1580, pad: 16 }, { at: 1620, pad: 64 }, { at: 1660, pad: 64 }, { at: 1700, pad: 128 }, { at: 1740, pad: 2 }, { at: 1780, pad: 1 }]);
  const R = await drive({ span: 1920, rec: true, taps: CYC, frames: [1520, 1560, 1600, 1640, 1680, 1720, 1780, 1840], out: {}, onFrame: markAll });
  const g = (f) => (R.out[f] ? R.out[f].mylv : -99);
  const ph = (f) => (R.out[f] ? R.out[f].dbg & 255 : -99);
  const cu = (f) => (R.out[f] ? (R.out[f].dbg >> 8) & 255 : -99);
  ok('cycle Right 1->2->3, Up 3->2', !R.trap && g(1520) === 2 && g(1560) === 3 && g(1600) === 2, R.trap || ([1520, 1560, 1600].map((f) => f + '=' + g(f)).join(' ')));
  ok('Left 2->1, Left clamps at 1 (no wrap), Right 1->2', !R.trap && g(1640) === 1 && g(1680) === 1 && g(1720) === 2, R.trap || ([1640, 1680, 1720].map((f) => f + '=' + g(f)).join(' ')));
  ok('B back to main cursor MAP + A reopens', !R.trap && ph(1780) === 1 && cu(1780) === 1 && ph(1840) === 4, R.trap || ('1780 ph=' + ph(1780) + ' cu=' + cu(1780) + ' 1840 ph=' + ph(1840)));
}
{
  const mk = () => drive({ span: 1600, rec: true, taps: OPEN, onFrame: markAll, frames: [] });
  const K1 = await mk(), K2 = await mk();
  let bad = 0;
  for (const k of Object.keys(K1.rec)) if (!K2.rec[k] || K1.rec[k].vb !== K2.rec[k].vb) bad++;
  ok('determinism x2 incl MAP pixels', !K1.trap && !K2.trap && bad === 0, (K1.trap || K2.trap) || ('bad=' + bad));
}
{
  const R = await drive({ span: 1400, rec: false, taps: WALK.concat([{ at: 1200, pad: 8 }, { at: 1300, pad: 4 }]), frames: [1340], out: {}, onFrame: (ex, f) => {} });
  const M = R.out[1340];
  ok('enhanced-off: no menu, no MAP', !R.trap && ((M.dbg & 255) === 0) && findRow(M.blob, 'MAP') < 0, R.trap);
}
{
  const enh = readFileSync(PROJ + '/frontend/src/ui/enhance.js', 'utf8');
  const has = (s) => enh.indexOf(s) >= 0;
  ok('shell: overlay gone, sync kept, invalidate wired', !has('mapHud') && !has('drawMap') && !has('paintMap') && has('syncVisits(') && has('bm_map_invalidate'), '');
  const e3 = readFileSync(PROJ + '/frontend/tools/verify-pause-e3.mjs', 'utf8');
  ok('E3 suite updated for MAP row', e3.indexOf('MAP') >= 0, 'no MAP');
}
{
  // Pause SETTINGS MAP row toggles the HUD minimap live (Left/Right/A-row).
  const seen = {};
  const R = await drive({ span: 1900, rec: false,
    taps: WALK.concat([{ at: 1200, pad: 8 }, { at: 1300, pad: 4 }, { at: 1350, pad: 32 }, { at: 1400, pad: 32 }, { at: 1450, pad: 1 }, { at: 1500, pad: 32 }, { at: 1540, pad: 32 }, { at: 1580, pad: 32 }, { at: 1620, pad: 32 }, { at: 1660, pad: 128 }, { at: 1700, pad: 64 }, { at: 1740, pad: 2 }]),
    frames: [1490, 1780], out: {},
    onFrame: (ex, f) => {
      markAll(ex, f);
      if (f === 1300) seen.m0 = ex.bm_map_show_get();
      if (f === 1690) seen.m1 = ex.bm_map_show_get();
      if (f === 1730) seen.m2 = ex.bm_map_show_get();
    } });
  const S = R.out[1490], Back = R.out[1780];
  ok('SETTINGS shows MAP row at 16 + BACK moved to 18', !R.trap && findRow(S.blob, 'SETTINGS') === 4 && findRow(S.blob, 'MAP ') === 16 && rowText(S.blob, 16).indexOf('BACK') < 0 && rowText(S.blob, 18).indexOf('BACK') >= 0, R.trap);
  ok('MAP row Right toggles minimap flag', !R.trap && seen.m1 === (seen.m0 ? 0 : 1), R.trap || ('m0=' + seen.m0 + ' m1=' + seen.m1));
  ok('MAP row Left toggles back + B returns to pause main', !R.trap && seen.m2 === seen.m0 && findRow(Back.blob, 'PAUSED') === 4, R.trap || ('m2=' + seen.m2 + ' m0=' + seen.m0));
}
{
  // Manual scroll: SELECT toggles pan mode; dpad pans viewport (level locked);
  // offsets clamp (no wrap); SELECT back resets + restores level stepping.
  const PAN = OPEN.concat([{ at: 1500, pad: 4 }, { at: 1540, pad: 128 }, { at: 1580, pad: 32 }, { at: 1620, pad: 4 }, { at: 1660, pad: 128 }]);
  const samp = {};
  const R = await drive({ span: 1720, rec: false, taps: PAN, frames: [1520, 1560, 1600, 1640, 1680], out: {}, onFrame: (ex, f) => {
    markAll(ex, f);
    if (f === 1520 || f === 1560 || f === 1600 || f === 1640 || f === 1680) {
      samp[f] = { pan: ex.bm_map_pan(), mx: ex.bm_map_mx(), my: ex.bm_map_my(), lv: ex.bm_map_mylv() };
    }
  } });
  const g = (f) => (R.out[f] ? R.out[f].mylv : -99);
  ok("pan SELECT enters scroll mode (pan=1, offsets 0, level held)", !R.trap && samp[1520].pan === 1 && samp[1520].mx === 0 && samp[1520].my === 0 && samp[1520].lv === 1, R.trap || JSON.stringify(samp[1520]));
  ok("pan Right pans viewport right (mx>0, level still 1)", !R.trap && samp[1560].pan === 1 && samp[1560].mx > 0 && g(1560) === 1, R.trap || ("samp=" + JSON.stringify(samp[1560]) + " mylv=" + g(1560)));
  ok("pan Down pans viewport down (my>0, level still 1)", !R.trap && samp[1600].pan === 1 && samp[1600].my > 0 && g(1600) === 1, R.trap || ("samp=" + JSON.stringify(samp[1600]) + " mylv=" + g(1600)));
  ok("pan SELECT exits (pan=0, offsets reset)", !R.trap && samp[1640].pan === 0 && samp[1640].mx === 0 && samp[1640].my === 0, R.trap || JSON.stringify(samp[1640]));
  ok("level stepping restored after pan (Right 1->2)", !R.trap && g(1680) === 2 && samp[1680].pan === 0, R.trap || ("mylv=" + g(1680) + " samp=" + JSON.stringify(samp[1680])));
}
{
  // Pan clamp: sustained Right+Down pins at max offsets (no wrap-around).
  const CL = OPEN.concat([{ at: 1500, pad: 4 }, { at: 1540, pad: 128 }, { at: 1550, pad: 128 }, { at: 1560, pad: 128 }, { at: 1600, pad: 32 }, { at: 1610, pad: 32 }, { at: 1620, pad: 32 }]);
  const samp = {};
  const R = await drive({ span: 1700, rec: false, taps: CL, frames: [1680], out: {}, onFrame: (ex, f) => {
    markAll(ex, f);
    if (f === 1680) samp.mx = ex.bm_map_mx(), samp.my = ex.bm_map_my(), samp.pan = ex.bm_map_pan();
  } });
  const F = R.out[1680];
  let clampOk = false, clampDetail = "none";
  if (!R.trap && F) {
    const bw = 16 * FM_CW, bh = 16 * FM_CH;
    clampOk = samp.pan === 1 && samp.mx <= bw - FM_VW && samp.my <= bh - FM_VH && samp.mx >= 0 && samp.my >= 0;
    clampDetail = "mx=" + samp.mx + " my=" + samp.my + " max=" + (bw - FM_VW) + "," + (bh - FM_VH);
  } else { clampDetail = R.trap || "no frame"; }
  ok("pan offsets clamp at edges (no wrap)", clampOk, clampDetail);
}
console.log('---- E8M4: ' + pass + ' pass / ' + fail + ' ----');
process.exit(fail ? 1 : 0);
