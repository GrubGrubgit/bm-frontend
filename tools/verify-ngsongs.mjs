// verify-ngsongs.mjs: song table + track tables vs real ROMs (device-local).
import { readFileSync } from "fs";
import { songTable, pulseTable, triTable, serializeSongTable, NGSONG_TBL, NGSONG_N, NGPULSE_TBL, NGPULSE_N, NGTRI_TBL, NGTRI_N, NGSTAGE11_SONG, NGSTAGE11_HDR } from "../src/pack/ngsongs.js";
const R = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/";
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? " " + extra : "")); if (!ok) fail = 1; };
const roms = {};
for (const fn of ["ng-usa.nes", "ng-redux-v1.nes"]) {
  const rom = new Uint8Array(readFileSync(R + fn));
  roms[fn] = { b2: rom.slice(16 + 2 * 16384, 16 + 3 * 16384), b3: rom.slice(16 + 3 * 16384, 16 + 4 * 16384) };
  ck(roms[fn].b2.length === 16384 && roms[fn].b3.length === 16384, fn + "-banks-16K");
}
for (const fn of ["ng-usa.nes", "ng-redux-v1.nes"]) {
  const { b2, b3 } = roms[fn];
  const st = songTable(b3);
  ck(st.ok && st.entries.length === NGSONG_N, fn + "-songs32", "got=" + (st.entries ? st.entries.length : "?"));
  if (st.ok) {
    ck(st.entries[NGSTAGE11_SONG].ptr === NGSTAGE11_HDR, fn + "-stage11-song2-882B", "got=" + st.entries[NGSTAGE11_SONG].ptr.toString(16));
    ck(st.entries[0].ptr === 0xBF70, fn + "-song1-BF70", "got=" + st.entries[0].ptr.toString(16));
    const shared = [7, 8, 9, 12, 30].every((i) => st.entries[i].ptr === 0x8F73);
    ck(shared, fn + "-shared-8F73-x5");
    ck(st.entries.every((e) => e.ptr >= 0x8000 && e.ptr < 0xC000), fn + "-hdrs-in-bank3");
    const ser = serializeSongTable(st.entries);
    ck(ser.length === 64 && ser.every((v, i) => v === b3[NGSONG_TBL + i]), fn + "-songtable-roundtrip");
  }
  const pt = pulseTable(b2);
  ck(pt.ok && pt.entries.length === NGPULSE_N, fn + "-pulse109");
  if (pt.ok) {
    ck(pt.entries[13].ptr === 0x8933, fn + "-pulse13-8933", "got=" + pt.entries[13].ptr.toString(16));
    ck(pt.entries.every((e) => e.ptr >= 0x8800 && e.ptr <= 0x93FF), fn + "-pulse-range");
    const term = b2[NGPULSE_TBL + NGPULSE_N * 2] | (b2[NGPULSE_TBL + NGPULSE_N * 2 + 1] << 8);
    ck(term === 0xFFFF, fn + "-pulse-term-FFFF", "got=" + term.toString(16));
  }
  const tt = triTable(b3);
  ck(tt.ok && tt.entries.length === NGTRI_N, fn + "-tri23");
  if (tt.ok) {
    ck(tt.entries[0].ptr === 0x85DF && tt.entries[4].ptr === 0x8637 && tt.entries[6].ptr === 0x8663, fn + "-tri-0-4-6");
    ck(tt.entries.every((e) => e.ptr >= 0x8500 && e.ptr <= 0x9000), fn + "-tri-range");
  }
  ck(b3[0x05DF] === 0x02 && b3[0x05E0] === 0x0F && b3[0x05E1] === 0x02 && b3[0x05E2] === 0x0E, fn + "-track-descending-85DF");
  ck(b3[0x0933] === 0x12 && b3[0x0934] === 0x10 && b3[0x0935] === 0x0B, fn + "-track-lead-8933");
  let end = -1;
  for (let o = 0x05DF; o < 0x0700 - 1; o++) { if (b3[o] === 0xFF && b3[o + 1] === 0x00) { end = o; break; } }
  ck(end > 0x05DF, fn + "-track-ff00-term", "at=" + (end >= 0 ? end.toString(16) : "?"));
  ck(b3[0x082B] === 0x00 && b3[0x082C] === 0x43 && b3[0x082D] === 0x88 && b3[0x082E] === 0x01, fn + "-hdr882B-head");
}
process.exit(fail ? 1 : 0);
