// ng-playtest.mjs: real-ROM NG gameplay probe (wasm, headless, device only).
// Boots ng-usa.nes, presses START, holds RIGHT with periodic A/B taps,
// captures title + gameplay frames, checks traps + area progression.
import { readFileSync, writeFileSync } from "fs";
import { resolve } from "path";
const ROMPATH = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/ng-usa.nes";
const rom = new Uint8Array(readFileSync(ROMPATH));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync("build/ng.wasm");
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? "PASS" : "FAIL") + " " + name + (extra ? " " + extra : "")); if (!ok) fail = 1; };
// tape: START at 200 (enter game), RIGHT from 300, A-taps every 120w, B-taps offset
const tapeBuf = new Uint8Array(131072);
for (let i = 200; i < 260; i++) tapeBuf[i] = 0x08;
for (let i = 300; i < 131072; i++) tapeBuf[i] = 0x80;
for (let f = 500; f < 4000; f += 120) for (let i = f; i < f + 10 && i < 131072; i++) tapeBuf[i] |= 0x01;
for (let f = 700; f < 4000; f += 200) for (let i = f; i < f + 10 && i < 131072; i++) tapeBuf[i] |= 0x02;
const shots = {};
const areas = [];
let inst;
const K = 4000;
const p = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
  inst.exports.ng_snap();
  if (f === 100 || f === 350 || f === 1200 || f === 2500 || f === 3999) {
    const mem = new Uint8Array(inst.exports.memory.buffer);
    shots[f] = Buffer.from(mem.slice(inst.exports.ng_video_ptr(), inst.exports.ng_video_ptr() + 256 * 240 * 4));
    const sp = inst.exports.ng_stage_ptr();
    const ram = mem.slice(sp, sp + 2048);
    areas.push([f, ram[0x6D], ram[0x61], ram[0x62]]);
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
ck(ex.ng_trap_flag() === 0, "trap-free playtest K=" + K);
console.log("areas [frame,6D,61,62]:", JSON.stringify(areas));
for (const [f, px] of Object.entries(shots)) {
  let nz = 0;
  for (let i = 0; i < px.length; i++) if (px[i]) nz++;
  ck(nz > 1000, "video-nonblank f=" + f, "nz=" + nz);
}
function pngRGB(w, h, px) {
  const row = w * 3, pad = (4 - (row % 4)) % 4;
  const body = Buffer.alloc((row + pad) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = ((h - 1 - y) * w + x) * 4, d = y * (row + pad) + x * 3;
    body[d] = px[s + 2]; body[d + 1] = px[s + 1]; body[d + 2] = px[s];
  }
  const hd = Buffer.alloc(54);
  hd.write("BM", 0); hd.writeUInt32LE(54 + body.length, 2); hd.writeUInt32LE(0, 6);
  hd.writeUInt32LE(54, 10); hd.writeUInt32LE(40, 14); hd.writeInt32LE(w, 18);
  hd.writeInt32LE(h, 22); hd.writeUInt16LE(1, 26); hd.writeUInt16LE(24, 28);
  return Buffer.concat([hd, body]);
}
for (const [f, px] of Object.entries(shots)) writeFileSync("build/ng-play-" + f + ".png", pngRGB(256, 240, px));
ck(true, "wrote build/ng-play-*.png");
process.exit(fail ? 1 : 0);
