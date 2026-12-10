// verify-ng-tas.mjs: NG long-replay (TAS-kind) proof on build/ng.wasm.
// Replays frontend/work/ng-room1-h21.pads.b64 (h21 entry phase, room-1 exit
// ~f8919) to K=27000: trap-free + det-x2 + exit-window + room-1 entry +
// intro-death/checkpoint-return + game-over/title-idle-tail pins +
// lives-path pins (E3C9/$77 dispatch, LE409 respawn staging vs
// LE438-direct game-over latch, 4-event AFC6 log). Mirrors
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
  let L1 = null, d2f = -1, d2s77 = -1, r2 = -1, r2s77 = -1, r2s64 = -1;
  let D3 = -1, G = -1, gHp = -1, gD = -1, gE = -1, gS64 = -1;
  const stages = []; let slast = 0;
  const p = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
    const ex = inst.exports;
    const g = a => ex.ng_ram_rd(a);
    const d = g(0x6D), e = g(0x6E), lives = g(0x76), hp = g(0x65);
    const n = ex.ng_afc6_n_get();
    while (slast < n) { stages.push([f, ex.ng_afc6_pc_get(slast), ex.ng_afc6_x_get(slast), ex.ng_afc6_a_get(slast)]); slast++; }
    if (exitF < 0 && f > 1000 && d === 1) { exitF = f; exitSc = g(0x51) | (g(0x52) << 8); entryLives = lives; }
    if (exitF >= 0 && f >= exitF && f <= exitF + 300 && d === 1 && e === 1) entry11 = true;
    if (exitF >= 0 && f > exitF && d === 1 && hp === 0xFF) { deathFF = true; if (d2f < 0) { d2f = f; d2s77 = g(0x77); } }
    if (deathFF && !retCKPT && d === 0 && hp === 16 && lives === entryLives - 1) { retCKPT = true; r2 = f; r2s77 = g(0x77); r2s64 = g(0x64); }
    if (L1 === null && f > 1000 && f < 9000 && lives === 1) L1 = { f, hp, d, e, s77: g(0x77), s64: g(0x64) };
    if (r2 >= 0 && D3 < 0 && f > r2 && hp === 0 && lives === 0) D3 = f;
    if (D3 >= 0 && G < 0 && f > D3 && lives === 2) { G = f; gHp = hp; gD = d; gE = e; gS64 = g(0x64); }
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
  return { tel, exitF, exitSc, entryLives, entry11, deathFF, retCKPT, L1, d2f, d2s77, r2, r2s77, r2s64, D3, G, gHp, gD, gE, gS64, stages, trap: ex.ng_trap_flag() };
}
const a = await run();
const b = await run();
const liv = r => JSON.stringify([r.L1, r.stages, r.d2f, r.d2s77, r.r2, r.r2s77, r.r2s64, r.D3, r.G, r.gHp, r.gD, r.gE, r.gS64]);
ck(a.trap === 0 && b.trap === 0, 'trap-free TAS K=' + K);
ck(a.exitF >= WIN0 && a.exitF <= WIN1, 'room-1 exit 6D 00->01 in [' + WIN0 + ',' + WIN1 + '] got f=' + a.exitF + ' sc=' + (a.exitSc >= 0 ? a.exitSc.toString(16) : 'n/a'));
ck(JSON.stringify(a.tel) === JSON.stringify(b.tel), 'tas deterministic x2', 'samples=' + a.tel.length);
ck(a.entry11, 'room-1 entry 6D=1/6E=1 post-exit', 'entryLives=' + a.entryLives);
ck(a.deathFF, 'room-1 intro death hp=ff');
ck(a.retCKPT, 'checkpoint return 6D=0 lives-1 hp=16', 'entryLives=' + a.entryLives);
ck(a.L1 && a.L1.hp === 16 && a.L1.d === 0 && a.L1.e === 0 && (a.L1.s77 & 0x80) === 0, 'lives d1 same-room latch lives2->1', JSON.stringify(a.L1));
ck(a.stages.length >= 2 && a.stages[1][1] === 0xE429 && a.stages[1][2] === 0 && a.stages[1][3] === 3 && a.stages[1][0] > a.L1.f && a.stages[1][0] <= a.L1.f + 300, 'lives d1 respawn stages (0,3)', JSON.stringify(a.stages[1]));
ck(a.d2s77 === 128, 'lives d2 room-changed flag', 's77@f' + a.d2f + '=' + a.d2s77);
ck(a.r2 > 0 && a.r2s77 === 0 && a.r2s64 === 13, 'lives d2 checkpoint relatch', 'f=' + a.r2);
ck(a.stages.length >= 4 && a.stages[3][1] === 0xE429 && a.stages[3][2] === 0 && a.stages[3][3] === 3 && a.stages[3][0] > a.r2 && a.stages[3][0] <= a.r2 + 300, 'lives d2 respawn stages (0,3)', JSON.stringify(a.stages[3]));
ck(a.D3 > 0 && a.G > a.D3 && a.gHp === 16 && a.gD === 0 && a.gE === 0 && a.gS64 === 0, 'lives gameover reset lives0->2', 'D3=' + a.D3 + ' G=' + a.G);
ck(a.stages.length === 5 && a.stages[4][1] === 0xE511 && a.stages[4][2] === 0 && a.stages[4][3] === 3 && a.stages[4][0] > 26000, 'lives tail area-load E511 (0,3)', JSON.stringify(a.stages[4]));
ck(a.stages[3][0] < 10000 && a.stages[4][0] > 26000, 'lives gameover window stages nothing', 'gap=' + a.stages[3][0] + '->' + a.stages[4][0]);
ck(liv(a) === liv(b), 'lives det-x2', 'events=' + a.stages.length);
const tail = a.tel.filter(t => t[0] >= 13000);
ck(tail.length > 0 && tail.every(t => t[1] === 0 && t[2] === 0 && t[4] === 2 && t[5] === 16), 'title-idle tail frozen', 'n=' + tail.length);
const end = a.tel[a.tel.length - 1];
ck(end[0] === 26500, 'telemetry full length', JSON.stringify(end));
console.log('exit-frame=' + a.exitF + ' exit-scroll=' + (a.exitSc >= 0 ? a.exitSc.toString(16) : 'n/a') + ' entryLives=' + a.entryLives + ' end=' + JSON.stringify(end));
console.log(fail ? 'RESULT FAIL' : 'RESULT ALL-GREEN');
process.exit(fail ? 1 : 0);
