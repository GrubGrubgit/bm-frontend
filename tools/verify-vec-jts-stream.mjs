// verify-vec-jts-stream.mjs: JTS stream-vector batch proof (85A1/85AA + 85E7 +
// 84FE/8513 + 8813). Usage (cwd = frontend/, device-only):
//   node --stack-size=65536 tools/verify-vec-jts-stream.mjs
// Context: the stock jts_start tape (Start 240, 0x82 at 300) walks the $00E3
// stream-loader through five unlifted stub vectors in sequence: 85AA (wall
// 3429, right after the f4580 CHR change D3=8), 85E7 (wall 7115), 8513 (wall
// 7143), 8813 (wall 7943, via the bank7 87xx path). Each is hand-lifted in
// jts-recomp tools/lift/wp_85ax.py, wp_85e7.py, wp_8513.py, wp_8813.py (all
// lifter idioms mirrored; same shapes as b5_entry_84AA/b5_L8868).
// Suite pins the lifted bodies + trap stubs gone + the long trap-free run.
import { readFileSync } from "fs";
const FE = process.cwd();
const rom = new Uint8Array(readFileSync(FE + "/build/jts-rom.nes"));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync(FE + "/build/jts.wasm");
let pass = 0, fail = 0;
const ck = (n, c, x) => { if (c) { pass++; console.log("PASS " + n); } else { fail++; console.log("FAIL " + n + (x ? " :: " + x : "")); } };
const src = readFileSync(FE + "/../jts-recomp/build/engine/combined.c", "utf8");
const bodies = ["b5_L85A1(void) {", "b5_L85AA(void) {", "b5_L85E7(void) {", "b5_L85F7(void) {", "b5_L85FC(void) {", "b5_L84FE(void) {", "b5_L8513(void) {", "b5_L8523(void) {", "b5_L8528(void) {", "b5_L8813(void) {"];
for (const b of bodies) ck("lifted " + b, src.indexOf(b) >= 0);
for (const s of ["b5_L85A1(void) { __builtin_trap", "b5_L85AA(void) { __builtin_trap", "b5_L85E7(void) { __builtin_trap", "b5_L84FE(void) { __builtin_trap", "b5_L8513(void) { __builtin_trap", "b5_L8813(void) { __builtin_trap"]) ck("stub gone " + s.slice(0, 10), src.indexOf(s) < 0);
ck("branch idiom 85E7", src.indexOf("b5_L85F7(); return;") >= 0 && src.indexOf("b5_L85FC(); return;") >= 0);
ck("dec idiom 85E7", src.indexOf("(RD((uint16_t)(0x074A + X)) - 1)") >= 0);
function mkTape() {
  const t = new Uint8Array(8192);
  for (let f = 240; f < 252; f++) t[f] = 0x08;
  for (let f = 300; f < 1500; f++) t[f] = 0x82;
  return t;
}
const K = 12000;
async function run() {
  let trap = -1, frames = 0, hEnd = 0;
  const p = await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => {
    frames = f;
    if (f + 1 >= K) { hEnd = inst.exports.jts_hash() >>> 0; trap = inst.exports.jts_trap_flag(); throw new Error("STOP"); }
  } } });
  const inst = p.instance;
  const ex = inst.exports;
  const mem = () => new Uint8Array(ex.memory.buffer);
  mem().set(mkTape(), ex.jts_tape_ptr());
  mem().set(prg, ex.jts_stage_ptr()); ex.jts_load_prg();
  mem().set(chr, ex.jts_stage_ptr()); ex.jts_load_chr();
  try { ex.jts_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  return { trap, frames, hEnd };
}
const a = await run();
const b = await run();
ck("stream run trap-free to 12000", a.trap === 0 && b.trap === 0 && a.frames === 11999, "trap=" + a.trap + "/" + b.trap + " frames=" + a.frames);
ck("determinism x2", a.hEnd === b.hEnd, "hash=" + a.hEnd + "/" + b.hEnd);
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
if (fail) process.exit(1);
