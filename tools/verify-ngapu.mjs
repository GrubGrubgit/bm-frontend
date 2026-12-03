// verify-ngapu.mjs: APU event stream advances in gameplay (device-local,
// live wasm run). Checks: trap-free, apu_head grows, drained events are
// audio-reg writes ($4000-$4017) with monotonic cycle stamps, pulse
// channels ($4000-$4003) present (music, not just $4017 frame counter).
// NOTE: apu_ring is 256 entries and wraps; the drain is rotated to
// chronological order starting at slot (head & 255) before validating.
import { readFileSync } from "fs";
const D = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe";
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? " " + extra : "")); if (!ok) fail = 1; };
const bytes = readFileSync(D + "/frontend/build/ng.wasm");
for (const fn of ["ng-usa.nes", "ng-redux-v1.nes"]) {
  const rom = new Uint8Array(readFileSync(D + "/work/roms-new/" + fn));
  const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
  const tb = new Uint8Array(131072);
  for (let f = 300; f < 3000; f += 300) for (let i = f; i < f + 12; i++) tb[i] = 0x08;
  for (let i = 3200; i < 131072; i++) tb[i] = 0x80;
  const K = 3600;
  let inst;
  const p = await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => { if (f + 1 >= K) throw new Error("STOP"); } } });
  inst = p.instance; const ex = inst.exports; const m0 = new Uint8Array(ex.memory.buffer);
  m0.set(tb, ex.ng_tape_ptr()); m0.set(prg, ex.ng_stage_ptr()); ex.ng_load_prg();
  m0.set(chr, ex.ng_stage_ptr()); ex.ng_load_chr();
  try { ex.ng_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  ck(ex.ng_trap_flag() === 0, fn + "-trap0");
  const head = ex.ng_apu_head();
  ck(head > 500, fn + "-apu-head-grows", "head=" + head);
  const dstPtr = ex.ng_stage_ptr();
  const want = Math.min(head, 256);
  const got = ex.ng_audio_read(dstPtr, want);
  ck(got === want, fn + "-drain", "n=" + got + "/" + want);
  const dv = new DataView(ex.memory.buffer);
  const evs = [];
  for (let i = 0; i < got; i++) {
    const b = dstPtr + i * 8;
    evs.push([dv.getUint8(b) | (dv.getUint8(b + 1) << 8), dv.getUint8(b + 2), dv.getUint32(b + 4, true)]);
  }
  const chrono = head <= 256 ? evs : evs.map((_, i) => evs[(head + i) & 255]);
  let okAddr = true, mono = true, lastCyc = -1, pulse = false;
  for (const [a, v, cyc] of chrono) {
    if (a < 0x4000 || a >= 0x4018 || a === 0x4014 || a === 0x4016 || a === 0x4017) okAddr = false;
    if (cyc < lastCyc) mono = false;
    lastCyc = cyc;
    if (a >= 0x4000 && a <= 0x4003) pulse = true;
  }
  ck(okAddr, fn + "-addrs-audio-regs");
  ck(mono, fn + "-cycles-monotonic");
  ck(pulse, fn + "-pulse-present");
}
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail ? 1 : 0);
