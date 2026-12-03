import { readFileSync } from "fs";
const ROMPATH = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/ng-usa.nes";
const rom = new Uint8Array(readFileSync(ROMPATH));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync("build/ng.wasm");
const tapeBuf = new Uint8Array(131072);
for (let f = 300; f < 3000; f += 300) for (let i = f; i < f + 12; i++) tapeBuf[i] = 0x08;
for (let i = 3200; i < 131072; i++) tapeBuf[i] = 0x80;
for (let f = 3400; f < 5000; f += 150) for (let i = f; i < f + 10; i++) tapeBuf[i] |= 0x01;
for (let f = 3600; f < 5000; f += 260) for (let i = f; i < f + 10; i++) tapeBuf[i] |= 0x02;
const K = 5000;
let inst;
const p = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
  if (f === 3100 || f === 4999) {
    const ev = inst.exports.ng_ppu_ev();
    console.log("f=" + f + " evdepth=" + (ev & 65535) + " evovf=" + (ev >>> 16) + " dbg=0x" + inst.exports.ng_ppu_dbg().toString(16));
  }
  if (f + 1 >= K) throw new Error("STOP");
} } });
inst = p.instance;
const ex = inst.exports;
const mem0 = new Uint8Array(ex.memory.buffer);
mem0.set(tapeBuf, ex.ng_tape_ptr());
mem0.set(prg, ex.ng_stage_ptr()); ex.ng_load_prg();
mem0.set(chr, ex.ng_stage_ptr()); ex.ng_load_chr();
try { ex.ng_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
console.log("trap=" + ex.ng_trap_flag());
