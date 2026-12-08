// JTS S7: song tables (bank5 $BEFB, 43 songs) + pointer-remap proof suite.
// Lib: src/pack/jtssongs.js (pure). Dynamics: stock tape (Start at
// 240/900, Right held from 940), voice-RAM read at f500/f1200
// (STOP when f+1>=stop). Table remap (table[2] A684->AA08) shifts
// f500 voices to song0 streams, trap-free + determinism x2.
// Node: node tools/verify-pack-jtssongs.mjs
import { readFileSync } from 'fs';
import { parseSongs, songPtr, setSongPtr, songsPatches, dmcRecord, sharedGroups, JTSSONG_BANK, JTSSONG_COUNT, JTSSONG_TABLE_OFF, JTSDMC_COUNT } from '../src/pack/jtssongs.js';
import { validateCustomPack, applyOverlay, makePatch } from '../src/pack/overlay.js';
const FE = process.cwd();
const rom = new Uint8Array(readFileSync(FE + '/build/jts-rom.nes'));
const prg0 = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync(FE + '/build/jts.wasm');
const b5 = prg0.slice(5 * 16384, 6 * 16384);
let fail = 0;
const ck = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ' ' + n); if (!ok) fail = 1; };
ck('table song0 ptr AA08', songPtr(b5, 0) === 0xAA08);
ck('table song1 ptr BE5D', songPtr(b5, 1) === 0xBE5D);
ck('count 43', JTSSONG_COUNT === 43);
const P = parseSongs(b5);
ck('parse ok 43', P.ok && P.songs.length === 43);
ck('song0 5 voices len20', P.ok && P.songs[0].voices.length === 5 && P.songs[0].len === 20);
ck('song14 1 voice len5', P.ok && P.songs[14].voices.length === 1 && P.songs[14].len === 5);
ck('song30 2 voices len9', P.ok && P.songs[30].voices.length === 2 && P.songs[30].len === 9);
ck('shared 2/4/6 A684', P.ok && P.songs[2].ptr === 0xA684 && P.songs[4].ptr === 0xA684 && P.songs[6].ptr === 0xA684);
ck('shared 10/11 9807', P.ok && P.songs[10].ptr === 0x9807 && P.songs[11].ptr === 0x9807);
ck('shared 31/42 BB52', P.ok && P.songs[31].ptr === 0xBB52 && P.songs[42].ptr === 0xBB52);
ck('song0 voice streams', P.ok && P.songs[0].voices[0].stream === 0xAB4A && P.songs[0].voices[4].stream === 0xB0F8);
ck('dmc count 28', JTSDMC_COUNT === 28);
ck('dmc0 record 0734c03f', (() => { const r = dmcRecord(b5, 0); return r && [...r].map(x => x.toString(16).padStart(2, '0')).join('') === '0734c03f'; })());
ck('bad-bank', parseSongs(b5.slice(0, 100)).ok === false);
ck('bad-id', songPtr(b5, 43) === -1 && songPtr(b5, -1) === -1);
ck('noop patches empty', songsPatches(b5, P).length === 0);
const P2 = parseSongs(b5);
ck('set remap ok', setSongPtr(P2, 2, 0xAA08) === true && songPtr(P2.bank, 2) === 0xAA08);
const pp = songsPatches(b5, P2);
ck('one edit one run bank5', pp.length === 1 && pp[0].bank === 5 && pp[0].off === JTSSONG_TABLE_OFF + 4);
ck('set refuses bad', setSongPtr(P2, 2, 0x7000) === false && setSongPtr(P2, 43, 0xAA08) === false && setSongPtr(P2, 2, 0x8000) === false);
function tape() {
  const t = new Uint8Array(8192);
  for (let f = 240; f < 252; f++) t[f] = 8;
  for (let f = 900; f < 912; f++) t[f] = 8;
  for (let f = 940; f < 8192; f++) t[f] = 128;
  return t;
}
async function runVoices(prgBuf, stop) {
  const inst = (await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => { if (f + 1 >= stop) throw new Error('STOP'); } } })).instance;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(tape(), ex.jts_tape_ptr());
  mem.set(prgBuf, ex.jts_stage_ptr()); ex.jts_load_prg();
  mem.set(chr, ex.jts_stage_ptr()); ex.jts_load_chr();
  try { ex.jts_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  const v = [];
  for (let a = 0x700; a < 0x800; a++) v.push(ex.jts_ram_rd(a));
  return { v, trap: ex.jts_trap_flag() };
}
const s500 = await runVoices(prg0, 500);
ck('stock500 trap-free', s500.trap === 0);
ck('stock500 070A=51 0712=A7', s500.v[0x0A] === 0x51 && s500.v[0x12] === 0xA7);
const s500b = await runVoices(prg0, 500);
ck('stock determinism x2', JSON.stringify(s500.v) === JSON.stringify(s500b.v));
let mod = prg0.slice();
mod[5 * 16384 + JTSSONG_TABLE_OFF + 4] = 0x08;
mod[5 * 16384 + JTSSONG_TABLE_OFF + 5] = 0xAA;
const e500 = await runVoices(mod, 500), e500b = await runVoices(mod, 500);
ck('remap500 trap-free', e500.trap === 0);
ck('remap500 070A=34 0712=AA', e500.v[0x0A] === 0x34 && e500.v[0x12] === 0xAA);
ck('remap500 voices differ', JSON.stringify(s500.v) !== JSON.stringify(e500.v));
ck('remap determinism x2', JSON.stringify(e500.v) === JSON.stringify(e500b.v));
const { buildPack } = await import('../src/pack/builder.js');
const built = buildPack(rom, 'jts-rom.nes');
ck('buildPack ok', built.ok);
const doc = { customVersion: 1, id: 'c-jtssng-test', name: 'jtssng', baseCrc: built.pack.meta.crc32, patches: [makePatch('prg', 5, JTSSONG_TABLE_OFF + 4, new Uint8Array([0x08, 0xAA]))] };
ck('custom pack validates', validateCustomPack(doc).ok);
const applied = applyOverlay(built.pack, doc);
ck('overlay applies', applied.ok);
const flat = new Uint8Array(131072);
for (let i = 0; i < 8; i++) flat.set(applied.pack.prg[i], i * 16384);
const e2e = await runVoices(flat, 500);
ck('e2e 070A=34 trap-free', e2e.trap === 0 && e2e.v[0x0A] === 0x34 && e2e.v[0x12] === 0xAA);
console.log(fail ? 'RESULT FAIL' : 'RESULT ALL-GREEN');
if (fail) process.exitCode = 1;
