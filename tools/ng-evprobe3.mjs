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
let inst, lastTotal = 0;
const p = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
  if (f % 500 === 0 || f === K - 1) {
    const ex = inst.exports;
    const t = ex.ng_ev_total(), r = ex.ng_ev_renders(), d = ex.ng_ppu_dbg();
    console.log("f=" + f + " wall=" + ex.ng_wall_get() + " renders=" + r +
      " total=" + t + " dtotal=" + (t - lastTotal) +
      " w2000=" + (d & 255) + " w2001=" + ((d >> 8) & 255) +
      " w2005=" + ((d >> 16) & 255) + " mmc=" + ((d >>> 24) & 255));
    lastTotal = t;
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
