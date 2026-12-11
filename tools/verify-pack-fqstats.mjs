// verify-pack-fqstats.mjs: FQ spawn-HP per-site EDITABLE pins (v2).
// Usage (cwd = frontend/): node tools/verify-pack-fqstats.mjs
import { readFileSync } from "fs";
import { parseFqStats, fqStatRowDescs, fqStatKnobs, fqStatsPatches, fqStatsDocVals, fqSpawnSites, fqSiteKey, FQSPAWN03_B4, FQSPAWN03_B5, FQSPAWN03_B6, FQSPAWN_FF_B6, FQSPAWN_04_B7, FQSPAWN_01, FQSPAWN_00, FQSPAWN_ROMONLY, FQSLOTS, FQDMG, setFqSiteByte } from "../src/pack/fqstats.js";
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? " " + extra : "")); if (!ok) fail = 1; };
const rom = new Uint8Array(readFileSync("build/fq-rom.nes"));
const prg = rom.slice(16, 16 + 131072);
const banks = [];
for (let b = 0; b < 8; b++) banks.push(prg.slice(b * 16384, (b + 1) * 16384));
// ---- stock model pins (unchanged) ----
const p = parseFqStats(banks);
ck(p.ok, "parse-ok-stock", p.errors.join(" "));
ck(FQSPAWN03_B4.length === 49, "b4-49");
ck(FQSPAWN03_B5.length === 8, "b5-8");
ck(FQSPAWN03_B6.length === 71, "b6-71");
ck(FQSPAWN_FF_B6.length === 8, "b6FF-8");
ck(FQSPAWN_04_B7.length === 14, "b704-14");
ck(FQSPAWN_01.length === 5, "x01-5");
ck(FQSPAWN_00.length === 1, "x00-1");
ck(FQSLOTS.length === 6, "slots-6");
ck(FQDMG.length === 6, "dmg-6");
ck(FQSPAWN_ROMONLY.length === 13, "romonly-13");
ck(banks[4][0x0140] === 0xA9 && banks[4][0x0141] === 0x03 && banks[4][0x0142] === 0x85 && banks[4][0x0143] === 0x11, "golden-b4-spawn3");
ck(banks[6][0x0530] === 0xA9 && banks[6][0x0531] === 0xFF && banks[6][0x0532] === 0x85 && banks[6][0x0533] === 0x11, "golden-b6-spawnFF");
ck(banks[7][FQSPAWN_04_B7[0]] === 0xA9 && banks[7][FQSPAWN_04_B7[0] + 1] === 0x04, "golden-b7-spawn4");
ck(banks[6][0x1428] === 0x99 && banks[6][0x1429] === 0x0D && banks[6][0x142A] === 0x03, "golden-slot-first");
ck(banks[6][0x0674] === 0xDE && banks[6][0x0675] === 0x0D && banks[6][0x0676] === 0x03, "golden-dmg-first");
// ---- v2 census: 168 rows, 149 live / 13 rom-only / 6 structural ----
const rows = fqStatRowDescs();
ck(rows.length === 168, "rows-168", "got=" + rows.length);
const liveN = rows.filter(r => r.effect === "live").length;
const romN = rows.filter(r => r.effect === "rom-only").length;
const noneN = rows.filter(r => r.effect === "none").length;
ck(liveN === 149 && romN === 13 && noneN === 6, "rows-effects-149-13-6", liveN + "/" + romN + "/" + noneN);
ck(rows[0].bank === 4 && rows[0].rel === 0x0140 && rows[0].val === 3 && rows[0].key === "4:140", "row0-spawn3");
const knobs = fqStatKnobs();
ck(knobs.length === 1 && knobs[0].key === "dmg" && knobs[0].def === 1, "knobs-dmg");
// ---- vendor hook coverage: exactly the 143 lifted sites ----
const tu = readFileSync("build/vendor_fq/combined_fq.c", "utf8");
const hooks = tu.match(/fq_site_hp\(\d, 0x[0-9A-F]+/g) || [];
ck(hooks.length === 143, "hook-count-143", hooks.length);
const hex4 = (n) => n.toString(16).toUpperCase().padStart(4, "0");
let romAbsent = true;
for (const s of FQSPAWN_ROMONLY) {
  if (tu.includes("fq_site_hp(" + s.bank + ", 0x" + hex4(s.rel))) { romAbsent = false; console.log("  hooked-but-romonly: " + s.bank + ":0x" + hex4(s.rel)); }
}
ck(romAbsent, "romonly-unhooked-13");
ck(tu.includes("fq_site_hp(6, 0x1B0F, 0x03)"), "hook-spot-6-1B0F");
ck((tu.match(/fq_enemy_dmg/g) || []).length === 6, "hook-dmg-loop", (tu.match(/fq_enemy_dmg/g) || []).length);
// ---- wave-kill inventory (item-3 recon 2026-12-09, closes the follow-up):
// the ONLY HP decrements in the TU are the 6 hooked DEC $030D,X (state-2
// path). Every DEC-$030D sits in an fq_enemy_dmg loop; zero SBC touches
// $030D; wave kills are 9A70-gated 9ADD 16B slot wipes (clear-driven, no
// vitality countdown), so the DEC-less dispatch targets (8510/86CF/88DC/
// 87AC/8982/8A32/8ADF/9802) have no valid HP hook point. The dmg knob is
// correctly force-only by ROM construction (19x DEC $0300+X are slot-state
// timers; hooking DEC-count there would corrupt state machines, same crash
// class as HP-as-state sites). Still open only as HW-fidelity question:
// Mesen hits-to-clear a wave enemy (recipe: forest-corridor route, B-taps,
// watchpoint on slot wipe vs bullet-hit frames). TU wave TTK census
// (9A70-HITs per slot before its 9ADD wipe) likewise open if HW shows >1.
const decLines = tu.split("\n").filter(l => l.includes("(0x030D + X)) - 1"));
ck(decLines.length === 6 && decLines.every(l => l.includes("fq_enemy_dmg")), "inv-dec030d-all-hooked", decLines.length);
ck(!tu.split("\n").some(l => l.includes("030D") && l.includes("- _m -")), "inv-no-sbc-030D");
ck((tu.match(/WR\(\(uint16_t\)\(0x50 \+ X\), A\)/g) || []).length === 2, "map50X-writes-2", (tu.match(/WR\(\(uint16_t\)\(0x50 \+ X\), A\)/g) || []).length);
ck(tu.includes("0xBC00 + Y"), "map-BC00-table");
// ---- ROM setter on a copy ----
const cb = banks.map(b => b.slice());
ck(setFqSiteByte(cb, 6, 0x1B0F, 6) === true && cb[6][0x1B10] === 6, "set-site-byte");
ck(cb[6][0x1B0F] === 0xA9 && banks[6][0x1B10] === 0x03, "stock-site-untouched");
ck(setFqSiteByte(cb, 6, 0x1428, 6) === false, "set-site-rejects-non-lda");
// ---- patches ----
ck(fqStatsPatches(banks, {}).length === 0, "patches-empty");
const ps = fqStatsPatches(banks, { "6:1b0f": 6 });
ck(ps.length === 1 && ps[0].bank === 6 && ps[0].off === 0x1B10 && ps[0].bytes[0] === 6, "patches-site-6-1b0f", JSON.stringify(ps.map(r => [r.bank, r.off])));
ck(fqStatsPatches(banks, { "6:1b0f": 3 }).length === 0, "patches-stock-val-skipped");
ck(fqStatsPatches(banks, { "9:0": 1 }).length === 0, "patches-bad-key-skipped");
// ---- doc vals ----
ck(Object.keys(fqStatsDocVals({}, 1)).length === 0, "docvals-empty");
const dv = fqStatsDocVals({ "6:1b0f": 6 }, 1);
ck(dv.sites && dv.sites["6:1b0f"] === 6 && dv.dmg === undefined, "docvals-site", JSON.stringify(dv));
ck(fqStatsDocVals({}, 3).dmg === 3, "docvals-dmg");
// ---- live (walk-run: Starts + Right) ----
const bytes = readFileSync("build/fq.wasm");
async function runTrace(setup, K) {
  let inst;
  const tape = [[0, 0], [60, 8], [72, 0], [200, 8], [212, 0], [400, 8], [412, 0], [600, 128]];
  const padAt = f => { let v = 0; for (const [ff, pp] of tape) if (f >= ff) v = pp; return v; };
  const trace = [];
  let slots900 = null;
  const pr = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
    inst.exports.fq_set_pad(padAt(f));
    if (f >= 400 && f <= 950) trace.push(inst.exports.fq_ram_rd(17));
    if (f === 900) { slots900 = []; for (let a = 0x30D; a < 0x30D + 16; a++) slots900.push(inst.exports.fq_ram_rd(a)); }
    if (f + 1 >= K) throw new Error("STOP");
  } } });
  inst = pr.instance; const ex = inst.exports;
  const m = () => new Uint8Array(ex.memory.buffer);
  m().set(prg, ex.fq_stage_ptr()); ex.fq_load_prg();
  m().set(rom.slice(16 + 131072, 16 + 262144), ex.fq_stage_ptr()); ex.fq_load_chr();
  ex.fq_stats_reset();
  if (setup) setup(ex);
  try { ex.fq_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  return { trap: ex.fq_trap_flag(), trace, slots900 };
}
const r1 = await runTrace(null, 951);
const r2 = await runTrace(null, 951);
ck(r1.trap === 0 && r2.trap === 0, "live-trap-free");
ck(r1.trace.every((v, i) => v === r2.trace[i]), "live-det-x2");
ck(r1.trace[500] === 3, "live-f900-z11-stages-3", r1.trace[500]);
// Per-site edit: only that site's firings change (diverge then re-converge).
const e1 = await runTrace(ex => ex.fq_site_set(6, 0x1B0F, 6), 951);
ck(e1.trap === 0, "live-edit-trap-free");
let firstDiff = -1;
for (let i = 0; i < r1.trace.length; i++) { if (r1.trace[i] !== e1.trace[i]) { firstDiff = 400 + i; break; } }
ck(firstDiff >= 470 && firstDiff <= 520, "live-edit-diverge-~498", firstDiff);
ck(e1.trace[500] === 3, "live-edit-reconverge-f900", e1.trace[500]);
const e1b = await runTrace(ex => ex.fq_site_set(6, 0x1B0F, 6), 951);
ck(e1.trace.every((v, i) => v === e1b.trace[i]), "live-edit-det-x2");
// ROM-only site edit: ROM patch written, live trace identical to stock.
const eRom = await runTrace(ex => ex.fq_site_set(4, 0x040E, 6), 951);
ck(eRom.trap === 0 && eRom.trace.every((v, i) => v === r1.trace[i]), "live-romonly-no-effect");
// Damage knob: stock parity (no combat on this path; loop default = single DEC).
const eDmg = await runTrace(ex => ex.fq_stats_set_dmg(3), 951);
ck(eDmg.trap === 0 && eDmg.trace.every((v, i) => v === r1.trace[i]), "live-dmg3-parity");
ck(eDmg.slots900 && r1.slots900 && eDmg.slots900.every((v, i) => v === r1.slots900[i]), "live-dmg3-slots900-parity");
const eDmg6 = await runTrace(ex => ex.fq_stats_set_dmg(6), 951);
ck(eDmg6.trap === 0 && eDmg6.slots900.every((v, i) => v === r1.slots900[i]), "live-dmg6-slots900-parity");
// A-hold attack (cf5c_a: Right+A then A, 1600f): still no DEC on the overworld.
async function runAtk(setup, K) {
  let inst;
  const tape = [[0, 0], [60, 8], [72, 0], [200, 8], [212, 0], [400, 8], [412, 0], [600, 81], [1500, 1]];
  const padAt = f => { let v = 0; for (const [ff, pp] of tape) if (f >= ff) v = pp; return v; };
  const pr = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
    inst.exports.fq_set_pad(padAt(f));
    if (f + 1 >= K) throw new Error("STOP");
  } } });
  inst = pr.instance; const ex = inst.exports;
  const m = () => new Uint8Array(ex.memory.buffer);
  m().set(prg, ex.fq_stage_ptr()); ex.fq_load_prg();
  m().set(rom.slice(16 + 131072, 16 + 262144), ex.fq_stage_ptr()); ex.fq_load_chr();
  ex.fq_stats_reset();
  if (setup) setup(ex);
  try { ex.fq_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  const slots = []; for (let a = 0x30D; a < 0x30D + 16; a++) slots.push(ex.fq_ram_rd(a));
  return { trap: ex.fq_trap_flag(), slots };
}
const a1 = await runAtk(null, 1601);
const a6 = await runAtk(ex => ex.fq_stats_set_dmg(6), 1601);
ck(a1.trap === 0 && a6.trap === 0, "live-atk-trap-free");
ck(a1.slots.every((v, i) => v === a6.slots[i]), "live-atk-dmg1-6-parity", JSON.stringify(a1.slots));
// ---- TAS-head replay (first 2400 BizHawk TAS pads): player-HP arc ----
// $4E5 = player HP (2 = full): 2->1 f600 (first blood, forest corridor
// zone 0x50) -> 1->0 f850 (death, zone 0x30) -> zone 7/mode 0 transit ->
// inventory 0x56/01 hp restored 2 f1950 -> warp 0xE0/mode 4 -> mansion-gate
// respawn zone 0/mode 3 hp 2 f2150.
const tasHeadPads = Buffer.from(readFileSync("tools/fq-tas-head-pads.b64", "utf8"), "base64");
ck(tasHeadPads.length === 2400, "tashead-pads-2400", tasHeadPads.length);
async function runTasHead(setup, K) {
  let inst;
  const hp = {};
  const zm = {};
  const pr = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
    inst.exports.fq_set_pad(f < tasHeadPads.length ? tasHeadPads[f] : 0);
    if (f % 50 === 0) { hp[f] = inst.exports.fq_ram_rd(0x4E5); zm[f] = inst.exports.fq_ram_rd(0x10) * 256 + inst.exports.fq_ram_rd(0x11); }
    if (f + 1 >= K) throw new Error("STOP");
  } } });
  inst = pr.instance; const ex = inst.exports;
  const m = () => new Uint8Array(ex.memory.buffer);
  m().set(prg, ex.fq_stage_ptr()); ex.fq_load_prg();
  m().set(rom.slice(16 + 131072, 16 + 262144), ex.fq_stage_ptr()); ex.fq_load_chr();
  ex.fq_stats_reset();
  if (setup) setup(ex);
  try { ex.fq_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  return { trap: ex.fq_trap_flag(), hp, zm };
}
const t1 = await runTasHead(null, 2400);
const t2 = await runTasHead(null, 2400);
ck(t1.trap === 0 && t2.trap === 0, "live-tashead-trap-free");
ck(Object.keys(t1.hp).every(f => t1.hp[f] === t2.hp[f]) && Object.keys(t1.zm).every(f => t1.zm[f] === t2.zm[f]), "live-tashead-det-x2");
ck(t1.hp[550] === 2 && t1.hp[600] === 1, "live-tashead-blood-f600", t1.hp[550] + "->" + t1.hp[600]);
ck(t1.hp[850] === 0, "live-tashead-death-f850");
ck(t1.hp[1950] === 2 && t1.zm[1950] === 0x56 * 256 + 1, "live-tashead-restore-f1950", t1.hp[1950] + " zm=" + t1.zm[1950].toString(16));
ck(t1.hp[2150] === 2 && t1.zm[2150] === 0 * 256 + 3, "live-tashead-respawn-f2150", t1.hp[2150] + " zm=" + t1.zm[2150].toString(16));
const tDmg6 = await runTasHead(ex => ex.fq_stats_set_dmg(6), 2400);
ck(tDmg6.trap === 0 && Object.keys(t1.hp).every(f => t1.hp[f] === tDmg6.hp[f]) && Object.keys(t1.zm).every(f => t1.zm[f] === tDmg6.zm[f]), "live-tashead-dmg6-parity");
// ---- natural bullet-kill encounter (2026-12-12): B-fire injected into the
// TAS-head combat window (4f taps every 30f, f600-1200) clears/suppresses
// the forest-corridor wave through the UNHOOKED path (states seen: only
// 0/6/32, never 2/19): base dies f850, the firing run survives f850 (dies
// f880) with $E1 pinned 1 vs 3. Trap-free, det-x2. The hooked kill-timing
// knob stays force-only (dmg6-parity above); this pin locks the natural
// encounter that bypasses it.
async function runTasHeadFire(inject) {
  let inst;
  const hp = {};
  let slots835 = null, slots840 = null;
  const pr = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
    let pd = f < tasHeadPads.length ? tasHeadPads[f] : 0;
    if (inject && f >= 600 && f <= 1200 && ((f - 600) % 30) < 4) pd |= 2;
    inst.exports.fq_set_pad(pd);
    if (f % 50 === 0) hp[f] = inst.exports.fq_ram_rd(0x4E5);
    if ((inject && (f === 835 || f === 840))) {
      const a = [];
      for (let i = 0; i < 16; i++) a.push(inst.exports.fq_ram_rd(0x300 + i));
      if (f === 835) slots835 = a; else slots840 = a;
    }
    if (f + 1 >= 1200) throw new Error("STOP");
  } } });
  inst = pr.instance; const ex = inst.exports;
  const m = () => new Uint8Array(ex.memory.buffer);
  m().set(prg, ex.fq_stage_ptr()); ex.fq_load_prg();
  m().set(rom.slice(16 + 131072, 16 + 262144), ex.fq_stage_ptr()); ex.fq_load_chr();
  ex.fq_stats_reset();
  try { ex.fq_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  return { trap: ex.fq_trap_flag(), hp, slots835, slots840 };
}
const fB = await runTasHeadFire(false);
const fI = await runTasHeadFire(true);
const fI2 = await runTasHeadFire(true);
ck(fB.trap === 0 && fI.trap === 0 && fI2.trap === 0, "live-tashead-fire-trap-free");
ck(Object.keys(fI.hp).every(f => fI.hp[f] === fI2.hp[f]), "live-tashead-fire-det-x2");
ck(fB.hp[850] === 0, "live-tashead-fire-base-death-f850", fB.hp[850]);
ck(fI.hp[850] === 1, "live-tashead-fire-survives-f850", fI.hp[850]);
ck(fI.slots835 && fI.slots835.some(v => v !== 0), "live-tashead-fire-slots-nonzero-f835", JSON.stringify(fI.slots835));
ck(fI.slots840 && fI.slots840.every(v => v === 0), "live-tashead-fire-single-wipe-f840", JSON.stringify(fI.slots840));
ck(fI2.slots840 && fI.slots840.every((v, i) => v === fI2.slots840[i]), "live-tashead-fire-wipe-det-x2");
// ---- kill-timing FORCE proof: staged bullet-hit encounter (2026-12-11) ----
// 84AF idx2 -> 862B routes past the 9A70 collision gate only when enemy pos
// (0309+X..030C+X) exactly equals 04F9-04FC (walk route: static 8,4,121,0).
// Stage slot X=112 (alive + guards + pos + HP=3); from f436 the dispatch
// visits every frame and the hooked DEC burns 3->2 (dmg1) / 3->253 (dmg6).
async function runForce(dmg) {
  let inst;
  const hp = {};
  const pr = await WebAssembly.instantiate(bytes, { env: { host_frame: function(f) {
    let pad = 0;
    if (f >= 60 && f < 72) pad = 8;
    else if (f >= 200 && f < 212) pad = 8;
    else if (f >= 400) pad = 8;
    inst.exports.fq_set_pad(pad);
    if (f >= 436 && f <= 440) hp[f] = inst.exports.fq_ram_rd(0x37D);
    if (f > 400) {
      inst.exports.fq_ram_wr(0x370, 1);
      inst.exports.fq_ram_wr(0x378, 0);
      inst.exports.fq_ram_wr(0x37F, 128);
      inst.exports.fq_ram_wr(0x37E, 2);
      inst.exports.fq_ram_wr(0x37D, 3);
      inst.exports.fq_ram_wr(0x379, 8);
      inst.exports.fq_ram_wr(0x37A, 4);
      inst.exports.fq_ram_wr(0x37B, 121);
      inst.exports.fq_ram_wr(0x37C, 0);
    }
    if (f + 1 >= 441) throw new Error("STOP");
  } } });
  inst = pr.instance; const ex = inst.exports;
  const m = function() { return new Uint8Array(ex.memory.buffer); };
  m().set(prg, ex.fq_stage_ptr()); ex.fq_load_prg();
  m().set(rom.slice(16 + 131072, 16 + 262144), ex.fq_stage_ptr()); ex.fq_load_chr();
  ex.fq_stats_reset();
  if (dmg !== 1) ex.fq_stats_set_dmg(dmg);
  try { ex.fq_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  return { trap: ex.fq_trap_flag(), hp: hp };
}
const f1 = await runForce(1);
const f1b = await runForce(1);
const f6 = await runForce(6);
ck(f1.trap === 0 && f1b.trap === 0 && f6.trap === 0, "live-force-trap-free");
ck([436,437,438,439,440].every(function(f) { return f1.hp[f] === 2; }), "live-force-dmg1-burn-3to2", JSON.stringify(f1.hp));
ck([436,437,438,439,440].every(function(f) { return f1b.hp[f] === f1.hp[f]; }), "live-force-det-x2");
ck([436,437,438,439,440].every(function(f) { return f6.hp[f] === 253; }), "live-force-dmg6-burn-3to253", JSON.stringify(f6.hp));
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail);
