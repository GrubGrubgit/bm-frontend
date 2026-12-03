// verify-ngrooms.mjs: D3 room tables + D4 records/area/spawn/sprite vs real ROMs (device-local).
import { readFileSync } from "fs";
import { roomTable, room0Records, serializeRoom0Pool, isSafeRoomTag, isSafeRoomByte, isSafeSpawnKind, areaPtrTable, parseAreaEntry, serializeAreaEntry, spawnTablePtr, parseSpawnTriples, spritePtr, spriteBlock, NGROOM_BANK_LEN, NGROOM_STAGE11_N, NGTHR_TBL, NGPOS_TBL, NGKIND_TBL, NGKIND_MAX_SAFE } from "../src/pack/ngrooms.js";
const R = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/";
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? " " + extra : "")); if (!ok) fail = 1; };
const banks = {};
for (const fn of ["ng-usa.nes", "ng-redux-v1.nes"]) {
  const rom = new Uint8Array(readFileSync(R + fn));
  banks[fn] = rom.slice(16 + 2 * 16384, 16 + 3 * 16384);
  ck(banks[fn].length === NGROOM_BANK_LEN, fn + "-bank2-16K");
}
for (const fn of ["ng-usa.nes", "ng-redux-v1.nes"]) {
  const b = banks[fn];
  const t0 = roomTable(b, 0), t1 = roomTable(b, 1);
  ck(t0.ok && t1.ok, fn + "-tables-ok");
  ck(t0.entries[0].ptr === 0x8DD4 && t0.entries[5].ptr === 0x8E0C, fn + "-t0-head", "got=" + t0.entries[0].ptr.toString(16) + "/" + t0.entries[5].ptr.toString(16));
  ck(t0.entries[1].ptr === 0x8DE1 && t0.entries[2].ptr === 0x8DEE, fn + "-t0-12");
  ck(t1.entries[0].ptr === 0x97FA && t1.entries[5].ptr === 0x980F, fn + "-t1-head", "got=" + t1.entries[0].ptr.toString(16) + "/" + t1.entries[5].ptr.toString(16));
  ck(t0.entries[79].ptr === 0x927F && t1.entries[79].ptr === 0x99C5, fn + "-t79");
  const rec = room0Records(b, t0.entries, NGROOM_STAGE11_N);
  ck(rec.ok && rec.records.length === NGROOM_STAGE11_N, fn + "-rec80", "got=" + (rec.records ? rec.records.length : "?" ) + " " + rec.errors.join(","));
  if (rec.ok) {
    const tags = rec.records.map(r => r.tag);
    ck(tags[0] === 4 && tags[1] === 4 && tags[2] === 5 && tags[3] === 2 && tags[5] === 5 && tags[7] === 6 && tags[15] === 7 && tags[21] === 3 && tags[69] === 12 && tags[70] === 11 && tags[72] === 13 && tags[74] === 8 && tags[76] === 9 && tags[79] === 4, fn + "-tags");
    let contig = true;
    for (let i = 0; i + 1 < 80; i++) { if (t0.entries[i + 1].ptr - t0.entries[i].ptr !== 1 + rec.records[i].tag * 3) { contig = false; break; } }
    ck(contig, fn + "-contig80");
    const ser = serializeRoom0Pool(rec.records);
    const span0 = rec.records[0].off, span1 = rec.records[rec.records.length - 1];
    const spanEnd = span1.off + 1 + span1.tag * 3;
    ck(ser.length === spanEnd - span0 && ser.every((v, i) => v === b[span0 + i]), fn + "-pool-roundtrip");
  }
  const ap = areaPtrTable(b, 27);
  ck(ap.ok && ap.ptrs[0] === 0x88E0, fn + "-area-ptr0", "got=" + (ap.ptrs[0] || 0).toString(16));
  const ae = parseAreaEntry(b, 0x8970);
  ck(ae.ok && ae.pairs.length === 4, fn + "-area8970-n4", "got=" + JSON.stringify(ae.pairs));
  ck(ae.pairs[0][0] === 14 && ae.pairs[0][1] === 5 && ae.pairs[3][0] === 14 && ae.pairs[3][1] === 7, fn + "-area8970-pairs");
  const aeSer = serializeAreaEntry(ae.pairs);
  ck(aeSer.length === 10 && aeSer.every((v, i) => v === b[0x0970 + i]), fn + "-area-roundtrip");
  const th = spawnTablePtr(b, NGTHR_TBL, 0), ps = spawnTablePtr(b, NGPOS_TBL, 0), kd = spawnTablePtr(b, NGKIND_TBL, 0);
  ck(th.ptr === 0x9D7A && ps.ptr === 0x9D95 && kd.ptr === 0x9DB0, fn + "-spawn-ptrs", "got=" + th.ptr.toString(16) + "/" + ps.ptr.toString(16) + "/" + kd.ptr.toString(16));
  const st = parseSpawnTriples(b, th.off, ps.off, kd.off, 27);
  ck(st.ok && st.triples.length === 27, fn + "-triples27");
  ck(st.triples[0].thr === 2 && st.triples[1].thr === 4 && st.triples[2].thr === 6, fn + "-thr-head");
  ck(st.triples[0].kind === 3 && st.triples[4].kind === 9, fn + "-kind-spot", "got=" + st.triples[0].kind + "/" + st.triples[4].kind);
  ck(st.triples[0].pos === 223 && st.triples[4].pos === 209, fn + "-pos-spot", "got=" + st.triples[0].pos + "/" + st.triples[4].pos);
  ck(st.triples.every(t => !t.kindUnsafe), fn + "-kinds-safe");
  const s0 = spritePtr(b, 0, 0), s2 = spritePtr(b, 0, 2);
  ck(s0.ptr === 0x8B38 && s2.ptr === 0x8B52, fn + "-spr-ptrs", "got=" + s0.ptr.toString(16) + "/" + s2.ptr.toString(16));
  const b0 = spriteBlock(b, s0.off), b2 = spriteBlock(b, s2.off);
  ck(b0.ok && b0.block.tag === 4 && b2.ok && b2.block.tag === 5, fn + "-spr-tags");
}
const h = (b) => { let s = 0; for (const v of b) s = (s * 31 + v) | 0; return (s >>> 0).toString(16); };
ck(h(banks["ng-usa.nes"]) === h(banks["ng-redux-v1.nes"]), "bank2-base-eq-redux");
ck(isSafeRoomTag(1) && isSafeRoomTag(14) && !isSafeRoomTag(0) && !isSafeRoomTag(15), "tag-range");
ck(isSafeRoomByte(0) && isSafeRoomByte(255) && !isSafeRoomByte(256), "byte-range");
ck(isSafeSpawnKind(0) && isSafeSpawnKind(NGKIND_MAX_SAFE) && !isSafeSpawnKind(44) && !isSafeSpawnKind(50), "kind-range");
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail);
