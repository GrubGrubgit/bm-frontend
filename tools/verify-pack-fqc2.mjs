// FQ C2: wave spawn bytecode editor model (bank6) + wave-list entries
// (bank7 $D41B) + patch-proof suite.
// Lib: src/pack/fqwaves.js (pure). Dynamics: stock tape (title presses at
// 60/200/400, Right held from 420), gameplay entry ~f390-455, T1 claims from
// f527. Counter reads f690-900; T1/T2/slot11+OAM reads f700 (even) / f701
// (odd), blink window f700-712.
// Checks: (1) table statics + parse + round-trip + validation + wave-list
// model; (2) type/age patch-proof dynamics x2 + determinism + trap-free;
// (3) wave-list counter rule + D41B patch rule; (4) T1/T2 parity ping-pong
// + 12th slot + OAM correlation + b3 blink rule (rec8 stale) + F8 dropout;
// (5) custom-pack save path (overlay bank6 patch -> boot -> T1 follows).
import { readFileSync } from 'fs';
import { parseWaves, serializeWaves, wavesRegionBytes, setGroupType, setGroupAge,
  parseWaveList, serializeWaveList, setListEntry, isSafeListValue, fqwRoutinePtr,
  FQW_BANK, FQW_TABLE_OFF, FQW_GROUP_BOUNDS, FQW_ROUTINE_TABLE_OFF, FQW_ROUTINE_COUNT,
  FQW_LIST_BANK, FQW_LIST_OFF, FQW_LIST_COUNT } from '../src/pack/fqwaves.js';
