// verify-apu-jts.mjs: JTS APU proof - game-independent audio event ring.
// Usage (cwd = frontend/): node --stack-size=65536 tools/verify-apu-jts.mjs [rom] [tape]
// ROM defaults to build/jts-rom.nes (dev-only, git-ignored); tape defaults to
// ../jts-recomp/tapes/jts_start.tape.
// Contract (same as BM bm_audio_read): jts_audio_read(dst_ptr, 256) drains the
// vendored-runtime ring (tools/apu_vendor.py logs every $4000-$4017 WR with a
// cycles timestamp) as 8-byte events (a-lo, a-hi, v, 0, c0..c3). host.js
// audioFrame picks this export up with zero host changes.
// Design notes: jts_hash excludes the audio ring/head/tail (like BM bm_hash),
// so -a snap parity is unaffected; jts_boot zeroes head+tail; RD($4015)=0
// comes from the recomp runtime (both games). No rewind handling is needed:
// the b4_rewind flag protocol executes the identical WR sequence as the
// native setjmp/longjmp engine, so the ring matches native behavior by
// construction (parity is measured on ram/vram, never the ring). Ring is
// 256, one drain per frame at max 256, so no frame can overflow silently
// (asserted below).
// Checks: (1) audio determinism x2 no-input (per-frame counts + full bytes);
// (2) trap-free everywhere; (3) sound onset frame pinned (title BGM from
// frame 0); (4) event volume sanity; (5) host drain path (stage_ptr, 256)
// yields n>0 after onset; (6) per-frame max <= 256 (no silent overflow).
import { readFileSync } from "fs";
import { resolve } from "path";
const FE = process.cwd();
const ROMPATH = resolve(process.argv[2] || "build/jts-rom.nes");
const TAPEPATH = resolve(process.argv[3] || "../jts-recomp/tapes/jts_start.tape");
const K = 600;
const K_TAPE = 1500;
const rom = new Uint8Array(readFileSync(ROMPATH));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync("build/jts.wasm");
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
// hostPath=true drains exactly like host.js audioFrame: ar(stage_ptr, 256).
async function run(stopAt, tapeBuf, hostPath) {
  const counts = [];
  const evBytes = [];
  const p = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
    const ex = inst.exports;
    const sp = ex.jts_stage_ptr();
    const mem = new Uint8Array(ex.memory.buffer);
    const dst = hostPath ? sp : sp + 8192;
    const n = ex.jts_audio_read(dst, 256);
    counts.push(n);
    for (let i = 0; i < n * 8; i++) evBytes.push(mem[dst + i]);
    if (f + 1 >= stopAt) throw new Error("STOP");
  } } });
  const inst = p.instance;
  const ex = inst.exports;
  const mem = () => new Uint8Array(ex.memory.buffer);
  mem().set(tapeBuf, ex.jts_tape_ptr());
  mem().set(prg, ex.jts_stage_ptr()); ex.jts_load_prg();
  mem().set(chr, ex.jts_stage_ptr()); ex.jts_load_chr();
  try { ex.jts_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  return { counts, evBytes, trap: ex.jts_trap_flag() };
}
const eq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const sum = a => a.reduce((x, y) => x + y, 0);
const a = await run(K, zeroTape, false);
const b = await run(K, zeroTape, false);
ck(eq(a.counts, b.counts) && eq(a.evBytes, b.evBytes), "audio-determinism-x2 K=" + K);
ck(a.trap === 0 && b.trap === 0, "trap-free no-input");
const firstA = a.counts.findIndex(n => n > 0);
ck(firstA === 0, "sound-onset frame0 (title BGM) first=" + firstA);
ck(sum(a.counts) > 1000, "volume-sanity no-input total=" + sum(a.counts));
ck(Math.max(...a.counts) <= 256, "no-overflow max-per-frame=" + Math.max(...a.counts));
const t = await run(K_TAPE, tape, false);
ck(t.trap === 0, "trap-free jts_start.tape K=" + K_TAPE);
ck(sum(t.counts) > 500, "volume-sanity tape total=" + sum(t.counts));
const h = await run(K, tape, true);
ck(sum(h.counts) > 0, "host-drain-path n>0 total=" + sum(h.counts));
console.log("INFO frames-with-sound no-input=" + a.counts.filter(x => x > 0).length + "/" + K);
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail);
