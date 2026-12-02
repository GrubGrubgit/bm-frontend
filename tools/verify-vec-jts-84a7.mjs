// verify-vec-jts-84a7.mjs: JTS $00E3-vector $84A7 fix proof (third manual vector, 808B family).
// Usage (cwd = frontend/, device-only: needs build/jts-rom.nes):
//   node --stack-size=65536 tools/verify-vec-jts-84a7.mjs
// Context: the stream-loader resume vector $84A7 (bank5 JMP $8243 tail) was a
// bare trap stub. The stock jts_start tape (Start 240, 0x82 at 300) trapped at
// wall=3429 pre-fix (TRAP b5_L84A7, nmi_pc=81B3); post-fix it runs clean.
// ROM bytes bank5+0x4A7 (3B) hand-lifted: 4C 43 82 = JMP $8243 (callee
// pre-lifted; same tail-call idiom as b5_L849F). Name/decl/vec-case kept.
import { readFileSync } from "fs";
const FE = process.cwd();
const rom = new Uint8Array(readFileSync(FE + "/build/jts-rom.nes"));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync(FE + "/build/jts.wasm");
let pass = 0, fail = 0;
const ck = (n, c, x) => { if (c) { pass++; console.log("PASS " + n); } else { fail++; console.log("FAIL " + n + (x ? " :: " + x : "")); } };
const src = readFileSync(FE + "/../jts-recomp/build/engine/combined.c", "utf8");
ck("vec case kept", src.indexOf("case 0x84A7: b5_L84A7(); break;") >= 0);
ck("lifted body present", src.indexOf("b5_L84A7(void) {") >= 0 && src.indexOf("b5_entry_8243(); return;") >= 0);
ck("trap stub gone", src.indexOf("b5_L84A7(void) { __builtin_trap") < 0);
function mkTape() {
  const t = new Uint8Array(8192);
  for (let f = 240; f < 252; f++) t[f] = 0x08;
  for (let f = 300; f < 1500; f++) t[f] = 0x82;
  return t;
}
const K = 4000;
async function run() {
  let trap = -1, frames = 0, hMid = 0, hEnd = 0;
  const p = await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => {
    frames = f;
    if (f === 1500) hMid = inst.exports.jts_hash() >>> 0;
    if (f + 1 >= K) { hEnd = inst.exports.jts_hash() >>> 0; trap = inst.exports.jts_trap_flag(); throw new Error("STOP"); }
  } } });
  const inst = p.instance;
  const ex = inst.exports;
  const mem = () => new Uint8Array(ex.memory.buffer);
  mem().set(mkTape(), ex.jts_tape_ptr());
  mem().set(prg, ex.jts_stage_ptr()); ex.jts_load_prg();
  mem().set(chr, ex.jts_stage_ptr()); ex.jts_load_chr();
  try { ex.jts_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  return { trap, frames, hMid, hEnd };
}
const a = await run();
const b = await run();
ck("jts_start trap-free to 4000", a.trap === 0 && b.trap === 0 && a.frames === 3999, "trap=" + a.trap + "/" + b.trap + " frames=" + a.frames);
ck("determinism x2", a.hEnd === b.hEnd, "hash=" + a.hEnd + "/" + b.hEnd);
ck("game evolves past old 3429 wall", a.hMid !== a.hEnd, "mid=" + a.hMid + " end=" + a.hEnd);
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
if (fail) process.exit(1);