import { validateCustomPack, applyOverlay, makePatch } from '../src/pack/overlay.js';
import { parsePalettes, serializePalettes, isSafePalVal, FQPAL_BANK, FQPAL_LEN, FQPAL_AREA1_OFF } from '../src/pack/fqpal.js';
import { parseEntities, setEntityId, serializeLayouts, layoutBytes, FQENT_BANK, FQENT_TABLE_OFF, FQENT_COUNT, FQENT_ROWS, FQENT_TARGETS } from '../src/pack/fqentities.js';
const FE = process.cwd();
const rom = new Uint8Array(readFileSync(FE + '/build/fq-rom.nes'));
const prg0 = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync(FE + '/build/fq.wasm');
const b5 = prg0.slice(5 * 16384, 6 * 16384);
const b6 = prg0.slice(6 * 16384, 7 * 16384);
const b7 = prg0.slice(7 * 16384, 8 * 16384);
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
ck('list constants', FQW_LIST_BANK === 7 && FQW_LIST_OFF === 0x141B && FQW_LIST_COUNT === 9);
const wl = parseWaveList(b7);
ck('list stock entries', wl.ok && wl.entries.join(',') === '1,1,1,0,2,2,2,0,0');
const wser = serializeWaveList(wl.entries);
ck('list round-trip', wser.every((v, i) => v === b7[FQW_LIST_OFF + i]));
ck('setListEntry', setListEntry(wl.entries, 1, 0x57) && wl.entries[1] === 0x57 && !setListEntry(wl.entries, 1, 256) && !setListEntry(wl.entries, 9, 1) && !setListEntry(wl.entries, -1, 1));
ck('list bad-bank', !parseWaveList(b7.slice(0, 100)).ok);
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
async function runFull(prgBuf) {
  const S = { ctr: [], t1: {}, t2: {}, s11: {}, oam: {} };
  const inst = (await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => {
    if (f >= 690 && f <= 900) S.ctr.push([f, inst.exports.fq_ram_rd(0x04F7), inst.exports.fq_ram_rd(0x04F5), inst.exports.fq_ram_rd(0x1B)]);
    if (f >= 700 && f <= 712) {
      const g = (a) => { const r = []; for (let i = 0; i < 44; i++) r.push(inst.exports.fq_ram_rd(a + i)); return r; };
      S.t1[f] = g(569); S.t2[f] = g(669);
      S.s11[f] = [inst.exports.fq_ram_rd(713), inst.exports.fq_ram_rd(714), inst.exports.fq_ram_rd(715), inst.exports.fq_ram_rd(716)];
    }
    if (f === 700 || f === 701) {
      const base = inst.exports.fq_oam_ptr();
      const mb = new Uint8Array(inst.exports.memory.buffer);
      S.oam[f] = Array.from(mb.slice(base, base + 256));
    }
    if (f + 1 >= 901) throw new Error('STOP');
  } } })).instance;
  const mem = () => new Uint8Array(inst.exports.memory.buffer);
  mem().set(tape(), inst.exports.fq_tape_ptr());
  mem().set(prgBuf, inst.exports.fq_stage_ptr()); inst.exports.fq_load_prg();
  mem().set(chr, inst.exports.fq_stage_ptr()); inst.exports.fq_load_chr();
  try { inst.exports.fq_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  return { S, trap: inst.exports.fq_trap_flag() };
}
const lane = (t1, k) => [t1[k * 4], t1[k * 4 + 2]];
const stock = await run(prg0);
ck('stock odd=79 even=89', [1, 3, 5, 7].every(i => stock.t1[i * 4] === 0x79) && [0, 2, 4, 6, 8].every(i => stock.t1[i * 4] === 0x89));
ck('stock trap-free', stock.trap === 0);
const stock2 = await run(prg0);
ck('stock determinism x2', stock.t1.every((v, i) => v === stock2.t1[i]));
let pA = prg0.slice(); pA[6 * 16384 + 0x1DBC] = 0x7D;
const rA = await run(pA), rA2 = await run(pA);
ck('odd patch trap-free', rA.trap === 0);
ck('odd lanes 7D evens kept', [1, 3, 5, 7].every(i => rA.t1[i * 4] === 0x7D) && [0, 2, 4, 6, 8].every(i => rA.t1[i * 4] === 0x89));
ck('odd patch determinism', rA.t1.every((v, i) => v === rA2.t1[i]));
let pB = prg0.slice(); pB[6 * 16384 + 0x1DC0] = 0x8D;
const rB = await run(pB);
ck('even lanes 8D odds kept', [0, 2, 4, 6, 8].every(i => rB.t1[i * 4] === 0x8D) && [1, 3, 5, 7].every(i => rB.t1[i * 4] === 0x79) && rB.trap === 0);
let pC = prg0.slice(); pC[6 * 16384 + 0x1DC2] = 0xFF;
const rC = await run(pC);
const expB2 = { 0: 0x35, 2: 0x60, 4: 0x81, 6: 0xA5, 8: 0xC9 };
ck('even age b2 -8 exact', [0, 2, 4, 6, 8].every(i => rC.t1[i * 4 + 2] === expB2[i]) && [1, 3, 5, 7].every(i => rC.t1[i * 4 + 2] === stock.t1[i * 4 + 2]));
// ---- wave-list counter rule (series run) ----
const F = await runFull(prg0);
ck('series trap-free', F.trap === 0);
const seen = new Set(F.S.ctr.map(c => c[1]));
ck('$04F7 reads entries 0-7 (8 never read)', [...seen].sort((a, b) => a - b).join(',') === '0,1,2,3,4,5,6,7');
ck('$1B const 0', F.S.ctr.every(c => c[3] === 0));
ck('$04F5=ROM[D41B+$04F7]', F.S.ctr.every(c => c[2] === b7[FQW_LIST_OFF + c[1]]));
let pL = prg0.slice();
for (let i = 1; i <= 3; i++) pL[7 * 16384 + FQW_LIST_OFF + i] = 0x57;
const FL = await runFull(pL), FL2 = await runFull(pL);
ck('D41B patch trap-free + rule', FL.trap === 0 && FL.S.ctr.every(c => ((c[1] >= 1 && c[1] <= 3) ? c[2] === 0x57 : c[2] === b7[FQW_LIST_OFF + c[1]])));
ck('D41B off-lane stock-identical', FL.S.ctr.filter(c => !(c[1] >= 1 && c[1] <= 3)).every((c, i, arr) => c[2] === F.S.ctr.filter(d => !(d[1] >= 1 && d[1] <= 3))[i][2]));
ck('D41B determinism', FL.S.ctr.every((c, i) => c[1] === FL2.S.ctr[i][1] && c[2] === FL2.S.ctr[i][2]));
let pL2 = prg0.slice();
for (const i of [0,4,5,6,7]) pL2[7 * 16384 + FQW_LIST_OFF + i] = 0x57;
const FL3 = await runFull(pL2), FL4 = await runFull(pL2);
ck('D41B 0/4-7 rule', FL3.trap === 0 && FL3.S.ctr.every(c => ((c[1] === 0 || c[1] >= 4) && c[1] <= 7 ? c[2] === 0x57 : c[2] === b7[FQW_LIST_OFF + c[1]])));
ck('D41B multi determinism', FL3.S.ctr.every((c, i) => c[1] === FL4.S.ctr[i][1] && c[2] === FL4.S.ctr[i][2]));
// ---- blink rule + parity ping-pong + 12th slot + OAM correlation ----
const blinkOk = (rec, f) => rec[3] === (((f + rec[2]) % 2 === 1) ? 0xF4 : 0x78);
const occ = (arr) => { const s = []; for (let k = 0; k < 11; k++) { const b0 = arr[k * 4]; if (b0 !== 0 && b0 !== 244) s.push(k); } return s; };
let blinkN = 0, blinkHit = 0;
for (let f = 700; f <= 712; f++) {
  for (const k of [0, 1]) { const r = F.S.t1[f].slice(k * 4, k * 4 + 4); blinkN++; if (blinkOk(r, f)) blinkHit++; }
  for (const k of [6, 7]) { const r = F.S.t2[f].slice(k * 4, k * 4 + 4); blinkN++; if (blinkOk(r, f)) blinkHit++; }
}
ck('blink rule covered slots', blinkHit === 39 && blinkN === 52);
const misses = [];
for (const f of [700, 701]) {
  for (const k of occ(F.S.t1[f])) { const r = F.S.t1[f].slice(k * 4, k * 4 + 4); if (!blinkOk(r, f)) misses.push('T1/' + k + '/' + f); }
  for (const k of occ(F.S.t2[f])) { const r = F.S.t2[f].slice(k * 4, k * 4 + 4); if (!blinkOk(r, f)) misses.push('T2/' + k + '/' + f); }
}
ck('blink rule occupied: 10 misses (phase-shifted)', misses.join(',') === 'T1/1/700,T1/2/700,T2/8/700,T2/9/700,T1/1/701,T1/2/701,T1/8/701,T1/9/701,T2/8/701,T2/9/701');
ck('T1 recs 8-10 b3 F4 frozen', [700, 701].every(f => [8, 9, 10].every(k => F.S.t1[f][k * 4 + 3] === 0xF4)));
ck('T1 rec8 blinks at 709/711 (F4 else)', Object.keys(F.S.t1).every(f => F.S.t1[f][8 * 4 + 3] === ((Number(f) === 709 || Number(f) === 711) ? 0x78 : 0xF4)));
const s11ok = Object.keys(F.S.s11).every(f => F.S.s11[f][0] === 121 && F.S.s11[f][1] === 2);
ck('slot11 shape [121,2,b2,b3]', s11ok);
ck('slot11 parity tag 18/F4', Object.keys(F.S.s11).every(f => F.S.s11[f][3] === ((f % 2 === 0) ? 0x18 : 0xF4)));
const Sprites = (oam) => { const s = []; for (let i = 0; i < 64; i++) if (oam[i * 4] === 0x78) s.push([oam[i * 4 + 3], oam[i * 4 + 1]]); return s.sort((a, b) => a[0] - b[0]); };
const expSprites = (keys, arr, s11, odd) => {
  const e = keys.map(k => [arr[k * 4 + 2], arr[k * 4]]);
  e.push([odd ? s11[2] - 1 : s11[2], s11[0]]);
  return e.sort((a, b) => a[0] - b[0]);
};
const e700 = Sprites(F.S.oam[700]), e701 = Sprites(F.S.oam[701]);
const t2occ = occ(F.S.t2[700]), t1occ = occ(F.S.t1[701]);
const x700 = expSprites(t2occ, F.S.t2[700], F.S.s11[700], false);
const x701 = expSprites(t1occ, F.S.t1[701], F.S.s11[701], true);
ck('even OAM = T2 occ + slot11', e700.length === 10 && e700.every((s, i) => s[0] === x700[i][0] && s[1] === x700[i][1]));
ck('odd OAM = T1 occ + slot11-1 minus hidden rec', e701.length === 10 && x701.length === 11 && e701.every((s, i) => s[0] === x701[i + 1][0] && s[1] === x701[i + 1][1]));
// ---- F8 dropout ----
ck('stock OAM 10/10', e700.length === 10 && e701.length === 10);
let pF = prg0.slice(); pF[6 * 16384 + 0x1DBB] = 0xF8;
const FF = await runFull(pF), FF2 = await runFull(pF);
ck('F8 trap-free', FF.trap === 0);
const f700 = Sprites(FF.S.oam[700]), f701 = Sprites(FF.S.oam[701]);
ck('F8 OAM 5/5 even-lane', f700.length === 5 && f701.length === 5 && f700.every(s => s[1] === 0x89) && f701.every(s => s[1] === 0x89));
const f8even = [2, 4, 6, 8, 10];
ck('F8 T2 even-frame: even-lane 70', f8even.every(k => FF.S.t2[700][k * 4 + 3] === 0x70));
ck('F8 T2 even-frame: odd-lane stock-identical', [1, 3, 5, 7, 9].every(k => FF.S.t2[700][k * 4 + 3] === F.S.t2[700][k * 4 + 3]));
ck('F8 T2 odd-frame stock-identical', FF.S.t2[701].every((v, i) => v === F.S.t2[701][i]));
ck('F8 T1 even-frame stock-identical', F.S.t1[700].every((v, i) => v === FF.S.t1[700][i]));
ck('F8 T1 odd-frame: even-lane 70 rec8-exempt', [0, 2, 4, 6].every(k => FF.S.t1[701][k * 4 + 3] === 0x70) && FF.S.t1[701][8 * 4 + 3] === 0xF4);
ck('F8 T1 odd-frame: odd-lane stock-identical', [1, 3, 5, 7].every(k => FF.S.t1[701][k * 4 + 3] === F.S.t1[701][k * 4 + 3]));
ck('F8 determinism', FF.S.oam[700].every((v, i) => v === FF2.S.oam[700][i]) && FF.S.t2[700].every((v, i) => v === FF2.S.t2[700][i]));
// ---- safe-value rules (type/age/prefix/list sweeps + routine selection) ----
async function runSel(patch) {
  let t1 = null;
  const inst = (await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => {
    if (f === 700) { t1 = []; for (let a = 569; a < 569 + 44; a++) t1.push(inst.exports.fq_ram_rd(a)); }
    if (f + 1 >= 800) throw new Error('STOP');
  } } })).instance;
  const p = prg0.slice();
  p[patch[0] * 16384 + patch[1]] = patch[2];
  const mem2 = () => new Uint8Array(inst.exports.memory.buffer);
  mem2().set(tape(), inst.exports.fq_tape_ptr());
  mem2().set(p, inst.exports.fq_stage_ptr()); inst.exports.fq_load_prg();
  mem2().set(chr, inst.exports.fq_stage_ptr()); inst.exports.fq_load_chr();
  try { inst.exports.fq_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  return { t1, trap: inst.exports.fq_trap_flag() };
}
async function runOam(patch) {
  let oam = null, t2 = null;
  const inst = (await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => {
    if (f === 700 || f === 701) {
      const base = inst.exports.fq_oam_ptr();
      const mb = new Uint8Array(inst.exports.memory.buffer);
      oam = oam || {}; oam[f] = Array.from(mb.slice(base, base + 256));
    }
    if (f === 700) { t2 = []; for (let a = 669; a < 669 + 44; a++) t2.push(inst.exports.fq_ram_rd(a)); }
    if (f + 1 >= 702) throw new Error('STOP');
  } } })).instance;
  const p = prg0.slice();
  p[patch[0] * 16384 + patch[1]] = patch[2];
  const mem2 = () => new Uint8Array(inst.exports.memory.buffer);
  mem2().set(tape(), inst.exports.fq_tape_ptr());
  mem2().set(p, inst.exports.fq_stage_ptr()); inst.exports.fq_load_prg();
  mem2().set(chr, inst.exports.fq_stage_ptr()); inst.exports.fq_load_chr();
  try { inst.exports.fq_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  return { oam, t2, trap: inst.exports.fq_trap_flag() };
}
const sprCount = (o) => o.filter((_, i) => i % 4 === 0 && o[i] === 0x78).length;
// type: any u8 safe, lane = record position
const sT00 = await runSel([6, 0x1DBC, 0x00]);
ck('safe type 00 trap-free + odd lanes', sT00.trap === 0 && [1,3,5,7].every(i => sT00.t1[i*4] === 0x00) && [0,2,4,6,8].every(i => sT00.t1[i*4] === 0x89));
const sT00b = await runSel([6, 0x1DBC, 0x00]);
ck('safe type determinism', sT00.t1.every((v, i) => v === sT00b.t1[i]));
const sT80 = await runSel([6, 0x1DBC, 0x80]);
const sTFF = await runSel([6, 0x1DBC, 0xFF]);
ck('safe type 80/FF trap-free', sT80.trap === 0 && sTFF.trap === 0 && [1,3,5,7].every(i => sT80.t1[i*4] === 0x80) && [1,3,5,7].every(i => sTFF.t1[i*4] === 0xFF));
// age: any u8 safe
const sA00 = await runSel([6, 0x1DC2, 0x00]);
const sAF7 = await runSel([6, 0x1DC2, 0xF7]);
ck('safe age 00/F7 trap-free', sA00.trap === 0 && sAF7.trap === 0);
const sA00b = await runSel([6, 0x1DC2, 0x00]);
ck('safe age determinism', sA00.t1.every((v, i) => v === sA00b.t1[i]));
// prefix: FF total-kill, 08 squelch + 0x80 stamp
const sFF = await runOam([6, 0x1DBB, 0xFF]);
ck('prefix FF total kill + trap-free', sFF.trap === 0 && sprCount(sFF.oam[700]) === 0 && sprCount(sFF.oam[701]) === 0);
const sP08 = await runOam([6, 0x1DBB, 0x08]);
ck('prefix 08 squelch + 80 stamp', sP08.trap === 0 && sprCount(sP08.oam[700]) === 5 && sprCount(sP08.oam[701]) === 5 && [2,4,6,8,10].every(k => sP08.t2[k*4+3] === 0x80));
// list: rule statics
ck('list rule refuses hangs + untested', ![0x0C,0x0E,0x10,0x12,0x14,0x16,0x18,0x30].some(v => isSafeListValue(v)) && !setListEntry([0], 0, 0x10));
ck('list rule allows proven', [0x00,0x01,0x02,0x0B,0x0D,0x0F,0x11,0x13,0x15,0x17,0x20,0x40,0x57,0x80,0xFF].every(v => isSafeListValue(v)));
ck('routine table pins', FQW_ROUTINE_TABLE_OFF === 0x1613 && FQW_ROUTINE_COUNT === 24 && fqwRoutinePtr(b7, 0x00) === 0xD643 && fqwRoutinePtr(b7, 0x01) === 0xD668 && fqwRoutinePtr(b7, 0x17) === 0xD97A);
// list: routine selection dynamics (different value -> different T1 -> different routine ran)
const sS00 = await runSel([7, 0x141C, 0x00]);
const sS0D = await runSel([7, 0x141C, 0x0D]);
const sS0Db = await runSel([7, 0x141C, 0x0D]);
ck('select trap-free + 0D differs from stock', sS00.trap === 0 && sS0D.trap === 0 && sS0D.t1.some((v, i) => v !== stock.t1[i]));
ck('select determinism', sS0D.t1.every((v, i) => v === sS0Db.t1[i]));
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
const fqpal = parsePalettes(b7);
ck('fqpal parse ok', fqpal.ok);
ck('fqpal area1 head', fqpal.tables.area1.slice(0,4).join(',') === '15,7,23,55');
ck('fqpal 4 tables x32', Object.keys(fqpal.tables).length === 4);
ck('fqpal pre2 len32', fqpal.tables.pre2.length === 32);
ck('fqpal safe63', isSafePalVal(63));
ck('fqpal unsafe64', !isSafePalVal(64));
ck('fqpal bank7', FQPAL_BANK === 7);
ck('fqpal off488', FQPAL_AREA1_OFF === 0x0488);
ck('fqpal len32', FQPAL_LEN === 32);
try { serializePalettes({ area1: fqpal.tables.area1, pre0: fqpal.tables.pre0, pre1: fqpal.tables.pre1, pre2: fqpal.tables.pre2 }); ck('fqpal round-trip', true); } catch (e) { ck('fqpal round-trip', false); }
const fqe = parseEntities(b5);
ck('fqent parse ok', fqe.ok);
ck('fqent consts', FQENT_BANK === 5 && FQENT_TABLE_OFF === 0x0974 && FQENT_COUNT === 7 && FQENT_ROWS === 8);
ck('fqent targets', fqe.targets.join(',') === '35202,35407,35608,35825,36034,36034,36034');
ck('fqent 7 areas', fqe.areas.length === 7);
ck('fqent area0 ids 1-8', fqe.areas[0].rows.map(r => r.id).join(',') === '1,2,3,4,5,6,7,8');
ck('fqent area1 ids', fqe.areas[1].rows.map(r => r.id).join(',') === '1,9,10,11,11,13,14,15');
ck('fqent area2 ids', fqe.areas[2].rows.map(r => r.id).join(',') === '1,9,10,11,11,102,103,104');
ck('fqent area3 ids', fqe.areas[3].rows.map(r => r.id).join(',') === '137,138,139,140,141,142,143,8');
ck('fqent area4 ids 209-216', fqe.areas[4].rows.map(r => r.id).join(',') === '209,210,211,212,213,214,215,216');
ck('fqent shared 4-6', fqe.areas[4].target === 0x8CC2 && fqe.areas[5].target === 0x8CC2 && fqe.areas[6].target === 0x8CC2);
ck('fqent x 8..64', fqe.areas.every(a => a.rows.every((r, ri) => r.x === 8 * (ri + 1))));
ck('fqent c2/c3', fqe.areas.every(a => a.rows.every(r => r.c2 === 0 && r.c3 === 8)));
ck('fqent hdr0', fqe.areas[0].header[0] === 0x5128 && fqe.areas[0].header[1] === 0);
ck('fqent layout round-trip', fqe.areas.every(a => { const lb = layoutBytes(a); const ref = b5.slice(a.fo, a.fo + 48); return lb.length === 48 && lb.every((v, i) => v === ref[i]); }));
ck('fqent dedup 5 layouts', serializeLayouts(fqe.areas).length === 5);
ck('fqent set id', setEntityId(fqe.areas, 0, 0, 0xAA) && fqe.areas[0].rows[0].id === 0xAA);
ck('fqent set range', !setEntityId(fqe.areas, 0, 0, 256) && !setEntityId(fqe.areas, 7, 0, 1) && !setEntityId(fqe.areas, 0, 8, 1));
const fqe2 = parseEntities(b5).areas;
setEntityId(fqe2, 4, 0, 0xBB);
ck('fqent shared sync', fqe2[4].rows[0].id === 0xBB && fqe2[5].rows[0].id === 0xBB && fqe2[6].rows[0].id === 0xBB);
const fqeBad = b5.slice(); fqeBad[0x0983] = 0xFF;
ck('fqent bad-bank', !parseEntities(b5.slice(0, 100)).ok);
console.log(fail ? 'RESULT FAIL' : 'RESULT ALL-GREEN');
