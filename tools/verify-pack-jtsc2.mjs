// JTS C2: screen setup records (banks 7/2/3) + patch-proof suite.
// Lib: src/pack/jtsscreens.js (pure). Dynamics: stock tape (Start at
// 240/900, Right held from 940), setup entry 0 at f393, post-STOP read
// at f1561 (STOP when f+1>=1561; state read after boot returns).
// Node needs a big stack (game C-stack depth at -O0):
//   node --stack-size=65536 tools/verify-pack-jtsc2.mjs
// Checks: (1) table statics + parse + round-trip + validation;
// (2) base/p4647/c42 patch-proof dynamics x2 + determinism + trap-free
// + inert pins for b2[0]/b3[0]; (3) custom-pack save path e2e.
import { readFileSync } from 'fs';
import { parseScreens, serializeScreens, screensRegionBytes, setScreenField,
  JTSS_B7_TABLES, JTSS_COUNT } from '../src/pack/jtsscreens.js';
import { validateCustomPack, applyOverlay, makePatch } from '../src/pack/overlay.js';
const FE = process.cwd();
const rom = new Uint8Array(readFileSync(FE + '/build/jts-rom.nes'));
const prg0 = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync(FE + '/build/jts.wasm');
const b2 = prg0.slice(2 * 16384, 3 * 16384);
const b3 = prg0.slice(3 * 16384, 4 * 16384);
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
function tape() {
  const t = new Uint8Array(8192);
  for (let f = 240; f < 252; f++) t[f] = 8;
  for (let f = 900; f < 912; f++) t[f] = 8;
  for (let f = 940; f < 8192; f++) t[f] = 128;
  return t;
}
async function run(prgBuf) {
  const inst = (await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => {
    if (f + 1 >= 1561) throw new Error('STOP');
  } } })).instance;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(tape(), ex.jts_tape_ptr());
  mem.set(prgBuf, ex.jts_stage_ptr()); ex.jts_load_prg();
  mem.set(chr, ex.jts_stage_ptr()); ex.jts_load_chr();
  try { ex.jts_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  const stage52 = [];
  for (let a = 257; a < 309; a++) stage52.push(ex.jts_ram_rd(a));
  ex.jts_snap();
  const sp = ex.jts_stage_ptr();
  const snap = Buffer.from(new Uint8Array(ex.memory.buffer).slice(sp, sp + 4160));
  return { stage52, snap, trap: ex.jts_trap_flag() };
}
const ndiff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++; return n; };
const stock = await run(prg0);
ck('stock trap-free', stock.trap === 0);
const stock2 = await run(prg0);
ck('stock determinism x2', ndiff(stock.snap, stock2.snap) === 0);
let pA = prg0.slice(); pA[7 * 16384 + 0x12BD] = 0x78;
const rA = await run(pA), rA2 = await run(pA);
ck('base trap-free', rA.trap === 0);
ck('base staging 21 snap 864@64', ndiff(stock.stage52, rA.stage52) === 21 && ndiff(stock.snap, rA.snap) === 864 && stock.snap[64] !== rA.snap[64]);
ck('base determinism', ndiff(rA.snap, rA2.snap) === 0);
let pB = prg0.slice(); pB[2 * 16384 + 0x10FE] = 0x0C;
const rB = await run(pB), rB2 = await run(pB);
ck('p4647 snap 1513 staging 45 trap-free', ndiff(stock.snap, rB.snap) === 1513 && ndiff(stock.stage52, rB.stage52) === 45 && rB.trap === 0);
ck('p4647 determinism', ndiff(rB.snap, rB2.snap) === 0);
let pC = prg0.slice(); pC[7 * 16384 + 0x12D3] = 0xD0;
const rC = await run(pC);
ck('c42 snap 128 staging 8 trap-free', ndiff(stock.snap, rC.snap) === 128 && ndiff(stock.stage52, rC.stage52) === 8 && rC.trap === 0);
let pD = prg0.slice(); pD[2 * 16384 + 0] = 0x0E;
const rD = await run(pD);
ck('b2[0] inert (1B self)', ndiff(stock.snap, rD.snap) === 1 && ndiff(stock.stage52, rD.stage52) === 0 && rD.trap === 0);
let pE = prg0.slice(); pE[3 * 16384 + 0] = 0x18;
const rE = await run(pE);
ck('b3[0] inert (1B self)', ndiff(stock.snap, rE.snap) === 1 && ndiff(stock.stage52, rE.stage52) === 0 && rE.trap === 0);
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
ck('pack e2e base diff', ndiff(stock.stage52, rF.stage52) === 21 && ndiff(stock.snap, rF.snap) === 864 && rF.trap === 0);
console.log(fail ? 'RESULT FAIL' : 'RESULT ALL-GREEN');
