// verify-ngrooms-d7.mjs: D7 follower timelines vs real ROMs (device-local).
// cwd = frontend/. Checks: table bounds 0x00..0x6C + $FFFF after, golden
// entries (ptr + full pairs + loop flag), sentinel tableIdx 0x44/0x4C/0x4D
// present, $FF area loop markers in id 0, base==redux, roundtrips.
import { readFileSync } from "fs";
import { followerEntry, serializeFollowerTimeline, isSafeTableIdx, NGFOLLOW_MAX_ID, NGFOLLOW_END_ID, NGSENT_SCORE, NGSENT_BR0, NGSENT_BR1, NGROOM_BANK_LEN } from "../src/pack/ngrooms.js";
const R = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/";
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? " " + extra : "")); if (!ok) fail = 1; };
const banks = {};
for (const fn of ["ng-usa.nes", "ng-redux-v1.nes"]) {
  const rom = new Uint8Array(readFileSync(R + fn));
  banks[fn] = rom.slice(16 + 2 * 16384, 16 + 3 * 16384);
  ck(banks[fn].length === NGROOM_BANK_LEN, fn + "-bank2-16K");
}
const jp = (pairs) => JSON.stringify(pairs);
for (const fn of ["ng-usa.nes", "ng-redux-v1.nes"]) {
  const b = banks[fn];
  let allOk = true;
  const idxSet = {};
  for (let i = 0; i <= NGFOLLOW_MAX_ID; i++) {
    const e = followerEntry(b, i);
    if (!e.ok || !e.loop) { allOk = false; break; }
    for (const pr of e.pairs) { idxSet[pr[1]] = 1; if (!isSafeTableIdx(pr[1])) allOk = false; }
  }
  ck(allOk, fn + "-all-109-loop");
  const endE = followerEntry(b, NGFOLLOW_END_ID);
  ck(!endE.ok, fn + "-6D-out-of-range");
  const e11 = followerEntry(b, 0x11);
  ck(e11.ok && e11.ptr === 0x8945 && jp(e11.pairs) === jp([[13, 0], [13, 1], [0, 4]]), fn + "-id11", "got=" + e11.ptr.toString(16) + " " + jp(e11.pairs));
  const e1a = followerEntry(b, 0x1A);
  ck(e1a.ok && e1a.ptr === 0x8970 && jp(e1a.pairs) === jp([[14, 5], [14, 6], [14, 5], [14, 7], [0, 0]]), fn + "-id1A", "got=" + e1a.ptr.toString(16) + " " + jp(e1a.pairs));
  const e3e = followerEntry(b, 0x3E);
  ck(e3e.ok && e3e.ptr === 0x8A23 && e3e.pairs.length === 7 && e3e.pairs[2][0] === 20 && e3e.pairs[2][1] === 73 && e3e.pairs[6][0] === 0, fn + "-id3E", "got=" + e3e.ptr.toString(16) + " " + jp(e3e.pairs));
  const e40 = followerEntry(b, 0x40);
  ck(e40.ok && e40.ptr === 0x8A35 && jp(e40.pairs) === jp([[48, 76], [96, 77], [0, 24]]), fn + "-id40", "got=" + e40.ptr.toString(16) + " " + jp(e40.pairs));
  const e44 = followerEntry(b, 0x44);
  ck(e44.ok && e44.ptr === 0x8A45 && jp(e44.pairs) === jp([[0, 83]]), fn + "-id44", "got=" + e44.ptr.toString(16) + " " + jp(e44.pairs));
  const e6a = followerEntry(b, 0x6A);
  ck(e6a.ok && e6a.ptr === 0x8B21 && e6a.pairs.length === 7 && e6a.pairs[4][1] === 108 && e6a.pairs[5][1] === 132, fn + "-id6A", "got=" + e6a.ptr.toString(16) + " " + jp(e6a.pairs));
  const e00 = followerEntry(b, 0);
  ck(e00.ok && e00.ptr === 0x88E0 && e00.pairs.length === 16 && e00.pairs[1][0] === 255 && e00.pairs[15][0] === 0, fn + "-id00-ff-loop", "got=n" + e00.pairs.length);
  ck(idxSet[NGSENT_SCORE] === 1 && idxSet[NGSENT_BR0] === 1 && idxSet[NGSENT_BR1] === 1, fn + "-sentinels-44-4C-4D");
  const ser = serializeFollowerTimeline(e40.pairs);
  ck(ser.length === 6 && ser.every((v, i) => v === b[e40.off + i]), fn + "-id40-roundtrip");
  const ser1a = serializeFollowerTimeline(e1a.pairs);
  ck(ser1a.length === 10 && ser1a.every((v, i) => v === b[e1a.off + i]), fn + "-id1A-roundtrip");
}
const eq = (a, c) => jp(a) === jp(c);
const ids = [0, 17, 26, 62, 64, 68, 106, 65, 63];
let same = true;
for (const id of ids) {
  const x = followerEntry(banks["ng-usa.nes"], id);
  const y = followerEntry(banks["ng-redux-v1.nes"], id);
  if (!eq(x.pairs, y.pairs) || x.ptr !== y.ptr) same = false;
}
ck(same, "base-eq-redux-followers");
ck(isSafeTableIdx(0) && isSafeTableIdx(255) && !isSafeTableIdx(256) && !isSafeTableIdx(-1), "idx-range");
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail);
