// verify-pack-jtschr.mjs: JTS CHR/PRG bank tables (static RE model + entry-0 dynamics).
// Run: node --stack-size=65536 tools/verify-pack-jtschr.mjs (from frontend/, device-only)
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { JTS_CHR1, JTS_PRG, JTS_CHR0_SITES, jtsChr1For, jtsPrgFor, jtsChr0For } from '../src/pack/jtschr.js';
const FE = process.cwd();
const JTS_REPO = process.env.JTS_REPO || resolve(FE, '../jts-recomp');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };
const rom = new Uint8Array(readFileSync(resolve(FE, 'build/jts-rom.nes')));
const b7 = 16 + 7 * 16384;
const at = (cpu) => rom[b7 + (cpu - 0xC000)];
const seqEq = (cpu, arr) => arr.every((v, i) => at(cpu + i) === v);
ok('rom chr1 table 6B at DCD0', seqEq(0xDCD0, JTS_CHR1));
ok('rom prg table 10B at DA2A', seqEq(0xDA2A, JTS_PRG));
const tu = readFileSync(resolve(FE, '../jts-recomp/build/engine/combined.c'), 'utf8');
ok('tu chr1 source DCD0+Y', tu.includes('0xDCD0 + Y'));
ok('tu prg source DA2A+Y', tu.includes('0xDA2A + Y'));
ok('tu y-from-170 load', tu.includes('RD(0x0170)'));
ok('tu LDCAC stages D3', tu.includes('WR(0xD3, A)'));
ok('tu B1A7 170==4 gate', tu.includes('b6_LB1C1(); return;') && tu.includes('WR(0xDB, A)'));
ok('tu C21F inc-170', tu.includes('(RD(0x0170) + 1)'));
ok('tu chr0 B6D1=1E on 9FFF block', tu.includes('b1_entry_B6D1(void)') && tu.includes('A = 0x1E; setZN(A);'));
ok('tu chr0 B6E7=1F', tu.includes('b1_entry_B6E7(void)') && tu.includes('A = 0x1F; setZN(A);'));
ok('tu chr0 C6D7=1E', tu.includes('b7_entry_C6D7(void)') && tu.includes('A = 0x1E; setZN(A);'));
ok('lib chr1 entry0', jtsChr1For(0) === 8);
ok('lib chr1 entry5', jtsChr1For(5) === 8);
ok('lib chr1 wrap entry', jtsChr1For(1) === 9 && jtsChr1For(3) === 11);
ok('lib chr1 oob null', jtsChr1For(6) === null && jtsChr1For(-1) === null);
ok('lib prg entry0', jtsPrgFor(0) === 16);
ok('lib prg entry9', jtsPrgFor(9) === 25);
ok('lib prg oob null', jtsPrgFor(10) === null);
ok('lib chr0 sites', jtsChr0For('B6D1') === 30 && jtsChr0For('B6E7') === 31 && jtsChr0For('C6D7') === 30);
ok('lib unknown chr0 site null', jtsChr0For('NOPE') === null);
ok('lib chr0 values carry wram-disable bit', Object.values(JTS_CHR0_SITES).every((v) => (v & 16) !== 0));
const bytes = readFileSync(resolve(FE, 'build/jts.wasm'));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
function stockTape() {
  const t = new Uint8Array(8192);
  for (let f = 240; f < 252; f++) t[f] = 0x08;
  for (let f = 300; f < 1500; f++) t[f] = 0x82;
  return t;
}
async function boot() {
  const seen = [];
  const p = await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => {
    inst.exports.jts_snap();
    const sp = inst.exports.jts_stage_ptr();
    const mem = new Uint8Array(inst.exports.memory.buffer);
    if (f === 0 || f === 599) seen.push([mem[sp + 35], mem[sp + 36], inst.exports.jts_ram_rd(0x170)]);
    if (f + 1 >= 600) throw new Error('STOP');
  } } });
  const inst = p.instance, ex = inst.exports, mem = () => new Uint8Array(ex.memory.buffer);
  mem().set(stockTape(), ex.jts_tape_ptr()); ex.jts_load_prg();
  mem().set(prg, ex.jts_stage_ptr()); ex.jts_load_prg();
  mem().set(chr, ex.jts_stage_ptr()); ex.jts_load_chr();
  try { ex.jts_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  return { seen, trap: ex.jts_trap_flag() };
}
const b1 = await boot(), b2 = await boot();
ok('dyn boot trap-free', b1.trap === 0);
ok('dyn determinism x2', JSON.stringify(b1.seen) === JSON.stringify(b2.seen));
ok('dyn boot banks are zero', b1.seen[0][0] === 0 && b1.seen[0][1] === 0);
ok('dyn 170 zero at boot+600f', b1.seen[0][2] === 0 && b1.seen[1][2] === 0);
async function entry0() {
  let d2 = -1, d3 = -1;
  const p = await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => {
    if (f + 1 >= 5000) {
      d2 = inst.exports.jts_ram_rd(0xD2); d3 = inst.exports.jts_ram_rd(0xD3);
      throw new Error('STOP');
    }
  } } });
  const inst = p.instance, ex = inst.exports, mem = () => new Uint8Array(ex.memory.buffer);
  mem().set(stockTape(), ex.jts_tape_ptr());
  mem().set(prg, ex.jts_stage_ptr()); ex.jts_load_prg();
  mem().set(chr, ex.jts_stage_ptr()); ex.jts_load_chr();
  try { ex.jts_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  return { d2, d3, trap: ex.jts_trap_flag(), h: ex.jts_hash() >>> 0 };
}
const e1 = await entry0(), e2 = await entry0();
ok('dyn entry-0 D3=8 staged', e1.d3 === 8 && e2.d3 === 8, 'd3=' + e1.d3 + '/' + e2.d3);
ok('dyn entry-0 D2=16 staged', e1.d2 === 16 && e2.d2 === 16, 'd2=' + e1.d2 + '/' + e2.d2);
ok('dyn entry-0 trap-free x2', e1.trap === 0 && e2.trap === 0);
ok('dyn entry-0 determinism x2', e1.h === e2.h);
async function rightDrive() {
  const t = stockTape();
  for (let f = 1500; f < 8192; f++) t[f] = 0x80;
  let flips = 0, last = -1, d3bad = 0, m170bad = 0;
  const p = await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => {
    const d2 = inst.exports.jts_ram_rd(0xD2);
    if (last >= 0 && d2 !== last) flips++;
    last = d2;
    if (f > 4600 && inst.exports.jts_ram_rd(0xD3) !== 8) d3bad++;
    if (inst.exports.jts_ram_rd(0x170) !== 0) m170bad++;
    if (f + 1 >= 7000) throw new Error('STOP');
  } } });
  const inst = p.instance, ex = inst.exports, mem = () => new Uint8Array(ex.memory.buffer);
  mem().set(t, ex.jts_tape_ptr());
  mem().set(prg, ex.jts_stage_ptr()); ex.jts_load_prg();
  mem().set(chr, ex.jts_stage_ptr()); ex.jts_load_chr();
  try { ex.jts_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  return { flips, d3bad, m170bad, trap: ex.jts_trap_flag(), h: ex.jts_hash() >>> 0 };
}
const r1 = await rightDrive(), r2 = await rightDrive();
ok('dyn right-drive D2 oscillates', r1.flips >= 10 && r2.flips >= 10, 'flips=' + r1.flips + '/' + r2.flips);
ok('dyn right-drive D3 holds 8', r1.d3bad === 0 && r2.d3bad === 0);
ok('dyn right-drive 170 holds 0', r1.m170bad === 0 && r2.m170bad === 0);
ok('dyn right-drive trap-free x2', r1.trap === 0 && r2.trap === 0);
ok('dyn right-drive determinism x2', r1.h === r2.h);
console.log(fail ? 'RESULT FAIL ' + pass + ' pass ' + fail + ' fail' : 'RESULT ALL-GREEN ' + pass + ' checks');
process.exit(fail ? 1 : 0);
