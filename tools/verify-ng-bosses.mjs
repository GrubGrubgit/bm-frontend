// verify-ng-bosses.mjs: NG boss-room genuine-combat pins (area system v2 follow-up).
// Upgrades (7,12)=3-3, (4,9)=2-3, (11,21)=4-4 to CONFIRMED and pins (9,16)=4-2
// STRONG transit-arena: forced $6D visits with combat inputs (RIGHT-hold +
// A/B taps, DIRECT77 same-room branch @f9205, hp floor 1), trap-free, det x2.
// (4,9): scroll-0 $8C=3 lock, survives to f11000, hp 16->11 by hits.
// (7,12): scroll-0 $8C=3 lock, hp 16->2 heavy combat, death-transit (6,11).
// (11,21): scroll-0 lock, hp 16->1 brutal combat, death-transit (10,17).
// (9,16): scroll ADVANCES 165->461 (transit arena) + hp 16->10 by hits.
// Visuals (ENEMY boss bar + boss sprites) confirmed on screenshots
// ngboss-{4,7,9,11}-{9600,10100}.png (viewed during RE; not byte-pinned here).
import { readFileSync } from 'fs';
const D = '/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe';
const raw = readFileSync(D + '/frontend/work/ng-room1-h21.pads.b64', 'utf8').trim();
const base = new Uint8Array(Buffer.from(raw, 'base64'));
function shifted() {
  const sp = new Uint8Array(base.length);
  for (let i = 0; i < sp.length; i++) { const t = i - 3; sp[i] = (t >= 0 && t < base.length) ? base[t] : 0; }
  return sp;
}
const pads = shifted();
const rom = new Uint8Array(readFileSync(D + '/work/roms-new/ng-usa.nes'));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync('build/ng.wasm');
const mod = await WebAssembly.compile(bytes);
const gcNow = () => { if (global.gc) global.gc(); };
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' ' + extra : '')); if (!ok) fail = 1; };
const noF = a => a.map(e => [e[1], e[2]]);
const evNoF = e => e.map(v => [v[1], v[2], v[3]]);
const SNAPS = [9600, 10100, 10600];
async function runForce(A, K) {
  K = K || 11001;
  let inst;
  const areas = [], livesEv = [], snaps = {}, hpTrack = [];
  let l6d = -1, l6e = -1, lLives = -1;
  const p = await WebAssembly.instantiate(mod, { env: { host_frame: f => {
    const ex = inst.exports, g = a => ex.ng_ram_rd(a);
    if (f >= 8920 && f <= 8945) ex.ng_ram_wr(0x6D, A);
    if (f === 9205) ex.ng_ram_wr(0x77, g(0x77) & 0x7F);
    if (f >= 8946) {
      const lives = g(0x76), hp = g(0x65);
      let pad = 0;
      if (lives === 255) { if ((f % 24) < 12) pad = 0x08; }
      else { pad = 0x80; if ((f % 60) < 12) pad |= 0x01; if ((f % 45) < 3) pad |= 0x02; if (hp < 1) ex.ng_ram_wr(0x65, 1); }
      ex.ng_set_pad(pad);
    }
    const s6d = g(0x6D), s6e = g(0x6E), lives = g(0x76), hp = g(0x65);
    if (f >= 8900 && (s6d !== l6d || s6e !== l6e)) { areas.push([f, s6d, s6e]); l6d = s6d; l6e = s6e; }
    if (f >= 8900) {
      if (lLives === -1) lLives = lives;
      else if (lives !== lLives) { livesEv.push([f, lLives, lives, hp]); lLives = lives; }
    }
    if (f >= 8946 && f % 100 === 0) hpTrack.push([f, s6d, hp]);
    if (SNAPS.includes(f)) snaps[f] = { a: s6d, s: s6e, lives, hp, c8: g(0x8C), sc: g(0x51) | (g(0x52) << 8) };
    if (f + 1 >= K) throw new Error('STOP');
  } } });
  inst = p;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(pads, ex.ng_tape_ptr());
  mem.set(prg, ex.ng_stage_ptr()); ex.ng_load_prg();
  mem.set(chr, ex.ng_stage_ptr()); ex.ng_load_chr();
  try { ex.ng_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  return { areas, livesEv, snaps, hpTrack, trap: ex.ng_trap_flag() };
}
const key = r => JSON.stringify([noF(r.areas), evNoF(r.livesEv), r.snaps, r.hpTrack]);
// ---- A=4 (4,9)=2-3: arena lock, survives, hp declines by hits ----
{
  const r1 = await runForce(4), r2 = await runForce(4);
  ck(r1.trap === 0 && r2.trap === 0, 'boss4 trap-free');
  ck(key(r1) === key(r2), 'boss4 deterministic');
  ck(JSON.stringify(noF(r1.areas)) === JSON.stringify([[0,0],[1,1],[4,1],[4,9]]), 'boss4 areas', JSON.stringify(noF(r1.areas)));
  ck(JSON.stringify(evNoF(r1.livesEv)) === JSON.stringify([[1,0,16]]), 'boss4 lives', JSON.stringify(evNoF(r1.livesEv)));
  const s = r1.snaps;
  ck(s[9600].a === 4 && s[9600].s === 9 && s[9600].lives === 0 && s[9600].hp === 16 && s[9600].c8 === 3 && s[9600].sc === 0, 'boss4 lock9600', JSON.stringify(s[9600]));
  ck(s[10100].a === 4 && s[10100].s === 9 && s[10100].hp === 12, 'boss4 combat10100', JSON.stringify(s[10100]));
  ck(s[10600].a === 4 && s[10600].s === 9 && s[10600].hp === 11, 'boss4 combat10600', JSON.stringify(s[10600]));
  gcNow();
}
// ---- A=7 (7,12)=3-3: arena lock, heavy combat, death-transit (6,11) ----
{
  const r1 = await runForce(7), r2 = await runForce(7);
  ck(r1.trap === 0 && r2.trap === 0, 'boss7 trap-free');
  ck(key(r1) === key(r2), 'boss7 deterministic');
  ck(JSON.stringify(noF(r1.areas)) === JSON.stringify([[0,0],[1,1],[7,1],[7,12],[6,11]]), 'boss7 areas', JSON.stringify(noF(r1.areas)));
  ck(JSON.stringify(evNoF(r1.livesEv)) === JSON.stringify([[1,0,16],[0,2,16]]), 'boss7 lives', JSON.stringify(evNoF(r1.livesEv)));
  const s = r1.snaps;
  ck(s[9600].a === 7 && s[9600].s === 12 && s[9600].lives === 0 && s[9600].hp === 12 && s[9600].c8 === 3 && s[9600].sc === 0, 'boss7 lock9600', JSON.stringify(s[9600]));
  ck(s[10100].a === 7 && s[10100].s === 12 && s[10100].hp === 6, 'boss7 combat10100', JSON.stringify(s[10100]));
  ck(s[10600].a === 6 && s[10600].s === 11 && s[10600].lives === 2, 'boss7 fallthrough10600', JSON.stringify(s[10600]));
  gcNow();
}
// ---- A=11 (11,21)=4-4: arena lock, brutal combat, death-transit (10,17) ----
{
  const r1 = await runForce(11), r2 = await runForce(11);
  ck(r1.trap === 0 && r2.trap === 0, 'boss11 trap-free');
  ck(key(r1) === key(r2), 'boss11 deterministic');
  ck(JSON.stringify(noF(r1.areas)) === JSON.stringify([[0,0],[1,1],[11,1],[11,21],[10,17]]), 'boss11 areas', JSON.stringify(noF(r1.areas)));
  ck(JSON.stringify(evNoF(r1.livesEv)) === JSON.stringify([[1,0,16],[0,2,16]]), 'boss11 lives', JSON.stringify(evNoF(r1.livesEv)));
  const s = r1.snaps;
  ck(s[9600].a === 11 && s[9600].s === 21 && s[9600].lives === 0 && s[9600].hp === 10 && s[9600].sc === 0, 'boss11 lock9600', JSON.stringify(s[9600]));
  ck(s[10100].a === 11 && s[10100].s === 21 && s[10100].hp === 4, 'boss11 combat10100', JSON.stringify(s[10100]));
  ck(s[10600].a === 10 && s[10600].s === 17 && s[10600].lives === 2, 'boss11 fallthrough10600', JSON.stringify(s[10600]));
  gcNow();
}
// ---- A=9 (9,16)=4-2: transit arena (scroll ADVANCES) + real hits ----
{
  const r1 = await runForce(9), r2 = await runForce(9);
  ck(r1.trap === 0 && r2.trap === 0, 'boss9 trap-free');
  ck(key(r1) === key(r2), 'boss9 deterministic');
  ck(JSON.stringify(noF(r1.areas)) === JSON.stringify([[0,0],[1,1],[9,1],[9,16]]), 'boss9 areas', JSON.stringify(noF(r1.areas)));
  ck(JSON.stringify(evNoF(r1.livesEv)) === JSON.stringify([[1,0,16],[0,2,16]]), 'boss9 lives', JSON.stringify(evNoF(r1.livesEv)));
  const s = r1.snaps;
  ck(s[9600].a === 9 && s[9600].s === 16 && s[9600].hp === 16 && s[9600].sc === 165, 'boss9 transit9600', JSON.stringify(s[9600]));
  ck(s[10100].a === 9 && s[10100].s === 16 && s[10100].hp === 10 && s[10100].sc === 269, 'boss9 combat10100', JSON.stringify(s[10100]));
  gcNow();
}
console.log(fail ? 'RESULT FAIL' : 'RESULT ALL-GREEN');
process.exit(fail ? 1 : 0);
