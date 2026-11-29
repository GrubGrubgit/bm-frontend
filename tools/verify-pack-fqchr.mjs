// verify-pack-fqchr.mjs: FQ CHR/PRG bank tables (static RE model + boot dynamics).
// Run: node tools/verify-pack-fqchr.mjs (from frontend/)
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { FQ_CHR1, FQ_PRG, FQ_CHR0_SITES, FQ_D8_TABLES, fqBankFor, fqChr0For } from '../src/pack/fqchr.js';
const FE = process.cwd();
const FQ_REPO = process.env.FQ_REPO || resolve(FE, '../fq-recomp');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };
const rom = new Uint8Array(readFileSync(resolve(FE, 'build/fq-rom.nes')));
const b7 = 16 + 7 * 16384;
const at = (cpu) => rom[b7 + (cpu - 0xC000)];
const seqEq = (cpu, arr) => arr.every((v, i) => at(cpu + i) === v);
ok('rom chr1 table 18B at C99A', seqEq(0xC99A, FQ_CHR1));
ok('rom prg table 18B at C9AC', seqEq(0xC9AC, FQ_PRG));
ok('rom tables adjacent (C99A+18==C9AC)', 0xC99A + 18 === 0xC9AC);
ok('rom code resumes after prg table (STA 9FFF)', at(0xC9AC + 18) === 0x8D && at(0xC9AC + 19) === 0xFF);
ok('rom d8 table 6B at CF21', seqEq(0xCF21, FQ_D8_TABLES.CF21));
ok('rom d8 table 6B at D2D5', seqEq(0xD2D5, FQ_D8_TABLES.D2D5));
const tu = readFileSync(resolve(FQ_REPO, 'gen/bank7.c'), 'utf8');
const has5 = (addr) => (tu.match(new RegExp('WR\\(0x' + addr + ', A\\)', 'g')) || []).length >= 5;
ok('tu 5-write block BFFF (chr1)', has5('BFFF'));
ok('tu 5-write block DFFF (prg)', has5('DFFF'));
ok('tu 5-write block 9FFF (chr0)', has5('9FFF'));
ok('tu y-from-D8 load', tu.includes('Y = RD(0xD8)'));
ok('tu y-zero skip branch', tu.includes('b7_entry_C96D'));
ok('tu chr1 source C99A+Y', tu.includes('0xC99A + Y'));
ok('tu prg source C9AC+Y', tu.includes('0xC9AC + Y'));
for (const [site, v] of [['LC1AC', 0x1E], ['C26E', 0x1D], ['LCAB6', 0x1C], ['E17B', 0x1D]]) {
  ok('tu chr0 immediate ' + site + '=' + v.toString(16), tu.includes('A = 0x' + v.toString(16).toUpperCase().padStart(2, '0')) && fqChr0For(site) === v);
}
ok('lib boot y0 keeps banks', JSON.stringify(fqBankFor(0)) === JSON.stringify({ chr1: 0, prg: 0, boot: true }));
ok('lib y1 banks', JSON.stringify(fqBankFor(1)) === JSON.stringify({ chr1: 0, prg: 0, boot: false }));
ok('lib y3 banks', JSON.stringify(fqBankFor(3)) === JSON.stringify({ chr1: 16, prg: 1, boot: false }));
ok('lib y11 banks', JSON.stringify(fqBankFor(11)) === JSON.stringify({ chr1: 18, prg: 4, boot: false }));
ok('lib y19 out of range', fqBankFor(19) === null);
ok('lib unknown chr0 site null', fqChr0For('NOPE') === null);
ok('lib chr0 values carry wram-disable bit', Object.values(FQ_CHR0_SITES).every((v) => (v & 16) !== 0));
async function boot() {
  const bytes = readFileSync(resolve(FE, 'build/fq.wasm'));
  const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
  const run = async () => {
    const seen = [];
    const p = await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => {
      inst.exports.fq_snap();
      const sp = inst.exports.fq_stage_ptr();
      const mem = new Uint8Array(inst.exports.memory.buffer);
      seen.push([mem[sp + 35], mem[sp + 36], inst.exports.fq_ram_rd(0xD8)]);
      if (f + 1 >= 600) throw new Error('STOP');
    } } });
    const inst = p.instance, ex = inst.exports, mem = () => new Uint8Array(ex.memory.buffer);
    mem().set(prg, ex.fq_stage_ptr()); ex.fq_load_prg();
    mem().set(chr, ex.fq_stage_ptr()); ex.fq_load_chr();
    try { ex.fq_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
    return { seen, trap: ex.fq_trap_flag() };
  };
  const a = await run(), b = await run();
  ok('dyn boot trap-free', a.trap === 0);
  ok('dyn determinism x2', JSON.stringify(a.seen) === JSON.stringify(b.seen));
  ok('dyn boot banks are zero', a.seen[0][0] === 0 && a.seen[0][1] === 0);
  ok('dyn d8 starts at 5', a.seen[0][2] === 5);
  ok('dyn banks hold zero to 600f', a.seen.every((s) => s[0] === 0 && s[1] === 0));
}
await boot();
console.log(fail ? 'RESULT FAIL ' + pass + ' pass ' + fail + ' fail' : 'RESULT ALL-GREEN ' + pass + ' checks');
process.exit(fail ? 1 : 0);