// verify-ngstats.mjs: D1 damage + D2 HP tables parse/serialize vs real ROMs (device-local).
import { readFileSync } from "fs";
import { parseDamage, serializeDamage, isSafeDamageValue, ngKindLabel, NGDMG_BANK, NGDMG_OFF, NGDMG_COUNT, parseHp, serializeHp, isSafeHpValue, NGHP_BANK, NGHP_OFF, NGHP_COUNT } from "../src/pack/ngstats.js";
const R = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/";
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? " " + extra : "")); if (!ok) fail = 1; };
const hpByRom = {};
for (const [fn, bird] of [["ng-usa.nes", 3], ["ng-redux-v1.nes", 1]]) {
  const rom = new Uint8Array(readFileSync(R + fn));
  const b0 = rom.slice(16, 16 + 16384);
  const p = parseDamage(b0);
  ck(p.values.length === 50, fn + "-parse50");
  const odd = p.values.map((v, i) => [i, v]).filter(([i, v]) => v < 1 || v > 3);
  if (odd.length) console.log("  non-1-3 entries:", odd.map(([i, v]) => i.toString(16) + "=" + v).join(" "));
  ck(p.values[11] === bird, fn + "-bird", "got=" + p.values[11]);
  ck(p.values.slice(0, 44).every(v => v >= 1 && v <= 3), fn + "-range1-3-kinds00-43");
  ck(p.values.slice(44).every(v => v === 255), fn + "-kinds44-49-unused-ff");
  const ser = serializeDamage(p.values);
  ck(ser.length === 50 && ser.every((v, i) => v === b0[NGDMG_OFF + i]), fn + "-roundtrip");
  const h = parseHp(b0);
  ck(h.ok && h.values.length === 48, fn + "-hp-parse48");
  hpByRom[fn] = h.values;
  ck(h.values[11] === 0, fn + "-hp-bird0", "got=" + h.values[11]);
  ck(h.values[0x17] === 16, fn + "-hp-barb16", "got=" + h.values[0x17]);
  ck(h.values[0x0e] === 2, fn + "-hp-0e-2", "got=" + h.values[0x0e]);
  ck(h.values.slice(44, 48).every(v => v === 255), fn + "-hp-kinds44-47-unused-ff");
  const hser = serializeHp(h.values);
  ck(hser.length === 48 && hser.every((v, i) => v === b0[NGHP_OFF + i]), fn + "-hp-roundtrip");
}
ck(hpByRom["ng-usa.nes"].every((v, i) => v === hpByRom["ng-redux-v1.nes"][i]), "hp-base-eq-redux");
ck(NGDMG_BANK === 0 && NGDMG_OFF === 0x3560 && NGDMG_COUNT === 50, "bounds");
ck(NGHP_BANK === 0 && NGHP_OFF === 0x3530 && NGHP_COUNT === 48, "hp-bounds");
ck(ngKindLabel(11) === "bird" && ngKindLabel(0) === "boxer" && ngKindLabel(43) === "leave", "labels");
ck(isSafeDamageValue(0) && isSafeDamageValue(255) && !isSafeDamageValue(256) && !isSafeDamageValue(-1), "safe-range");
ck(isSafeHpValue(0) && isSafeHpValue(255) && !isSafeHpValue(256) && !isSafeHpValue(-1), "hp-safe-range");
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail);
