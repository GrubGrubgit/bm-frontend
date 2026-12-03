import { readFileSync } from "fs";
const D = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe";
const ROMPATH = D + "/work/roms-new/ng-usa.nes";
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
const p = await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => {
  if (f + 1 >= K) throw new Error("STOP");
}}});
inst = p.instance;
const ex = inst.exports;
const mem0 = new Uint8Array(ex.memory.buffer);
console.log("mem=" + mem0.length);
mem0.set(tapeBuf, ex.ng_tape_ptr());
mem0.set(prg, ex.ng_stage_ptr()); ex.ng_load_prg();
mem0.set(chr, ex.ng_stage_ptr()); ex.ng_load_chr();
try { ex.ng_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
// dump census
const amap = {};
for (const line of readFileSync(D + "/ng-recomp/tools/lift/build/addrmap.txt", "utf8").trim().split("\n")) {
  const [pc, bank, func] = line.trim().split(/\s+/);
  amap[parseInt(pc, 16) + ":" + bank] = func;
}
const dv = new DataView(ex.memory.buffer);
const hp = ex.ng_bankhist_ptr(), pp = ex.ng_bankpc_ptr();
for (const b of [0, 1, 2]) {
  const cells = [];
  for (let o = 0; o < 16384; o++) {
    const c = dv.getUint32(hp + (b * 16384 + o) * 4, true);
    if (c >= 100) {
      const packed = dv.getUint32(pp + (b * 16384 + o) * 4, true);
      const eb = packed >>> 16, pc = packed & 0xFFFF;
      cells.push({ o, c, fn: amap[pc + ":" + eb] || ("?pc" + pc.toString(16)) });
    }
  }
  cells.sort((x, y) => y.c - x.c);
  console.log("BANK" + b + " cells>=100: " + cells.length + " (top 60)");
  for (const q of cells.slice(0, 60))
    console.log("  +" + q.o.toString(16).padStart(4, "0") + " n=" + q.c + " " + q.fn);
}
const lp = ex.ng_mmc_log_ptr(), lh = ex.ng_mmc_log_head();
console.log("mmc commits=" + lh + " (last 40)");
const KN = ["CTRL", "CHR0", "CHR1", "PRG"];
for (let i = Math.max(0, lh - 40); i < lh; i++) {
  const v = dv.getUint32(lp + (i & 255) * 4, true);
  const pc = v >>> 7, reg = (v >>> 5) & 3, val = v & 31;
  console.log("  pc=" + pc.toString(16) + " " + KN[reg] + "=" + val.toString(16));
}
console.log("trap=" + ex.ng_trap_flag());
