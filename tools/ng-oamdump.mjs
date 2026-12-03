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
const WANT = new Set([10, 100, 300, 500, 800, 844, 1000, 1500, 2000, 2500, 3000, 3100, 3200, 4000, 5000, 7000, 8999]);
let inst;
const p = await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => {
  if (WANT.has(f)) {
    const ex = inst.exports;
    const mem = new Uint8Array(ex.memory.buffer);
    const op = ex.ng_oam_ptr();
    const o = mem.slice(op, op + 8);
    const hx = [];
    for (let i = 0; i < 8; i++) hx.push(o[i].toString(16).padStart(2, "0"));
    ex.ng_snap();
    const sp = ex.ng_stage_ptr();
    const st = mem.slice(sp, sp + 64);
    console.log("f=" + f + " wall=" + ex.ng_wall_get() + " oam0=" + hx.join(" ") +
      " r2000=" + st[34].toString(16) + " scx=" + st[32] + " scy=" + st[33]);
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
console.log("done trap=" + ex.ng_trap_flag());
