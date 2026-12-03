// verify-ng-parity.mjs: NG wasm-vs-native A/B proof (FQ verify-fq-a pattern).
// Usage (cwd = frontend/): NG_SCRATCH=<empty-dir> node tools/verify-ng-parity.mjs
// NGRECOMP env overrides the ng-recomp path. ROM/tape args: [rom] [tape].
// (1) boot determinism x2, 600f no-input, trap-free; (2) ng_start.tape 600f
// trap-free + snap-vs-native parity from a live-TU native rebuild in scratch,
// 4160B records aligned by trailer frame number, bar vram 0 and ram 0;
// (3) video nonzero + BMP to build/ng-parity.png.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from "fs";
import { execFileSync } from "child_process";
import { resolve } from "path";
const FE = process.cwd();
const NGRECOMP = process.env.NGRECOMP || resolve(FE, "../ng-recomp");
const ROMPATH = resolve(process.argv[2] || "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/ng-usa.nes");
const TAPEPATH = resolve(process.argv[3] || NGRECOMP + "/tapes/ng_start.tape");
const K = 600;
const rom = new Uint8Array(readFileSync(ROMPATH));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync("build/ng.wasm");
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
const tape = parseTape(TAPEPATH);
const zeroTape = new Uint8Array(131072);
let fail = 0;
const ck = (ok, name) => { console.log((ok ? "PASS" : "FAIL") + " " + name); if (!ok) fail = 1; };
async function run(stopAt, tapeBuf, dumpSnaps) {
  const hashes = [];
  const snaps = [];
  let png = null;
  let inst;
  const p = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
    inst.exports.ng_snap();
    const sp = inst.exports.ng_stage_ptr();
    const mem = new Uint8Array(inst.exports.memory.buffer);
    if (dumpSnaps) snaps.push(Buffer.from(mem.slice(sp, sp + 4160)));
    let h = 2166136261;
    for (let i = 0; i < 4160; i++) { h ^= mem[sp + i]; h = Math.imul(h, 16777619); }
    hashes.push(h >>> 0);
    if (f === 300) png = Buffer.from(mem.slice(inst.exports.ng_video_ptr(), inst.exports.ng_video_ptr() + 256 * 240 * 4));
    if (f + 1 >= stopAt) throw new Error("STOP");
  } } });
  inst = p.instance;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(tapeBuf, ex.ng_tape_ptr());
  mem.set(prg, ex.ng_stage_ptr()); ex.ng_load_prg();
  mem.set(chr, ex.ng_stage_ptr()); ex.ng_load_chr();
  try { ex.ng_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  return { hashes, snaps, png, trap: ex.ng_trap_flag() };
}
const eq = (x, y) => x.length === y.length && x.every((v, i) => v === y[i]);
const ra = await run(K, zeroTape, false);
const rb = await run(K, zeroTape, false);
ck(eq(ra.hashes, rb.hashes), "reset-determinism K=" + K);
ck(ra.trap === 0 && rb.trap === 0, "trap-free no-input");
const t = await run(K + 60, tape, true);
ck(t.trap === 0, "trap-free ng_start.tape K=" + (K + 60));
const scratch = process.env.NG_SCRATCH;
if (!scratch) { console.log("SKIP native-parity (no NG_SCRATCH)"); fail = 1; }
else {
  const Q = String.fromCharCode(34);
  const INC = "#include " + Q + "runtime.h" + Q;
  const TRAPFROM = "__builtin_trap();";
  const TRAPTO = "engine_trap(__func__);";
  let tu = "#include " + Q + "runtime.h" + Q + String.fromCharCode(10) + "static void engine_trap(const char " + "*site);" + String.fromCharCode(10);
  for (const b of ["bank3", "bank4", "bank5", "bank6", "bank7"]) tu += readFileSync(NGRECOMP + "/tools/lift/build/" + b + ".c", "utf8").split(INC).join("");
  tu += readFileSync(NGRECOMP + "/tools/engine/engine_main.c", "utf8");
  tu = tu.split(TRAPFROM).join(TRAPTO);
  copyFileSync(NGRECOMP + "/tools/lift/runtime.h", scratch + "/runtime.h"); writeFileSync(scratch + "/cb.c", tu);
  execFileSync("gcc", ["-O0", "-I" + scratch, scratch + "/cb.c", "-o", scratch + "/eng_run"], { stdio: "pipe" });
  execFileSync(scratch + "/eng_run", [ROMPATH, TAPEPATH, String(K)], { cwd: scratch, stdio: "pipe" });
  const nat = readFileSync(scratch + "/eng_snap.bin");
  const R = 4160;
  let n = 0, badv = 0, maxr = 0, worst = -1; // ordinal: native rec j = NMI (j+1)*30
  for (let j = 0; j * R + R <= nat.length; j++) {
    const e = nat.slice(j * R, j * R + R);
    const nmi = (j + 1) * 30;
    const w = t.snaps[nmi - 1];
    if (!w) { console.log("no wasm snap for ordinal " + nmi); fail = 1; break; }
    let dr = 0, dv = 0;
    for (let i = 0; i < 2048; i++) if (e[i] !== w[i]) dr++;
    for (let i = 2048; i < 4096; i++) if (e[i] !== w[i]) dv++;
    if (dv) badv++;
    if (dr > maxr) { maxr = dr; worst = fr; }
    n++;
  }
  ck(n === Math.floor(K / 30), "compared-records " + n + "/" + Math.floor(K / 30));
  ck(badv === 0, "vram-zero-diffs badv=" + badv);
  ck(maxr === 0, "ram-bit-exact maxr=" + maxr + " worst=" + worst);
}
let nz = 0;
for (let i = 0; i < t.png.length; i++) if (t.png[i]) nz++;
ck(nz > 1000, "video-nonblank nz=" + nz);
writeFileSync("build/ng-parity.png", pngRGB(256, 240, t.png));
ck(true, "wrote build/ng-parity.png");
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail);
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
