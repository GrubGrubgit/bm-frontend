// verify-pack-cv2stats.mjs: CV2 ROM tables + stats model (RE, live-pinned).
// Usage (cwd = frontend/): node tools/verify-pack-cv2stats.mjs
// ROM-only + model round-trip (no live wasm: vendor hooks NOT yet wired).
// Tables are bank1 ROM bytes (PRG bank 1, 16KB, CPU $8000-$BFFF).
import { readFileSync } from "fs";
import {
  CV2WHIP_BANK, CV2WHIP_OFF, CV2WHIP_COUNT, CV2WHIP_STOCK,
  CV2SUB_BANK, CV2SUB_OFF, CV2SUB_COUNT, CV2SUB_STOCK,
  CV2TOUCH_BANK, CV2TOUCH_OFF, CV2TOUCH_COUNT, CV2TOUCH_STOCK,
  CV2TPTR_BANK, CV2TPTR_OFF, CV2TPTR_COUNT,
  CV2TYPEPTR_BANK, CV2TYPEPTR_OFF, CV2TYPEPTR_COUNT,
  CV2HBX_BANK, CV2HBX_OFF, CV2HBX_COUNT,
  CV2HBY_BANK, CV2HBY_OFF, CV2HBY_COUNT,
  CV2_NODBL_TYPES, cv2Doubles,
  parseWhip, serializeWhip, parseSub, serializeSub,
  parseTouch, serializeTouch, cv2StatsDocVals,
} from "../src/pack/cv2stats.js";
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? " " + extra : "")); if (!ok) fail = 1; };
const eq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const rom = new Uint8Array(readFileSync("build/cv2-rom.nes"));
ck(rom.length === 262160, "rom-size-256k", "got=" + rom.length);
const prg = rom.slice(16, 16 + 131072);
ck(prg.length === 131072, "rom-prg-128k");
const bank1 = prg.slice(16384, 32768);
ck(bank1.length === 16384, "rom-bank1-16k");
ck(CV2WHIP_BANK === 1 && CV2WHIP_OFF === 0x0BE2 && CV2WHIP_COUNT === 8, "const-whip");
ck(CV2SUB_BANK === 1 && CV2SUB_OFF === 0x0BE7 && CV2SUB_COUNT === 10, "const-sub");
ck(CV2TOUCH_BANK === 1 && CV2TOUCH_OFF === 0x0BB7 && CV2TOUCH_COUNT === 32, "const-touch");
ck(CV2TPTR_BANK === 1 && CV2TPTR_OFF === 0x0BF1 && CV2TPTR_COUNT === 32, "const-tptr");
ck(CV2TYPEPTR_BANK === 1 && CV2TYPEPTR_OFF === 0x0AC0 && CV2TYPEPTR_COUNT === 64, "const-typeptr");
ck(CV2HBX_BANK === 1 && CV2HBX_OFF === 0x0B7E && CV2HBX_COUNT === 16, "const-hbx");
ck(CV2HBY_BANK === 1 && CV2HBY_OFF === 0x0B80 && CV2HBY_COUNT === 16, "const-hby");
ck(eq(Array.from(bank1.slice(CV2WHIP_OFF, CV2WHIP_OFF + 8)), CV2WHIP_STOCK), "rom-whip-stock");
ck(eq(Array.from(bank1.slice(CV2SUB_OFF, CV2SUB_OFF + 10)), CV2SUB_STOCK), "rom-sub-stock");
ck(eq(Array.from(bank1.slice(CV2TOUCH_OFF, CV2TOUCH_OFF + 32)), CV2TOUCH_STOCK), "rom-touch-stock");
const TPTR_EXP = [255,139,9,140,19,140,29,140,39,140,49,140,59,140,4,8,12,16,32,48,64,80,96,128,3,6,9,12,24,36,48,60];
ck(eq(Array.from(bank1.slice(CV2TPTR_OFF, CV2TPTR_OFF + 32)), TPTR_EXP), "rom-tptr-stock");
const TYPEPTR_EXP = [86,139,94,139,92,139,87,139,119,139,97,139,97,139,87,139,94,139,94,139,94,139,87,139,94,139,87,139,94,139,87,139,87,139,97,139,94,139,87,139,87,139,100,139,87,139,87,139,100,139,111,139,94,139,103,139,87,139,87,139,87,139,101,139];
ck(eq(Array.from(bank1.slice(CV2TYPEPTR_OFF, CV2TYPEPTR_OFF + 64)), TYPEPTR_EXP), "rom-typeptr-stock");
ck(eq(Array.from(bank1.slice(CV2HBX_OFF, CV2HBX_OFF + 16)), [252,12,6,252,4,4,252,2,2,2,2,2,0,4,4,0]), "rom-hbx-stock");
ck(eq(Array.from(bank1.slice(CV2HBY_OFF, CV2HBY_OFF + 16)), [6,252,4,4,252,2,2,2,2,2,0,4,4,0,15,4]), "rom-hby-stock");
const pw = parseWhip(bank1);
ck(pw.ok && eq(pw.values, CV2WHIP_STOCK), "parse-whip-ok");
const ps = parseSub(bank1);
ck(ps.ok && eq(ps.values, CV2SUB_STOCK), "parse-sub-ok");
const pt = parseTouch(bank1);
ck(pt.ok && eq(pt.values, CV2TOUCH_STOCK), "parse-touch-ok");
ck(eq(Array.from(serializeWhip(CV2WHIP_STOCK)), CV2WHIP_STOCK), "serialize-whip-roundtrip");
ck(eq(Array.from(serializeSub(CV2SUB_STOCK)), CV2SUB_STOCK), "serialize-sub-roundtrip");
ck(eq(Array.from(serializeTouch(CV2TOUCH_STOCK)), CV2TOUCH_STOCK), "serialize-touch-roundtrip");
const bad = parseWhip(new Uint8Array(100));
ck(!bad.ok, "parse-rejects-short-bank");
ck(JSON.stringify(CV2_NODBL_TYPES) === JSON.stringify([0x21,0x22,0x25,0x28,0x2D,0x30,0x34]), "nodbl-list");
ck(cv2Doubles(0x17, 0) === true, "doubles-t17");
ck(cv2Doubles(0x21, 0) === false, "nodouble-t21");
ck(cv2Doubles(0x17, 1) === false, "nodouble-s30");
ck(cv2Doubles(0x22, 0) === false && cv2Doubles(0x30, 0) === false, "nodouble-list-rest");
const dv = cv2StatsDocVals({ whip: CV2WHIP_STOCK.slice(), sub: CV2SUB_STOCK.slice(), touch: CV2TOUCH_STOCK.slice(), junk: [1] });
ck(eq(dv.whip, CV2WHIP_STOCK) && eq(dv.sub, CV2SUB_STOCK) && eq(dv.touch, CV2TOUCH_STOCK) && !("junk" in dv), "model-docvals");
ck(Object.keys(cv2StatsDocVals({ whip: [1,2], sub: "x", touch: [300] })).length === 0, "model-docvals-reject");
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail);
