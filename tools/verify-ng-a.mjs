// verify-ng-a.mjs: headless NG checks (wasm only). Boot + start tape
// trap-free, reset determinism, video nonblank, redux toggle.
import { readFileSync, writeFileSync } from "fs";
import { resolve } from "path";
const FE = resolve(".");
const ROMPATH = resolve(process.argv[2] || "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/ng-usa.nes");
const rx = resolve(process.argv[3] || "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/ng-redux-v1.nes");
const rom = new Uint8Array(readFileSync(ROMPATH));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync("build/ng.wasm");
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? "PASS" : "FAIL") + " " + name + (extra ? " " + extra : "")); if (!ok) fail = 1; };
function parseTape(path) {
  const NL = String.fromCharCode(10);
  const t = new Uint8Array(131072);
  let lastm = 0, lastf = 0;
  for (const ln of readFileSync(path, "utf8").split(NL)) {
    const s = ln.trim();
    if (!s) continue;
    const sp = s.indexOf(" ");
    if (sp < 0) continue;
    const fr = +s.slice(0, sp), mk = parseInt(s.slice(sp + 1), 16);
    for (let i = lastf; i < fr && i < 131072; i++) t[i] = lastm;
    lastm = mk; lastf = fr;
  }
  for (let i = lastf; i < 131072; i++) t[i] = lastm;
  return t;
}
async function run(K, tapeBuf, opts) {
  opts = opts || {};
  let inst, calls = 0;
  const hashes = [];
  let png = null;
  const p = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
    if (++calls > (opts.cap || 0) && (opts.cap || 0) > 0 && opts.stop !== false) throw new Error("STOP");
    inst.exports.ng_snap();
    const sp = inst.exports.ng_stage_ptr();
    const mem = new Uint8Array(inst.exports.memory.buffer);
    let h = 2166136261;
    for (let i = 0; i < 4160; i++) { h ^= mem[sp + i]; h = Math.imul(h, 16777219); }
    hashes.push(h >>> 0);
    if (f === 300) png = Buffer.from(mem.slice(inst.exports.ng_video_ptr(), inst.exports.ng_video_ptr() + 256 * 240 * 4));
    if (opts.onFrame) opts.onFrame(inst.exports, f);
    if (f + 1 >= K) throw new Error("STOP");
  } } });
  inst = p.instance;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(tapeBuf, ex.ng_tape_ptr());
  mem.set(prg, ex.ng_stage_ptr()); ex.ng_load_prg();
  mem.set(chr, ex.ng_stage_ptr()); ex.ng_load_chr();
  if (opts.redux) ex.ng_redux_set(1);
  try { ex.ng_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  return { hashes, png, trap: ex.ng_trap_flag(), ex };
}
const zeroTape = new Uint8Array(131072);
const K = 600;
const a = await run(K, zeroTape);
const b = await run(K, zeroTape);
const eq = (x, y) => x.length === y.length && x.every((v, i) => v === y[i]);
ck(eq(a.hashes, b.hashes), "reset-determinism K=" + K);
ck(a.trap === 0 && b.trap === 0, "trap-free no-input");
const NGRECOMP = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/ng-recomp";
const tape = parseTape(NGRECOMP + "/tapes/ng_start.tape");
const t = await run(1600, tape);
ck(t.trap === 0, "trap-free ng_start.tape K=1600");
let nz = 0;
for (let i = 0; i < t.png.length; i++) if (t.png[i]) nz++;
ck(nz > 1000, "video-nonblank nz=" + nz);
writeFileSync("build/ng-a.png", pngRGB(256, 240, t.png));
ck(true, "wrote build/ng-a.png");
function pngRGB(w, h, px) {
  const row = w * 3;
  const pad = (4 - (row % 4)) % 4;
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
// redux ROM auto-detect + toggle
const romrx = new Uint8Array(readFileSync(rx));
const rex = await (async () => {
  let inst;
  const p = await WebAssembly.instantiate(bytes, { env: { host_frame: f => { if (f >= 10) throw new Error("STOP"); } } });
  inst = p.instance;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(new Uint8Array(131072), ex.ng_tape_ptr());
  const pr = romrx.slice(16, 16 + 131072), ch = romrx.slice(16 + 131072, 16 + 262144);
  mem.set(pr, ex.ng_stage_ptr()); ex.ng_load_prg();
  mem.set(ch, ex.ng_stage_ptr()); ex.ng_load_chr();
  try { ex.ng_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  return ex;
})();
ck(rex.ng_redux_get() === 1, "redux-rom-autodetect");
rex.ng_redux_set(0);
ck(rex.ng_redux_get() === 0, "redux-set-base");
ck(rex.ng_tw_get(0) === 3 && rex.ng_tw_get(1) === 1 && rex.ng_tw_get(2) === 0 && rex.ng_tw_get(3) === 16, "base-values");
rex.ng_redux_set(1);
ck(rex.ng_redux_get() === 1, "redux-set-redux");
ck(rex.ng_tw_get(0) === 1 && rex.ng_tw_get(1) === 0 && rex.ng_tw_get(2) === 1 && rex.ng_tw_get(3) === 18, "redux-values");
rex.ng_tw_set(0, 2);
ck(rex.ng_tw_get(0) === 2 && rex.ng_redux_get() === 0, "tw-set-custom");
const bex = await (async () => {
  let inst;
  const p = await WebAssembly.instantiate(bytes, { env: { host_frame: f => { if (f >= 10) throw new Error("STOP"); } } });
  inst = p.instance;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(new Uint8Array(131072), ex.ng_tape_ptr());
  mem.set(prg, ex.ng_stage_ptr()); ex.ng_load_prg();
  mem.set(chr, ex.ng_stage_ptr()); ex.ng_load_chr();
  try { ex.ng_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  return ex;
})();
ck(bex.ng_redux_get() === 0, "base-rom-autodetect");
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail);
