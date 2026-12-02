// verify-vec-jts-80d1.mjs: JTS p46-vector 80D1 fix proof (first bank1 vector).
// Usage (cwd = frontend/, device-only: needs build/jts-rom.nes):
//   node --stack-size=65536 tools/verify-vec-jts-80d1.mjs
// Context: entry-1 p46=921C dispatches 0000-vector 80D1 via the bank1-mapped
// C50B window (C4D5/LC4A2/C4DE/LC4F8/LC6ED, Y=12 from ZP 18=9). Pre-fix the
// win_80D1 dispatcher had no bank1 provider, so the p46-only transplant
// trapped deterministically (b7_L80D1, vec=80D1, 18=9, 19=3, 46/47=921C).
// ROM bank1+D1 (13B): LDA 9 / STA D3 / LDA 9 / JSR 837D / LDA 2 / JMP 84DA;
// 837D shift-add plus table load 18/1F/1A/1B; 84DA STA 00 / LDA 19 / AND 2 /
// BNE 84E9 tail. All hand-lifted in jts-recomp tools/lift/wp_80d1.py.
// Suite pins the lifted bodies plus provider plus the transplant proof:
// stock trap-free, p46-only trap-free to 1000 (91CE at ~1190 is later stages), determinism x2, and the p46
// snap differs from stock (the lifted path executes, not skipped).
import { readFileSync } from "fs";
const FE = process.cwd();
const rom = new Uint8Array(readFileSync(FE + "/build/jts-rom.nes"));
const prg0 = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync(FE + "/build/jts.wasm");
let pass = 0, fail = 0;
const ck = (n, c, x) => { if (c) { pass++; console.log("PASS " + n); } else { fail++; console.log("FAIL " + n + (x ? " :: " + x : "")); } };
const src = readFileSync(FE + "/../jts-recomp/build/engine/combined.c", "utf8");
ck("vec case kept", src.indexOf("case 0x80D1: b7_L80D1(); break;") >= 0);
ck("lifted 80D1 present", src.indexOf("b1_entry_80D1(void) {") >= 0);
ck("lifted callees present", src.indexOf("b1_entry_837D(void) {") >= 0 && src.indexOf("b1_entry_84DA(void) {") >= 0);
ck("win_80D1 provider", src.indexOf("win_80D1(void)") >= 0 && src.indexOf("b1_entry_80D1(); return;") >= 0);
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
async function run(prgBuf) {
  const inst = (await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => {
    frames = f;
    if (f + 1 >= 1000) throw new Error("STOP");
  } } })).instance;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(tape(), ex.jts_tape_ptr());
  mem.set(prgBuf, ex.jts_stage_ptr()); ex.jts_load_prg();
  mem.set(chr, ex.jts_stage_ptr()); ex.jts_load_chr();
  let trapped = ""; let frames = -1;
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
  return { snap, trap: trapped === "" ? ex.jts_trap_flag() : 1, trapped, frames };
}
const ndiff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++; return n; };
const stock = await run(prg0);
ck("stock trap-free", stock.trap === 0, stock.trapped);
const p46 = transplantP46(prg0);
const a = await run(p46);
const b = await run(p46);
ck("p46-only trap-free to 1000 (past old 80D1 point)", a.trap === 0 && a.frames === 999, a.trapped + " f=" + a.frames);
ck("p46 determinism x2", ndiff(a.snap, b.snap) === 0);
ck("p46 executes (differs from stock)", ndiff(stock.snap, a.snap) > 0, "diff=" + ndiff(stock.snap, a.snap));
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
if (fail) process.exit(1);
