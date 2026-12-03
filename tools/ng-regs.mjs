// ng-regs.mjs: per-frame PPU-write counts (2000/2001/2005/MMC) on the play path.
import { readFileSync } from "fs";
const ROMPATH = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/ng-usa.nes";
const rom = new Uint8Array(readFileSync(ROMPATH));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync("build/ng.wasm");
const tapeBuf = new Uint8Array(131072);
for (let i = 200; i < 260; i++) tapeBuf[i] = 0x08;
for (let i = 300; i < 131072; i++) tapeBuf[i] = 0x80;
for (let f = 500; f < 4000; f += 120) for (let i = f; i < f + 10 && i < 131072; i++) tapeBuf[i] |= 0x01;
for (let f = 700; f < 4000; f += 200) for (let i = f; i < f + 10 && i < 131072; i++) tapeBuf[i] |= 0x02;
const hist = {};
let inst;
const K = 6000;
const p = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
  const v = inst.exports.ng_ppu_dbg();
  const k = v.toString(16);
  hist[k] = (hist[k] || 0) + 1;
  if (f === 349 || f === 2499 || f === 3999 || f === 5999) {
    const w2000 = v & 0xFF, w2001 = (v >> 8) & 0xFF, w2005 = (v >> 16) & 0xFF, mmc = (v >> 24) & 0xFF;
    console.log("f=" + f + " w2000=" + w2000 + " w2001=" + w2001 + " w2005=" + w2005 + " mmc=" + mmc);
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
const keys = Object.entries(hist).sort((a, b) => b[1] - a[1]).slice(0, 15);
console.log("top combos (packed w2000|w2001|w2005|mmc : count):");
for (const [k, n] of keys) console.log("  " + k + ": " + n);
