// verify-vec-jts-8865.mjs: JTS $0000-vector $8865 fix proof (second manual vector, 808B family).
// Usage (cwd = frontend/, device-only: needs build/jts-rom.nes):
//   node --stack-size=65536 tools/verify-vec-jts-8865.mjs
// Context: in the left room (Left held from 940), tapping B (fire) dispatches
// $0000-vector $8865 (bank7 LDX/JSR/ORA/BNE chain via C4F5). Pre-fix this input
// trapped at wall=1341 site win_8865 (nmi_pc=C4F5); post-fix it runs clean.
// Right-room B-fire never trapped (direction dependent). ROM bytes bank7+0x865
// (31B) hand-lifted; all callees pre-existed as lifted entries.
// Suite pins the projectile-slot record (ram 1008-1014) as exercised-path proof.
import { readFileSync } from "fs";
const FE = process.cwd();
const rom = new Uint8Array(readFileSync(FE + "/build/jts-rom.nes"));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync(FE + "/build/jts.wasm");
let pass = 0, fail = 0;
const ck = (n, c, x) => { if (c) { pass++; console.log("PASS " + n); } else { fail++; console.log("FAIL " + n + (x ? " :: " + x : "")); } };
const src = readFileSync(FE + "/../jts-recomp/build/engine/combined.c", "utf8");
ck("vec case repointed", src.indexOf("case 0x8865: b7_entry_8865(); break;") >= 0);
ck("entry body present", src.indexOf("b7_entry_8865(void) {") >= 0 && src.indexOf("WR(0x19, A);") >= 0);
function mkTape(tap) {
  const t = new Uint8Array(8192);
  for (let f = 240; f < 252; f++) t[f] = 0x08;
  for (let f = 900; f < 912; f++) t[f] = 0x08;
  for (let f = 940; f < 1340; f++) t[f] = 0x40;
  for (let f = 1340; f < 1346; f++) t[f] = tap ? 0x42 : 0x40;
  for (let f = 1346; f < 8192; f++) t[f] = 0x40;
  return t;
}
const K = 1500;
async function run(tap) {
  let snap = null, trap = -1, frames = 0, hash = 0;
  const p = await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => {
    frames = f;
    if (f === 1450) { snap = []; for (let a = 0; a < 2048; a++) snap.push(inst.exports.jts_ram_rd(a)); }
    if (f + 1 >= K) { hash = inst.exports.jts_hash() >>> 0; trap = inst.exports.jts_trap_flag(); throw new Error("STOP"); }
  } } });
  const inst = p.instance;
  const ex = inst.exports;
  const mem = () => new Uint8Array(ex.memory.buffer);
  mem().set(mkTape(tap), ex.jts_tape_ptr());
  mem().set(prg, ex.jts_stage_ptr()); ex.jts_load_prg();
  mem().set(chr, ex.jts_stage_ptr()); ex.jts_load_chr();
  try { ex.jts_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  return { snap, trap, frames, hash };
}
const a = await run(true);
const b = await run(true);
ck("b-tap-left trap-free to 1500", a.trap === 0 && b.trap === 0 && a.frames === 1499, "trap=" + a.trap + "/" + b.trap);
ck("b-tap-left determinism x2", a.hash === b.hash, "hash=" + a.hash + "/" + b.hash);
const c = await run(false);
let nd = 0;
for (let i = 0; i < 2048; i++) if (a.snap[i] !== c.snap[i]) nd++;
ck("fire exercised (input-shaped RAM)", nd >= 10, "n=" + nd);
let slot = 0;
for (let i = 1008; i <= 1014; i++) if (a.snap[i] !== 0) slot++;
let cslot = 0;
for (let i = 1008; i <= 1014; i++) if (c.snap[i] !== 0) cslot++;
ck("projectile slot spawned by fire", slot > 0 && cslot === 0, "tap=" + slot + " ctl=" + cslot);
ck("control path sane", c.trap === 0);
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
if (fail) process.exit(1);
