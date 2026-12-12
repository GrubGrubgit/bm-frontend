// verify-cv2-a.mjs: CV2 Phase A proof -- wasm port of the live lifted TU.
// Usage (cwd = frontend/):
//   CV2_SCRATCH=<empty-dir> node --stack-size=65536 tools/verify-cv2-a.mjs [rom] [tape]
// ROM defaults to build/cv2-rom.nes (dev-only, git-ignored); tape defaults to
// ../cv2-recomp/tapes/cv2_title_start_walk.tape. CV2_REPO env overrides path.
// Checks: (1) boot determinism x2, 600f no-input, trap-free;
// (2) tape run 600f trap-free + snap-vs-native parity: native combined_run.c
// is rebuilt via the repo mkcombo.py in scratch and run on the same ROM+tape;
// native dumps every 30th NMI (nmi_seen%30==0), so wasm snaps at (f+1)%30==0;
// bar is vram 0 diffs AND ram 0 diffs (same harness point, post-NMI);
// (3) video nonzero pixels + PNG to build/cv2-a.png.
import { readFileSync, writeFileSync } from "fs";
import { deflateSync, crc32 } from "zlib";
import { execFileSync } from "child_process";
import { resolve } from "path";
function pngRGB(w, h, rgba) {
  const rows = [];
  for (let y = 0; y < h; y++) {
    const row = Buffer.alloc(1 + w * 3); row[0] = 0;
    for (let x = 0; x < 256; x++) { row[1+x*3] = rgba[(y*w+x)*4]; row[1+x*3+1] = rgba[(y*w+x)*4+1]; row[1+x*3+2] = rgba[(y*w+x)*4+2]; }
    rows.push(row);
  }
  const c = deflateSync(Buffer.concat(rows), { level: 6 });
  const chunk = (t, d) => { const hh = Buffer.alloc(8); hh.writeUInt32BE(d.length, 0); t.copy(hh, 4);
    const cr = Buffer.alloc(4); cr.writeUInt32BE(crc32(Buffer.concat([t, d])) >>> 0, 0); return Buffer.concat([hh, d, cr]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk(Buffer.from("IHDR"), ihdr), chunk(Buffer.from("IDAT"), c), chunk(Buffer.from("IEND"), Buffer.alloc(0))]);
}
const FE = process.cwd();
const CV2_REPO = process.env.CV2_REPO || resolve(FE, "../cv2-recomp");
const ROMPATH = resolve(process.argv[2] || "build/cv2-rom.nes");
const TAPEPATH = resolve(process.argv[3] || CV2_REPO + "/tapes/cv2_title_start_walk.tape");
const K = +(process.env.CV2_K || 600);
const rom = new Uint8Array(readFileSync(ROMPATH));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync("build/cv2.wasm");
const TAPE_N = 65536;
function parseTape(path) {
  const buf = new Uint8Array(TAPE_N);
  let lastm = 0, lastf = 0;
  for (const ln of readFileSync(path, "utf8").split("\n")) {
    const m = ln.trim().split(/\s+/);
    if (m.length < 2) continue;
    const fr = +m[0], mk = parseInt(m[1], 16);
    for (let i = lastf; i < fr && i < TAPE_N; i++) buf[i] = lastm;
    lastm = mk; lastf = fr;
  }
  for (let i = lastf; i < TAPE_N; i++) buf[i] = lastm;
  return buf;
}
const tape = parseTape(TAPEPATH);
const zeroTape = new Uint8Array(TAPE_N);
let fail = 0;
const ck = (ok, name) => { console.log((ok ? "PASS" : "FAIL") + " " + name); if (!ok) fail = 1; };
async function run(stopAt, tapeBuf, dumpSnaps) {
  const hashes = [];
  const snaps = [];
  let png = null;
  const p = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
    if (dumpSnaps && ((f + 1) % 30 === 0)) {
      inst.exports.cv2_snap();
      const sp = inst.exports.cv2_stage_ptr();
      const mem = new Uint8Array(inst.exports.memory.buffer);
      snaps.push(Buffer.from(mem.slice(sp, sp + 4160)));
    }
    hashes.push(inst.exports.cv2_hash() >>> 0);
    if (f === 300) png = Buffer.from(new Uint8Array(inst.exports.memory.buffer).slice(inst.exports.cv2_video_ptr(), inst.exports.cv2_video_ptr() + 256 * 240 * 4));
    if (f + 1 >= stopAt) throw new Error("STOP");
  } } });
  const inst = p.instance;
  const ex = inst.exports;
  const mem = () => new Uint8Array(ex.memory.buffer);
  mem().set(tapeBuf, ex.cv2_tape_ptr());
  mem().set(prg, ex.cv2_stage_ptr()); ex.cv2_load_prg();
  mem().set(chr, ex.cv2_stage_ptr()); ex.cv2_load_chr();
  try { ex.cv2_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  let drained = 0, chunk = 1;
  while (chunk > 0 && drained < 200000) { chunk = ex.cv2_audio_read(ex.cv2_stage_ptr(), 256); drained += chunk; }
  return { hashes, snaps, png, trap: ex.cv2_trap_flag(), apuHead: ex.cv2_apu_head(), drained, st30: ex.cv2_ram_rd(0x30), st51: ex.cv2_ram_rd(0x51), scrX: ex.cv2_ram_rd(0x348) };
}
const eq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const a = await run(K, zeroTape, false);
const b = await run(K, zeroTape, false);
ck(eq(a.hashes, b.hashes), "reset-determinism K=" + K);
ck(a.trap === 0 && b.trap === 0, "trap-free no-input");
const TK = 1300;
const t = await run(TK, tape, true);
ck(t.trap === 0, "trap-free " + TAPEPATH.split("/").pop() + " K=" + TK);
ck(t.snaps.length === Math.floor(TK / 30), "snap cadence " + t.snaps.length + "==" + Math.floor(TK / 30));
console.log("apu head no-input=" + a.apuHead + " drained=" + a.drained + " | tape head=" + t.apuHead + " drained=" + t.drained);
ck(t.apuHead > 0 && t.drained > 100, "apu ring fills+drains on tape run");
// Native reference: rebuild combined_run.c via repo mkcombo.py, gcc, same ROM+tape.
const scratch = process.env.CV2_SCRATCH;
if (!scratch || process.env.CV2_NONATIVE) { console.log("SKIP native-parity (scratch unset or CV2_NONATIVE)"); }
else {
  execFileSync("sh", ["-c", "python3 " + CV2_REPO + "/tools/lift/mkcombo.py && cp build/eng/combined_run.c " + scratch + "/combined_run.c && gcc -O1 -I " + CV2_REPO + "/tools/lift" + " " + scratch + "/combined_run.c -o " + scratch + "/eng_run"], { cwd: CV2_REPO + "/tools/lift", stdio: "pipe" });
  execFileSync(scratch + "/eng_run", [ROMPATH, TAPEPATH, String(TK)], { cwd: scratch, stdio: "pipe" });
  const nat = readFileSync(scratch + "/eng_snap.bin");
  const R = 4160;
  let n = 0, badv = 0, maxr = 0, badf = 0;
  for (let j = 0; j < t.snaps.length && (j + 1) * R <= nat.length; j++, n++) {
    const e = nat.slice(j * R, j * R + 4096), w = t.snaps[j].slice(0, 4096);
    let dr = 0, dv = 0;
    for (let i = 0; i < 2048; i++) if (e[i] !== w[i]) dr++;
    for (let i = 2048; i < 4096; i++) if (e[i] !== w[i]) dv++;
    if (dv) badv++;
    if (dr > maxr) maxr = dr;
    const ef = nat.slice(j * R + 32, j * R + 46), wf = t.snaps[j].slice(32, 46);
    for (let i = 0; i < 14; i++) if (ef[i] !== wf[i]) badf++;
  }
  ck(n > 0 && badv === 0, "native-parity vram 0-diffs (" + n + " records)");
  ck(n > 0 && maxr === 0, "native-parity ram 0-diffs (max " + maxr + ")");
  ck(n > 0 && badf === 0, "native-parity footer regs 0-diffs");
}
let nz = 0;
for (let i = 0; i < t.png.length; i += 4) if (t.png[i] || t.png[i+1] || t.png[i+2]) nz++;
ck(nz > 1000, "video nonzero pixels: " + nz);
writeFileSync("build/cv2-a.png", pngRGB(256, 240, t.png));
console.log(nz > 1000 ? "WROTE build/cv2-a.png" : "PNG skipped");
console.log("final state $30=" + t.st30 + " $51=" + t.st51 + " $0348=" + t.scrX);
process.exit(fail ? 1 : 0);
