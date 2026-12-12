// verify-ng-bar.mjs: NG act-1-2 ("bar", area 6D=1/6E=1) input-death unit.
// CLOSES "bar A-gating": post-entry inputs are NOT gated — the actor is dead.
//   (a) KS-shift necessity: unshifted h21 tape never reaches (1,1) (dies f8439 in area 0).
//   (b) pin-freeze: surviving (pinned hp) past the lethal hit stalls the death sequence —
//       $8C locks to 3 @f9426, scroll frozen 0, whole room halted (enemies too); the hp pin
//       (ng_ram_wr $65) prevents the hp==0 advance the transition waits on.
//   (c) time-over: the NMI-side timer (~1/sec) bypasses the stall — (1,1)->(0,0) @f18240
//       with hp=16, lives 1->0. STAGE 1-2 bar is single-screen (scroll 0 throughout).
//   (d) lives==0 is playable last-life gameplay (post-timeover scroll advances under godwalk);
//       the old walker harness wrongly START-mashed at lives==0 (stranding runs / pause toggle).
//       START is only valid at lives==255 (game over). Fixed in all go-forward harnesses.
// Runs on build/ng.wasm: 2x unshifted K=9500 + 2x pinned-godwalk K=19501, trap-free + det-x2.
import { readFileSync } from 'fs';
const D = '/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe';
const raw = readFileSync(D + '/frontend/work/ng-room1-h21.pads.b64', 'utf8').trim();
const base = new Uint8Array(Buffer.from(raw, 'base64'));
function shifted() {
  const pads = new Uint8Array(base);
  const sp = new Uint8Array(pads.length);
  for (let i = 0; i < sp.length; i++) { const t = i - 3; sp[i] = (t >= 0 && t < pads.length) ? pads[t] : 0; }
  return sp;
}
const rom = new Uint8Array(readFileSync(D + '/work/roms-new/ng-usa.nes'));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync('build/ng.wasm');
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' ' + extra : '')); if (!ok) fail = 1; };
ck(base.length === 131072, 'replay length 131072 got=' + base.length);
// Unshifted baseline: no KS shift, pure tape, no pin.
async function runU() {
  const K = 9500;
  const pads = new Uint8Array(base);
  let inst;
  let exitF = -1, d1f = -1, d1hp = -1;
  const tel = [];
  const p = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
    const ex = inst.exports;
    const g = a => ex.ng_ram_rd(a);
    const d = g(0x6D), lives = g(0x76), hp = g(0x65);
    if (exitF < 0 && f > 1000 && d === 1) exitF = f;
    if (d1f < 0 && f > 1000 && lives === 0) { d1f = f; d1hp = hp; }
    if (f % 500 === 0) tel.push([f, d, g(0x6E), lives, hp]);
    if (f + 1 >= K) throw new Error('STOP');
  } } });
  inst = p.instance;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(pads, ex.ng_tape_ptr());
  mem.set(prg, ex.ng_stage_ptr()); ex.ng_load_prg();
  mem.set(chr, ex.ng_stage_ptr()); ex.ng_load_chr();
  try { ex.ng_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  return { exitF, d1f, d1hp, tel, trap: ex.ng_trap_flag() };
}
// Pinned godwalk: KS-shifted tape zeroed beyond 9000, godwalk+Up inputs, hp pinned, START only at 255.
async function runP() {
  const K = 19501, TAKE = 9000;
  const pads = shifted();
  for (let i = TAKE; i < pads.length; i++) pads[i] = 0;
  let inst;
  let exitF = -1, freezeF = -1, toF = -1, toLives = -1, toHp = -1;
  const tel = [];
  const p = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
    const ex = inst.exports;
    const g = a => ex.ng_ram_rd(a);
    if (f >= TAKE) {
      const lives = g(0x76), hp = g(0x65);
      let pad = 0;
      if (lives === 255) { if ((f % 24) < 12) pad = 0x08; }
      else {
        pad = 0x80; if ((f % 60) < 12) pad |= 0x01; if ((f % 45) < 3) pad |= 0x02;
        if ((f % 500) < 100) pad |= 0x10;
        if (hp < 16) ex.ng_ram_wr(0x65, 16);
      }
      ex.ng_set_pad(pad);
    }
    const d = g(0x6D), e = g(0x6E), lives = g(0x76), hp = g(0x65), b8C = g(0x8C);
    const sc = g(0x51) | (g(0x52) << 8);
    if (exitF < 0 && f > 1000 && d === 1) exitF = f;
    if (exitF >= 0 && freezeF < 0 && f > 9000 && b8C === 3) freezeF = f;
    if (freezeF >= 0 && toF < 0 && f > freezeF && d === 0) { toF = f; toLives = lives; toHp = hp; }
    if (f % 500 === 0) tel.push([f, d, e, lives, hp, b8C, sc]);
    if (f + 1 >= K) throw new Error('STOP');
  } } });
  inst = p.instance;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(pads, ex.ng_tape_ptr());
  mem.set(prg, ex.ng_stage_ptr()); ex.ng_load_prg();
  mem.set(chr, ex.ng_stage_ptr()); ex.ng_load_chr();
  try { ex.ng_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  return { exitF, freezeF, toF, toLives, toHp, tel, trap: ex.ng_trap_flag() };
}
const u1 = await runU();
const u2 = await runU();
ck(u1.trap === 0 && u2.trap === 0, 'bar unshifted trap-free K=9500');
ck(u1.exitF < 0 && u2.exitF < 0, 'bar unshifted never reaches (1,1)', 'exitF=' + u1.exitF + '/' + u2.exitF);
ck(u1.d1f === 8439 && u2.d1f === 8439 && u1.d1hp === 16, 'bar unshifted dies in area-0 f8439 lives1->0', 'f=' + u1.d1f + '/' + u2.d1f);
ck(JSON.stringify(u1.tel) === JSON.stringify(u2.tel), 'bar unshifted det-x2', 'samples=' + u1.tel.length);
const a = await runP();
const b = await runP();
ck(a.trap === 0 && b.trap === 0, 'bar pinned trap-free K=19501');
ck(a.exitF === 8919 && b.exitF === 8919, 'bar entry (1,1) @f8919', 'exitF=' + a.exitF + '/' + b.exitF);
ck(a.freezeF === 9426 && b.freezeF === 9426, 'bar pin-freeze $8C=3 lock @f9426', 'freezeF=' + a.freezeF + '/' + b.freezeF);
const frozen = a.tel.filter(t => t[0] >= 10000 && t[0] <= 18000);
ck(frozen.length === 17 && frozen.every(t => t[6] === 0 && t[5] === 3 && t[1] === 1 && t[3] === 1 && t[4] === 16), 'bar room frozen 8000f (scroll 0, $8C=3, lives 1, hp 16)', 'n=' + frozen.length);
ck(a.toF === 18240 && b.toF === 18240 && a.toHp === 16 && a.toLives === 0, 'bar time-over (1,1)->(0,0) @f18240 hp=16 lives1->0', 'toF=' + a.toF + '/' + b.toF);
const post = a.tel.find(t => t[0] === 19000);
ck(!!post && post[1] === 0 && post[3] === 0 && post[6] > 0, 'bar post-timeover lives-0 playable (scroll advances)', JSON.stringify(post));
ck(JSON.stringify(a.tel) === JSON.stringify(b.tel), 'bar pinned det-x2', 'samples=' + a.tel.length);
console.log('exit=' + a.exitF + ' freeze=' + a.freezeF + ' timeover=' + a.toF);
// ---- sword-negative: facing-left / crouch / combined slash variants ----
// All $490 slot bytes stay static through f9350 (slots 3,4 = 00 unkillable,
// slot 7 = 0x10 staged once, zero decrements): the sword never lands.
async function runFace(V) {
  const K = 9351;
  const pads = shifted();
  for (let i = 9000; i < pads.length; i++) pads[i] = 0;
  let inst;
  const tel = [];
  const q = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
    const ex = inst.exports;
    const g = a => ex.ng_ram_rd(a);
    if (f >= 9050 && g(0x6D) === 1) {
      let p2 = 0;
      if (V === 'A') p2 = (f < 9060) ? 64 : ((f % 10) < 5 ? 2 : 0);
      else if (V === 'B') p2 = 32 | (((f % 10) < 5) ? 2 : 0);
      else if (V === 'C') p2 = 64 | 32 | (((f % 10) < 5) ? 2 : 0);
      ex.ng_set_pad(p2);
    }
    if (f >= 9050 && f <= 9350 && f % 5 === 0) {
      let h = '';
      for (let sl = 0; sl < 8; sl++) h += g(0x490 + sl).toString(16).padStart(2, '0');
      tel.push([f, g(0x65), g(0x8A), h]);
    }
    if (f + 1 >= K) throw new Error('STOP');
  } } });
  inst = q.instance;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(pads, ex.ng_tape_ptr());
  mem.set(prg, ex.ng_stage_ptr()); ex.ng_load_prg();
  mem.set(chr, ex.ng_stage_ptr()); ex.ng_load_chr();
  try { ex.ng_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  return { tel, trap: ex.ng_trap_flag() };
}
for (const V of ['A', 'B', 'C']) {
  const r1 = await runFace(V), r2 = await runFace(V);
  ck(r1.trap === 0 && r2.trap === 0, 'bar face-' + V + ' trap-free K=9351');
  const distinct = [...new Set(r1.tel.map(t => t[3]))].sort();
  ck(distinct.length === 2 && distinct[0] === '0000000000000000' && distinct[1] === '0000000000000010', 'bar face-' + V + ' slots-static', distinct.join(' '));
  ck(JSON.stringify(r1.tel) === JSON.stringify(r2.tel), 'bar face-' + V + ' det-x2', 'samples=' + r1.tel.length);
}
console.log(fail ? 'RESULT FAIL' : 'RESULT ALL-GREEN');
process.exit(fail ? 1 : 0);
