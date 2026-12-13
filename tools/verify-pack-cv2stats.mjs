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
  CV2_NODBL_TYPES, cv2Doubles, CV2SPAWN,
  parseWhip, serializeWhip, parseSub, serializeSub,
  parseTouch, serializeTouch, cv2StatsDocVals,
  CV2KIND_N, cv2KindKeyOk, cv2StatKnobs, cv2StatRowDescs, cv2StatsPatches,
} from "../src/pack/cv2stats.js";
import { validateCustomPack, applyOverlay, makePatch } from "../src/pack/overlay.js";
import { buildPack } from "../src/pack/builder.js";
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? " " + extra : "")); if (!ok) fail = 1; };
const eq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const p1check = (b1, w) => { const r = cv2StatsPatches(b1, { whip: w }); return r.length === 1 && r[0].bank === 1 && r[0].off === CV2WHIP_OFF; };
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
ck(JSON.stringify(CV2_NODBL_TYPES) === JSON.stringify([0x21,0x22,0x25,0x26,0x27,0x2D,0x2E,0x2F,0x34]), "nodbl-list");
ck(cv2Doubles(0x17, 0) === true, "doubles-t17");
ck(cv2Doubles(0x21, 0) === false, "nodouble-t21");
ck(cv2Doubles(0x17, 1) === false, "nodouble-s30");
ck(cv2Doubles(0x22, 0) === false && cv2Doubles(0x34, 0) === false, "nodouble-list-rest");
ck(cv2Doubles(0x28, 0) === true && cv2Doubles(0x2E, 0) === false && cv2Doubles(0x30, 0) === true && cv2Doubles(0x35, 0) === true, "doubles-code-exact");
const dv = cv2StatsDocVals({ "23": { hp: 1, touch: 0 }, "7": { hp: 255 }, junk: { hp: 1 }, "64": { hp: 1 }, "3": { hp: 300, touch: -1 } });
ck(dv.kinds && dv.kinds["23"].hp === 1 && dv.kinds["23"].touch === 0 && dv.kinds["7"].hp === 255, "model-docvals");
ck(!dv.kinds.junk && !dv.kinds["64"] && !dv.kinds["3"], "model-docvals-reject");
ck(Object.keys(cv2StatsDocVals({})).length === 0, "model-docvals-empty");
ck(CV2KIND_N === 64 && cv2KindKeyOk("23") && cv2KindKeyOk("0") && !cv2KindKeyOk("64") && !cv2KindKeyOk("x"), "model-kindkey");
ck(cv2StatKnobs().length === 5 && cv2StatRowDescs().length === 50, "model-rows");
const p0 = cv2StatsPatches(bank1, { whip: CV2WHIP_STOCK.slice(), sub: CV2SUB_STOCK.slice(), touch: CV2TOUCH_STOCK.slice() });
ck(p0.length === 0, "model-patches-stock");
const w1 = CV2WHIP_STOCK.slice(); w1[0] = 9;
ck(p1check(bank1, w1), "model-patches-one");
// ---- E2. spawn-record table (static RE, ROM cross-checked) ----
function quadsAt(off) {
  const q = [];
  for (let i = 0; i < 44; i++) {
    const x = bank1[off + 4 * i];
    if (x === 0xFF) return q;
    q.push([x, bank1[off + 4 * i + 1], bank1[off + 4 * i + 2], bank1[off + 4 * i + 3]]);
  }
  return null;
}
const q90ac = quadsAt(0x90AC - 0x8000);
ck(q90ac && q90ac.some((r) => r[2] === 0x17 && r[3] === 0x01), "rom-spawn-area0-live17");
const q9fe4 = quadsAt(0x9FE4 - 0x8000);
ck(q9fe4 && q9fe4.some((r) => r[2] === 0x13 && r[3] === 0x02) && q9fe4.some((r) => r[2] === 0x03 && r[3] === 0x01), "rom-spawn-area2-live");
ck(Object.keys(CV2SPAWN).sort().join(",") === "0,1,2,3,4", "spawn-areas");
ck(CV2SPAWN[0][23].hp.indexOf(0x01) >= 0 && CV2SPAWN[0][23].final.indexOf(0x02) >= 0, "spawn-a0-t17");
ck(CV2SPAWN[2][19].hp.join() === "2" && CV2SPAWN[2][19].final.join() === "4", "spawn-a2-t13");
ck(CV2SPAWN[2][3].hp.join() === "1,2,15" && CV2SPAWN[2][3].final.join() === "2,4,30", "spawn-a2-t03");
let a1single = true;
for (const k of Object.keys(CV2SPAWN[1])) { const e = CV2SPAWN[1][k]; if (e.hp.join() !== e.final.join()) a1single = false; }
ck(a1single, "spawn-area1-all-single");
// ---- F. overlay pack shape (cv2 stats) ----
const cvPack = { customVersion: 1, id: "c-test", name: "t", baseCrc: "12345678", patches: [], stats: { cv2: { kinds: { "23": { hp: 1, touch: 0 } } } } };
const cvOk = validateCustomPack(cvPack);
ck(cvOk.ok && cvOk.stats && cvOk.stats.cv2 && cvOk.stats.cv2.kinds["23"].hp === 1, "overlay-cv2-accept");
const cvBad = validateCustomPack({ customVersion: 1, id: "c-test", name: "t", baseCrc: "12345678", patches: [], stats: { cv2: { kinds: { "64": { hp: 1 }, "3": { hp: 300 } } } } });
ck(!cvBad.ok, "overlay-cv2-reject");
const cvBad2 = validateCustomPack({ customVersion: 1, id: "c-test", name: "t", baseCrc: "12345678", patches: [], stats: { cv2: { kinds: { "3": { dmg: 1 } } } } });
ck(!cvBad2.ok, "overlay-cv2-reject-key");

