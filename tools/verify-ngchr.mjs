// verify-ngchr.mjs: NG CHR bank roles (per-area chr0/chr1, live-settled).
// chr1 = 16 every area (sprite bank); chr0 staged per area (bg bank), settled
// by f9600, stable through f10100; mmc = 0x30 constant. f9000 shows the
// transitional room-1 bank 8 in forced runs (staging completes post-entry).
// Death-transits keep stale banks (A=15 -> (14,27) keeps 12; A=7 -> (6,11)
// keeps 8): CHR commits at genuine entry only. Trap-free, det x2.
import { readFileSync } from 'fs';
import { NG_CHR_BOOT, NG_CHR_TITLE, NG_CHR_GAMEWIN, NG_CHR_STAGE11, NGCHR_AREA, ngChrRole } from "../src/pack/ngchr.js";
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' ' + extra : '')); if (!ok) fail = 1; };
const R = '/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/';
for (const fn of ['ng-usa.nes', 'ng-redux-v1.nes']) {
  const rom = new Uint8Array(readFileSync(R + fn));
  const chr = rom.slice(16 + 131072, 16 + 262144);
  ck(chr.length === 131072, fn + '-chr-128K');
  ck(chr.length / 4096 === 32, fn + '-chr-32banks');
}
ck(NG_CHR_BOOT.chr0 === 0 && NG_CHR_BOOT.chr1 === 0, 'boot-0-0');
ck(NG_CHR_TITLE.chr0 === 0 && NG_CHR_TITLE.chr1 === 16, 'title-0-16');
ck(NG_CHR_GAMEWIN.chr0 === 27 && NG_CHR_GAMEWIN.chr1 === 17, 'gamewin-27-17');
ck(NG_CHR_STAGE11.chr1 === 16, 'stage11-chr1-16');
ck(NGCHR_AREA.length === 22 && NGCHR_AREA.every(e => e.chr1 === 16), 'area-22-chr1-16');
ck(ngChrRole(16).indexOf('all 22 areas') >= 0 && ngChrRole(8).indexOf('areas 1,7') >= 0 && ngChrRole(5).indexOf('unused') === 0, 'roles-label');
const D = '/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe';
const raw = readFileSync(D + '/frontend/work/ng-room1-h21.pads.b64', 'utf8').trim();
const base = new Uint8Array(Buffer.from(raw, 'base64'));
const pads = new Uint8Array(base.length);
for (let i = 0; i < pads.length; i++) { const t = i - 3; pads[i] = (t >= 0 && t < base.length) ? base[t] : 0; }
const rom = new Uint8Array(readFileSync(D + '/work/roms-new/ng-usa.nes'));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync('build/ng.wasm');
const mod = await WebAssembly.compile(bytes);
async function runA(A) {
  let inst; const rows = [];
  const p = await WebAssembly.instantiate(mod, { env: { host_frame: f => {
    const ex = inst.exports, g = a => ex.ng_ram_rd(a);
    if (f >= 8920 && f <= 8945 && A >= 0) ex.ng_ram_wr(0x6D, A);
    if (f === 9205) ex.ng_ram_wr(0x77, g(0x77) & 0x7F);
    if (f >= 8946) {
      const lives = g(0x76), hp = g(0x65);
      let pad = 0;
      if (lives === 255) { if ((f % 24) < 12) pad = 0x08; }
      else { pad = 0x80; if ((f % 60) < 12) pad |= 0x01; if ((f % 45) < 3) pad |= 0x02; if (hp < 1) ex.ng_ram_wr(0x65, 1); }
      ex.ng_set_pad(pad);
    }
    if (f === 9600 || f === 10100) {
      ex.ng_snap();
      const st = ex.ng_stage_ptr();
      const u8 = new Uint8Array(ex.memory.buffer);
      rows.push([f, g(0x6D), u8[st + 4131], u8[st + 4132], u8[st + 4133]]);
    }
    if (f + 1 >= 10101) throw new Error('STOP');
  } } });
  inst = p;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(pads, ex.ng_tape_ptr());
  mem.set(prg, ex.ng_stage_ptr()); ex.ng_load_prg();
  mem.set(chr, ex.ng_stage_ptr()); ex.ng_load_chr();
  try { ex.ng_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  return { trap: ex.ng_trap_flag(), rows };
}
for (let A = -1; A < 22; A++) {
  const key = A < 0 ? 1 : A;
  const want = NGCHR_AREA[key];
  const r1 = await runA(A), r2 = await runA(A);
  ck(r1.trap === 0 && r2.trap === 0, 'chr-' + A + ' trap-free');
  const got = r1.rows.map(r => [r[2], r[3]]);
  ck(got.length === 2 && got[0][0] === want.chr0 && got[0][1] === 16 && got[1][0] === want.chr0 && got[1][1] === 16, 'chr-' + A + ' settled', JSON.stringify(got) + ' want chr0=' + want.chr0);
  ck(JSON.stringify(r1.rows) === JSON.stringify(r2.rows), 'chr-' + A + ' det-x2');
}
console.log(fail ? 'RESULT FAIL' : 'RESULT ALL-GREEN');
process.exit(fail ? 1 : 0);
