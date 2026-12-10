// verify-ngacts.mjs: NG act map + death/checkpoint/return rules (area system v2 follow-up).
// Model: src/pack/ngarea.js header (act/stage table). Live: h21 room-1 replay on
// build/ng.wasm; forced $6D visits + death-return paths, trap-free, det x2.
// Units: AF2C golden + act ends (statics) | minus-1 rule (5,12) | act-6 checkpoint
// (19,20) | DIRECT77 same-room branch (21) | arena lock (7,12) | idle/hp-independence (12).
import { readFileSync } from 'fs';
import { NGAREA_T_SUB, NGAREA_T_AD50, NGAREA_T_AD80, NGAREA_T_ADB0, NGAREA_T_ADE0 } from "../src/pack/ngarea.js";
const R = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/";
const D = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe";
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? " " + extra : "")); if (!ok) fail = 1; };
const hx = n => n.toString(16).padStart(2, "0");
const hex = u8 => [...u8].map(hx).join("");
const AF2C_GOLD = "00010206090a0b0c0d10111516171b222324292d2e2f";
const ENDS_SUBS = [1, 9, 12, 21, 34, 47];
for (const fn of ["ng-usa.nes", "ng-redux-v1.nes"]) {
  const rom = new Uint8Array(readFileSync(R + fn));
  const b0 = rom.slice(16, 16 + 16384);
  ck(hex(b0.slice(NGAREA_T_SUB, NGAREA_T_SUB + 22)) === AF2C_GOLD, fn + "-af2c-golden");
  const ends = [1, 4, 7, 11, 15, 21].map(i => b0[NGAREA_T_SUB + i]);
  ck(JSON.stringify(ends) === JSON.stringify(ENDS_SUBS), fn + "-act-ends", JSON.stringify(ends));
}
const raw = readFileSync(D + "/frontend/work/ng-room1-h21.pads.b64", "utf8").trim();
let pads = new Uint8Array(Buffer.from(raw, "base64"));
{ const KS = -3, sp = new Uint8Array(pads.length); for (let i = 0; i < sp.length; i++) { const t = i + KS; sp[i] = (t >= 0 && t < pads.length) ? pads[t] : 0; } pads = sp; }
const rom = new Uint8Array(readFileSync(R + "ng-usa.nes"));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync("build/ng.wasm");
const mod = await WebAssembly.compile(bytes);
const gcNow = () => { if (global.gc) global.gc(); };
async function runForce(A, K, mode, snapFrames) {
  let inst, trap = 0;
  const areas = [], livesEv = [], snaps = {};
  let l6d = -1, l6e = -1, lLives = -1;
  const p = await WebAssembly.instantiate(mod, { env: { host_frame: f => {
    const ex = inst.exports, g = a => ex.ng_ram_rd(a);
    if (f >= 8920 && f <= 8945) ex.ng_ram_wr(0x6D, A);
    if (mode === "direct" && f === 9205) ex.ng_ram_wr(0x77, g(0x77) & 0x7F);
    if (f >= 8946) {
      const lives = g(0x76), hp = g(0x65);
      if (mode === "idle") { ex.ng_set_pad(0); if (hp < 200) ex.ng_ram_wr(0x65, 255); }
      else {
        let pad = 0;
        if (lives === 255) { if ((f % 24) < 12) pad = 0x08; }
        else { pad = 0x80; if ((f % 60) < 12) pad |= 0x01; if ((f % 45) < 3) pad |= 0x02; if (mode === "direct" && hp < 1) ex.ng_ram_wr(0x65, 1); }
        ex.ng_set_pad(pad);
      }
    }
    const s6d = g(0x6D), s6e = g(0x6E), lives = g(0x76);
    if (f >= 8900 && (s6d !== l6d || s6e !== l6e)) { areas.push([f, s6d, s6e]); l6d = s6d; l6e = s6e; }
    if (f >= 8900) {
      if (lLives === -1) lLives = lives;
      else if (lives !== lLives) { livesEv.push([f, lLives, lives, g(0x65)]); lLives = lives; }
    }
    if (snapFrames.includes(f)) snaps[f] = { a: s6d, s: s6e, h8a: g(0x8A), z3: g(3), z4: g(4), sc: g(0x51) | (g(0x52) << 8), hp: g(0x65), lives, c8: g(0x8C) };
    if (f + 1 >= K) throw new Error("STOP");
  } } });
  inst = p;
  const ex = inst.exports;
  const mem0 = new Uint8Array(ex.memory.buffer);
  mem0.set(pads, ex.ng_tape_ptr());
  mem0.set(prg, ex.ng_stage_ptr()); ex.ng_load_prg();
  mem0.set(chr, ex.ng_stage_ptr()); ex.ng_load_chr();
  try { ex.ng_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  trap = ex.ng_trap_flag();
  return { areas, livesEv, snaps, trap };
}
const noF = a => a.map(e => [e[1], e[2]]);
const evNoF = a => a.map(e => [e[1], e[2], e[3]]);
const key = r => JSON.stringify({ a: noF(r.areas), e: evNoF(r.livesEv), s: r.snaps });
for (const [A, sub, ps] of [[5, 10, 9], [12, 22, 21]]) {
  const r1 = await runForce(A, 9350, "walk", [9300]);
  const r2 = await runForce(A, 9350, "walk", [9300]);
  ck(r1.trap === 0 && r2.trap === 0, "m1-" + A + " trap-free");
  ck(key(r1) === key(r2), "m1-" + A + " deterministic");
  ck(JSON.stringify(noF(r1.areas)) === JSON.stringify([[0,0],[1,1],[A,1],[A,sub],[A-1,ps]]), "m1-" + A + " areas", JSON.stringify(noF(r1.areas)));
  ck(JSON.stringify(evNoF(r1.livesEv)) === JSON.stringify([[1,0,16]]), "m1-" + A + " lives", JSON.stringify(evNoF(r1.livesEv)));
  const s = r1.snaps[9300];
  ck(s.a === A - 1 && s.s === ps && s.lives === 0, "m1-" + A + " final", JSON.stringify(s));
  gcNow();
}
for (const [A, sub] of [[19, 45], [20, 46]]) {
  const r1 = await runForce(A, 10100, "walk", [9600, 10000]);
  const r2 = await runForce(A, 10100, "walk", [9600, 10000]);
  ck(r1.trap === 0 && r2.trap === 0, "cp-" + A + " trap-free");
  ck(key(r1) === key(r2), "cp-" + A + " deterministic");
  ck(JSON.stringify(noF(r1.areas)) === JSON.stringify([[0,0],[1,1],[A,1],[A,sub],[16,35]]), "cp-" + A + " areas", JSON.stringify(noF(r1.areas)));
  const s = r1.snaps[10000];
  ck(s.a === 16 && s.s === 35 && s.lives === 2, "cp-" + A + " checkpoint", JSON.stringify(s));
  gcNow();
}
{
  const r1 = await runForce(21, 10300, "direct", [9600, 10200]);
  const r2 = await runForce(21, 10300, "direct", [9600, 10200]);
  ck(r1.trap === 0 && r2.trap === 0, "d77 trap-free");
  ck(key(r1) === key(r2), "d77 deterministic");
  ck(r1.areas.every(e => !(e[0] > 8946 && e[0] < 10000) || (e[1] === 21 && e[2] === 47)), "d77 same-room", JSON.stringify(noF(r1.areas)));
  const s = r1.snaps[9600];
  ck(s.a === 21 && s.s === 47 && s.lives === 0 && s.hp < 16, "d77 combat", JSON.stringify(s));
  const s2 = r1.snaps[10200];
  ck(s2.a === 16 && s2.s === 35 && s2.lives === 2, "d77 checkpoint", JSON.stringify(s2));
  gcNow();
}
{
  const r1 = await runForce(8, 10800, "walk", [9600, 10000, 10600]);
  const r2 = await runForce(8, 10800, "walk", [9600, 10000, 10600]);
  ck(r1.trap === 0 && r2.trap === 0, "arena trap-free");
  ck(key(r1) === key(r2), "arena deterministic");
  ck(JSON.stringify(noF(r1.areas)) === JSON.stringify([[0,0],[1,1],[8,1],[8,13],[7,12],[6,11]]), "arena areas", JSON.stringify(noF(r1.areas)));
  const a = r1.snaps[9600], b = r1.snaps[10000];
  ck(a.a === 7 && a.s === 12 && a.sc === 0 && a.lives === 0, "arena lock9600", JSON.stringify(a));
  ck(b.a === 7 && b.s === 12 && b.sc === 0 && b.lives === 0, "arena lock10000", JSON.stringify(b));
  const c = r1.snaps[10600];
  ck(c.a === 6 && c.s === 11 && c.lives === 2, "arena fallthrough", JSON.stringify(c));
  gcNow();
}
{
  const r1 = await runForce(12, 10500, "idle", [10000]);
  const r2 = await runForce(12, 10500, "idle", [10000]);
  ck(r1.trap === 0 && r2.trap === 0, "idle trap-free");
  ck(key(r1) === key(r2), "idle deterministic");
  ck(JSON.stringify(noF(r1.areas)) === JSON.stringify([[0,0],[1,1],[12,1],[12,22],[11,21],[10,17]]), "idle areas", JSON.stringify(noF(r1.areas)));
  ck(JSON.stringify(evNoF(r1.livesEv)) === JSON.stringify([[1,0,255],[0,2,255]]), "idle lives", JSON.stringify(evNoF(r1.livesEv)));
  const s = r1.snaps[10000];
  ck(s.a === 10 && s.s === 17 && s.lives === 2 && s.hp === 255 && s.c8 !== 0, "idle presenter", JSON.stringify(s));
  gcNow();
}
// ---- act-5 end: force-16 -> (15,34) hyper-lethal, falls through to (14,27) ----
{
  const r1 = await runForce(16, 9600, "walk", [9300, 9400, 9440, 9480, 9491, 9550]);
  const r2 = await runForce(16, 9600, "walk", [9300, 9400, 9440, 9480, 9491, 9550]);
  ck(r1.trap === 0 && r2.trap === 0, "a5end trap-free");
  ck(key(r1) === key(r2), "a5end deterministic");
  ck(JSON.stringify(noF(r1.areas)) === JSON.stringify([[0,0],[1,1],[16,1],[16,35],[15,34],[14,27]]), "a5end areas", JSON.stringify(noF(r1.areas)));
  ck(JSON.stringify(evNoF(r1.livesEv)) === JSON.stringify([[1,0,16],[0,2,16]]), "a5end lives", JSON.stringify(evNoF(r1.livesEv)));
  const s = r1.snaps[9400];
  ck(s.a === 15 && s.s === 34 && s.lives === 0 && s.c8 === 16 && s.z3 === 176 && s.z4 === 0, "a5end lethal", JSON.stringify(s));
  const f1 = r1.snaps[9300], f2 = r1.snaps[9480];
  ck(f1.a === 15 && f1.s === 34 && f1.lives === 0 && f1.c8 === 16 && f1.z3 === 176 && f1.z4 === 0, "a5end frozen9300", JSON.stringify(f1));
  const f3 = r1.snaps[9440];
  ck(f3.a === 15 && f3.s === 34 && f3.lives === 0 && f3.c8 === 16, "a5end frozen9440", JSON.stringify(f3));
  const f4 = r1.snaps[9480];
  ck(f4.a === 15 && f4.s === 34 && f4.lives === 0 && f4.c8 === 0 && f4.hp === 16, "a5end thawed9480", JSON.stringify(f4));
  const f5 = r1.snaps[9491];
  ck(f5.a === 14 && f5.s === 27 && f5.lives === 2 && f5.h8a === 248, "a5end fuse", JSON.stringify(f5));
  const t = r1.snaps[9550];
  ck(t.a === 14 && t.s === 27 && t.lives === 2, "a5end fallthrough", JSON.stringify(t));
  gcNow();
}
// ---- autoscroll-pit: force-13 idle -> genuine (12,22) drifts input-free, real hit, DIRECT-branch fall death ----
{
  const r1 = await runForce(13, 10500, "idle", [10000]);
  const r2 = await runForce(13, 10500, "idle", [10000]);
  ck(r1.trap === 0 && r2.trap === 0, "scrollfall trap-free");
  ck(key(r1) === key(r2), "scrollfall deterministic");
  ck(JSON.stringify(noF(r1.areas)) === JSON.stringify([[0,0],[1,1],[13,1],[13,23],[12,22]]), "scrollfall areas", JSON.stringify(noF(r1.areas)));
  ck(JSON.stringify(evNoF(r1.livesEv)) === JSON.stringify([[1,0,255],[0,2,255]]), "scrollfall lives", JSON.stringify(evNoF(r1.livesEv)));
  const s = r1.snaps[10000];
  ck(s.a === 12 && s.s === 22 && s.lives === 2 && s.sc !== 0, "scrollfall drifted", JSON.stringify(s));
  gcNow();
}
// ---- $8A driver chain: EB7B ramp + LD5BD fuse + E3B4 gates + $77/$84 gating (all det x2) ----
async function runDriver(force, K, snapFrames) {
  let inst, trap = 0;
  const areas = [], livesEv = [], snaps = {};
  let l6d = -1, l6e = -1, lLives = -1;
  const p = await WebAssembly.instantiate(mod, { env: { host_frame: f => {
    const ex = inst.exports, g = a => ex.ng_ram_rd(a);
    if (f >= 8920 && f <= 8945) ex.ng_ram_wr(0x6D, 16);
    if (f >= 8946) { ex.ng_set_pad(0); if (g(0x65) < 200 && !(force === "hp0" && f >= 9460 && f <= 9479)) ex.ng_ram_wr(0x65, 255); }
    if (f >= 9460 && f <= 9479) {
      if (force === "b87" || force === "c77b87") { if (g(0x8B) !== 0x80) ex.ng_ram_wr(0x8B, 0x80); }
      if (force === "g63" || force === "c77g63") { if (g(0x63) !== 255) ex.ng_ram_wr(0x63, 255); }
      if (force === "clr84") ex.ng_ram_wr(0x84, g(0x84) & 0xFB);
      if (force === "clr77" || force === "c77b87" || force === "c77g63") ex.ng_ram_wr(0x77, g(0x77) & 0x7F);
      if (force === "hp0") { if (g(0x65) !== 0) ex.ng_ram_wr(0x65, 0); }
    }
    const s6d = g(0x6D), s6e = g(0x6E), lives = g(0x76);
    if (f >= 8900 && (s6d !== l6d || s6e !== l6e)) { areas.push([f, s6d, s6e]); l6d = s6d; l6e = s6e; }
    if (f >= 8900) {
      if (lLives === -1) lLives = lives;
      else if (lives !== lLives) { livesEv.push([f, lLives, lives, g(0x65)]); lLives = lives; }
    }
    if (snapFrames.includes(f)) snaps[f] = { a: s6d, s: s6e, h8a: g(0x8A), h8b: g(0x8B), h63: g(0x63), h77: g(0x77), h84: g(0x84), lives, hp: g(0x65) };
    if (f + 1 >= K) throw new Error("STOP");
  } } });
  inst = p;
  const ex = inst.exports;
  const mem0 = new Uint8Array(ex.memory.buffer);
  mem0.set(pads, ex.ng_tape_ptr());
  mem0.set(prg, ex.ng_stage_ptr()); ex.ng_load_prg();
  mem0.set(chr, ex.ng_stage_ptr()); ex.ng_load_chr();
  try { ex.ng_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  trap = ex.ng_trap_flag();
  return { areas, livesEv, snaps, trap };
}
{
  const FORCES = ["ctrl", "b87", "g63", "hp0", "clr84", "clr77", "c77b87", "c77g63"];
  const SN = [9459, 9461, 9491, 9512, 9550];
  const R = {};
  for (const mo of FORCES) {
    const r1 = await runDriver(mo, 9620, SN);
    const r2 = await runDriver(mo, 9620, SN);
    R[mo] = r1;
    ck(r1.trap === 0 && r2.trap === 0, "drv-" + mo + " trap-free");
    ck(key(r1) === key(r2), "drv-" + mo + " deterministic");
    gcNow();
  }
  ck(R.b87.snaps[9461].a === 14 && R.b87.snaps[9461].s === 27 && R.b87.snaps[9461].lives === 2, "drv-b87-kill", JSON.stringify(R.b87.snaps[9461]));
  ck(R.g63.snaps[9461].a === 14 && R.g63.snaps[9461].s === 27 && R.g63.snaps[9461].lives === 2, "drv-g63-kill", JSON.stringify(R.g63.snaps[9461]));
  ck(R.hp0.snaps[9461].a === 15 && R.hp0.snaps[9461].s === 34, "drv-hp0-early-no-latch", JSON.stringify(R.hp0.snaps[9461]));
  ck(R.hp0.snaps[9491].a === 14 && R.hp0.snaps[9491].s === 27 && R.hp0.snaps[9491].lives === 2 && R.hp0.snaps[9491].h8a === 248, "drv-hp0-fuse", JSON.stringify(R.hp0.snaps[9491]));
  ck(R.clr84.snaps[9491].a === 15 && R.clr84.snaps[9491].s === 34 && R.clr84.snaps[9491].lives === 0, "drv-clr84-still-there", JSON.stringify(R.clr84.snaps[9491]));
  ck(R.clr84.snaps[9512].a === 14 && R.clr84.snaps[9512].s === 27 && R.clr84.snaps[9512].lives === 2 && R.clr84.snaps[9512].h8a >= 248, "drv-clr84-delayed", JSON.stringify(R.clr84.snaps[9512]));
  ck(R.clr77.snaps[9491].a === 15 && R.clr77.snaps[9491].s === 34 && R.clr77.snaps[9491].lives === 2 && R.clr77.snaps[9491].h8a === 248, "drv-clr77-parked9491", JSON.stringify(R.clr77.snaps[9491]));
  ck(R.clr77.snaps[9550].a === 15 && R.clr77.snaps[9550].s === 34 && R.clr77.snaps[9550].lives === 2 && R.clr77.snaps[9550].h8a === 248, "drv-clr77-parked9550", JSON.stringify(R.clr77.snaps[9550]));
  const lastA = r => noF(r.areas)[noF(r.areas).length - 1];
  const reset02 = r => r.livesEv.some(e => e[1] === 0 && e[2] === 2);
  ck(R.c77b87.snaps[9461].a === 15 && R.c77b87.snaps[9461].s === 34 && R.c77b87.snaps[9461].lives === 2, "drv-c77b87-sameroom", JSON.stringify(R.c77b87.snaps[9461]));
  ck(JSON.stringify(lastA(R.c77b87)) === JSON.stringify([15, 34]) && reset02(R.c77b87), "drv-c77b87-gameover", JSON.stringify([lastA(R.c77b87), R.c77b87.livesEv.map(e => [e[1], e[2]])]));
  ck(R.c77g63.snaps[9461].a === 15 && R.c77g63.snaps[9461].s === 34 && R.c77g63.snaps[9461].lives === 2, "drv-c77g63-sameroom", JSON.stringify(R.c77g63.snaps[9461]));
  ck(JSON.stringify(lastA(R.c77g63)) === JSON.stringify([15, 34]) && reset02(R.c77g63), "drv-c77g63-gameover", JSON.stringify([lastA(R.c77g63), R.c77g63.livesEv.map(e => [e[1], e[2]])]));
  gcNow();
}
// ---- spawn-RE part 1: EAC1 staging + 63 timer + slot7 + f8942 latch (det x2) ----
const AF84_GOLD = "67675f616762636764655f6760605f6766605f676767";
const AFB0_GOLD = "96969696969696969696969696969696969696969696";
const AF00_GOLD = "000000041709040905170e0909131313130e0e161613";
const AF16_GOLD = "08081828283828381868583838484848485858686878";
const AF6E_GOLD = "11122122233132334142434451525354616263646465";
const AF9A_GOLD = "0001ffff02ffff0304ffff05ffff0607ffff08090a0b";
const AD50_GOLD = "2020209b9b9bd05b";
const AD80_GOLD = "d0d0d0e8e8e8c058";
const ADB0_GOLD = "ffff9b9b9bff5b3b";
const ADE0_GOLD = "ffff585858ffe858";
for (const fn of ["ng-usa.nes", "ng-redux-v1.nes"]) {
  const rom = new Uint8Array(readFileSync(R + fn));
  const b0 = rom.slice(16, 16 + 16384);
  ck(hex(b0.slice(0x2F84, 0x2F84 + 22)) === AF84_GOLD, fn + "-af84-golden");
  ck(hex(b0.slice(0x2FB0, 0x2FB0 + 22)) === AFB0_GOLD, fn + "-afb0-golden");
  ck(hex(b0.slice(0x2F00, 0x2F00 + 22)) === AF00_GOLD, fn + "-af00-golden");
  ck(hex(b0.slice(0x2F16, 0x2F16 + 22)) === AF16_GOLD, fn + "-af16-golden");
  ck(hex(b0.slice(0x2F6E, 0x2F6E + 22)) === AF6E_GOLD, fn + "-af6e-golden");
  ck(hex(b0.slice(0x2F9A, 0x2F9A + 22)) === AF9A_GOLD, fn + "-af9a-golden");
  ck(b0[0x2D51] === 0x20 && b0[0x2D52] === 0x20 && b0[0x2D81] === 0xD0, fn + "-ad50e9e0-spots", [b0[0x2D51], b0[0x2D52], b0[0x2D81]].map(x => x.toString(16)).join(","));
  ck(hex(b0.slice(NGAREA_T_AD50, NGAREA_T_AD50 + 8)) === AD50_GOLD, fn + "-ad50-golden");
  ck(hex(b0.slice(NGAREA_T_AD80, NGAREA_T_AD80 + 8)) === AD80_GOLD, fn + "-ad80-golden");
  ck(hex(b0.slice(NGAREA_T_ADB0, NGAREA_T_ADB0 + 8)) === ADB0_GOLD, fn + "-adb0-golden");
  ck(hex(b0.slice(NGAREA_T_ADE0, NGAREA_T_ADE0 + 8)) === ADE0_GOLD, fn + "-ade0-golden");
}
async function runSpawn(A, K, snapFrames, mode) {
  let inst, trap = 0;
  const areas = [], snaps = {};
  let l6d = -1, l6e = -1;
  const p = await WebAssembly.instantiate(mod, { env: { host_frame: f => {
    const ex = inst.exports, g = a => ex.ng_ram_rd(a);
    if (mode !== "nat" && f >= 8920 && f <= 8945) ex.ng_ram_wr(0x6D, A);
    if (mode === "walk" && f >= 8946) { let pad = 0x80; if ((f % 60) < 12) pad |= 0x01; if ((f % 45) < 3) pad |= 0x02; ex.ng_set_pad(pad); if (g(0x65) < 200) ex.ng_ram_wr(0x65, 255); }
    if (mode === "idle" && f >= 8946) { ex.ng_set_pad(0); if (g(0x65) < 200) ex.ng_ram_wr(0x65, 255); }
    const s6d = g(0x6D), s6e = g(0x6E);
    if (f >= 8900 && (s6d !== l6d || s6e !== l6e)) { areas.push([f, s6d, s6e]); l6d = s6d; l6e = s6e; }
    if (snapFrames.includes(f)) snaps[f] = { a: s6d, s: s6e, c2: g(0xC2), h63: g(0x63), h44: g(0x44), h45: g(0x45), h86: g(0x86), h8a: g(0x8A), h59: g(0x59), h5a: g(0x5A), h407: g(0x0407), h77: g(0x77), h79: g(0x79), lives: g(0x76) };
    if (f + 1 >= K) throw new Error("STOP");
  } } });
  inst = p;
  const ex = inst.exports;
  const mem0 = new Uint8Array(ex.memory.buffer);
  mem0.set(pads, ex.ng_tape_ptr());
  mem0.set(prg, ex.ng_stage_ptr()); ex.ng_load_prg();
  mem0.set(chr, ex.ng_stage_ptr()); ex.ng_load_chr();
  try { ex.ng_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  trap = ex.ng_trap_flag();
  return { areas, snaps, trap };
}
const skey = r => JSON.stringify({ a: r.areas.map(e => [e[1], e[2]]), s: r.snaps });
{
  const r1 = await runSpawn(0, 8960, [8919, 8941, 8942], "nat");
  const r2 = await runSpawn(0, 8960, [8919, 8941, 8942], "nat");
  ck(r1.trap === 0 && r2.trap === 0, "sp-entry trap-free");
  ck(skey(r1) === skey(r2), "sp-entry deterministic");
  ck(r1.snaps[8919].a === 1 && r1.snaps[8919].s === 1 && r1.snaps[8919].c2 === 0x67 && r1.snaps[8919].h63 === 0x96 && r1.snaps[8919].h44 === 0 && r1.snaps[8919].h45 === 0x80, "sp-entry-eac1x1", JSON.stringify(r1.snaps[8919]));
  ck(r1.snaps[8941].a === 1 && r1.snaps[8941].s === 1 && r1.snaps[8941].h86 === 0x20 && r1.snaps[8941].c2 === 0x67, "sp-entry-e9e0", JSON.stringify(r1.snaps[8941]));
  ck(r1.snaps[8942].a === 1 && r1.snaps[8942].s === 1 && r1.snaps[8942].c2 === 0x67, "sp-entry-nolatch", JSON.stringify(r1.snaps[8942]));
  gcNow();
}
{
  const r1 = await runSpawn(1, 9230, [8919, 9214], "walk");
  const r2 = await runSpawn(1, 9230, [8919, 9214], "walk");
  ck(r1.trap === 0 && r2.trap === 0, "sp-timer trap-free");
  ck(skey(r1) === skey(r2), "sp-timer deterministic");
  ck(r1.snaps[8919].h63 === 0x96, "sp-timer-staged", JSON.stringify(r1.snaps[8919]));
  ck(r1.snaps[9214].a === 0 && r1.snaps[9214].s === 0 && r1.snaps[9214].h63 === 0x93, "sp-timer-ticked", JSON.stringify(r1.snaps[9214]));
  gcNow();
}
{
  const r1 = await runSpawn(2, 9600, [8942, 9214, 9566], "walk");
  const r2 = await runSpawn(2, 9600, [8942, 9214, 9566], "walk");
  ck(r1.trap === 0 && r2.trap === 0, "sp-c2a2 trap-free");
  ck(skey(r1) === skey(r2), "sp-c2a2 deterministic");
  ck(r1.snaps[8942].a === 2 && r1.snaps[8942].s === 2 && r1.snaps[8942].c2 === 0x67, "sp-c2a2-latch", JSON.stringify(r1.snaps[8942]));
  ck(r1.snaps[9214].c2 === 0x67 && r1.snaps[9566].c2 === 0x67, "sp-c2a2-invariant", JSON.stringify([r1.snaps[9214], r1.snaps[9566]]));
  gcNow();
}
{
  const r1 = await runSpawn(3, 9300, [8942], "walk");
  const r2 = await runSpawn(3, 9300, [8942], "walk");
  ck(r1.trap === 0 && r2.trap === 0, "sp-c2a3 trap-free");
  ck(skey(r1) === skey(r2), "sp-c2a3 deterministic");
  ck(r1.snaps[8942].a === 3 && r1.snaps[8942].s === 6 && r1.snaps[8942].c2 === 0x67 && r1.snaps[8942].h59 === 0x10 && r1.snaps[8942].h5a === 0x01, "sp-c2a3-noeac1", JSON.stringify(r1.snaps[8942]));
  gcNow();
}
{
  const r1 = await runSpawn(16, 9520, [9071, 9433, 9491], "idle");
  const r2 = await runSpawn(16, 9520, [9071, 9433, 9491], "idle");
  ck(r1.trap === 0 && r2.trap === 0, "sp-slot7 trap-free");
  ck(skey(r1) === skey(r2), "sp-slot7 deterministic");
  ck(r1.snaps[9071].h407 === 0x17 && r1.snaps[9071].h77 === 0x80, "sp-slot7-t9071", JSON.stringify(r1.snaps[9071]));
  ck(r1.snaps[9433].h407 === 0x1E && r1.snaps[9433].h77 === 0x80, "sp-slot7-t9433", JSON.stringify(r1.snaps[9433]));
  ck(r1.snaps[9491].h407 === 0x1E && r1.snaps[9491].a === 14 && r1.snaps[9491].s === 27 && r1.snaps[9491].lives === 2, "sp-slot7-frozen", JSON.stringify(r1.snaps[9491]));
  gcNow();
}
{
  const r1 = await runSpawn(4, 9450, [9214, 9405], "walk");
  const r2 = await runSpawn(4, 9450, [9214, 9405], "walk");
  ck(r1.trap === 0 && r2.trap === 0, "sp-c2ret trap-free");
  ck(skey(r1) === skey(r2), "sp-c2ret deterministic");
  ck(r1.snaps[9214].a === 3 && r1.snaps[9214].s === 6 && r1.snaps[9214].c2 === 0x67 && r1.snaps[9214].h63 === 0x93, "sp-c2ret-latch", JSON.stringify(r1.snaps[9214]));
  ck(r1.snaps[9405].a === 3 && r1.snaps[9405].s === 6 && r1.snaps[9405].c2 === 0x61 && r1.snaps[9405].h5a === 0x05 && r1.snaps[9405].h45 === 0x84 && r1.snaps[9405].h63 === 0x96, "sp-c2ret-eac1x3", JSON.stringify(r1.snaps[9405]));
  gcNow();
}
// ---- spawn-RE part 2: f8941/f8942 + mid-frame order + w77 drain (det x2) ----
async function runPce(K, win, force, idle) {
  let inst, trap = 0;
  const p = await WebAssembly.instantiate(mod, { env: { host_frame: f => {
    const ex = inst.exports, g = a => ex.ng_ram_rd(a);
    if (force >= 0 && f >= 8920 && f <= 8945) ex.ng_ram_wr(0x6D, force);
    if (force >= 0 && f >= 8946) {
      if (idle) { ex.ng_set_pad(0); if (g(0x65) < 200) ex.ng_ram_wr(0x65, 255); }
      else { let pad = 0x80; if ((f % 60) < 12) pad |= 0x01; if ((f % 45) < 3) pad |= 0x02; ex.ng_set_pad(pad); if (g(0x65) < 200) ex.ng_ram_wr(0x65, 255); }
    }
    if (f + 1 >= K) throw new Error("STOP");
  } } });
  inst = p;
  const ex = inst.exports;
  ex.ng_pce_win_set(win); ex.ng_pce_reset();
  const mem0 = new Uint8Array(ex.memory.buffer);
  mem0.set(pads, ex.ng_tape_ptr());
  mem0.set(prg, ex.ng_stage_ptr()); ex.ng_load_prg();
  mem0.set(chr, ex.ng_stage_ptr()); ex.ng_load_chr();
  try { ex.ng_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  trap = ex.ng_trap_flag();
  const n = ex.ng_pce_n_get(), ev = [];
  for (let i = 0; i < n; i++) ev.push(ex.ng_pce_pc_get(i).toString(16) + "@" + ex.ng_pce_fr_get(i) + "=" + ex.ng_pce_v_get(i));
  const wn = ex.ng_w77_n_get(), wev = [];
  for (let i = 0; i < wn; i++) wev.push(ex.ng_w77_pc_get(i).toString(16) + "=" + ex.ng_w77_a_get(i).toString(16).padStart(2, "0"));
  return { trap, n, ev, wn, wev };
}
const ORDER_GOLD = [
  "f9441 eb7b,e677,e682,e70b,e725,e765(v16),eff1,f031,e864(v45)",
  "f9442 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v47)",
  "f9443 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v48)",
  "f9444 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v50)",
  "f9445 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v51)",
  "f9446 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v53)",
  "f9447 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v54)",
  "f9448 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v56)",
  "f9449 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v57)",
  "f9450 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v59)",
  "f9451 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v60)",
  "f9452 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v62)",
  "f9453 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v63)",
  "f9454 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v65)",
  "f9455 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v66)",
  "f9456 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v68)",
  "f9457 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v69)",
  "f9458 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v71)",
  "f9459 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v72)",
  "f9460 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v74)",
  "f9461 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v75)",
  "f9462 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v77)",
  "f9463 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v78)",
  "f9464 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v80)",
  "f9465 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v81)",
  "f9466 eb7b,e677,e682,e70b,e725,eff1,f031,e872(v80)",
  "f9467 eb7b,e677,e682,e70b,e725,eff1,f031,e872(v79)",
  "f9468 eb7b,e677,e682,e70b,e725,eff1,f031,e872(v79)",
  "f9469 eb7b,e677,e682,e70b,e725,eff1,f031,e872(v78)",
  "f9470 eb7b,e677,e682,e70b,e725,eff1,f031,e872(v78)",
  "f9471 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v78)",
  "f9472 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v80)",
  "f9473 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v81)",
  "f9474 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v83)",
  "f9475 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v84)",
  "f9476 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v86)",
  "f9477 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v87)",
  "f9478 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v89)",
  "f9479 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v90)",
  "f9480 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v92)",
  "f9481 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v93)",
  "f9482 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v95)",
  "f9483 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v96)",
  "f9484 eb7b,e677,e682,e70b,e725,e765(v16),eff1,f031,e864(v98)",
  "f9485 eb7b,e677,e682,e70b,e725,e765(v16),eff1,f031,e864(v99)",
  "f9486 eb7b,e677,e682,e70b,e725,e765(v16),eff1,f031,e864(v101)",
  "f9487 eb7b,e677,e682,e70b,e725,e765(v16),eff1,f031,e864(v102)",
  "f9488 eb7b,e677,e682,e70b,e725,e765(v16),eff1,f031,e864(v104)",
  "f9489 eb7b,e677,e682,e70b,e725,e765(v16),eff1,f031,e864(v105)",
  "f9490 eb7b,e677,e682,e70b,e725,e765(v16),eff1,f031,e864(v107)",
  "f9491 eb7b,e677,e682,e70b,e725,e765(v16),eff1,f031,e864(v108)",
  "f9492 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v110)",
  "f9493 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v111)",
  "f9494 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v113)",
  "f9495 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v114)",
  "f9496 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v116)",
  "f9497 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v117)",
  "f9498 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v119)",
  "f9499 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v120)",
  "f9500 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v122)",
  "f9501 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v123)",
  "f9502 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v125)",
  "f9503 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v126)",
  "f9504 eb7b,e677,e682,e70b,e725,eff1,f031,e864(v128)",
  "f9505 eb7b,e677,e682,e70b,e725,eff1,f031",
  "f9506 eb7b,e677,e682,e70b,e725,eff1,f031",
  "f9507 eb7b,e677,e682,e70b,e725,eff1,f031",
  "f9508 eb7b,e677,e682,e70b,e725,eff1,f031",
  "f9509 eb7b,e677,e682,e70b,e725,eff1,f031",
  "f9510 eb7b,e677,e682,e70b,e725,eff1,f031",
  "f9511 eb7b,e677,e682,e70b,e725,eff1,f031",
  "f9512 eb7b,e677,e682,e70b,e725,eff1,f031",
  "f9513 eb7b,e677,e682,e70b,e725,eff1,f031",
  "f9514 eb7b,e677,e682,e70b,e725,eff1,f031",
  "f9515 eb7b,e677,e682,e70b,e725,eff1,f031",
  "f9516 eb7b,e677,e682,e70b,e725,eff1,f031",
  "f9517 eb7b,e677,e682,e70b,e725,eff1,f031",
  "f9518 eb7b,e677,e682,e70b,e725,eff1,f031",
  "f9519 eb7b,e677,e682,e70b,e725,eff1,f031",
];
const PCE9_GOLD = "e8a8@8919=0 e8ab@8919=1 e8b5@8919=1 eac1@8919=0 e902@8922=0 e9e0@8941=0 e9f4@8941=0 ea11@8941=32 e8c7@8942=1";
const W77_GOLD = "cca7=80 e3cf=00 d0f9=80 e3cf=00";
{
  const r1 = await runPce(8960, 8850, -1, false);
  const r2 = await runPce(8960, 8850, -1, false);
  ck(r1.trap === 0 && r2.trap === 0, "sp-pce9 trap-free");
  ck(r1.ev.join(" ") === r2.ev.join(" "), "sp-pce9 deterministic");
  ck(r1.ev.join(" ") === PCE9_GOLD, "sp-pce9 exact-9", r1.ev.join(" "));
  gcNow();
}
{
  const r1 = await runPce(9520, 9441, -1, false);
  const r2 = await runPce(9520, 9441, -1, false);
  ck(r1.trap === 0 && r2.trap === 0, "sp-pce-order trap-free");
  ck(r1.n === r2.n && r1.ev.join(" ") === r2.ev.join(" "), "sp-pce-order deterministic");
  const byFr = {};
  for (const s of r1.ev) {
    const at = s.indexOf("@");
    const eq = s.indexOf("=");
    const pc = s.slice(0, at);
    const fr = s.slice(at + 1, eq);
    const v = s.slice(eq + 1);
    const tok = v === "0" ? pc : pc + "(v" + v + ")";
    if (!byFr[fr]) byFr[fr] = [];
    byFr[fr].push(tok);
  }
  const seq = Object.keys(byFr).sort((a, b) => a - b).map(fr => "f" + fr + " " + byFr[fr].join(","));
  ck(seq.length === 79, "sp-pce-order exact-79-frames", "" + seq.length);
  ck(JSON.stringify(seq) === JSON.stringify(ORDER_GOLD), "sp-pce-order exact-sequence");
  gcNow();
}
{
  const r1 = await runPce(9520, 99999, 16, true);
  const r2 = await runPce(9520, 99999, 16, true);
  ck(r1.trap === 0 && r2.trap === 0, "sp-pce-w77 trap-free");
  ck(r1.wev.join(" ") === r2.wev.join(" "), "sp-pce-w77 deterministic");
  ck(r1.wev.join(" ") === W77_GOLD, "sp-pce-w77 exact-4", r1.wev.join(" "));
  gcNow();
}
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
