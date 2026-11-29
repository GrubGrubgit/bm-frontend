// FQ C2: wave spawn bytecode editor model (bank6) + patch-proof suite.
// Lib: src/pack/fqwaves.js (pure). Dynamics: stock tape (title presses at
// 60/200/400, Right held from 420), gameplay entry ~f390-455, T1 claims from
// f527, read at f700 (even frames: b3 blink phase f4).
// Checks: (1) table statics + parse + round-trip + validation; (2) type/age
// patch-proof dynamics x2 + determinism + trap-free; (3) custom-pack save
// path (overlay bank6 patch -> boot -> T1 follows).
import { readFileSync } from 'fs';
import { parseWaves, serializeWaves, wavesRegionBytes, setGroupType, setGroupAge,
  FQW_BANK, FQW_TABLE_OFF, FQW_GROUP_BOUNDS } from '../src/pack/fqwaves.js';
import { validateCustomPack, applyOverlay, makePatch } from '../src/pack/overlay.js';
const FE = process.cwd();
const rom = new Uint8Array(readFileSync(FE + '/build/fq-rom.nes'));
const prg0 = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync(FE + '/build/fq.wasm');
const b6 = prg0.slice(6 * 16384, 7 * 16384);
let fail = 0;
const ck = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ' ' + n); if (!ok) fail = 1; };
// ---- statics ----
const tbl = [...b6.slice(FQW_TABLE_OFF, FQW_TABLE_OFF + 8)];
ck('ptr table bytes', tbl.map(x => x.toString(16)).join(',') === 'bb,9d,c4,9d,d5,9d,e6,9d');
const p = parseWaves(b6);
ck('parse ok', p.ok);
ck('4 groups', p.groups.length === 4);
ck('rec counts 2,4,4,4', p.groups.map(g => g.records.length).join(',') === '2,4,4,4');
ck('g0 types 79,89 ages ff,07', p.groups[0].records[0].type === 0x79 && p.groups[0].records[1].type === 0x89 && p.groups[0].records[0].age === 0xFF && p.groups[0].records[1].age === 0x07);
ck('g1 types 7a,7b,8a,8b', p.groups[1].records.map(r => r.type.toString(16)).join(',') === '7a,7b,8a,8b');
ck('g2/g3 types', p.groups[2].records.map(r => r.type.toString(16)).join(',') === '7c,7d,8c,8d' && p.groups[3].records.map(r => r.type.toString(16)).join(',') === '7e,7f,8e,8f');
ck('all c2==02 prefixes', p.groups.every(g => g.records.every(r => (r.prefix === 0 || r.prefix === 0xF8))));
const ser = serializeWaves(p);
const ref = b6.slice(0x1DBB, 0x1DF7);
ck('round-trip identical', ser.length === ref.length && ser.every((v, i) => v === ref[i]));
const bad = b6.slice(); bad[0x1DBC] = 0x79; bad[0x1DBD] = 0x03;
ck('validation rejects c2!=02', !parseWaves(bad).ok);
const bad2 = b6.slice(); bad2[0x1DC3] = 0x00;
ck('validation rejects missing end', !parseWaves(bad2).ok);
const solo = b6.slice();
ck('setType/setAge', setGroupType([{ records: [{ type: 1 }] }], 0, 0, 0x7D) && setGroupAge([{ records: [{ age: 1 }] }], 0, 0, 0x05));
ck('setType range', !setGroupType([{ records: [{ type: 1 }] }], 0, 0, 256) && !setGroupType([{ records: [{ type: 1 }] }], 0, 5, 1));
// ---- dynamics ----
function tape() {
  const t = new Uint8Array(8192);
  for (const [a, b] of [[60, 72], [200, 212], [400, 412]]) for (let f = a; f < b; f++) t[f] = 0x08;
  for (let f = 420; f < 8192; f++) t[f] = 0x80;
  return t;
}
async function run(prgBuf) {
  let t1 = null;
  const inst = (await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => {
    if (f === 700) { t1 = []; for (let a = 569; a < 569 + 44; a++) t1.push(inst.exports.fq_ram_rd(a)); }
    if (f + 1 >= 800) throw new Error('STOP');
  } } })).instance;
  const mem = () => new Uint8Array(inst.exports.memory.buffer);
  mem().set(tape(), inst.exports.fq_tape_ptr());
  mem().set(prgBuf, inst.exports.fq_stage_ptr()); inst.exports.fq_load_prg();
  mem().set(chr, inst.exports.fq_stage_ptr()); inst.exports.fq_load_chr();
  try { inst.exports.fq_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  return { t1, trap: inst.exports.fq_trap_flag() };
}
const lane = (t1, k) => [t1[k * 4], t1[k * 4 + 2]];
const stock = await run(prg0);
ck('stock odd=79 even=89', [1, 3, 5, 7].every(i => stock.t1[i * 4] === 0x79) && [0, 2, 4, 6, 8].every(i => stock.t1[i * 4] === 0x89));
ck('stock trap-free', stock.trap === 0);
const stock2 = await run(prg0);
ck('stock determinism x2', stock.t1.every((v, i) => v === stock2.t1[i]));
// odd type 79->7D @chunk6+0x1DBC
let pA = prg0.slice(); pA[6 * 16384 + 0x1DBC] = 0x7D;
const rA = await run(pA), rA2 = await run(pA);
ck('odd patch trap-free', rA.trap === 0);
ck('odd lanes 7D evens kept', [1, 3, 5, 7].every(i => rA.t1[i * 4] === 0x7D) && [0, 2, 4, 6, 8].every(i => rA.t1[i * 4] === 0x89));
ck('odd patch determinism', rA.t1.every((v, i) => v === rA2.t1[i]));
// even type 89->8D @chunk6+0x1DC0
let pB = prg0.slice(); pB[6 * 16384 + 0x1DC0] = 0x8D;
const rB = await run(pB);
ck('even lanes 8D odds kept', [0, 2, 4, 6, 8].every(i => rB.t1[i * 4] === 0x8D) && [1, 3, 5, 7].every(i => rB.t1[i * 4] === 0x79) && rB.trap === 0);
// even age 07->FF @chunk6+0x1DC2: b2 exact -8 delta at f700
let pC = prg0.slice(); pC[6 * 16384 + 0x1DC2] = 0xFF;
const rC = await run(pC);
const expB2 = { 0: 0x21, 2: 0x5B, 4: 0x9B, 6: 0xBD, 8: 0xEB };
ck('even age b2 -8 exact', [0, 2, 4, 6, 8].every(i => rC.t1[i * 4 + 2] === expB2[i]) && [1, 3, 5, 7].every(i => rC.t1[i * 4 + 2] === stock.t1[i * 4 + 2]));
// ---- pack save path (true spawn path: buildPack -> overlay -> stage) ----
const { buildPack } = await import('../src/pack/builder.js');
const romFile = new Uint8Array(readFileSync(FE + '/build/fq-rom.nes'));
const built = buildPack(romFile, 'fq-rom.nes');
ck('buildPack ok', built.ok);
const stockPack = built.pack;
const doc = { customVersion: 1, id: 'c-fqc2-test', name: 'fqc2', baseCrc: stockPack.meta.crc32, patches: [] };
const region = wavesRegionBytes(stockPack.prg[FQW_BANK]);
const edited = region.slice(); edited[0x1DBC - FQW_TABLE_OFF] = 0x7D;
doc.patches = [makePatch('prg', FQW_BANK, FQW_TABLE_OFF, edited)];
ck('custom pack validates', validateCustomPack(doc).ok);
const applied = applyOverlay(stockPack, doc);
ck('overlay applies', applied.ok);
const flat = new Uint8Array(131072);
for (let i = 0; i < 8; i++) flat.set(applied.pack.prg[i], i * 16384);
const rD = await run(flat);
ck('pack e2e odd 7D', [1, 3, 5, 7].every(i => rD.t1[i * 4] === 0x7D) && rD.trap === 0);
console.log(fail ? 'RESULT FAIL' : 'RESULT ALL-GREEN');
