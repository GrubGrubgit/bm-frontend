// JTS C2: screen setup records (banks 7/2/3) + patch-proof suite.
// Lib: src/pack/jtsscreens.js (pure). Dynamics: stock tape (Start at
// 240/900, Right held from 940), setup entry 0 at f393, post-STOP read
// at f1561 (STOP when f+1>=1561; state read after boot returns).
// Target-data runs STOP at f2600 (numbers pinned at 2600).
// Node needs a big stack (game C-stack depth at -O0):
//   node --stack-size=65536 tools/verify-pack-jtsc2.mjs
// Checks: (1) table statics + parse + round-trip + validation + ROM-byte
// pins (D1E8/LD1F5 decode, bank2 off-10+ filler, entry words);
// (2) base/p4647/c42 patch-proof dynamics x2 + determinism + trap-free
// + inert pins for b2[0]/b3[0]; (3) entry transplants (b7/p54/p44 live,
// p46 deterministic L80D1 trap) + N=1 combo + N=2/N=3 + target-data
// liveness + watch constancy; (4) custom-pack save path e2e.
import { readFileSync } from 'fs';
import { parseScreens, serializeScreens, screensRegionBytes, setScreenField,
  JTSS_B7_TABLES, JTSS_COUNT } from '../src/pack/jtsscreens.js';
