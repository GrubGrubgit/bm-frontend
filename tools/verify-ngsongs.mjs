// verify-ngsongs.mjs: song table + track tables vs real ROMs (device-local).
import { readFileSync } from "fs";
import { songTable, pulseTable, triTable, serializeSongTable, NGSONG_TBL, NGSONG_N, NGPULSE_TBL, NGPULSE_N, NGTRI_TBL, NGTRI_N, NGSTAGE11_SONG, NGSTAGE11_HDR } from "../src/pack/ngsongs.js";
const R = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/";
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? " " + extra : "")); if (!ok) fail = 1; };
const roms = {};
for (const fn of ["ng-usa.nes", "ng-redux-v1.nes"]) {
  const rom = new Uint8Array(readFileSync(R + fn));
  roms[fn] = { b2: rom.slice(16 + 2 * 16384, 16 + 3 * 16384), b3: rom.slice(16 + 3 * 16384, 16 + 4 * 16384) };
  ck(roms[fn].b2.length === 16384 && roms[fn].b3.length === 16384, fn + "-banks-16K");
}
for (const fn of ["ng-usa.nes", "ng-redux-v1.nes"]) {
  const { b2, b3 } = roms[fn];
  const st = songTable(b3);
  ck(st.ok && st.entries.length === NGSONG_N, fn + "-songs32", "got=" + (st.entries ? st.entries.length : "?"));
  if (st.ok) {
    ck(st.entries[NGSTAGE11_SONG].ptr === NGSTAGE11_HDR, fn + "-stage11-song2-882B", "got=" + st.entries[NGSTAGE11_SONG].ptr.toString(16));
    ck(st.entries[0].ptr === 0xBF70, fn + "-song1-BF70", "got=" + st.entries[0].ptr.toString(16));
    const shared = [7, 8, 9, 12, 30].every((i) => st.entries[i].ptr === 0x8F73);
    ck(shared, fn + "-shared-8F73-x5");
    ck(st.entries.every((e) => e.ptr >= 0x8000 && e.ptr < 0xC000), fn + "-hdrs-in-bank3");
    const ser = serializeSongTable(st.entries);
    ck(ser.length === 64 && ser.every((v, i) => v === b3[NGSONG_TBL + i]), fn + "-songtable-roundtrip");
  }
  const pt = pulseTable(b2);
  ck(pt.ok && pt.entries.length === NGPULSE_N, fn + "-pulse109");
  if (pt.ok) {
    ck(pt.entries[13].ptr === 0x8933, fn + "-pulse13-8933", "got=" + pt.entries[13].ptr.toString(16));
    ck(pt.entries.every((e) => e.ptr >= 0x8800 && e.ptr <= 0x93FF), fn + "-pulse-range");
    const term = b2[NGPULSE_TBL + NGPULSE_N * 2] | (b2[NGPULSE_TBL + NGPULSE_N * 2 + 1] << 8);
    ck(term === 0xFFFF, fn + "-pulse-term-FFFF", "got=" + term.toString(16));
  }
  const tt = triTable(b3);
  ck(tt.ok && tt.entries.length === NGTRI_N, fn + "-tri23");
  if (tt.ok) {
    ck(tt.entries[0].ptr === 0x85DF && tt.entries[4].ptr === 0x8637 && tt.entries[6].ptr === 0x8663, fn + "-tri-0-4-6");
    ck(tt.entries.every((e) => e.ptr >= 0x8500 && e.ptr <= 0x9000), fn + "-tri-range");
  }
  ck(b3[0x05DF] === 0x02 && b3[0x05E0] === 0x0F && b3[0x05E1] === 0x02 && b3[0x05E2] === 0x0E, fn + "-track-descending-85DF");
  ck(b3[0x0933] === 0x12 && b3[0x0934] === 0x10 && b3[0x0935] === 0x0B, fn + "-track-lead-8933");
  let end = -1;
  for (let o = 0x05DF; o < 0x0700 - 1; o++) { if (b3[o] === 0xFF && b3[o + 1] === 0x00) { end = o; break; } }
  ck(end > 0x05DF, fn + "-track-ff00-term", "at=" + (end >= 0 ? end.toString(16) : "?"));
  ck(b3[0x082B] === 0x00 && b3[0x082C] === 0x43 && b3[0x082D] === 0x88 && b3[0x082E] === 0x01, fn + "-hdr882B-head");
}
// ---- LIVE: area entry installs + music digests + boot title installs (ng.wasm) ----
// Area A installs stream table[AFC6[A]-1] at entry f8942 (X=0 slot0,
// Y=(seed-1)*2); same-stream areas share identical pulse/tri APU digests;
// title song = song 2 ($882B, idx1), menu one-shot = $9F4F (idx41).
const NGS_D = '/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe';
const ngsRaw = readFileSync(NGS_D + '/frontend/work/ng-room1-h21.pads.b64', 'utf8').trim();
const ngsBase = new Uint8Array(Buffer.from(ngsRaw, 'base64'));
function ngsShifted() {
  const sp = new Uint8Array(ngsBase.length);
  for (let i = 0; i < sp.length; i++) { const t = i - 3; sp[i] = (t >= 0 && t < ngsBase.length) ? ngsBase[t] : 0; }
  return sp;
}
const ngsPads = ngsShifted();
const ngsRom = new Uint8Array(readFileSync(NGS_D + '/work/roms-new/ng-usa.nes'));
const ngsPrg = ngsRom.slice(16, 16 + 131072), ngsChr = ngsRom.slice(16 + 131072, 16 + 262144);
const ngsBytes = readFileSync('build/ng.wasm');
const ngsMod = await WebAssembly.compile(ngsBytes);
function ngsFnv(h, b) { h ^= b; h = Math.imul(h, 16777619); return h >>> 0; }
// Entry installs in f8940-8960 for forced area A (A=-1: natural room-1).
async function ngsEntry(A) {
  let inst; const evs = [];
  const p = await WebAssembly.instantiate(ngsMod, { env: { host_frame: f => {
    const ex = inst.exports, g = a => ex.ng_ram_rd(a);
    if (f === 8900) ex.ng_spf_reset();
    if (f >= 8920 && f <= 8945 && A >= 0) ex.ng_ram_wr(0x6D, A);
    if (f === 9205) ex.ng_ram_wr(0x77, g(0x77) & 0x7F);
    if (f >= 8946) {
      const lives = g(0x76), hp = g(0x65);
      let pad = 0;
      if (lives === 255) { if ((f % 24) < 12) pad = 0x08; }
      else { pad = 0x80; if ((f % 60) < 12) pad |= 0x01; if ((f % 45) < 3) pad |= 0x02; if (hp < 1) ex.ng_ram_wr(0x65, 1); }
      ex.ng_set_pad(pad);
    }
    if (f >= 8940 && f <= 8960) {
      const n = ex.ng_spf_n_get();
      for (let i = 0; i < n; i++) evs.push([f, g(0x6D), ex.ng_spf_x_get(i), ex.ng_spf_y_get(i), (ex.ng_spf_f1_get(i) << 8) | ex.ng_spf_f0_get(i)]);
      if (n > 0) ex.ng_spf_reset();
    }
    if (f + 1 >= 8961) throw new Error('STOP');
  } } });
  inst = p;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(ngsPads, ex.ng_tape_ptr());
  mem.set(ngsPrg, ex.ng_stage_ptr()); ex.ng_load_prg();
  mem.set(ngsChr, ex.ng_stage_ptr()); ex.ng_load_chr();
  try { ex.ng_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  return { trap: ex.ng_trap_flag(), evs };
}
const NGS_ENTRY_GOLD = {
  '-1': [[8942, 1, 0, 10, 36730]], '0': [[8942, 0, 0, 4, 34884]],
  '1': [[8942, 1, 0, 10, 36730]], '2': [[8942, 2, 0, 6, 35592]],
  '3': [[8942, 3, 0, 8, 36299]], '4': [[8942, 4, 0, 10, 36730]],
  '5': [[8942, 5, 0, 88, 44392]], '6': [[8942, 6, 0, 20, 38036]],
  '7': [[8942, 7, 0, 10, 36730]], '8': [[8942, 8, 0, 8, 36299]],
  '9': [[8942, 9, 0, 22, 38613]], '10': [[8942, 10, 0, 94, 42729]],
  '11': [[8942, 11, 0, 10, 36730]], '12': [[8942, 12, 0, 12, 37363]],
  '13': [[8942, 13, 0, 4, 34884]], '14': [[8942, 14, 0, 96, 43025]],
  '15': [[8942, 15, 0, 12, 37363]], '16': [[8942, 16, 0, 6, 35592]],
  '17': [[8942, 17, 0, 20, 38036]], '18': [[8942, 18, 0, 4, 34884]],
  '19': [[8942, 19, 0, 84, 40892]], '20': [[8942, 20, 0, 10, 36730]],
  '21': [[8942, 21, 0, 12, 37363]],
};
for (const A of Object.keys(NGS_ENTRY_GOLD)) {
  const r1 = await ngsEntry(+A), r2 = await ngsEntry(+A);
  ck(r1.trap === 0 && r2.trap === 0, 'song entry-' + A + ' trap-free');
  ck(JSON.stringify(r1.evs) === JSON.stringify(NGS_ENTRY_GOLD[A]), 'song entry-' + A + ' install', JSON.stringify(r1.evs));
  ck(JSON.stringify(r1.evs) === JSON.stringify(r2.evs), 'song entry-' + A + ' det-x2');
}
// Music digest over f8960-9200 idle (pulse/tri $4000-$400B only).
async function ngsDigest(A) {
  let inst; let h = 0x811c9dc5, nm = 0;
  const p = await WebAssembly.instantiate(ngsMod, { env: { host_frame: f => {
    const ex = inst.exports, g = a => ex.ng_ram_rd(a);
    if (f >= 8920 && f <= 8945 && A >= 0) ex.ng_ram_wr(0x6D, A);
    if (f === 9205) ex.ng_ram_wr(0x77, g(0x77) & 0x7F);
    if (f >= 8946) { if (g(0x65) < 200) ex.ng_ram_wr(0x65, 255); ex.ng_set_pad(0); }
    if (f >= 8960 && f <= 9200) {
      const dst = ex.ng_stage_ptr() + 110000;
      const n = ex.ng_audio_read(dst, 2048);
      const u8 = new Uint8Array(ex.memory.buffer, dst, n * 8);
      for (let i = 0; i < n; i++) {
        const a = u8[i * 8] | (u8[i * 8 + 1] << 8), v = u8[i * 8 + 2];
        if (a >= 0x4000 && a <= 0x400B) { h = ngsFnv(h, a & 0xFF); h = ngsFnv(h, (a >> 8) & 0xFF); h = ngsFnv(h, v); nm++; }
      }
    }
    if (f + 1 >= 9201) throw new Error('STOP');
  } } });
  inst = p;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(ngsPads, ex.ng_tape_ptr());
  mem.set(ngsPrg, ex.ng_stage_ptr()); ex.ng_load_prg();
  mem.set(ngsChr, ex.ng_stage_ptr()); ex.ng_load_chr();
  try { ex.ng_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  return { trap: ex.ng_trap_flag(), h: h.toString(16), nm };
}
const NGS_DIG_GOLD = { '0': 'a6401e15', '18': 'a6401e15', '4': '3cc711df', '20': '3cc711df', '2': '3352e215', '16': '3352e215' };
for (const A of Object.keys(NGS_DIG_GOLD)) {
  const r1 = await ngsDigest(+A), r2 = await ngsDigest(+A);
  ck(r1.trap === 0 && r2.trap === 0, 'song digest-' + A + ' trap-free');
  ck(r1.h === NGS_DIG_GOLD[A] && r1.nm === r2.nm, 'song digest-' + A + ' music', r1.h + ' nm=' + r1.nm);
  ck(r1.h === r2.h, 'song digest-' + A + ' det-x2');
}
// Boot installs (title song + menu one-shot + stage handoff), pure tape.
async function ngsBoot() {
  let inst; const evs = []; let tit = 0;
  const p = await WebAssembly.instantiate(ngsMod, { env: { host_frame: f => {
    const ex = inst.exports;
    if (f === 0) ex.ng_spf_reset();
    const n = ex.ng_spf_n_get();
    if (n > 0) { for (let i = 0; i < n; i++) evs.push([f, ex.ng_ram_rd(0x6D), ex.ng_spf_y_get(i), (ex.ng_spf_f1_get(i) << 8) | ex.ng_spf_f0_get(i)]); ex.ng_spf_reset(); }
    if (f >= 400 && f <= 660) {
      const dst = ex.ng_stage_ptr() + 110000;
      const na = ex.ng_audio_read(dst, 2048);
      const u8 = new Uint8Array(ex.memory.buffer, dst, na * 8);
      for (let i = 0; i < na; i++) { const a = u8[i * 8] | (u8[i * 8 + 1] << 8); if (a >= 0x4000 && a <= 0x400B) tit++; }
    }
    if (f + 1 >= 1200) throw new Error('STOP');
  } } });
  inst = p;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(ngsPads, ex.ng_tape_ptr());
  mem.set(ngsPrg, ex.ng_stage_ptr()); ex.ng_load_prg();
  mem.set(ngsChr, ex.ng_stage_ptr()); ex.ng_load_chr();
  try { ex.ng_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  return { trap: ex.ng_trap_flag(), evs, tit };
}
{
  const b1 = await ngsBoot(), b2 = await ngsBoot();
  const GOLD = [[221, 0, 2, 34859], [224, 0, 2, 34859], [419, 0, 2, 34859], [421, 0, 82, 40783], [666, 0, 2, 34859], [667, 0, 4, 34884], [958, 0, 32, 46689], [1018, 0, 32, 46689], [1083, 0, 32, 46689]];
  ck(b1.trap === 0 && b2.trap === 0, 'song boot trap-free');
  ck(JSON.stringify(b1.evs) === JSON.stringify(GOLD), 'song boot installs', JSON.stringify(b1.evs));
  ck(JSON.stringify(b1.evs) === JSON.stringify(b2.evs), 'song boot det-x2');
  ck(b1.tit > 500 && b1.tit === b2.tit, 'song title-audio f400-660', 'nm=' + b1.tit);
}
process.exit(fail ? 1 : 0);
