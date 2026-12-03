// ng-bracket.mjs: survivability bracket — prints progress, reports death wall.
import { readFileSync } from "fs";
const K = parseInt(process.argv[2] || "9000", 10);
const ROMPATH = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/ng-usa.nes";
const rom = new Uint8Array(readFileSync(ROMPATH));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync("build/ng.wasm");
const tapeBuf = new Uint8Array(131072);
let inst;
const p = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
  if (f % 1000 === 999) console.log("alive f=" + f);
  if (f + 1 >= K) throw new Error("STOP");
} } });
inst = p.instance;
const ex = inst.exports;
const mem0 = new Uint8Array(ex.memory.buffer);
mem0.set(tapeBuf, ex.ng_tape_ptr());
mem0.set(prg, ex.ng_stage_ptr()); ex.ng_load_prg();
mem0.set(chr, ex.ng_stage_ptr()); ex.ng_load_chr();
try { ex.ng_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
console.log("SURVIVED K=" + K + " trap=" + ex.ng_trap_flag());
