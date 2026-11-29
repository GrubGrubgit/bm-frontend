// E8-M2: exploration tracking in-engine (visited screens + exports).
// Run: node tools/verify-visits-e8m2.mjs (from frontend/)
import { readFileSync } from 'fs';
import { buildPack } from '../src/pack/builder.js';
const PROJ = '/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe';
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };
const rom = new Uint8Array(readFileSync(PROJ + '/work/roms-dev/blaster-master-usa.nes'));
const stock = buildPack(rom, 'ref.nes').pack;
const WASMB = new Uint8Array(readFileSync(PROJ + '/frontend/build/game.wasm'));
function fnv(b) { let h = 2166136261; for (let i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 16777219); } return h >>> 0; }
async function drive(o) {
  const rec = [];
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
      const vp = ex.bm_visit_ptr();
      rec.push({ f: n, cur: ex.bm_visit_cur(), vb: fnv(mem.slice(vp, vp + 128)) });
    }
    if (n >= o.span) throw new Error('STOP');
  } } })).instance;
  const win = { exports: inst.exports };
  let trap = null;
  try {
    const mm = () => new Uint8Array(inst.exports.memory.buffer);
    const cat2 = (banks) => { const q = new Uint8Array(banks[0].length * banks.length); banks.forEach((bb, i) => q.set(bb, i * banks[0].length)); return q; };
    mm().set(cat2(stock.prg), inst.exports.bm_stage_ptr()); inst.exports.bm_load_prg();
    mm().set(cat2(stock.chr), inst.exports.bm_stage_ptr()); inst.exports.bm_load_chr();
    inst.exports.bm_boot();
  } catch (e) { if (e.message !== 'STOP') trap = String(e.message).slice(0, 80); }
  return { ex: inst.exports, trap, rec };
}
const ENHS = (ex) => { ex.bm_enhanced_set(1); };
// run helper shared by C/D/M
async function walkRun(extraTaps) {
  return drive({ span: 1300, rec: true,
    taps: [{ at: 61, pad: 8 }].concat(extraTaps || []),
    onFrame: (ex, f) => { if (f === 200) ENHS(ex); if (f === 300) ex.bm_warp_raw(9); if (f >= 400 && f < 1200) ex.bm_set_pad(128); } });
}
// A: exports exist, pregame cur==-1, get/set/reset roundtrip
{
  const R = await drive({ span: 120, rec: false, taps: [{ at: 61, pad: 8 }],
    onFrame: (ex, f) => { if (f === 100) { ex.bm_enhanced_set(1); } } });
  const ex = R.ex;
  ok('A pregame cur==-1 + zero bits', !R.trap && ex.bm_visit_cur() === -1 && ex.bm_visit_get(2, 0, 0) === 0, R.trap);
  ex.bm_visit_set(2, 3, 4, 1);
  ok('A set/get roundtrip', ex.bm_visit_get(2, 3, 4) === 1 && ex.bm_visit_get(2, 3, 5) === 0, '');
  ex.bm_visit_set(2, 3, 4, 0);
  ok('A clear works', ex.bm_visit_get(2, 3, 4) === 0, '');
  ex.bm_visit_set(5, 0, 0, 1); ex.bm_visit_reset();
  ok('A reset clears all', ex.bm_visit_get(5, 0, 0) === 0, '');
  ok('A bad args safe', ex.bm_visit_get(0, 0, 0) === -1 && ex.bm_visit_get(17, 0, 0) === -1 && ex.bm_visit_get(1, 8, 0) === -1, '');
}
// B: enhanced-off marks nothing
{
  const R = await drive({ span: 900, rec: false, taps: [{ at: 61, pad: 8 }],
    onFrame: (ex, f) => { if (f === 300) ex.bm_warp_raw(9); if (f >= 400 && f < 800) ex.bm_set_pad(128); } });
  const ex = R.ex;
  const mem = new Uint8Array(ex.memory.buffer);
  const sum = mem.slice(ex.bm_visit_ptr(), ex.bm_visit_ptr() + 128).reduce((a, b) => a + b, 0);
  ok('B enhanced-off marks nothing', !R.trap && sum === 0, R.trap || ('sum=' + sum));
}
// C: walk marks screens; cur advances with scroll
{
  const R = await walkRun();
  const ex = R.ex;
  const mem = new Uint8Array(ex.memory.buffer);
  const bits = mem.slice(ex.bm_visit_ptr(), ex.bm_visit_ptr() + 128);
  const marked = [];
  for (let lv = 1; lv <= 16; lv++) for (let s = 0; s < 64; s++) if ((bits[(lv - 1) * 8 + (s >> 3)] >> (s & 7)) & 1) marked.push(lv + ':' + (s % 8) + ',' + ((s / 8) | 0));
  const l2 = marked.filter((m) => m[0] === '2');
  ok('C walk marks L2 path 4,4->5,4 (no init artifact)', !R.trap && l2.length === 2 && l2.indexOf('2:4,4') >= 0 && l2.indexOf('2:5,4') >= 0, R.trap || marked.join(' '));
  const last = R.rec[R.rec.length - 1];
  ok('C cur valid in gameplay', !R.trap && last.cur >= 0, R.trap || ('cur=' + last.cur));
}
// D: door transit marks the new level too
{
  const R = await drive({ span: 1700, rec: false,
    taps: [{ at: 61, pad: 8 }, { at: 950, pad: 32 }, { at: 958, pad: 32 }],
    onFrame: (ex, f) => { if (f === 500) ENHS(ex); if (f === 800) ex.bm_warp_raw(9); } });
  const ex = R.ex;
  const mem = new Uint8Array(ex.memory.buffer);
  const bits = mem.slice(ex.bm_visit_ptr(), ex.bm_visit_ptr() + 128);
  let l1 = 0, l2 = 0;
  for (let s = 0; s < 64; s++) {
    if ((bits[0 * 8 + (s >> 3)] >> (s & 7)) & 1) l1++;
    if ((bits[1 * 8 + (s >> 3)] >> (s & 7)) & 1) l2++;
  }
  ok('D door transit marks both L1+L2', !R.trap && l1 >= 1 && l2 >= 1, R.trap || ('l1=' + l1 + ' l2=' + l2));
}
// H: transit hold hides stale cell during 2-phase door teleport
{
  let hHold = -1, hCur = -2, hHold2 = -1, hCur2 = -2;
  const R = await drive({ span: 1300, rec: false,
    taps: [{ at: 61, pad: 8 }, { at: 950, pad: 32 }, { at: 958, pad: 32 }],
    onFrame: (ex, f) => {
      if (f === 500) ENHS(ex);
      if (f === 800) ex.bm_warp_raw(9);
      if (f === 1000) { hHold = ex.bm_visit_held(); hCur = ex.bm_visit_cur(); }
      if (f === 1150) { hHold2 = ex.bm_visit_held(); hCur2 = ex.bm_visit_cur(); }
    } });
  ok('H hold engages mid-transit (held=1, cur=-1)', !R.trap && hHold === 1 && hCur === -1, R.trap || ('hold=' + hHold + ' cur=' + hCur));
  ok('H hold clears after teleport (held=0, cur>=0)', !R.trap && hHold2 === 0 && hCur2 >= 0, R.trap || ('hold2=' + hHold2 + ' cur2=' + hCur2));
}
// V: visits + trail ride inside the freeze blob (SAVE_VERSION 4, 20300B) + thaw preserves
{
  const R = await walkRun();
  const ex = R.ex;
  const mem = new Uint8Array(ex.memory.buffer);
  const vp = ex.bm_visit_ptr();
  const before = Array.from(mem.slice(vp, vp + 128));
  const p = ex.bm_savestate_ptr(), l = ex.bm_savestate_len();
  const blob = Array.from(mem.slice(p, p + l));
  const ver = (blob[4] | (blob[5] << 8) | (blob[6] << 16) | (blob[7] << 24)) >>> 0;
  const voff = l - 4144 - 128;
  const tail = blob.slice(voff, voff + 128);
  let tailEq = true;
  for (let i = 0; i < 128; i++) if ((tail[i] & 255) !== (before[i] & 255)) tailEq = false;
  const pcur = ex.bm_map_pcur();
  const ps = ex.bm_map_pslot(2, 36);
  ok('V blob carries visits+trail (len 20300, ver 4, visits-slice==bits, pcur+pslot live)', !R.trap && l === 20300 && ver === 4 && tailEq && pcur >= 0 && ps >= 0, R.trap || ('len=' + l + ' ver=' + ver + ' tailEq=' + tailEq + ' pcur=' + pcur + ' ps=' + ps));
}
// T: perceived-placement trail (E8-M5): fresh root at center slot, wrap claims fresh slot in walked direction, deterministic x2
{
  const fresh = await drive({ span: 120, rec: false, taps: [{ at: 61, pad: 8 }],
    onFrame: (ex, f) => {
      if (f === 100) { ex.bm_enhanced_set(1); ex.bm_visit_reset(); ex.bm_visit_set(1, 2, 3, 1); }
    } });
  let t1ok = false, t1d = '';
  if (!fresh.trap) {
    const ex = fresh.ex;
    const s26 = ex.bm_map_pslot(1, 26), c26 = ex.bm_map_pslot_count(1, 26);
    const slotCell = (typeof ex.bm_map_slot === 'function') ? ex.bm_map_slot(1, 118) : -99;
    t1ok = s26 === 118 && c26 === 1 && (slotCell === -99 || slotCell === 26);
    t1d = 's26=' + s26 + ' c26=' + c26 + ' slot118=' + slotCell;
  } else t1d = fresh.trap;
  ok('T1 staged set claims offset slot (cell26->slot118, count1)', !fresh.trap && t1ok, t1d);
  const wrapRun = () => drive({ span: 950, rec: false,
    taps: [{ at: 61, pad: 8 }],
    onFrame: (ex, f) => {
      let pad = 0;
      if (f >= 500) pad = 128;
      ex.bm_set_pad(pad);
      if (f === 200) ex.bm_enhanced_set(1);
      if (f === 300) ex.bm_warp_raw(8);
      if (f === 500) { ex.bm_ram_wr(0x402, 32448 & 255); ex.bm_ram_wr(0x403, (32448 >> 8) & 255); ex.bm_ram_wr(0x404, 14272 & 255); ex.bm_ram_wr(0x405, (14272 >> 8) & 255); }
      try { ex.bm_ram_wr(0x40D, 255); } catch (e) {}
    } });
  const W1 = await wrapRun(), W2 = await wrapRun();
  let wOk = false, wD = '';
  if (!W1.trap && !W2.trap) {
    const a = W1.ex, b = W2.ex;
    const cur = a.bm_visit_cur(), pcur = a.bm_map_pcur();
    const s24 = a.bm_map_pslot(1, 24), c24 = a.bm_map_pslot_count(1, 24);
    const s31 = a.bm_map_pslot(1, 31), c31 = a.bm_map_pslot_count(1, 31);
    const cur2 = b.bm_visit_cur(), pcur2 = b.bm_map_pcur();
    const s24b = b.bm_map_pslot(1, 24), s31b = b.bm_map_pslot(1, 31);
    wOk = cur === 24 && pcur === 136 && s24 === 136 && c24 === 1 && s31 === 135 && c31 === 1 && cur2 === cur && pcur2 === pcur && s24b === s24 && s31b === s31;
    wD = 'cur=' + cur + ' pcur=' + pcur + ' s24=' + s24 + ' c24=' + c24 + ' s31=' + s31 + ' c31=' + c31;
  } else wD = W1.trap || W2.trap;
  ok('T2 east-wrap (7,3)->(0,3) claims fresh slot in walked dir (cur24 pcur136 s24=136 s31=135, x2)', wOk, wD);
}
// S: SRAM save/load preserves visits via the blob copy
{
  let savedBits = null, loadedBits = null, okSave = false, okLoad = false;
  const R = await drive({ span: 900, rec: false, taps: [{ at: 61, pad: 8 }],
    onFrame: (ex, f) => {
      if (f === 200) ENHS(ex);
      if (f === 300) ex.bm_warp_raw(9);
      if (f >= 400 && f < 700) ex.bm_set_pad(128);
      if (f === 700) {
        const mem = new Uint8Array(ex.memory.buffer);
        savedBits = Array.from(mem.slice(ex.bm_visit_ptr(), ex.bm_visit_ptr() + 128));
        okSave = (ex.bm_sram_save(1, 0x12345678) === 0);
        ex.bm_visit_reset();
      }
      if (f === 750) { okLoad = (ex.bm_sram_load(1, 0x12345678) === 1); }
      if (f === 850) {
        const mem2 = new Uint8Array(ex.memory.buffer);
        loadedBits = Array.from(mem2.slice(ex.bm_visit_ptr(), ex.bm_visit_ptr() + 128));
      }
    } });
  let eq = false;
  if (savedBits && loadedBits) { eq = true; for (let i = 0; i < 128; i++) if ((savedBits[i] & 255) !== (loadedBits[i] & 255)) eq = false; }
  const anyMark = savedBits ? savedBits.some((b) => b !== 0) : false;
  ok('S SRAM save/load preserves visits', !R.trap && okSave && okLoad && anyMark && eq, R.trap || ('save=' + okSave + ' load=' + okLoad + ' marked=' + anyMark + ' eq=' + eq));
}
// F: fresh boot starts clean (no global resurrection)
{
  const R1 = await walkRun();
  const mem1 = new Uint8Array(R1.ex.memory.buffer);
  const sum1 = mem1.slice(R1.ex.bm_visit_ptr(), R1.ex.bm_visit_ptr() + 128).reduce((a, b) => a + b, 0);
  const R2 = await drive({ span: 300, rec: false, taps: [{ at: 61, pad: 8 }],
    onFrame: (ex, f) => { if (f === 200) ENHS(ex); } });
  const mem2 = new Uint8Array(R2.ex.memory.buffer);
  const sum2 = mem2.slice(R2.ex.bm_visit_ptr(), R2.ex.bm_visit_ptr() + 128).reduce((a, b) => a + b, 0);
  ok('F fresh boot starts clean after a marking run', !R1.trap && !R2.trap && sum1 > 0 && sum2 === 0, R1.trap || R2.trap || ('sum1=' + sum1 + ' sum2=' + sum2));
}
// M: determinism x2 (video+pre+visited)
{
  const mk = () => walkRun();
  const K1 = await mk(), K2 = await mk();
  let bad = 0;
  for (let i = 0; i < K1.rec.length; i++) {
    const a = K1.rec[i], b = K2.rec[i];
    if (!a || !b || a.cur !== b.cur || a.vb !== b.vb) bad++;
  }
  ok('M determinism x2 (cur+visited)', !K1.trap && !K2.trap && K1.rec.length > 50 && bad === 0, (K1.trap || K2.trap) || ('bad=' + bad + '/' + K1.rec.length));
}
console.log('---- E8M2: ' + pass + ' pass / ' + fail + ' ----');
process.exit(fail ? 1 : 0);
