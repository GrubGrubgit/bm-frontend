// JTS maps v1: L8AD9 9-entry stream pointer table + live pointer-proof suite.
// Lib: src/pack/jtsmaps.js (pure). Dynamics: stock tape (Start at
// 240/900, Right from 940), setup entry 0 at f393, read at f1561.
// Node needs a big stack: node --stack-size=65536 tools/verify-pack-jtsmaps.mjs
// Checks: (1) table statics + parse + round-trip + validation;
// (2) pointer-transplant dynamics trap-free + determinism x2
// (entry2:=entry4 live diff 2; entry0:=entry1 inert; lo+1 inert);
// (3) custom-pack save path e2e (overlay apply carries table bytes).
import { readFileSync } from 'fs';
import { parseMapTable, serializeMapTable, setMapPtr, isSafeMapPtr, mapTableRegion, JTSMAP_BANK, JTSMAP_TBL_OFF, JTSMAP_COUNT, JTSMAP_STOCK } from '../src/pack/jtsmaps.js';
import { decodeTitleRows, goldRowsEqual, jtsBandBase, jtsRowAddr, jtsCmdPtr, jtsWindow, jtsAttrAddr, JTSSTR_SE, JTSSTR_SC, JTSSTR_DB, JTSSTR_ROWS, JTSSTR_ROWBASE, JTSSTR_TITLE_ATTRS } from '../src/pack/jtsstream.js';
import { validateCustomPack, applyOverlay, makePatch } from '../src/pack/overlay.js';
const FE = process.cwd();
const rom = new Uint8Array(readFileSync(FE + '/build/jts-rom.nes'));
const prg0 = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync(FE + '/build/jts.wasm');
const b4 = prg0.slice(4 * 16384, 5 * 16384);
let fail = 0;
const ck = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ' ' + n); if (!fail && !ok) fail = 1; };
const hx = (arr) => Array.from(arr).map(x => x.toString(16)).join(',');
ck('tbl off', JTSMAP_TBL_OFF === 0x0AD9 && JTSMAP_BANK === 4 && JTSMAP_COUNT === 9);
ck('stock bytes', hx(b4.slice(0x0AD9, 0x0AEB)) === 'eb,8a,1a,8b,5b,92,61,93,4b,8b,3e,8c,94,8d,1,8f,5b,90');
const p = parseMapTable(b4);
ck('parse ok', p.ok);
ck('9 entries', p.entries.length === 9);
ck('entry ptrs', p.entries.every((e, i) => e.ptr === JTSMAP_STOCK[i] && e.off === JTSMAP_STOCK[i] - 0x8000));
const ser = serializeMapTable(p.entries);
const ref = mapTableRegion(b4);
ck('round-trip', ser.length === ref.length && ser.every((v, i) => v === ref[i]));
ck('reject bad bank', !parseMapTable(b4.slice(0, 100)).ok);
ck('set ok', setMapPtr(p.entries, 0, 0x8B1A) && p.entries[0].ptr === 0x8B1A);
ck('set rejects range/idx', !setMapPtr(p.entries, 0, 0x7FFF) && !setMapPtr(p.entries, 0, 0xC000) && !setMapPtr(p.entries, 9, 0x8000) && !isSafeMapPtr(0x7FFF) && isSafeMapPtr(0x8000));
function tape() {
  const t = new Uint8Array(8192);
  for (let f = 240; f < 252; f++) t[f] = 8;
  for (let f = 900; f < 912; f++) t[f] = 8;
  for (let f = 940; f < 8192; f++) t[f] = 128;
  return t;
}
async function run(prgBuf, stop) {
  stop = stop || 1561;
  const inst = (await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => { if (f + 1 >= stop) throw new Error('STOP'); } } })).instance;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(tape(), ex.jts_tape_ptr());
  mem.set(prgBuf, ex.jts_stage_ptr()); ex.jts_load_prg();
  mem.set(chr, ex.jts_stage_ptr()); ex.jts_load_chr();
  try { ex.jts_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  ex.jts_snap();
  const sp = ex.jts_stage_ptr();
  const snap = Buffer.from(new Uint8Array(ex.memory.buffer).slice(sp, sp + 4160));
  return { snap, trap: ex.jts_trap_flag() };
}
const ndiff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++; return n; };
const stock = await run(prg0);
ck('stock trap-free', stock.trap === 0);
const stock2 = await run(prg0);
ck('stock determinism x2', ndiff(stock.snap, stock2.snap) === 0);
// live: entry2 := entry4 (925B -> 8B4B): boot-A art -> area-1 gameplay stream
let pA = prg0.slice();
pA[4 * 16384 + 0x0ADD] = prg0[4 * 16384 + 0x0AE1];
pA[4 * 16384 + 0x0ADE] = prg0[4 * 16384 + 0x0AE2];
const rA = await run(pA), rA2 = await run(pA);
ck('t24 trap-free live diff 2', rA.trap === 0 && ndiff(stock.snap, rA.snap) === 2);
ck('t24 determinism', ndiff(rA.snap, rA2.snap) === 0);
// inert: entry0 := entry1 (both boot streams w/o palette, unused on this path)
let pB = prg0.slice();
pB[4 * 16384 + 0x0AD9] = prg0[4 * 16384 + 0x0ADB];
pB[4 * 16384 + 0x0ADA] = prg0[4 * 16384 + 0x0ADC];
const rB = await run(pB), rB2 = await run(pB);
ck('t01 inert trap-free', rB.trap === 0 && ndiff(stock.snap, rB.snap) === 0);
ck('t01 determinism', ndiff(rB.snap, rB2.snap) === 0);
// e2e: custom pack carrying the t24 transplant applies via overlay
const { buildPack } = await import('../src/pack/builder.js');
const romFile = new Uint8Array(readFileSync(FE + '/build/jts-rom.nes'));
const built = buildPack(romFile, 'jts-rom.nes');
ck('buildPack ok', built.ok);
const doc = { customVersion: 1, id: 'c-jtsmaps-test', name: 'jtsmaps', baseCrc: built.pack.meta.crc32, patches: [makePatch('prg', 4, 0x0ADD, pA.slice(4 * 16384 + 0x0ADD, 4 * 16384 + 0x0ADF))] };
ck('doc validates', validateCustomPack(doc).ok);
const over = applyOverlay(built.pack, doc);
ck('overlay applies', over.ok && over.pack.prg[4][0x0ADD] === prg0[4 * 16384 + 0x0AE1]);
// R2: title-screen stream-program decoder (src/pack/jtsstream.js) + live title pins.
// Ground truth: jts-map-probe.wasm v5 (band/cmd/read/PPU log, 990/990 payload
// + 30/30 row parity, trap-free + det x2). Pads: tools/jts-title-pads.b64.
const b0 = prg0.slice(0, 16384);
ck('r2 consts', JTSSTR_SE === 0x8390 && JTSSTR_SC === 0x8010 && JTSSTR_DB === 0x8570 && JTSSTR_ROWS === 30 && JTSSTR_ROWBASE === 0x23A0);
ck('r2 bandbase', jtsBandBase(0) === 56 && jtsBandBase(1) === 56 && jtsBandBase(2) === 48 && jtsBandBase(26) === 0 && jtsBandBase(29) === 0);
ck('r2 rowaddr', jtsRowAddr(0) === 0x23A0 && jtsRowAddr(29) === 0x2000 && jtsAttrAddr(29) === 0x23F8 && jtsAttrAddr(0) === 0x23C0);
ck('r2 cmdptr', jtsCmdPtr(0x59) === 0x84F4 && jtsCmdPtr(0x5A) === 0x84F8 && jtsCmdPtr(0) === 0x8390);
ck('r2 window', jtsWindow(0x2A) === 0x8618 && jtsWindow(0x2B) === 0x861C && jtsWindow(0x2C) === 0x8620 && jtsWindow(0x2D) === 0x8624);
const dec0 = decodeTitleRows(b0);
ck('r2 decode ok', dec0.ok && dec0.rows.length === 30);
ck('r2 golden rows', goldRowsEqual(dec0.rows));
ck('r2 attrs', JTSSTR_TITLE_ATTRS.length === 30 && JTSSTR_TITLE_ATTRS[0] === '0000000000000000' && JTSSTR_TITLE_ATTRS[4] === '0a0a0a0a0a0a0a0a');
const titlePads = Buffer.from(readFileSync('tools/jts-title-pads.b64', 'utf8').trim(), 'base64');
ck('r2 pads-312', titlePads.length === 312);
async function runTitle(pb) {
  const inst = (await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => { if (f + 1 >= 312) throw new Error('STOP'); } } })).instance;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(titlePads, ex.jts_tape_ptr());
  mem.set(pb, ex.jts_stage_ptr()); ex.jts_load_prg();
  mem.set(chr, ex.jts_stage_ptr()); ex.jts_load_chr();
  try { ex.jts_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  ex.jts_snap();
  const sp = ex.jts_stage_ptr();
  return { snap: Buffer.from(new Uint8Array(ex.memory.buffer).slice(sp, sp + 4160)), trap: ex.jts_trap_flag() };
}
const t0 = await runTitle(prg0);
let vbad = 0;
for (let r = 0; r < 30; r++) { const a = 0x23A0 - r * 0x20; for (let k = 0; k < 32; k++) if (t0.snap[2048 + a - 0x2000 + k] !== dec0.rows[r][k]) vbad++; }
ck('r2 live vram parity', t0.trap === 0 && vbad === 0, 'bad=' + vbad);
const t02 = await runTitle(prg0);
ck('r2 title det-x2', ndiff(t0.snap, t02.snap) === 0);
const pR2A = prg0.slice(); pR2A[0x61A] = 0x81;
const tA = await runTitle(pR2A), tA2 = await runTitle(pR2A);
ck('r2 payload edit live', tA.trap === 0 && tA.snap[2048 + 0x3A0] === 0x81 && ndiff(t0.snap, tA.snap) > 0);
ck('r2 payload edit det', ndiff(tA.snap, tA2.snap) === 0);
const pR2B = prg0.slice(); pR2B[0x50] = 0x03;
const tB = await runTitle(pR2B);
ck('r2 inert edit', tB.trap === 0 && ndiff(t0.snap, tB.snap) === 0);
console.log(fail ? 'RESULT FAIL' : 'RESULT ALL-GREEN');
process.exit(fail);