// ---- E. live (wasm + flamekill tape, vendor hooks; ~3 min) ----
// Pure-flamekill timeline (no preamble): contact ~17895 (hp 0x38->0x20 via
// E027 path + 8837 path), first flame hit ~17901 (HP 2->1 SURV), kill
// ~17933-17940 (HP 1->0 KILL, T17->spark $36). Type T17 = 0x17 = 23.
// Run with CV2_NOLIVE=1 to skip (ROM-only).
if (!process.env.CV2_NOLIVE) {
  const LIVEK = 18000;
  const liveTape = (() => {
    const buf = new Uint8Array(65536); let lastm = 0, lastf = 0;
    for (const ln of readFileSync("../work/cv2traces/flamekill.tape", "utf8").split("\n")) {
      const m = ln.trim().split(/\s+/); if (m.length < 2) continue;
      const fr = +m[0], mk = parseInt(m[1], 16);
      for (let i = lastf; i < fr && i < 65536; i++) buf[i] = lastm; lastm = mk; lastf = fr;
    }
    for (let i = lastf; i < 65536; i++) buf[i] = lastm; return buf;
  })();
  const liveBytes = readFileSync("build/cv2.wasm");
  const chr = rom.slice(16 + 131072, 16 + 262144);
  const liveMod = await WebAssembly.compile(liveBytes);
  async function liveRun(setup) {
    let inst; const rec = {}; let trap = 0;
    inst = await WebAssembly.instantiate(liveMod, { env: { host_frame: (f) => {
      const ex = inst.exports;
      if (f === 17900 || f === 17910 || f === 17950) rec[f] = [ex.cv2_ram_rd(0x80), ex.cv2_ram_rd(0x3BA), ex.cv2_ram_rd(0x4C8)];
      if (f + 1 >= LIVEK) throw new Error("STOP");
    } } });
    const ex = inst.exports;
    const mem = () => new Uint8Array(ex.memory.buffer);
    mem().set(liveTape, ex.cv2_tape_ptr());
    mem().set(prg, ex.cv2_stage_ptr()); ex.cv2_load_prg();
    mem().set(chr, ex.cv2_stage_ptr()); ex.cv2_load_chr();
    ex.cv2_stats_reset(); setup(ex);
    try { ex.cv2_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
    trap = ex.cv2_trap_flag();
    return { trap, rec };
  }
  const STOCK = { 17900: [32, 0x17, 2], 17910: [32, 0x17, 1], 17950: [32, 0x36, 0] };
  const sameRec = (a, b) => [17900, 17910, 17950].every((f) => JSON.stringify(a[f]) === JSON.stringify(b[f]));
  const r0 = await liveRun(() => {});
  ck(r0.trap === 0, "live-stock-trap-free");
  ck(sameRec(r0.rec, STOCK), "live-stock-timeline", JSON.stringify(r0.rec));
  const r0b = await liveRun(() => {});
  ck(r0b.trap === 0 && sameRec(r0b.rec, r0.rec), "live-stock-det-x2");
  const rk = await liveRun((ex) => ex.cv2_kind_set(0x17, 1));
  ck(rk.trap === 0, "live-kind-trap-free");
  ck(rk.rec[17900][2] === 1, "live-kind-spawn-hp-1", JSON.stringify(rk.rec[17900]));
  ck(rk.rec[17910][1] === 0x36 && rk.rec[17910][2] === 0, "live-kind-kill-first-hit", JSON.stringify(rk.rec[17910]));
  const rkb = await liveRun((ex) => ex.cv2_kind_set(0x17, 1));
  ck(rkb.trap === 0 && sameRec(rkb.rec, rk.rec), "live-kind-det-x2");
  const rt = await liveRun((ex) => ex.cv2_touch_set(0x17, 0));
  ck(rt.trap === 0, "live-touch-trap-free");
  ck(rt.rec[17900][0] === 48 && rt.rec[17910][0] === 48 && rt.rec[17950][0] === 48, "live-touch-no-chip", JSON.stringify([rt.rec[17900][0], rt.rec[17910][0]]));
  ck(rt.rec[17910][1] === 0x17 && rt.rec[17950][1] === 0x36, "live-touch-enemy-lifecycle", JSON.stringify([rt.rec[17910], rt.rec[17950]]));
  const rtb = await liveRun((ex) => ex.cv2_touch_set(0x17, 0));
  ck(rtb.trap === 0 && sameRec(rtb.rec, rt.rec), "live-touch-det-x2");
  const rs = await liveRun((ex) => ex.cv2_sub_set(9, 9));
  ck(rs.trap === 0, "live-sub-trap-free");
  ck(rs.rec[17910][1] === 0x36 && rs.rec[17910][2] === 249, "live-sub-kill-first-hit", JSON.stringify(rs.rec[17910]));
  const rb = await liveRun((ex) => { ex.cv2_kind_set(99, 10); ex.cv2_kind_set(-1, 5); ex.cv2_touch_set(64, 0); ex.cv2_whip_set(9, 9); ex.cv2_sub_set(99, 9); ex.cv2_touch_set(3, -1); });
  ck(rb.trap === 0 && sameRec(rb.rec, STOCK), "live-badinput-parity");
}

// ---- G. custom-pack end-to-end (table edits as ROM patches + kinds) ----
const g_stock = buildPack(rom, "cv2-gtest");
ck(g_stock.ok, "g-stock-build", (g_stock.errors || []).join(" "));
const g_wE = CV2WHIP_STOCK.slice(); g_wE[0] = 9;
const g_sE = CV2SUB_STOCK.slice(); g_sE[9] = 9;
const g_runs = cv2StatsPatches(bank1, { whip: g_wE, sub: g_sE });
const g_patches = g_runs.map((r) => makePatch("prg", r.bank, r.off, r.bytes));
const g_kinds = cv2StatsDocVals({ "23": { hp: 1 } }).kinds;
const g_doc = { customVersion: 1, id: "c-gtest", name: "gtest", baseCrc: g_stock.pack.meta.crc32, patches: g_patches, stats: { cv2: { kinds: g_kinds } } };
const g_ov = applyOverlay(g_stock.pack, g_doc);
ck(g_ov.ok, "g-apply-ok", g_ov.errors.join(" "));
const g_b1 = g_ov.pack.prg[1];
ck(g_b1[CV2WHIP_OFF] === 9 && g_b1[CV2SUB_OFF + 9] === 9, "g-bytes-applied");
ck(eq(Array.from(parseWhip(g_b1).values), g_wE) && eq(Array.from(parseSub(g_b1).values), g_sE), "g-reparse-edited");
ck(eq(Array.from(parseTouch(g_b1).values), CV2TOUCH_STOCK), "g-touch-untouched");
ck(g_ov.pack.custom.stats.cv2.kinds["23"].hp === 1, "g-kinds-carried");
if (!process.env.CV2_NOLIVE) {
  const gTape = (() => {
    const buf = new Uint8Array(65536); let lastm = 0, lastf = 0;
    for (const ln of readFileSync("../work/cv2traces/flamekill.tape", "utf8").split("\n")) {
      const m = ln.trim().split(/\s+/); if (m.length < 2) continue;
      const fr = +m[0], mk = parseInt(m[1], 16);
      for (let i = lastf; i < fr && i < 65536; i++) buf[i] = lastm; lastm = mk; lastf = fr;
    }
    for (let i = lastf; i < 65536; i++) buf[i] = lastm; return buf;
  })();
  const gWasm = readFileSync("build/cv2.wasm");
  const gChr = rom.slice(16 + 131072, 16 + 262144);
  const gMod = await WebAssembly.compile(gWasm);
  let gInst; const gRec = {};
  gInst = await WebAssembly.instantiate(gMod, { env: { host_frame: (f) => {
    const ex = gInst.exports;
    if (f === 17910 || f === 17950) gRec[f] = [ex.cv2_ram_rd(0x80), ex.cv2_ram_rd(0x3BA), ex.cv2_ram_rd(0x4C8)];
    if (f + 1 >= 18000) throw new Error("STOP");
  } } });
  const gEx = gInst.exports;
  const gmem = () => new Uint8Array(gEx.memory.buffer);
  const gP = new Uint8Array(131072);
  for (let i = 0; i < 8; i++) gP.set(g_ov.pack.prg[i], i * 16384);
  gmem().set(gTape, gEx.cv2_tape_ptr());
  gmem().set(gP, gEx.cv2_stage_ptr()); gEx.cv2_load_prg();
  gmem().set(gChr, gEx.cv2_stage_ptr()); gEx.cv2_load_chr();
  gEx.cv2_stats_reset();
  let gTrap = 0;
  try { gEx.cv2_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  gTrap = gEx.cv2_trap_flag();
  ck(gTrap === 0, "g-live-patched-trap-free");
  ck(gRec[17910][1] === 0x36, "g-live-romsub-first-hit-kill", JSON.stringify(gRec[17910]));
}

console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail);
