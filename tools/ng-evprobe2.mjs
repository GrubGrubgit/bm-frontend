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
const KN = ["2000", "2001", "SCRL", "CHR0", "CHR1", "CTRL"];
function dump(f) {
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  const ev = ex.ng_ppu_ev(), last = ev & 65535, ovf = ev >>> 16;
  console.log("f=" + f + " wall=" + ex.ng_wall_get() + " renders=" + ex.ng_ev_renders() +
    " total=" + ex.ng_ev_total() + " last=" + last + " ovf=" + ovf + " dbg=0x" + ex.ng_ppu_dbg().toString(16));
  const ptr = ex.ng_ev_ptr(), sz = ex.ng_ev_size();
  const dv = new DataView(ex.memory.buffer);
  let out = [];
  for (let i = 0; i < last && i < 256; i++) {
    const o = ptr + i * sz;
    const kind = dv.getUint8(o), a = dv.getUint8(o + 1), b = dv.getUint8(o + 2);
    const s = dv.getInt16(o + 4, true), w = dv.getUint32(o + 8, true);
    out.push(i + ":" + KN[kind] + "@w" + w + "s" + s + "(" + a.toString(16) + "," + b.toString(16) + ")");
  }
  console.log("ring(" + out.length + "): " + out.join(" "));
}
const p = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
  if (f === 3100 || f === 8999) dump(f);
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
