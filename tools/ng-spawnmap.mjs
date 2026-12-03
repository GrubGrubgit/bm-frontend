import { readFileSync } from "fs";
const ROMPATH = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/ng-usa.nes";
const rom = new Uint8Array(readFileSync(ROMPATH));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync("build/ng.wasm");
const tapeBuf = new Uint8Array(131072);
for (let f = 300; f < 3000; f += 300) for (let i = f; i < f + 12; i++) tapeBuf[i] = 0x08;
for (let i = 3200; i < 131072; i++) tapeBuf[i] = 0x80;
for (let f = 3400; f < 4500; f += 150) for (let i = f; i < f + 10; i++) tapeBuf[i] |= 0x01;
for (let f = 3600; f < 4500; f += 260) for (let i = f; i < f + 10; i++) tapeBuf[i] |= 0x02;
const K = 4500;
let inst;
const NSLOT = 8;
const prevKind = new Array(NSLOT).fill(-1);
const p = await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => {
  const ex = inst.exports;
  let kinds = "";
  for (let s = 0; s < NSLOT; s++) kinds += ex.ng_ram_rd(0x400 + s).toString(16).padStart(2, "0");
  let changed = false;
  for (let s = 0; s < NSLOT; s++) {
    const k = ex.ng_ram_rd(0x400 + s);
    if (k !== prevKind[s]) { changed = true; prevKind[s] = k; }
  }
  if (changed || f % 100 === 0) {
    ex.ng_snap();
    const mem = new Uint8Array(ex.memory.buffer);
    const st = mem.slice(ex.ng_stage_ptr(), ex.ng_stage_ptr() + 64);
    console.log("f=" + f + " kinds=" + kinds + " scx=" + st[32] + " scy=" + st[33] +
      " 6D=" + ex.ng_ram_rd(0x6d).toString(16) + " 52=" + ex.ng_ram_rd(0x52).toString(16));
  }
  if (f + 1 >= K) throw new Error("STOP");
}}});
inst = p.instance;
const ex = inst.exports;
const mem0 = new Uint8Array(ex.memory.buffer);
mem0.set(tapeBuf, ex.ng_tape_ptr());
mem0.set(prg, ex.ng_stage_ptr()); ex.ng_load_prg();
mem0.set(chr, ex.ng_stage_ptr()); ex.ng_load_chr();
try { ex.ng_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
console.log("trap=" + ex.ng_trap_flag());
