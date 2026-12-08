// verify-ng-room1-replay.mjs: room-1 exit proof on wasm from the testgame41 replay.
// Replay-first: frontend/work/ng-room1-h21.pads.b64 (131072 per-frame pads expanded
// from ng-recomp/tapes/sweep_h21.tape (h21 entry phase, S-neutral engine, exit f=8386)) drives build/ng.wasm.
// Asserts the room-0 -> room-1 exit (6D 00->01) inside the post-arrival walk window.
// Run: node tools/verify-ng-room1-replay.mjs (from frontend/)
import { readFileSync } from 'fs';
const D = '/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe';
const raw = readFileSync(D + '/frontend/work/ng-room1-h21.pads.b64', 'utf8').trim();
let pads = new Uint8Array(Buffer.from(raw, 'base64'));
{ const KS = -3, sp = new Uint8Array(pads.length); for (let i = 0; i < sp.length; i++) { const t = i + KS; sp[i] = (t >= 0 && t < pads.length) ? pads[t] : 0; } pads = sp; }
const rom = new Uint8Array(readFileSync(D + '/work/roms-new/ng-usa.nes'));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync('build/ng.wasm');
const K = 10000, WIN0 = 8500, WIN1 = 9500; /* K=-3 phase-compensated h21 ticket (2026-12-08): TB2/NMI-fix/wall-model/Loopy-Y re-phase voided the Dec-3 ticket (exit f=8386); same ticket delivered 3f early exits at f=8919 with the documented h21 signature (TRANS hp01/lv01 -> intro-death hpff -> room-0 checkpoint). See ng-recomp/HANDOFF.md room-1 lottery doctrine. */
let fail = 0;
const ck = (ok, name) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) fail = 1; };
ck(pads.length === 131072, 'replay length 131072 got=' + pads.length);
let inst;
let exitF = -1, exitSc = -1, saw0at1k = false, nz = 0, sawPx = null;
const p = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
  const ex = inst.exports;
  const g = a => ex.ng_ram_rd(a);
  const a6d = g(0x6D);
  if (f === 1000 && a6d === 0) saw0at1k = true;
  if (exitF < 0 && f > 1000 && a6d === 1) { exitF = f; exitSc = g(0x51) | (g(0x52) << 8); }
  if (f === 8490) {
    const vp = ex.ng_video_ptr(), mem = new Uint8Array(ex.memory.buffer);
    const px = mem.slice(vp, vp + 256 * 240 * 4);
    for (let i = 0; i < px.length; i++) if (px[i]) nz++;
    sawPx = 'hp=' + g(0x65) + ' lives=' + g(0x76) + ' sc=' + (g(0x51) | (g(0x52) << 8)).toString(16);
  }
  if (f + 1 >= K) throw new Error('STOP');
} } });
inst = p.instance;
const ex = inst.exports;
const mem = new Uint8Array(ex.memory.buffer);
mem.set(pads, ex.ng_tape_ptr());
mem.set(prg, ex.ng_stage_ptr()); ex.ng_load_prg();
mem.set(chr, ex.ng_stage_ptr()); ex.ng_load_chr();
try { ex.ng_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
ck(ex.ng_trap_flag() === 0, 'trap-free replay K=' + K);
ck(saw0at1k, 'still room-0 at f=1000');
ck(exitF >= WIN0 && exitF <= WIN1, 'room-1 exit 6D 00->01 in [' + WIN0 + ',' + WIN1 + '] got f=' + exitF + ' sc=' + (exitSc >= 0 ? exitSc.toString(16) : 'n/a'));
ck(nz > 1000, 'video-nonblank at f=8490 nz=' + nz + ' ' + sawPx);
console.log('exit-frame=' + exitF + ' exit-scroll=' + (exitSc >= 0 ? exitSc.toString(16) : 'n/a'));
console.log(fail ? 'RESULT FAIL' : 'RESULT ALL-GREEN');
process.exit(fail);
