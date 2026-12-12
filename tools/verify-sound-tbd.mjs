// verify-sound-tbd.mjs: BM 6.4e TBD song-site attribution closure.
// Static ROM gate pins + live sentinel-override causality, det-x2.
// Run: node tools/verify-sound-tbd.mjs (from frontend/)
import { readFileSync } from 'fs';
import { buildPack } from '../src/pack/builder.js';
import { parseSpawns, serializeSpawns } from '../src/pack/enemies.js';
import { SITES, siteCount, sitesFor } from '../src/pack/sound.js';
const PROJ = '/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe';
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };
let tbd = 0;
for (const k of Object.keys(SITES)) for (const s of SITES[k]) if (s.n.indexOf('trigger TBD') >= 0) tbd++;
ok('notes-no-tbd-left', tbd === 0, 'left=' + tbd);
ok('notes-site-count', siteCount() === 110, 'got=' + siteCount());
ok('notes-live-markers', SITES['20'][0].n.indexOf('LIVE') >= 0 && SITES['23'][0].n.indexOf('LIVE') >= 0);
ok('notes-live-markers-2', SITES['25'][0].n.indexOf('LIVE') >= 0 && SITES['27'][0].n.indexOf('LIVE') >= 0);
ok('notes-live-markers-3', SITES['31'][0].n.indexOf('LIVE') >= 0 && SITES['4C'][0].n.indexOf('LIVE') >= 0);
ok('notes-excluded-markers', SITES['25'][1].n.indexOf('EXCLUDED') >= 0 && SITES['27'][1].n.indexOf('EXCLUDED') >= 0);
ok('notes-unreached', SITES['1D'][0].n.indexOf('unreached') >= 0 && SITES['32'][0].n.indexOf('unreached') >= 0);
ok('notes-unreached-2', SITES['41'][1].n.indexOf('unreached') >= 0 && SITES['44'][0].n.indexOf('unreached') >= 0);
ok('notes-unreached-3', SITES['27'][2].n.indexOf('unreached') >= 0);
ok('lib-sitesfor', sitesFor(0x27).length === 3 && sitesFor(0x27)[0].cpu === 0x9F33);
ok('lib-sitesfor-4c', sitesFor(0x4C).length === 1 && sitesFor(0x4C)[0].cpu === 0xB8D0);
const rom = new Uint8Array(readFileSync(PROJ + '/work/roms-dev/blaster-master-usa.nes'));
const B6 = rom.slice(16 + 6 * 16384, 16 + 7 * 16384);
function gate(id, cpu) {
  for (let d = -4; d <= 0; d++) {
    const o = cpu - 0x8000 + d;
    if (B6[o] === 0xA9 && B6[o + 1] === id && B6[o + 2] === 0x20 && B6[o + 3] === 0xCC && B6[o + 4] === 0xDE) return 'at' + d;
  }
  return 'miss';
}
const GATES = [[0x1D, 0xA31E], [0x1D, 0xA33B], [0x20, 0xAA4D], [0x23, 0x9EA0], [0x25, 0x9EDC], [0x25, 0x9F56], [0x27, 0x9F33], [0x27, 0x9FAD], [0x27, 0xA164], [0x31, 0xBB0D], [0x32, 0xBB68], [0x41, 0x9E4F], [0x44, 0x9E79], [0x4C, 0xB8D0]];
for (const g of GATES) {
  const r = gate(g[0], g[1]);
  ok('rom-gate-' + g[0].toString(16) + '-' + g[1].toString(16), r !== 'miss', r);
}
console.log('statics-done');
const stock = buildPack(rom, 'ref.nes').pack;
const WASMB = readFileSync(PROJ + '/frontend/build/game.wasm');
const wasm = await WebAssembly.compile(WASMB);
const cat = (banks) => { const o = new Uint8Array(banks[0].length * banks.length); banks.forEach((bb, i) => o.set(bb, i * banks[0].length)); return o; };
async function transitions(key, type, warpKind, warpK, span, ovr) {
  const parsed = parseSpawns(stock.prg[3]);
  const list = parsed.lists.filter((z) => z.key === key)[0];
  const types = list.types.slice();
  for (let i = 0; i < list.n; i++) types[i] = type;
  const cooked = serializeSpawns(parsed, { [key]: { types, xs: list.xs.slice(), ys: list.ys.slice() } });
  if (!cooked.ok) return { err: 'cook' };
  const prg = stock.prg.map((b) => b.slice());
  prg[3] = cooked.bytes;
  let n = -1;
  const tr = [];
  let last = -1;
  let trap = null;
  const inst = await WebAssembly.instantiate(wasm, { env: { host_frame: () => {
    n++;
    const ex = inst.exports;
    ex.bm_set_pad(n === 61 ? 8 : (n >= 860 ? 128 : 0));
    if (n === 700) { if (warpKind) ex.bm_warp(warpK); else ex.bm_warp_raw(warpK); }
    ex.bm_snap();
    const e9 = ex.bm_ram_rd(0xE9);
    if (e9 !== last) { tr.push([n, e9]); last = e9; }
    if (n >= span) throw new Error('STOP');
  } } });
  try {
    const ex = inst.exports;
    ex.bm_siteovr_reset();
    if (ovr) ex.bm_siteovr_set(ovr[0], ovr[1], 80);
    const mem = new Uint8Array(ex.memory.buffer);
    mem.set(cat(prg), ex.bm_stage_ptr());
    ex.bm_load_prg();
    mem.set(cat(stock.chr), ex.bm_stage_ptr());
    ex.bm_load_chr();
    ex.bm_boot();
  } catch (e) { if (e.message !== 'STOP') trap = String(e); }
  return { trap, tr };
}
const J = (t) => JSON.stringify(t);
async function checkRoute(label, key, type, warpKind, warpK, span, origId, site) {
  const base = await transitions(key, type, warpKind, warpK, span, null);
  ok(label + '-base-clean', !base.trap && base.tr.length > 3, base.trap || base.tr.length);
  const o1 = await transitions(key, type, warpKind, warpK, span, site);
  const o2 = await transitions(key, type, warpKind, warpK, span, site);
  ok(label + '-ovr-clean', !o1.trap && !o2.trap, (o1.trap || '') + (o2.trap || ''));
  const mp = (tr) => tr.map((p) => [p[0], p[1] === 80 ? origId : p[1]]);
  const cut = base.tr.filter((p) => p[1] === origId).reduce((m, p) => Math.max(m, p[0]), -1);
  const preB = base.tr.filter((p) => p[0] <= cut);
  const preO = mp(o1.tr).filter((p) => p[0] <= cut);
  const siteFrames = base.tr.filter((p) => p[1] === origId).map((p) => p[0]);
  const ovr80 = new Set(o1.tr.filter((p) => p[1] === 80).map((p) => p[0]));
  const sitesExact = siteFrames.length > 0 && siteFrames.every((f) => ovr80.has(f));
  ok(label + '-sentinel-same-frames', cut >= 0 && sitesExact && J(preO) === J(preB), 'base=' + J(base.tr) + ' ovr=' + J(o1.tr));
  ok(label + '-det-x2', J(o1.tr) === J(o2.tr));
}
async function main() {
  await checkRoute('aa4d', 'B1', 7, 1, 9, 1000, 32, [6, 0xAA4D]);
  await checkRoute('bb0d', 'B0', 32, 0, 8, 1100, 49, [6, 0xBB0D]);
  await checkRoute('s9ea0', 'B1', 3, 1, 9, 1050, 35, [6, 0x9EA0]);
  await checkRoute('s9edc', 'B1', 11, 1, 9, 1200, 37, [6, 0x9EDC]);
  const b8 = await transitions('B1', 27, 1, 9, 2000, null);
  const b81 = await transitions('B1', 27, 1, 9, 2000, [6, 0xB8D0]);
  const b82 = await transitions('B1', 27, 1, 9, 2000, [6, 0xB8D0]);
  const m76 = (tr) => tr.map((p) => [p[0], p[1] === 80 ? 76 : p[1]]);
  ok('b8d0-sentinel-marks-4c', J(m76(b81.tr)) === J(b8.tr) && b81.tr.some((p) => p[1] === 80));
  ok('b8d0-det-x2', J(b81.tr) === J(b82.tr));
  ok('b8d0-27s-persist', b81.tr.some((p) => p[1] === 39) && b8.tr.some((p) => p[1] === 39));
  const f9 = await transitions('B1', 27, 1, 9, 2000, null);
  const f91 = await transitions('B1', 27, 1, 9, 2000, [6, 0x9F33]);
  const f92 = await transitions('B1', 27, 1, 9, 2000, [6, 0x9F33]);
  const m39 = (tr) => tr.map((p) => [p[0], p[1] === 80 ? 39 : p[1]]);
  ok('s9f33-sentinel-marks-27', J(m39(f91.tr)) === J(f9.tr) && f91.tr.some((p) => p[1] === 80));
  ok('s9f33-det-x2', J(f91.tr) === J(f92.tr));
  ok('s9f33-4cs-persist', f91.tr.some((p) => p[1] === 76));
  const e1 = await transitions('B1', 11, 1, 9, 1200, [6, 0x9F56]);
  ok('x9f56-excluded', !e1.trap && e1.tr.some((p) => p[1] === 37) && !e1.tr.some((p) => p[1] === 80));
  const e2 = await transitions('B1', 27, 1, 9, 1300, [6, 0x9FAD]);
  ok('x9fad-excluded', !e2.trap && e2.tr.some((p) => p[1] === 39) && !e2.tr.some((p) => p[1] === 80));
  console.log(fail ? 'RESULT FAIL' : 'RESULT ALL-GREEN tbd ' + pass);
  process.exit(fail ? 1 : 0);
}
await main();
