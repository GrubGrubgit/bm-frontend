// verify-vec-jts-91ce.mjs: JTS p46 later-stage vector 91CE proof.
// Usage (cwd = frontend/, device-only: needs build/jts-rom.nes):
//   node --stack-size=65536 tools/verify-vec-jts-91ce.mjs
// Context: post-80D1 the p46-transplant + jtsc2-tape run trapped b7_L91CE
// (nmi_pc=C4F5 wall=1190). The $0000-vector $91CE arrives via fixed-bank
// C4DE table read (LC50E+Y) then JMP ($0000); the C4F5 site is bank6-mapped
// ($06 via LC6ED), so the routine is bank6 code (ROM prg6+0x11CE). Head
// 91CE-91EB is new (JSR A412 / LDA 01 / BNE 91EC / DEC 1A / BEQ 91E5 /
// LDA 1A / CMP 30 / BNE 91EC / JSR A3F8 / JMP 91EC / 91E5: LDA 60 / STA 1A /
// JSR 86B2, falls into 91EC); tail 91EC-9225 pre-lifted (b6_entry_91EC +
// b6_L920A). Lifted in jts-recomp 8a6aa51 (tools/lift/wp_91ce.py); link
// rewrites the b7_L91CE vec-case stub to win_91CE -> b6_entry_91CE when
// swbank==prg6 (no vec-case edit, 80D1 precedent).
// Suite pins the lifted head plus provider plus the transplant proof:
// stock trap-free, p46-only trap-free to 1500 (past old 91CE wall 1190),
// determinism x2, and the p46 snap differs from stock (path executes).
import { readFileSync } from "fs";
const FE = process.cwd();
const rom = new Uint8Array(readFileSync(FE + "/build/jts-rom.nes"));
const prg0 = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync(FE + "/build/jts.wasm");
let pass = 0, fail = 0;
const ck = (n, c, x) => { if (c) { pass++; console.log("PASS " + n); } else { fail++; console.log("FAIL " + n + (x ? " :: " + x : "")); } };
const src = readFileSync(FE + "/../jts-recomp/build/engine/combined.c", "utf8");
ck("vec case kept", src.indexOf("case 0x91CE: b7_L91CE(); break;") >= 0);
ck("lifted 91CE head present", src.indexOf("b6_entry_91CE(void) {") >= 0);
ck("lifted 91E5 branch present", src.indexOf("b6_L91E5(void) {") >= 0);
ck("pre-lifted tail kept", src.indexOf("b6_entry_91EC(void) {") >= 0 && src.indexOf("b6_L920A(void) {") >= 0);
ck("win_91CE provider", src.indexOf("win_91CE(void)") >= 0 && src.indexOf("b6_entry_91CE(); return;") >= 0);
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
const stock = await run(prg0, 1500);
ck("stock trap-free", stock.trap === 0, stock.trapped);
const p46 = transplantP46(prg0);
const a = await run(p46, 1500);
const b = await run(p46, 1500);
ck("p46-only trap-free to 1500 (past old 91CE wall 1190)", a.trap === 0 && a.frames === 1499, a.trapped + " f=" + a.frames);
ck("p46 determinism x2", ndiff(a.snap, b.snap) === 0);
ck("p46 executes (differs from stock)", ndiff(stock.snap, a.snap) > 0, "diff=" + ndiff(stock.snap, a.snap));
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
if (fail) process.exit(1);
