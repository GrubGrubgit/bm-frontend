// verify-ng-dmc.mjs: DMC sample-reader proof for the frontend ApuStream.
// Real NG ROM bytes (device-local), synthetic bit-following, no-mem silence.
import { readFileSync } from "fs";
import { ApuStream } from "../src/audio/apu.js";
const ROM = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/ng-usa.nes";
const rom = new Uint8Array(readFileSync(ROM));
const prg = rom.slice(16, 16 + 131072);
const fixed = prg.slice(7 * 16384, 8 * 16384);
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? " " + extra : "")); if (!ok) fail = 1; };
// 1. real drum #1: 4012=F0 (-> $FC00), 4013=10 (len 257), 4015=1F
{
  const st = new ApuStream(48000);
  ck(st.setDmcMemory(fixed) === 16384, "setDmcMemory-len");
  const ev0 = [[0x4012, 0xF0, 0], [0x4013, 0x10, 0], [0x4015, 0x1F, 0]];
  let peak = 0, n = 0;
  for (let f = 0; f < 70; f++) {
    const b = st.pushFrame(f, f === 0 ? ev0 : []);
    n += b.length;
    for (let i = 0; i < b.length; i++) { const a = Math.abs(b[i]); if (a > peak) peak = a; }
  }
  const a = st.audit();
  ck(a.dmcEnabled === true, "audit-dmcEnabled");
  ck(a.wroteDmcSample === true, "audit-wroteDmcSample");
  ck(a.dmcFetches === 257, "fetches-257", "got=" + a.dmcFetches);
  ck(a.dmcNoMem !== true, "mem-present");
  ck(peak > 0.01, "drum-energy", "peak=" + peak.toFixed(3));
  console.log("  sample bytes @0x3C00:", Array.from(fixed.slice(0x3C00, 0x3C08)).map(v => v.toString(16).padStart(2, "0")).join(" "));
}
// 2. bit-following: synthetic 1-byte samples, len latch 0 -> remain 1
{
  const ff = new Uint8Array(16384).fill(0xFF);
  const st = new ApuStream(48000);
  st.setDmcMemory(ff);
  st.pushFrame(0, [[0x4011, 0x40, 0], [0x4012, 0x00, 0], [0x4013, 0x00, 0], [0x4015, 0x1F, 0]]);
  for (let f = 1; f < 4; f++) st.pushFrame(f, []);
  ck(st.apu.dmc.delta === 80, "ff-byte-delta", "got=" + st.apu.dmc.delta);
  ck(st.apu.dmc.remain === 0, "ff-remain-spent");
  const zz = new Uint8Array(16384).fill(0x00);
  const st2 = new ApuStream(48000);
  st2.setDmcMemory(zz);
  st2.pushFrame(0, [[0x4011, 0x40, 0], [0x4012, 0x00, 0], [0x4013, 0x00, 0], [0x4015, 0x1F, 0]]);
  for (let f = 1; f < 4; f++) st2.pushFrame(f, []);
  ck(st2.apu.dmc.delta === 48, "00-byte-delta", "got=" + st2.apu.dmc.delta);
}
// 3. no memory: no crash, silence path, flag set
{
  const st = new ApuStream(48000);
  let peak = 0;
  for (let f = 0; f < 10; f++) {
    const b = st.pushFrame(f, f === 0 ? [[0x4012, 0xF0, 0], [0x4013, 0x10, 0], [0x4015, 0x1F, 0]] : []);
    for (let i = 0; i < b.length; i++) { const a = Math.abs(b[i]); if (a > peak) peak = a; }
  }
  ck(st.audit().dmcNoMem === true, "nomem-flag");
  ck(peak < 0.02, "nomem-near-silent", "peak=" + peak.toFixed(3));
}
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail);
