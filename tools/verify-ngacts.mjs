// verify-ngacts.mjs: NG act map + death/checkpoint/return rules (area system v2 follow-up).
// Model: src/pack/ngarea.js header (act/stage table). Live: h21 room-1 replay on
// build/ng.wasm; forced $6D visits + death-return paths, trap-free, det x2.
// Units: AF2C golden + act ends (statics) | minus-1 rule (5,12) | act-6 checkpoint
// (19,20) | DIRECT77 same-room branch (21) | arena lock (7,12) | idle/hp-independence (12).
import { readFileSync } from 'fs';
import { NGAREA_T_SUB } from "../src/pack/ngarea.js";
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
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
