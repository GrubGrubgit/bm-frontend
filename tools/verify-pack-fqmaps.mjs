// FQ maps v1: encoded maze banks 0-2 census + safe-byte live suite.
// Lib: src/pack/fqmaps.js (pure). Dynamics: fq_start tape, 600f,
// presnap2 (first 2048B pre-NMI, same as native dump_snap).
// Node needs a big stack: node --stack-size=65536 tools/verify-pack-fqmaps.mjs
// Checks: (1) bank statics (16K x3, fills, distinct, ascii counts, top bytes)
// + parse + round-trip + validation; (2) live single-byte edits trap-free +
// determinism x2 (b0 0x2000 flip live diff 6; b2 fill edit inert);
// (3) custom-pack save path e2e (overlay apply carries map byte).
import { readFileSync } from 'fs';
import { parseMaps, setMapByte, isSafeMapByte, mapBankRegion, FQMAP_BANKS, FQMAP_BANK_LEN, FQMAP_FILL, FQMAP_TOP, FQMAP_DISTINCT } from '../src/pack/fqmaps.js';
import { validateCustomPack, applyOverlay, makePatch } from '../src/pack/overlay.js';
const FE = process.cwd();
const rom = new Uint8Array(readFileSync(FE + '/build/fq-rom.nes'));
const prg0 = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync(FE + '/build/fq.wasm');
const b0 = prg0.slice(0, 16384), b1 = prg0.slice(16384, 32768), b2 = prg0.slice(32768, 49152);
let fail = 0;
const ck = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ' ' + n); if (!fail && !ok) fail = 1; };
ck('bank len', FQMAP_BANK_LEN === 16384 && b0.length === 16384 && b1.length === 16384 && b2.length === 16384);
ck('fills', b0[0x100] !== undefined && FQMAP_FILL.join(',') === '2,37,38');
const pm = parseMaps(b0, b1, b2);
ck('parse ok', pm.ok && pm.stats.length === 3);
ck('fill pins', pm.stats[0].fill === 0x02 && pm.stats[1].fill === 0x25 && pm.stats[2].fill === 0x26);
ck('distinct pins', pm.stats[0].distinct === 256 && pm.stats[1].distinct === 195 && pm.stats[2].distinct === 252);
ck('ascii pins', (() => { let a0 = 0, a1 = 0, a2 = 0; for (let i = 0; i < 16384; i++) { if (b0[i] >= 32 && b0[i] <= 126) a0++; if (b1[i] >= 32 && b1[i] <= 126) a1++; if (b2[i] >= 32 && b2[i] <= 126) a2++; } return a0 === 7636 && a1 === 9601 && a2 === 11765; })());
ck('top pins', pm.stats[0].top.join(',') === '2,1,56,0,32' && pm.stats[1].top.join(',') === '37,2,0,29,34' && pm.stats[2].top.join(',') === '38,0,77,78,76');
ck('b0[2000] pin', b0[0x2000] === 0x39);
const r0 = mapBankRegion(b0);
ck('round-trip b0', r0.length === 16384 && r0.every((v, i) => v === b0[i]));
ck('reject bad bank', !parseMaps(b0.slice(0, 100), b1, b2).ok);
const wb = b0.slice();
ck('set ok', setMapByte(wb, 0x2000, 0xC6) && wb[0x2000] === 0xC6);
ck('set rejects', !setMapByte(wb, -1, 0) && !setMapByte(wb, 16384, 0) && !setMapByte(wb, 0, 256) && !isSafeMapByte(256) && isSafeMapByte(0));
function parseTape(path) {
  const buf = new Uint8Array(8192);
  let lastm = 0, lastf = 0;
  for (const ln of readFileSync(path, 'utf8').split('\n')) {
    const m = ln.trim().split(/\s+/);
    if (m.length < 2) continue;
    const fr = +m[0], mk = parseInt(m[1], 16);
    for (let i = lastf; i < fr && i < 8192; i++) buf[i] = lastm;
    lastm = mk; lastf = fr;
  }
  for (let i = lastf; i < 8192; i++) buf[i] = lastm;
  return buf;
}
const tape = parseTape(FE + '/../fq-recomp/tapes/fq_start.tape');
async function run(prgBuf, K) {
  K = K || 600;
  const inst = (await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => { if (f + 1 >= K) throw new Error('STOP'); } } })).instance;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(tape, ex.fq_tape_ptr());
  mem.set(prgBuf, ex.fq_stage_ptr()); ex.fq_load_prg();
  mem.set(chr, ex.fq_stage_ptr()); ex.fq_load_chr();
  try { ex.fq_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  ex.fq_snap();
  const sp = ex.fq_stage_ptr();
  const snap = Buffer.from(new Uint8Array(ex.memory.buffer).slice(sp, sp + 4160));
  return { snap, trap: ex.fq_trap_flag() };
}
const ndiff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++; return n; };
const stock = await run(prg0);
ck('stock trap-free', stock.trap === 0);
const stock2 = await run(prg0);
ck('stock determinism x2', ndiff(stock.snap, stock2.snap) === 0);
// live: b0 off 0x2000 0x39 -> 0xC6 (xor FF): maze byte reaches vram
let pA = prg0.slice();
pA[0x2000] = 0xC6;
const rA = await run(pA), rA2 = await run(pA);
ck('b0-2000 live diff 6 trap-free', rA.trap === 0 && ndiff(stock.snap, rA.snap) === 6);
ck('b0-2000 determinism', ndiff(rA.snap, rA2.snap) === 0);
// inert: b2 fill byte 0x26 -> 0x00 (later-area maze, isolated from boot path)
let pB = prg0.slice();
let off = -1;
for (let i = 0x100; i < 0x400; i++) if (pB[2 * 16384 + i] === 0x26) { off = i; break; }
pB[2 * 16384 + off] = 0x00;
const rB = await run(pB), rB2 = await run(pB);
ck('b2-fill inert trap-free', off > 0 && rB.trap === 0 && ndiff(stock.snap, rB.snap) === 0);
ck('b2-fill determinism', ndiff(rB.snap, rB2.snap) === 0);
// e2e: custom pack carrying the b0-2000 edit applies via overlay
const { buildPack } = await import('../src/pack/builder.js');
const romFile = new Uint8Array(readFileSync(FE + '/build/fq-rom.nes'));
const built = buildPack(romFile, 'fq-rom.nes');
ck('buildPack ok', built.ok);
const doc = { customVersion: 1, id: 'c-fqmaps-test', name: 'fqmaps', baseCrc: built.pack.meta.crc32, patches: [makePatch('prg', 0, 0x2000, new Uint8Array([0xC6]))] };
ck('doc validates', validateCustomPack(doc).ok);
const over = applyOverlay(built.pack, doc);
ck('overlay applies', over.ok && over.pack.prg[0][0x2000] === 0xC6);
console.log(fail ? 'RESULT FAIL' : 'RESULT ALL-GREEN');
process.exit(fail);