import { validateCustomPack, applyOverlay, makePatch } from '../src/pack/overlay.js';
import { parseJtPal, serializeJtPal, setJtPalColor, isSafeJtPalVal, JTPAL_B1, JTPAL_B4, JTPAL_B7, JTPAL_B7_OFF, JTPAL_STORY2_OFF, JTPAL_TITLE_BG1_OFF, JTPAL_TITLE_ROW0_OFF, JTPAL_SPARSE } from '../src/pack/jtspal.js';
const FE = process.cwd();
const rom = new Uint8Array(readFileSync(FE + '/build/jts-rom.nes'));
const prg0 = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync(FE + '/build/jts.wasm');
const b2 = prg0.slice(2 * 16384, 3 * 16384);
const b3 = prg0.slice(3 * 16384, 4 * 16384);
const b1 = prg0.slice(1 * 16384, 2 * 16384);
const b4 = prg0.slice(4 * 16384, 5 * 16384);
const b7 = prg0.slice(7 * 16384, 8 * 16384);
let fail = 0;
const ck = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ' ' + n); if (!ok) fail = 1; };
const hx = (arr) => Array.from(arr).map(x => x.toString(16)).join(',');
ck('b7 entry0 words', hx(b7.slice(0x127B, 0x127D)) === '10,80' && hx(b7.slice(0x1291, 0x1293)) === '0,80' && hx(b7.slice(0x12A7, 0x12A9)) === '90,83' && hx(b7.slice(0x12BD, 0x12BF)) === '70,85' && hx(b7.slice(0x12D3, 0x12D5)) === 'c8,87');
ck('b2 entry0 bytes', hx(b2.slice(0, 6)) === 'a,80,12,80,2f,80');
ck('b2f entry0 bytes', hx(b2.slice(0x10FE, 0x1104)) === '8,91,1c,92,74,93');
ck('b3 entry0 bytes', hx(b3.slice(0, 6)) === '16,80,f6,85,f8,8c');
const p = parseScreens(b2, b3, b7);
ck('parse ok', p.ok);
ck('11 entries', p.entries.length === JTSS_COUNT);
const e0 = p.entries[0];
ck('entry0 fields', e0.d9da === 0x8010 && e0.a3a3b === 0x8000 && e0.a3e3f === 0x8390 && e0.base === 0x8570 && e0.c42 === 0x87C8 && e0.p54 === 0x800A && e0.p44 === 0x8016 && e0.p46 === 0x9108);
ck('b2 table 5 ptrs', hx(b2.slice(0, 10)) === 'a,80,12,80,2f,80,57,80,77,80');
const ser = serializeScreens(p);
const ref = screensRegionBytes(b2, b3, b7);
ck('round-trip b7', ser.b7.length === ref.b7.length && ser.b7.every((v, i) => v === ref.b7[i]));
ck('round-trip b2/b2f/b3', ser.b2.every((v, i) => v === ref.b2[i]) && ser.b2f.every((v, i) => v === ref.b2f[i]) && ser.b3.every((v, i) => v === ref.b3[i]));
ck('reject bad bank', !parseScreens(b2.slice(0, 100), b3, b7).ok);
ck('set ok', setScreenField(p.entries, 0, 'base', 0x8578) && p.entries[0].base === 0x8578);
ck('set rejects range/key/idx/null', !setScreenField(p.entries, 0, 'base', 65536) && !setScreenField(p.entries, 0, 'base', -1) && !setScreenField(p.entries, 0, 'nope', 1) && !setScreenField(p.entries, 11, 'base', 1) && !setScreenField(p.entries, 5, 'p54', 1));
ck('D1E8 ROM bytes', hx(b7.slice(0x11E8, 0x11EB)) === 'ac,70,1' && hx(b7.slice(0x11EB, 0x11EE)) === 'ad,53,1');
ck('LD1F5 region ROM bytes', hx(b7.slice(0x11F5, 0x11F8)) === 'b9,e9,d2' && hx(b7.slice(0x11F8, 0x11FA)) === '85,d8');
ck('bank2 off-10+ filler', hx(b2.slice(10, 24)) === '11,11,11,11,11,11,11,10,11,11,11,40,0,11');
const e1 = p.entries[1];
ck('entry1 words', e1.base === 0x8FDB && e1.c42 === 0x914F && e1.p44 === 0x85F6 && e1.p54 === 0x8012 && e1.d9da === 0x8897 && e1.a3a3b === 0x885E && e1.a3e3f === 0x8D17 && e1.p46 === 0x921C);
ck('entries 5-10 p54/p46 null by design', [5, 6, 7, 8, 9, 10].every(i => p.entries[i].p54 === null && p.entries[i].p46 === null));
ck('bank2 entries5-10 words raw', hx(b2.slice(10, 22)) === '11,11,11,11,11,11,11,10,11,11,11,40');
ck('bank2 p46 past-table raw', hx(b2.slice(0x1108, 0x1114)) === '28,91,2d,91,3e,91,4b,91,64,91,71,91');
function tape() {
  const t = new Uint8Array(8192);
  for (let f = 240; f < 252; f++) t[f] = 8;
  for (let f = 900; f < 912; f++) t[f] = 8;
  for (let f = 940; f < 8192; f++) t[f] = 128;
  return t;
}
const ZP = [0x40, 0x41, 0x3A, 0x3B, 0x3E, 0x3F, 0xD9, 0xDA, 0x42, 0x43, 0x54, 0x55, 0x44, 0x45, 0x46, 0x47, 0xD8, 0xDB];
async function run(prgBuf, stop) {
  stop = stop || 1561;
  const inst = (await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => {
    if (f + 1 >= stop) throw new Error('STOP');
  } } })).instance;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(tape(), ex.jts_tape_ptr());
  mem.set(prgBuf, ex.jts_stage_ptr()); ex.jts_load_prg();
  mem.set(chr, ex.jts_stage_ptr()); ex.jts_load_chr();
  try { ex.jts_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  const zp = {};
  for (const a of ZP) zp[a.toString(16)] = ex.jts_ram_rd(a);
  const stage52 = [];
  for (let a = 257; a < 309; a++) stage52.push(ex.jts_ram_rd(a));
  ex.jts_snap();
  const sp = ex.jts_stage_ptr();
  const snap = Buffer.from(new Uint8Array(ex.memory.buffer).slice(sp, sp + 4160));
  return { stage52, snap, zp, trap: ex.jts_trap_flag() };
}
async function runTrap(prgBuf) {
  const inst = (await WebAssembly.instantiate(bytes, { env: { host_frame: () => {} } })).instance;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(tape(), ex.jts_tape_ptr());
  mem.set(prgBuf, ex.jts_stage_ptr()); ex.jts_load_prg();
  mem.set(chr, ex.jts_stage_ptr()); ex.jts_load_chr();
  try { ex.jts_boot(); } catch (e) {
    const np = ex.jts_trap_namep();
    const m2 = new Uint8Array(ex.memory.buffer);
    let s = '';
    for (let i = np; m2[i] && i < np + 64; i++) s += String.fromCharCode(m2[i]);
    return { trap: 1, name: s };
  }
  return { trap: ex.jts_trap_flag(), name: '' };
}
const ndiff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++; return n; };
const B7T = [0x127B, 0x1291, 0x12A7, 0x12BD, 0x12D3];
function transplant(prg, N, ptrs) {
  const q = prg.slice();
  for (const t of B7T) { q[7 * 16384 + t] = prg[7 * 16384 + t + N * 2]; q[7 * 16384 + t + 1] = prg[7 * 16384 + t + N * 2 + 1]; }
  if (ptrs === '54' || ptrs === 'both') { q[2 * 16384] = prg[2 * 16384 + N * 2]; q[2 * 16384 + 1] = prg[2 * 16384 + N * 2 + 1]; }
  if (ptrs === '44' || ptrs === 'both') { q[3 * 16384] = prg[3 * 16384 + N * 2]; q[3 * 16384 + 1] = prg[3 * 16384 + N * 2 + 1]; }
  return q;
}
const stock = await run(prg0);
ck('stock trap-free', stock.trap === 0);
const stock2 = await run(prg0);
ck('stock determinism x2', ndiff(stock.snap, stock2.snap) === 0);
let pA = prg0.slice(); pA[7 * 16384 + 0x12BD] = 0x78;
const rA = await run(pA), rA2 = await run(pA);
ck('base trap-free', rA.trap === 0);
ck('base staging 19 snap 1638@64', ndiff(stock.stage52, rA.stage52) === 19 && ndiff(stock.snap, rA.snap) === 1638 && stock.snap[64] !== rA.snap[64]);
ck('base determinism', ndiff(rA.snap, rA2.snap) === 0);
let pB = prg0.slice(); pB[2 * 16384 + 0x10FE] = 0x0C;
const rB = await run(pB), rB2 = await run(pB);
ck('p4647 snap 735 staging 38 trap-free', ndiff(stock.snap, rB.snap) === 735 && ndiff(stock.stage52, rB.stage52) === 38 && rB.trap === 0);
ck('p4647 determinism', ndiff(rB.snap, rB2.snap) === 0);
let pC = prg0.slice(); pC[7 * 16384 + 0x12D3] = 0xD0;
const rC = await run(pC);
ck('c42 snap 219 staging 7 trap-free', ndiff(stock.snap, rC.snap) === 219 && ndiff(stock.stage52, rC.stage52) === 7 && rC.trap === 0);
let pD = prg0.slice(); pD[2 * 16384 + 0] = 0x0E;
const rD = await run(pD);
ck('b2[0] inert (1B self)', ndiff(stock.snap, rD.snap) === 1 && ndiff(stock.stage52, rD.stage52) === 0 && rD.trap === 0);
let pE = prg0.slice(); pE[3 * 16384 + 0] = 0x18;
const rE = await run(pE);
ck('b3[0] near-inert (3B self)', ndiff(stock.snap, rE.snap) === 3 && ndiff(stock.stage52, rE.stage52) === 0 && rE.trap === 0);
// ---- entry transplants ----
const cA = transplant(prg0, 1, 'both');
const rN1 = await run(cA), rN1b = await run(cA);
const zp1ok = rN1.zp['40'] === 0xDB && rN1.zp['41'] === 0x8F && rN1.zp['42'] === 0x4F && rN1.zp['43'] === 0x91 && rN1.zp['44'] === 0xF6 && rN1.zp['45'] === 0x85 && rN1.zp['46'] === 0x08 && rN1.zp['47'] === 0x91 && rN1.zp['54'] === 0x12 && rN1.zp['55'] === 0x80 && rN1.zp['3a'] === 0x5E && rN1.zp['3b'] === 0x88 && rN1.zp['3e'] === 0x17 && rN1.zp['3f'] === 0x8D && rN1.zp['d9'] === 0x97 && rN1.zp['da'] === 0x88;
ck('N=1 combo trap-free + ZP entry-1', rN1.trap === 0 && zp1ok);
ck('N=1 combo diffs 2253/43', ndiff(stock.snap, rN1.snap) === 2253 && ndiff(stock.stage52, rN1.stage52) === 43);
ck('N=1 combo determinism', ndiff(rN1.snap, rN1b.snap) === 0);
const n2 = transplant(prg0, 2, null);
const rN2 = await run(n2);
ck('N=2 b7-only trap-free 2087/36', rN2.trap === 0 && ndiff(stock.snap, rN2.snap) === 2087 && ndiff(stock.stage52, rN2.stage52) === 36);
const n3 = transplant(prg0, 3, null);
const rN3 = await run(n3);
ck('N=3 b7-only trap-free 2131/37', rN3.trap === 0 && ndiff(stock.snap, rN3.snap) === 2131 && ndiff(stock.stage52, rN3.stage52) === 37);
const p46 = transplant(prg0, 1, null);
p46[2 * 16384 + 0x10FE] = prg0[2 * 16384 + 0x10FE + 2]; p46[2 * 16384 + 0x10FF] = prg0[2 * 16384 + 0x10FF + 2];
const stock1000 = await run(prg0, 1000);
const rP46 = await run(p46, 1000), rP46b = await run(p46, 1000);
ck('p46-only trap-free to 1000 (VEC-80D1)', rP46.trap === 0);
ck('p46-only determinism', ndiff(rP46.snap, rP46b.snap) === 0);
ck('p46 executes (differs from stock at 1000)', ndiff(stock1000.snap, rP46.snap) > 0);
// ---- target-data liveness ----
let pT = prg0.slice();
for (let i = 0; i < 8; i++) pT[3 * 16384 + 0x16 + i] = 0x5A;
for (let i = 0; i < 6; i++) pT[2 * 16384 + 0x0A + i] = 0x5B;
const stock2600 = await run(prg0, 2600);
const rT = await run(pT, 2600), rT2 = await run(pT, 2600);
ck('target-data snap 1503 staging 33 trap-free', rT.trap === 0 && ndiff(stock2600.snap, rT.snap) === 1503 && ndiff(stock2600.stage52, rT.stage52) === 33);
ck('target-data determinism', ndiff(rT.snap, rT2.snap) === 0);
// ---- watch constancy (no setup re-entry across room transitions) ----
async function runWatch(prgBuf) {
  const marks = {};
  const inst = (await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => {
    if (f === 393 || f === 1200 || f === 1560) {
      marks[f] = [0x1C, 0xDB, 0x170, 0x153, 0x40, 0x54, 0x44, 0x46].map(a => inst.exports.jts_ram_rd(a));
    }
    if (f + 1 >= 1561) throw new Error('STOP');
  } } })).instance;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(tape(), ex.jts_tape_ptr());
  mem.set(prgBuf, ex.jts_stage_ptr()); ex.jts_load_prg();
  mem.set(chr, ex.jts_stage_ptr()); ex.jts_load_chr();
  try { ex.jts_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  return { marks, trap: ex.jts_trap_flag() };
}
const W = await runWatch(prg0);
ck('watch consts trap-free', W.trap === 0);
ck('watch $1C/$DB/$170/$153=0 + regs const', [393, 1200, 1560].every(f => W.marks[f][0] === 0 && W.marks[f][1] === 0 && W.marks[f][2] === 0 && W.marks[f][3] === 0 && W.marks[f][4] === 0x70 && W.marks[f][5] === 0x0A && W.marks[f][6] === 0x16 && W.marks[f][7] === 0x08));
const { buildPack } = await import('../src/pack/builder.js');
const romFile = new Uint8Array(readFileSync(FE + '/build/jts-rom.nes'));
const built = buildPack(romFile, 'jts-rom.nes');
ck('buildPack ok', built.ok);
const stockPack = built.pack;
const doc = { customVersion: 1, id: 'c-jtsc2-test', name: 'jtsc2', baseCrc: stockPack.meta.crc32, patches: [] };
const edited = ref.b7.slice(); edited[0x12BD - JTSS_B7_TABLES[0].off] = 0x78;
doc.patches = [makePatch('prg', 7, JTSS_B7_TABLES[0].off, edited)];
ck('custom pack validates', validateCustomPack(doc).ok);
const applied = applyOverlay(stockPack, doc);
ck('overlay applies', applied.ok);
const flat = new Uint8Array(131072);
for (let i = 0; i < 8; i++) flat.set(applied.pack.prg[i], i * 16384);
const rF = await run(flat);
ck('pack e2e base diff', ndiff(stock.stage52, rF.stage52) === 19 && ndiff(stock.snap, rF.snap) === 1638 && rF.trap === 0);

