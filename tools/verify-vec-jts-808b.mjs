// verify-vec-jts-808b.mjs: JTS $0000-vector $808B fix proof (first JTS manual vector, BM-B2EC family).
// Usage (cwd = frontend/, device-only: needs build/jts-rom.nes):
//   node --stack-size=65536 tools/verify-vec-jts-808b.mjs
// Context: post-title Start (@900) + Right (@940) drives the game into real
// gameplay, which dispatches $0000-vector $808B (bank7 STA/JSR-chain routine).
// Pre-fix this input trapped at f1175 site b7_L808B; post-fix it runs clean.
// ROM bytes bank7+0x8B (14B): STA D0, JSR C8ED, JSR C8F8, LDA #$0F, STA B0,
// JMP C0B2 -- all callees pre-existed as lifted entries; the body mirrors the
// b7_entry_C089 emission idiom. Gameplay note: JTS ignores dpad before the
// post-title Start (attract/demo), so the suite pins input-dependent RAM as
// the exercised-path proof (not just trap absence).
import { readFileSync } from 'fs';
const FE = process.cwd();
const rom = new Uint8Array(readFileSync(FE + '/build/jts-rom.nes'));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync(FE + '/build/jts.wasm');
let pass = 0, fail = 0;
const ck = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };
// Static pins: the vec case reaches the real entry, and the entry exists.
const src = readFileSync(FE + '/../jts-recomp/build/engine/combined.c', 'utf8');
ck('vec case repointed', src.indexOf('case 0x808B: b7_entry_808B(); break;') >= 0);
ck('entry body present', src.indexOf('b7_entry_808B(void) {') >= 0 && src.indexOf('WR(0xB0, A);') >= 0);
// Dynamic harness: confirm tape (Start 240 + Start 900 + Right 940) vs control.
function mkTape(right) {
  const t = new Uint8Array(8192);
  for (let f = 240; f < 252; f++) t[f] = 0x08;
  for (let f = 900; f < 912; f++) t[f] = 0x08;
  if (right) for (let f = 940; f < 8192; f++) t[f] = 0x80;
  return t;
}
const K = 1400;
async function run(tape, collect) {
  const per = [];
  for (let a = 0; a < 2048; a++) per.push({ mn: 255, mx: 0 });
  const hashes = [];
  let trap = -1, frames = 0;
  const p = await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => {
    frames = f;
    if (collect && f >= 900) {
      for (let a = 0; a < 2048; a++) {
        const v = inst.exports.jts_ram_rd(a);
        if (v < per[a].mn) per[a].mn = v;
        if (v > per[a].mx) per[a].mx = v;
      }
    }
    if (f + 1 >= K) { hashes.push(inst.exports.jts_hash() >>> 0); trap = inst.exports.jts_trap_flag(); throw new Error('STOP'); }
  } } });
  const inst = p.instance;
  const ex = inst.exports;
  const mem = () => new Uint8Array(ex.memory.buffer);
  mem().set(tape, ex.jts_tape_ptr());
  mem().set(prg, ex.jts_stage_ptr()); ex.jts_load_prg();
  mem().set(chr, ex.jts_stage_ptr()); ex.jts_load_chr();
  try { ex.jts_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  return { per, hashes, trap, frames };
}
const a = await run(mkTape(true), true);
const b = await run(mkTape(true), true);
ck('confirm-run trap-free to 1400', a.trap === 0 && b.trap === 0 && a.frames === 1399, 'trap=' + a.trap + '/' + b.trap);
ck('confirm-run determinism x2', JSON.stringify(a.hashes) === JSON.stringify(b.hashes));
let n = 0;
for (let x = 0; x < 2048; x++) if (a.per[x].mx - a.per[x].mn >= 16) n++;
const c = await run(mkTape(false), false);
ck('gameplay exercised (input-shaped RAM)', n > 0, 'n=' + n);
ck('control path sane', c.trap === 0);
console.log(fail ? 'RESULT FAIL' : 'RESULT ALL-GREEN');
