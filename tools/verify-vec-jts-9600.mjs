// verify-vec-jts-9600.mjs: JTS p46 later-stage NMI-JSR vector 9600 proof.
// Usage (cwd = frontend/, device-only: needs build/jts-rom.nes):
//   node --stack-size=65536 tools/verify-vec-jts-9600.mjs
// Context: post-91CE the wasm p46 + jtsc2-tape run trapped b7_L9600 at
// f1416. Fixed-bank NMI code b7_entry_C1FC sets A=1, JSR LC6ED
// (bank1-mapped), then JSR $9600 (ret $C211): a direct-JSR site, not a
// $0000-vector. Routine is bank1 code (ROM prg1+0x1600): 9600-9641
// dispatch/wait-loop family, helper 986C-98AB (tables 98AC/98B2), helper
// A179-A19F (0180-table loop via A141). Lifted in jts-recomp 05bb515
// (tools/lift/wp_9600.py); link rewrites the b7_L9600 stub to win_9600 ->
// b1_entry_9600 when swbank==prg1.
// Suite pins the lifted bodies plus provider plus the transplant proof:
// stock trap-free, p46-only trap-free to 1600 (past old 9600 point at
// f1416), determinism x2, and the p46 snap differs from stock.
import { readFileSync } from "fs";
const FE = process.cwd();
const rom = new Uint8Array(readFileSync(FE + "/build/jts-rom.nes"));
const prg0 = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync(FE + "/build/jts.wasm");
let pass = 0, fail = 0;
const ck = (n, c, x) => { if (c) { pass++; console.log("PASS " + n); } else { fail++; console.log("FAIL " + n + (x ? " :: " + x : "")); } };
const src = readFileSync(FE + "/../jts-recomp/build/engine/combined.c", "utf8");
ck("9600 direct site kept", src.indexOf("b7_L9600();") >= 0);
ck("lifted 9600 present", src.indexOf("b1_entry_9600(void) {") >= 0);
ck("lifted 9600 loop present", src.indexOf("b1_L960B(void) {") >= 0);
ck("lifted 986C present", src.indexOf("b1_entry_986C(void) {") >= 0);
ck("lifted A179 present", src.indexOf("b1_entry_A179(void) {") >= 0);
ck("win_9600 provider", src.indexOf("win_9600(void)") >= 0 && src.indexOf("b1_entry_9600(); return;") >= 0);
function tape() {
  const t = new Uint8Array(8192);
  for (let f = 240; f < 252; f++) t[f] = 8;
  for (let f = 900; f < 912; f++) t[f] = 8;
  for (let f = 940; f < 8192; f++) t[f] = 128;
  return t;
}
const B7T = [0x127B, 0x1291, 0x12A7, 0x12BD, 0x12D3];
function transplantP46(prg) {
  const q = prg.slice();
  for (const t of B7T) { q[7 * 16384 + t] = prg[7 * 16384 + t + 2]; q[7 * 16384 + t + 1] = prg[7 * 16384 + t + 3]; }
  q[2 * 16384 + 0x10FE] = prg[2 * 16384 + 0x10FE + 2];
  q[2 * 16384 + 0x10FF] = prg[2 * 16384 + 0x10FF + 2];
  return q;
}
async function run(prgBuf, frames) {
  const inst = (await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => {
    framesDone = f;
    if (f + 1 >= frames) throw new Error("STOP");
  } } })).instance;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(tape(), ex.jts_tape_ptr());
  mem.set(prgBuf, ex.jts_stage_ptr()); ex.jts_load_prg();
  mem.set(chr, ex.jts_stage_ptr()); ex.jts_load_chr();
  let trapped = ""; let framesDone = -1;
  try { ex.jts_boot(); } catch (e) {
    if (e.message !== "STOP") {
      try {
        const np = ex.jts_trap_namep();
        const m2 = new Uint8Array(ex.memory.buffer);
        let s = "";
        for (let i = np; m2[i] && i < np + 64; i++) s += String.fromCharCode(m2[i]);
        trapped = s;
      } catch (e2) { trapped = "trap?"; }
    }
  }
  ex.jts_snap();
  const sp = ex.jts_stage_ptr();
  const snap = Buffer.from(new Uint8Array(ex.memory.buffer).slice(sp, sp + 4160));
  return { snap, trap: trapped === "" ? ex.jts_trap_flag() : 1, trapped, frames: framesDone };
}
const ndiff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++; return n; };
const stock = await run(prg0, 1600);
ck("stock trap-free", stock.trap === 0, stock.trapped);
const p46 = transplantP46(prg0);
const a = await run(p46, 1600);
const b = await run(p46, 1600);
ck("p46-only trap-free to 1600 (past old 9600 point f1416)", a.trap === 0 && a.frames === 1599, a.trapped + " f=" + a.frames);
ck("p46 determinism x2", ndiff(a.snap, b.snap) === 0);
ck("p46 executes (differs from stock)", ndiff(stock.snap, a.snap) > 0, "diff=" + ndiff(stock.snap, a.snap));
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
if (fail) process.exit(1);
