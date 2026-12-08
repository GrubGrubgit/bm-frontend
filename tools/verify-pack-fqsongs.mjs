// FQ S6: bank-3 song structure + same-size editor model.
// Lib: src/pack/fqsongs.js (pure). Dynamics: stock title, inject $90=2+$91=id,
// prove ($81)==table[id] + 5 header bytes at $0700/$0709/$0712/$071B/$0724.
import { readFileSync } from 'fs';
import { parseSongs, songPtr, songWalk, songBytes, setSongByte, songsPatches, dmcPtr, dmcRecord, referencedSongIds, FQSONG_BANK, FQSONG_COUNT, FQDMC_COUNT, FQSONG_SITES } from '../src/pack/fqsongs.js';
const FE = process.cwd();
const rom = new Uint8Array(readFileSync(FE + '/build/fq-rom.nes'));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync(FE + '/build/fq.wasm');
const b3 = prg.slice(3 * 16384, 4 * 16384);
let fail = 0;
const ck = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ' ' + n); if (!ok) fail = 1; };
// ---- statics ----
ck('table song0 ptr 8998', songPtr(b3, 0) === 0x8998);
ck('table song1 ptr 9452', songPtr(b3, 1) === 0x9452);
ck('count 73', FQSONG_COUNT === 73);
const P = parseSongs(b3);
ck('parse ok 73', P.ok && P.songs.length === 73);
ck('all walk to FF', P.ok && P.songs.every(s => { const w = songWalk(b3, s.id); return w.ok && w.end; }));
const h0 = [...b3.slice(0x8998 - 0x8000, 0x8998 - 0x8000 + 6)].map(x => x.toString(16)).join(',');
ck('song0 header bytes', h0 === '0,0,ff,88,13,8a');
const s1off = songPtr(b3, 1) - 0x8000;
const h1 = [...b3.slice(s1off, s1off + 6)].map(x => x.toString(16)).join(',');
ck('song1 header bytes', h1 === '0,0,ff,88,6f,94');
ck('entry4/entry7 share 9b57', songPtr(b3, 4) === 0x9B57 && songPtr(b3, 7) === 0x9B57);
ck('dmc count 53', FQDMC_COUNT === 53);
ck('dmc all in window', (() => { for (let i = 0; i < FQDMC_COUNT; i++) if (dmcPtr(b3, i) < 0) return false; return true; })());
ck('dmc0 record 4B', (() => { const r = dmcRecord(b3, 0); return r && r.length === 4; })());
ck('sites 60', FQSONG_SITES.length === 60);
ck('sites bank7 21 bank6 39', FQSONG_SITES.filter(s => s.bank === 7).length === 21 && FQSONG_SITES.filter(s => s.bank === 6).length === 39);
const ref = referencedSongIds();
ck('ref includes 1,21,33,38', ref[1] && ref[33] && ref[56] && ref[0x21]);
ck('bad-bank', parseSongs(b3.slice(0, 100)).ok === false);
ck('bad-id', songPtr(b3, 73) === -1 && songPtr(b3, -1) === -1);
ck('noop patches empty', songsPatches(b3, P).length === 0);
const P2 = parseSongs(b3);
ck('setByte same-value ok', setSongByte(P2, 1, 10, songBytes(P2, 1)[10]) === true);
ck('setByte noop still empty', songsPatches(b3, P2).length === 0);
const off1 = P2.songs[1].ptr - 0x8000 + 10;
const was10 = b3[off1];
ck('setByte change ok', setSongByte(P2, 1, 10, was10 ^ 0xFF) === true);
const pp = songsPatches(b3, P2);
ck('one edit one run bank3', pp.length === 1 && pp[0].bank === 3 && pp[0].off === off1);
ck('setByte range refused', setSongByte(P2, 1, 99999, 0) === false && setSongByte(P2, 73, 0, 0) === false && setSongByte(P2, 1, 0, 256) === false);
const P3 = parseSongs(b3);
ck('song0 byte6 is 01', songBytes(P3, 0)[6] === 0x01);
const r3 = setSongByte(P3, 0, 6, 0xFF);
ck('struct-break refused+restored', r3 === 'struct' && songsPatches(b3, P3).length === 0);
// ---- dynamics ----
function boot(prgBuf) {
  return WebAssembly.instantiate(bytes, { env: { host_frame: () => {} } }).then(m => {
    const inst = m.instance;
    const mem = () => new Uint8Array(inst.exports.memory.buffer);
    mem().set(new Uint8Array(8192), inst.exports.fq_tape_ptr());
    mem().set(prgBuf, inst.exports.fq_stage_ptr()); inst.exports.fq_load_prg();
    mem().set(chr, inst.exports.fq_stage_ptr()); inst.exports.fq_load_chr();
    return inst;
  });
}
async function injectTrace(prgBuf, id, frames) {
  const out = [];
  const instw = await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => {
    const R = (a) => instw.instance.exports.fq_ram_rd(a);
    if (f === 100) { instw.instance.exports.fq_ram_wr(0x90, 0x02); instw.instance.exports.fq_ram_wr(0x91, id); }
    if (f >= 100 && f < 100 + frames) {
      let h = 0; for (let a = 0x700; a < 0x790; a++) h = ((h * 33 + R(a)) & 0xFFFFFFFF) >>> 0;
      out.push([R(0x81), R(0x82), R(0x700), R(0x709), R(0x712), R(0x71B), R(0x724), h]);
    }
    if (f + 1 >= 100 + frames) throw new Error('STOP');
  } } });
  const inst2 = instw.instance;
  const mem = () => new Uint8Array(inst2.exports.memory.buffer);
  mem().set(new Uint8Array(8192), inst2.exports.fq_tape_ptr());
  mem().set(prgBuf, inst2.exports.fq_stage_ptr()); inst2.exports.fq_load_prg();
  mem().set(chr, inst2.exports.fq_stage_ptr()); inst2.exports.fq_load_chr();
  try { inst2.exports.fq_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  return { out, trap: inst2.exports.fq_trap_flag() };
}
const t1 = await injectTrace(prg, 1, 60);
ck('dyn trap-free', t1.trap === 0);
ck('dyn ptr==9452', t1.out[1][0] === 0x52 && t1.out[1][1] === 0x94);
ck('dyn header exact', t1.out[1][2] === 0x00 && t1.out[1][3] === 0xFF && t1.out[1][4] === 0x88 && t1.out[1][5] === 0x6F && t1.out[1][6] === 0x94);
const t1b = await injectTrace(prg, 1, 60);
ck('dyn determinism x2', JSON.stringify(t1.out) === JSON.stringify(t1b.out));
const t2 = await injectTrace(prg, 2, 60);
ck('dyn song2 trap-free', t2.trap === 0);
ck('dyn song2 region+header', t2.out[2][1] === 0xA1 && t2.out[2][4] === 0x88 && t2.out[2][6] === 0xA1);
ck('dyn song2 differs song1', JSON.stringify(t1.out) !== JSON.stringify(t2.out));
// patch proof: flip song1 byte 10 in a bank3 copy, boot it, header-adjacent voice differs + trap-free
const mod = prg.slice();
mod[3 * 16384 + (0x9452 - 0x8000) + 10] ^= 0xFF;
const t3 = await injectTrace(mod, 1, 60);
ck('dyn patched boots trap-free', t3.trap === 0);
ck('dyn patched voice differs', JSON.stringify(t3.out) !== JSON.stringify(t1.out));
ck('dyn patched ptr same', t3.out[1][0] === 0x52 && t3.out[1][1] === 0x94);
console.log(fail ? 'RESULT FAIL' : 'RESULT ALL-GREEN');
process.exit(fail ? 1 : 0);
