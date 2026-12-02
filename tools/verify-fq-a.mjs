// verify-fq-a.mjs: FQ Phase A proof — wasm port of the live sibling combined TU.
// Usage (cwd = frontend/):
//   FQ_SCRATCH=<empty-dir> node --stack-size=65536 tools/verify-fq-a.mjs [rom] [tape]
// ROM defaults to build/fq-rom.nes (dev-only, git-ignored); tape defaults to
// ../fq-recomp/tapes/fq_start.tape. FQ_REPO env overrides the fq-recomp path.
// Checks: (1) boot determinism x2, 600f no-input, trap-free;
// (2) tape run 600f trap-free + snap-vs-native parity: native eng_run is
// built from the live sibling TU in scratch and run on the same ROM+tape; engine
// snaps use the presnap2 convention (first 2048B = pre-NMI snapshot, same as
// native dump_snap), so the bar is vram 0 diffs AND ram 0 diffs (E1 budget
// does not apply — same harness point, not tracer comparison);
// (3) video nonzero pixels + PNG to build/fq-a.png.
// Node needs a big stack (game C-stack depth at -O0): --stack-size=65536.
import { readFileSync, writeFileSync } from "fs";
import { deflateSync, crc32 } from "zlib";
import { execFileSync } from "child_process";
import { resolve } from "path";
function pngRGB(w, h, rgba) {
  const rows = [];
  for (let y = 0; y < h; y++) {
    const row = Buffer.alloc(1 + w * 3); row[0] = 0;
    for (let x = 0; x < w; x++) { row[1+x*3] = rgba[(y*w+x)*4]; row[1+x*3+1] = rgba[(y*w+x)*4+1]; row[1+x*3+2] = rgba[(y*w+x)*4+2]; }
    rows.push(row);
  }
  const c = deflateSync(Buffer.concat(rows), { level: 6 });
  const chunk = (t, d) => { const hh = Buffer.alloc(8); hh.writeUInt32BE(d.length, 0); t.copy(hh, 4);
    const cr = Buffer.alloc(4); cr.writeUInt32BE(crc32(Buffer.concat([t, d])) >>> 0, 0); return Buffer.concat([hh, d, cr]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk(Buffer.from("IHDR"), ihdr), chunk(Buffer.from("IDAT"), c), chunk(Buffer.from("IEND"), Buffer.alloc(0))]);
}
const FE = process.cwd();
const FQ_REPO = process.env.FQ_REPO || resolve(FE, "../fq-recomp");
const ROMPATH = resolve(process.argv[2] || "build/fq-rom.nes");
const TAPEPATH = resolve(process.argv[3] || FQ_REPO + "/tapes/fq_start.tape");
const K = 600;
const rom = new Uint8Array(readFileSync(ROMPATH));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync("build/fq.wasm");
function parseTape(path) {
  const buf = new Uint8Array(8192);
  let lastm = 0, lastf = 0;
  for (const ln of readFileSync(path, "utf8").split("\n")) {
    const m = ln.trim().split(/\s+/);
    if (m.length < 2) continue;
    const fr = +m[0], mk = parseInt(m[1], 16);
    for (let i = lastf; i < fr && i < 8192; i++) buf[i] = lastm;
    lastm = mk; lastf = fr;
  }
  for (let i = lastf; i < 8192; i++) buf[i] = lastm;
  return buf;
}
const tape = parseTape(TAPEPATH);
const zeroTape = new Uint8Array(8192);
let fail = 0;
const ck = (ok, name) => { console.log((ok ? "PASS" : "FAIL") + " " + name); if (!ok) fail = 1; };
async function run(stopAt, tapeBuf, dumpSnaps) {
  const hashes = [];
  const snaps = [];
  let png = null;
  const p = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
    inst.exports.fq_snap();
    const sp = inst.exports.fq_stage_ptr();
    const mem = new Uint8Array(inst.exports.memory.buffer);
    if (dumpSnaps) snaps.push(Buffer.from(mem.slice(sp, sp + 4160)));
    hashes.push(inst.exports.fq_hash() >>> 0);
    if (f === 300) png = Buffer.from(mem.slice(inst.exports.fq_video_ptr(), inst.exports.fq_video_ptr() + 256 * 240 * 4));
    if (f + 1 >= stopAt) throw new Error("STOP");
  } } });
  const inst = p.instance;
  const ex = inst.exports;
  const mem = () => new Uint8Array(ex.memory.buffer);
  mem().set(tapeBuf, ex.fq_tape_ptr());
  mem().set(prg, ex.fq_stage_ptr()); ex.fq_load_prg();
  mem().set(chr, ex.fq_stage_ptr()); ex.fq_load_chr();
  try { ex.fq_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  return { hashes, snaps, png, trap: ex.fq_trap_flag() };
}
const eq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const a = await run(K, zeroTape, false);
const b = await run(K, zeroTape, false);
ck(eq(a.hashes, b.hashes), "reset-determinism K=" + K);
ck(a.trap === 0 && b.trap === 0, "trap-free no-input");
const t = await run(K, tape, true);
ck(t.trap === 0, "trap-free fq_start.tape K=" + K);
// Native reference: build eng_run from the live sibling TU in scratch, same ROM+tape.
const scratch = process.env.FQ_SCRATCH;
if (!scratch) { console.log("SKIP native-parity (no FQ_SCRATCH)"); fail = 1; }
else {
  execFileSync("sh", ["-c", "cp \"" + FQ_REPO + "/build/engine/combined.c\" ./combined.c && cp \"" + FQ_REPO + "/tools/engine/engine_main.c\" ./engine_main.c && cp \"" + FQ_REPO + "/tools/lift/runtime.h\" ./runtime.h && python3 -c \"c=open('combined.c').read().replace('__builtin_trap();','engine_trap(__func__);');m=open('engine_main.c').read();s=c.replace('#include \\\"runtime.h\\\"','#include \\\"runtime.h\\\"'+chr(10)+'static void engine_trap(const char *site);',1)+m;open('combined_run.c','w').write(s)\" && gcc -O0 -I\"" + FQ_REPO + "/tools/lift\" combined_run.c -o eng_run"], { cwd: scratch, stdio: "pipe" });
  execFileSync("./eng_run", [ROMPATH, TAPEPATH, String(K)], { cwd: scratch, stdio: "pipe" });
  const nat = readFileSync(scratch + "/eng_snap.bin");
  const R = 4160;
  let n = 0, badv = 0, maxr = 0;
  for (let j = 0; j < K && (j + 1) * R <= nat.length && j < t.snaps.length; j++) {
    const e = nat.slice(j * R, j * R + 4096), w = t.snaps[j].slice(0, 4096);
    let dr = 0, dv = 0;
    for (let i = 0; i < 2048; i++) if (e[i] !== w[i]) dr++;
    for (let i = 2048; i < 4096; i++) if (e[i] !== w[i]) dv++;
    if (dv) badv++;
    if (dr > maxr) maxr = dr;
    n++;
  }
  ck(n === K, "compared-walls " + n + "/" + K);
  ck(badv === 0, "vram-zero-diffs badv=" + badv);
  ck(maxr === 0, "ram-bit-exact maxr=" + maxr);
}
let nz = 0;
for (let i = 0; i < t.png.length; i++) if (t.png[i]) nz++;
ck(nz > 1000, "video-nonblank nz=" + nz);
writeFileSync("build/fq-a.png", pngRGB(256, 240, t.png));
ck(true, "wrote build/fq-a.png");
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail);
