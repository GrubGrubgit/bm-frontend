// verify-ng-tas.mjs: NG long-replay (TAS-kind) proof on build/ng.wasm.
// Replays frontend/work/ng-room1-h21.pads.b64 (h21 entry phase, room-1 exit
// ~f8919) to K=27000: trap-free + det-x2 + exit-window + room-1 entry +
// intro-death/checkpoint-return + game-over/title-idle-tail pins. Mirrors
// the FQ TAS-70k / JTS TAS-8k discipline (long deterministic gameplay).
import { readFileSync } from 'fs';
const D = '/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe';
const raw = readFileSync(D + '/frontend/work/ng-room1-h21.pads.b64', 'utf8').trim();
let pads = new Uint8Array(Buffer.from(raw, 'base64'));
{ const KS = -3, sp = new Uint8Array(pads.length); for (let i = 0; i < sp.length; i++) { const t = i + KS; sp[i] = (t >= 0 && t < pads.length) ? pads[t] : 0; } pads = sp; }
const rom = new Uint8Array(readFileSync(D + '/work/roms-new/ng-usa.nes'));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync('build/ng.wasm');
const K = 27000, WIN0 = 8500, WIN1 = 9500;
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' ' + extra : '')); if (!ok) fail = 1; };
ck(pads.length === 131072, 'replay length 131072 got=' + pads.length);
async function run() {
  let inst;
  const tel = [];
  let exitF = -1, exitSc = -1, entryLives = -1;
  let entry11 = false, deathFF = false, retCKPT = false;
  const p = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
    const ex = inst.exports;
    const g = a => ex.ng_ram_rd(a);
    const d = g(0x6D), e = g(0x6E), lives = g(0x76), hp = g(0x65);
    if (exitF < 0 && f > 1000 && d === 1) { exitF = f; exitSc = g(0x51) | (g(0x52) << 8); entryLives = lives; }
    if (exitF >= 0 && f >= exitF && f <= exitF + 300 && d === 1 && e === 1) entry11 = true;
    if (exitF >= 0 && f > exitF && d === 1 && hp === 0xFF) deathFF = true;
    if (deathFF && !retCKPT && d === 0 && hp === 16 && lives === entryLives - 1) retCKPT = true;
    if (f % 500 === 0) tel.push([f, d, e, g(0x51) | (g(0x52) << 8), lives, hp]);
    if (f + 1 >= K) throw new Error('STOP');
  } } });
  inst = p.instance;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(pads, ex.ng_tape_ptr());
  mem.set(prg, ex.ng_stage_ptr()); ex.ng_load_prg();
  mem.set(chr, ex.ng_stage_ptr()); ex.ng_load_chr();
  try { ex.ng_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  return { tel, exitF, exitSc, entryLives, entry11, deathFF, retCKPT, trap: ex.ng_trap_flag() };
}
const a = await run();
const b = await run();
ck(a.trap === 0 && b.trap === 0, 'trap-free TAS K=' + K);
ck(a.exitF >= WIN0 && a.exitF <= WIN1, 'room-1 exit 6D 00->01 in [' + WIN0 + ',' + WIN1 + '] got f=' + a.exitF + ' sc=' + (a.exitSc >= 0 ? a.exitSc.toString(16) : 'n/a'));
ck(JSON.stringify(a.tel) === JSON.stringify(b.tel), 'tas deterministic x2', 'samples=' + a.tel.length);
ck(a.entry11, 'room-1 entry 6D=1/6E=1 post-exit', 'entryLives=' + a.entryLives);
ck(a.deathFF, 'room-1 intro death hp=ff');
ck(a.retCKPT, 'checkpoint return 6D=0 lives-1 hp=16', 'entryLives=' + a.entryLives);
const tail = a.tel.filter(t => t[0] >= 13000);
ck(tail.length > 0 && tail.every(t => t[1] === 0 && t[2] === 0 && t[4] === 2 && t[5] === 16), 'title-idle tail frozen', 'n=' + tail.length);
const end = a.tel[a.tel.length - 1];
ck(end[0] === 26500, 'telemetry full length', JSON.stringify(end));
console.log('exit-frame=' + a.exitF + ' exit-scroll=' + (a.exitSc >= 0 ? a.exitSc.toString(16) : 'n/a') + ' entryLives=' + a.entryLives + ' end=' + JSON.stringify(end));
console.log(fail ? 'RESULT FAIL' : 'RESULT ALL-GREEN');
process.exit(fail ? 1 : 0);