// ---- JTS palette R6 pins (model + live dynamics + e2e) ----
const jtPalParsed = parseJtPal(b1, b4, b7);
ck('jtpal parse ok', jtPalParsed.ok);
ck('jtpal 11 recs', jtPalParsed.tables.recs.length === 11);
ck('jtpal rec0 head', hx(jtPalParsed.tables.recs[0].slice(0, 4)) === 'f,2c,1c,c');
ck('jtpal story2 head', hx(jtPalParsed.tables.story2.slice(0, 4)) === 'f,13,32,1');
ck('jtpal title bg1', hx(jtPalParsed.tables.title.bg1) === 'f,10,0,f');
ck('jtpal title row0 colors', hx(jtPalParsed.tables.title.row0) === '38,28,17,30,3c,0,28,18,8');
ck('jtpal title row1 colors', hx(jtPalParsed.tables.title.row1) === '38,28,17,30,3c,0,28,18,8');
ck('jtpal 6 sparse sections', JTPAL_SPARSE.length === 6);
ck('jtpal area1 colors', jtPalParsed.tables.sparse.area1.colors.join(',') === '1,0,48,38,6,3,38,6,22,38,12,3');
ck('jtpal bootA colors', jtPalParsed.tables.sparse.bootA.colors.join(',') === '56,22,39,44,48,60,44,26,55,48,16,0');
ck('jtpal bootB colors', jtPalParsed.tables.sparse.bootB.colors.join(',') === '32,16,5,44,48,60,0,22,15,6,22,39');
ck('jtpal safe63 unsafe64', isSafeJtPalVal(63) && !isSafeJtPalVal(64) && !isSafeJtPalVal(-1));
const jtPalSer = serializeJtPal(jtPalParsed.tables);
ck('jtpal round-trip recs', jtPalSer.recBytes.length === 352 && jtPalSer.recBytes.every((v, i) => v === b7[JTPAL_B7_OFF + i]));
ck('jtpal round-trip story2', jtPalSer.story2.every((v, i) => v === b1[JTPAL_STORY2_OFF + i]));
ck('jtpal round-trip titleRow0Full', jtPalSer.titleRow0Full.every((v, i) => v === b1[JTPAL_TITLE_ROW0_OFF + i]));
ck('jtpal round-trip sparse area1', jtPalSer.sparseRaw.area1.every((v, i) => v === b4[0x0B4D + i]));
const jtPalSetT = parseJtPal(b1, b4, b7).tables;
ck('jtpal set ok', setJtPalColor(jtPalSetT, 'area1', 0, 2) && jtPalSetT.sparse.area1.colors[0] === 2);
ck('jtpal set refuses', !setJtPalColor(jtPalSetT, 'area1', 0, 64) && !setJtPalColor(jtPalSetT, 'nope', 0, 1) && !setJtPalColor(jtPalSetT, 'rec0', 99, 1));
async function runPal(prgBuf, stop) {
  stop = stop || 450;
  const inst = (await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => { if (f + 1 >= stop) throw new Error('STOP'); } } })).instance;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(tape(), ex.jts_tape_ptr());
  mem.set(prgBuf, ex.jts_stage_ptr()); ex.jts_load_prg();
  mem.set(chr, ex.jts_stage_ptr()); ex.jts_load_chr();
  try { ex.jts_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  const r180 = [], r1a0 = [];
  for (let a = 0x180; a < 0x1A0; a++) r180.push(ex.jts_ram_rd(a));
  for (let a = 0x1A0; a < 0x1C0; a++) r1a0.push(ex.jts_ram_rd(a));
  return { r180, r1a0, trap: ex.jts_trap_flag() };
}
async function runLoopPal(prgBuf, stop) {
  let inst;
  const p = await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => { const play = (((f % 200) >= 100) && ((f % 200) < 140)) ? 0xFF : 0x81; inst.exports.jts_set_pad(play); if (f + 1 >= stop) throw new Error('STOP'); } } });
  inst = p.instance;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(prgBuf, ex.jts_stage_ptr()); ex.jts_load_prg();
  mem.set(chr, ex.jts_stage_ptr()); ex.jts_load_chr();
  try { ex.jts_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  const r180 = [], r1a0 = [];
  for (let a = 0x180; a < 0x1A0; a++) r180.push(ex.jts_ram_rd(a));
  for (let a = 0x1A0; a < 0x1C0; a++) r1a0.push(ex.jts_ram_rd(a));
  return { r180, r1a0, trap: ex.jts_trap_flag() };
}
const palStock450 = await runPal(prg0, 450);
ck('pal bootA stock trap-free', palStock450.trap === 0);
ck('pal bootA stock 1A0[1]=38', palStock450.r1a0[1] === 0x38);
let palBootA = prg0.slice(); palBootA[4 * 16384 + 0x125E] = 0x39;
const palEdit450 = await runPal(palBootA, 450), palEdit450b = await runPal(palBootA, 450);
ck('pal bootA edit trap-free', palEdit450.trap === 0);
ck('pal bootA edit 1A0[1]=39', palEdit450.r1a0[1] === 0x39);
ck('pal bootA determinism', palEdit450.r1a0.join(',') === palEdit450b.r1a0.join(','));
const palStock950 = await runPal(prg0, 950);
ck('pal area1 stock trap-free', palStock950.trap === 0);
ck('pal area1 stock 1A0[1]=01', palStock950.r1a0[1] === 0x01);
let palArea1 = prg0.slice(); palArea1[4 * 16384 + 0x0B4E] = 0x02;
const palEdit950 = await runPal(palArea1, 950), palEdit950b = await runPal(palArea1, 950);
ck('pal area1 edit trap-free', palEdit950.trap === 0);
ck('pal area1 edit 1A0[1]=02', palEdit950.r1a0[1] === 0x02);
ck('pal area1 determinism', palEdit950.r1a0.join(',') === palEdit950b.r1a0.join(','));
const palLoopStock = await runLoopPal(prg0, 1000);
ck('pal story1 loop trap-free', palLoopStock.trap === 0);
ck('pal story1 loop 180 exact rec0', palLoopStock.r180.every((v, i) => v === b7[JTPAL_B7_OFF + i]));
let palStory1 = prg0.slice(); palStory1[7 * 16384 + JTPAL_B7_OFF + 1] = (palStory1[7 * 16384 + JTPAL_B7_OFF + 1] + 1) & 63;
const palLoopEdit = await runLoopPal(palStory1, 1000), palLoopEdit2 = await runLoopPal(palStory1, 1000);
ck('pal story1 edit trap-free', palLoopEdit.trap === 0);
ck('pal story1 edit 180[1] bumped', palLoopEdit.r180[1] === ((b7[JTPAL_B7_OFF + 1] + 1) & 63));
ck('pal story1 determinism', palLoopEdit.r180.join(',') === palLoopEdit2.r180.join(','));
const palDoc = { customVersion: 1, id: 'c-jtspal-test', name: 'jtspal', baseCrc: stockPack.meta.crc32, patches: [makePatch('prg', 4, 0x125E, new Uint8Array([0x39]))] };
ck('pal custom pack validates', validateCustomPack(palDoc).ok);
const palApplied = applyOverlay(stockPack, palDoc);
ck('pal overlay applies', palApplied.ok);
const palFlat = new Uint8Array(131072);
for (let i = 0; i < 8; i++) palFlat.set(palApplied.pack.prg[i], i * 16384);
const palE2E = await runPal(palFlat, 450);
ck('pal e2e 1A0[1]=39 trap-free', palE2E.trap === 0 && palE2E.r1a0[1] === 0x39);
console.log(fail ? 'RESULT FAIL' : 'RESULT ALL-GREEN');
