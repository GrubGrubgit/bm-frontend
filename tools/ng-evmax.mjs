import { readFileSync } from "fs";
const ROMPATH = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/ng-usa.nes";
const rom = new Uint8Array(readFileSync(ROMPATH));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync("build/ng.wasm");
const tapeBuf = new Uint8Array(131072);
for (let f = 300; f < 3000; f += 300) for (let i = f; i < f + 12; i++) tapeBuf[i] = 0x08;
for (let i = 3200; i < 131072; i++) tapeBuf[i] = 0x80;
for (let f = 3400; f < 9000; f += 150) for (let i = f; i < f + 10; i++) tapeBuf[i] |= 0x01;
for (let f = 3600; f < 9000; f += 260) for (let i = f; i < f + 10; i++) tapeBuf[i] |= 0x02;
const K = 9000;
let inst;
let maxLast = 0, maxLastF = 0, maxOvf = 0, maxOvfF = 0, maxGrow = 0, maxGrowF = 0;
let prevTotal = 0, over = [];
const p = await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => {
  const ex = inst.exports;
  const ev = ex.ng_ppu_ev(), last = ev & 65535, ovf = ev >>> 16;
  const t = ex.ng_ev_total(), grow = t - prevTotal; prevTotal = t;
  if (last > maxLast) { maxLast = last; maxLastF = f; }
  if (ovf > maxOvf) { maxOvf = ovf; maxOvfF = f; }
  if (grow > maxGrow) { maxGrow = grow; maxGrowF = f; }
  if (last > 16 || ovf > 0) over.push("f=" + f + " last=" + last + " ovf=" + ovf + " grow=" + grow);
  if (f + 1 >= K) throw new Error("STOP");
}}});
inst = p.instance;
const ex = inst.exports;
const mem0 = new Uint8Array(ex.memory.buffer);
mem0.set(tapeBuf, ex.ng_tape_ptr());
mem0.set(prg, ex.ng_stage_ptr()); ex.ng_load_prg();
mem0.set(chr, ex.ng_stage_ptr()); ex.ng_load_chr();
try { ex.ng_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
console.log("trap=" + ex.ng_trap_flag() + " renders=" + ex.ng_ev_renders() + " total=" + ex.ng_ev_total());
console.log("maxLast=" + maxLast + " at f=" + maxLastF);
console.log("maxOvf=" + maxOvf + " at f=" + maxOvfF);
console.log("maxGrow=" + maxGrow + " at f=" + maxGrowF);
console.log("framesWithLastOver16orOvf=" + over.length);
for (const s of over.slice(0, 20)) console.log(s);
