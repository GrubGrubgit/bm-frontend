// verify-pack-jtsstats.mjs: JTS HP/lives/damage/heal EDITABLE pins (v2).
// Usage (cwd = frontend/): node tools/verify-pack-jtsstats.mjs
import { readFileSync } from "fs";
import { parseJtsStats, jtsStatRowDescs, jtsStatKnobs, jtsStatsPatches, jtsStatsDocVals, JTS_STATS_DEF, JTSHP_INITS, JTS_CLAMP_CMP, JTSLIVES_INITS, JTSHEAL, JTSDMG4, JTSDMG2, JTSDMGV, JTSREGEN, setJtsHp, setJtsLives, setJtsDmg4, setJtsHeal } from "../src/pack/jtsstats.js";
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? " " + extra : "")); if (!ok) fail = 1; };
const rom = new Uint8Array(readFileSync("build/jts-rom.nes"));
const prg = rom.slice(16, 16 + 131072);
const banks = [];
for (let b = 0; b < 8; b++) banks.push(prg.slice(b * 16384, (b + 1) * 16384));
// ---- stock model pins (unchanged) ----
const p = parseJtsStats(banks);
ck(p.ok, "parse-ok-stock", p.errors.join(" "));
ck(JTSHP_INITS.length === 4, "hp-4");
ck(JTSLIVES_INITS.length === 3, "lives-3");
ck(JTSDMG4.length === 6, "dmg4-6");
ck(JTSDMG2.length === 5, "dmg2-5");
ck(JTSDMGV.length === 2, "dmgV-2");
ck(banks[7][0x1E14] === 0xA9 && banks[7][0x1E15] === 0x0F && banks[7][0x1E16] === 0x85 && banks[7][0x1E17] === 0xB0, "golden-DE14-hp15");
ck(banks[7][0x1E18] === 0xA9 && banks[7][0x1E19] === 0x03 && banks[7][0x1E1A] === 0x85 && banks[7][0x1E1B] === 0x53, "golden-DE18-lives3");
ck(banks[7][0x06CE] === 0xA9 && banks[7][0x06CF] === 0x10, "golden-06CE-dead10");
ck(banks[7][0x0FA9] === 0xA9 && banks[7][0x0FAA] === 0x80, "golden-0FA9-deathflag");
ck(banks[6][0x1E6D] === 0xC6 && banks[6][0x1E6E] === 0xB0 && banks[6][0x1E6F] === 0xC6 && banks[6][0x1E70] === 0xB0, "golden-9E68-dec-pair");
ck(banks[6][0x152E] === 0x04 && banks[6][0x152A] === 0xA5, "golden-dmg4-first");
ck(banks[7][JTSREGEN.rel] === 0xE6 && banks[7][JTSREGEN.rel + 1] === 0xB0, "golden-regen-inc");
ck(banks[7][0x2852] === 0x69 && banks[7][0x2853] === 0x02, "golden-heal-adc02");
ck(banks[7][0x2854] === 0xC9 && banks[7][0x2855] === 0x0F, "golden-clamp-cmp0F");
// ---- v2 census: 25 rows with live/rom-only/none effects ----
const rows = jtsStatRowDescs();
ck(rows.length === 25, "rows-25", "got=" + rows.length);
const liveN = rows.filter(r => r.effect === "live").length;
const romN = rows.filter(r => r.effect === "rom-only").length;
const noneN = rows.filter(r => r.effect === "none").length;
ck(liveN === 11 && romN === 12 && noneN === 2, "rows-effects-11-12-2", liveN + "/" + romN + "/" + noneN);
// ---- knobs ----
const knobs = jtsStatKnobs();
ck(knobs.length === 5 && knobs.map(k => k.key).join(",") === "hp,lives,dmg,heal,dmg4", "knobs-5", knobs.map(k => k.key).join(","));
// ---- ROM setters on copies (stock untouched) ----
const cHp = banks.map(b => b.slice());
ck(setJtsHp(cHp, 30) === true, "set-hp-ok");
ck(JTSHP_INITS.every(s => cHp[s.bank][s.rel + 1] === 30) && cHp[7][0x2855] === 30, "set-hp-bytes");
ck(banks[7][0x1E15] === 0x0F, "stock-hp-untouched");
const cLv = banks.map(b => b.slice());
ck(setJtsLives(cLv, 5) === true && JTSLIVES_INITS.every(s => cLv[s.bank][s.rel + 1] === 5), "set-lives-bytes");
const cD4 = banks.map(b => b.slice());
ck(setJtsDmg4(cD4, 7) === true && JTSDMG4.every(s => cD4[s.bank][s.rel] === 7), "set-dmg4-bytes");
const cHe = banks.map(b => b.slice());
ck(setJtsHeal(cHe, 10) === true && cHe[7][0x2853] === 10, "set-heal-byte");
ck(setJtsHp(cHp, 999) === false, "set-hp-rejects-range");
// ---- patches ----
ck(jtsStatsPatches(banks, {}).length === 0, "patches-empty-default");
const ph = jtsStatsPatches(banks, { hp: 30 });
ck(ph.length === 5 && ph.every(r => r.bytes[0] === 30), "patches-hp-5", ph.length);
ck(jtsStatsPatches(banks, { dmg: 5 }).length === 0, "patches-dmg-live-only");
ck(jtsStatsPatches(banks, { dmg4: 7 }).length === 6, "patches-dmg4-6");
ck(jtsStatsPatches(banks, { heal: 10 }).length === 1, "patches-heal-1");
// ---- doc vals ----
ck(Object.keys(jtsStatsDocVals({})).length === 0, "docvals-empty");
const dv = jtsStatsDocVals({ hp: 30, lives: 5, dmg: 5, heal: 2, dmg4: 4 });
ck(dv.hp === 30 && dv.lives === 5 && dv.dmg === 5 && dv.heal === undefined, "docvals-knobs", JSON.stringify(dv));
ck(Object.keys(jtsStatsDocVals({ dmg: -1 })).length === 0, "docvals-dmg-stock");
// ---- vendor hook shapes (relift coverage pins) ----
const tu = readFileSync("build/vendor_jts/combined_jts.c", "utf8");
const cnt = (re) => (tu.match(re) || []).length;
ck(cnt(/A = jts_hp_max/g) === 4, "hook-hp-4", cnt(/A = jts_hp_max/g));
ck(cnt(/_m = jts_hp_max/g) === 1, "hook-clamp-1");
ck(cnt(/A = jts_lives_init/g) === 3, "hook-lives-3");
ck(cnt(/jts_dmg_ovr \? jts_dmg/g) === 3, "hook-dmg-3", cnt(/jts_dmg_ovr \? jts_dmg/g));
ck(cnt(/jts_dmg_ovr \? jts_dmg : 2/g) === 1, "hook-dec-flag");
ck(cnt(/_m = jts_heal/g) === 1, "hook-heal-1");
// ---- regen trigger chain (static, shipped TU; live encounter not on confirm-tape) ----
ck(tu.includes("b6_entry_A607"), "trig-A607-lifted");
ck(tu.includes("A = 0x54; setZN(A);") && tu.includes("WR(0x18, A)"), "trig-54-staged");
ck(tu.includes("b7_entry_E7D2") && tu.includes("b7_LE7F5"), "trig-E7D2-LE7F5");
ck(tu.includes("b7_LE803") && tu.includes("b7_LE846") && tu.includes("b7_LE82C"), "trig-LE803-dispatch");
ck(tu.includes("b7_LE846") && cnt(/jts_heal/g) >= 1 && cnt(/jts_hp_max/g) >= 2, "trig-LE846-heal-clamp");
ck(tu.includes("b7_LE82C") && tu.includes("WR(0xB1, A)"), "trig-LE82C-B1-write");
ck(tu.includes("b1_L974C") && tu.includes("b6_entry_84C0") && tu.includes("b6_entry_8E20") && tu.includes("b7_entry_C3FD"), "trig-B1-readers-census");
// ---- live: stock parity + edited effects (confirm-tape) ----
const bytes = readFileSync("build/jts.wasm");
async function runLive(setup, K, sampleAt) {
  let inst;
  const out = {};
  const tape = [[0, 0], [240, 8], [250, 0], [900, 8], [910, 0], [940, 128]];
  const padAt = f => { let v = 0; for (const [ff, pp] of tape) if (f >= ff) v = pp; return v; };
  const pr = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
    inst.exports.jts_set_pad(padAt(f));
    if (sampleAt.includes(f)) out[f] = [inst.exports.jts_ram_rd(176), inst.exports.jts_ram_rd(83)];
    if (f + 1 >= K) throw new Error("STOP");
  } } });
  inst = pr.instance; const ex = inst.exports;
  const m = () => new Uint8Array(ex.memory.buffer);
  m().set(prg, ex.jts_stage_ptr()); ex.jts_load_prg();
  m().set(rom.slice(16 + 131072, 16 + 262144), ex.jts_stage_ptr()); ex.jts_load_chr();
  ex.jts_stats_reset();
  if (setup) setup(ex);
  try { ex.jts_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  return { trap: ex.jts_trap_flag(), out };
}
const r1 = await runLive(null, 1600, [420, 1500]);
const r2 = await runLive(null, 1600, [420, 1500]);
ck(r1.trap === 0 && r2.trap === 0, "live-trap-free");
ck(JSON.stringify(r1.out) === JSON.stringify(r2.out), "live-det-x2", JSON.stringify(r1.out));
ck(r1.out[420][0] === 15 && r1.out[420][1] === 3, "live-f420-hp15-lives3", JSON.stringify(r1.out[420]));
ck(r1.out[1500][0] === 9, "live-f1500-damage-tick-9", JSON.stringify(r1.out[1500]));
const e1 = await runLive(ex => ex.jts_stats_set(30, 5, -1), 1600, [420, 1500]);
ck(e1.trap === 0 && e1.out[420][0] === 30 && e1.out[420][1] === 5, "live-hp30-lives5", JSON.stringify(e1.out[420]));
ck(e1.out[1500][0] === 24, "live-hp30-tick-24", JSON.stringify(e1.out[1500]));
const e2 = await runLive(ex => ex.jts_stats_set(15, 3, 5), 1600, [420, 1260, 1380, 1500]);
ck(e2.trap === 0 && e2.out[1260][0] === 10 && e2.out[1500][0] === 0 && e2.out[1500][1] === 2, "live-dmg5-kill-life-loss", JSON.stringify(e2.out));
const e3 = await runLive(ex => ex.jts_stats_set(15, 3, 0), 1600, [1260, 1500]);
ck(e3.trap === 0 && e3.out[1260][0] === 15 && e3.out[1500][0] === 15, "live-dmg0-godmode", JSON.stringify(e3.out));
// Heal knob is live-ready but its trigger ($18==0x54 pickup) never fires on the
// confirm-tape (R damages without pickup, U/D/L avoid damage): heal=10 must be
// stock-identical here (proves the hook is safe when the trigger is absent).
const eH = await runLive(ex => ex.jts_stats_set_heal(10), 1600, [420, 1500]);
ck(eH.trap === 0 && eH.out[420][0] === 15 && eH.out[1500][0] === 9, "live-heal10-parity-no-trigger", JSON.stringify(eH.out));
// B1 narrowed: init 63 (max) on confirm-tape, stays maxed (so the +16 pickup
// is a live no-op here); readers census pinned above.
async function runB1() {
  let inst;
  const tape = [[0, 0], [240, 8], [250, 0], [900, 8], [910, 0], [940, 128]];
  const padAt = f => { let v = 0; for (const [ff, pp] of tape) if (f >= ff) v = pp; return v; };
  const vals = {};
  const counts = {};
  const pr = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
    inst.exports.jts_set_pad(padAt(f));
    const t = inst.exports.jts_ram_rd(24); counts[t] = (counts[t] || 0) + 1;
    if (f === 420 || f === 1500) vals[f] = [inst.exports.jts_ram_rd(177), t];
    if (f + 1 >= 1600) throw new Error("STOP");
  } } });
  inst = pr.instance; const ex = inst.exports;
  const m = () => new Uint8Array(ex.memory.buffer);
  m().set(prg, ex.jts_stage_ptr()); ex.jts_load_prg();
  m().set(rom.slice(16 + 131072, 16 + 262144), ex.jts_stage_ptr()); ex.jts_load_chr();
  ex.jts_stats_reset();
  try { ex.jts_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  return { trap: ex.jts_trap_flag(), vals, counts };
}
const b1a = await runB1();
const b1b = await runB1();
ck(b1a.trap === 0 && b1b.trap === 0, "live-B1-trap-free");
ck(JSON.stringify(b1a.vals) === JSON.stringify(b1b.vals), "live-B1-det-x2", JSON.stringify(b1a.vals));
ck(b1a.vals[420][0] === 63 && b1a.vals[1500][0] === 63, "live-B1-63-maxed", JSON.stringify(b1a.vals));
ck(b1a.vals[420][1] === 0 && b1a.vals[1500][1] === 13, "live-18-no-pickup-0-13", JSON.stringify(b1a.vals));
// B1 spender: lifted b6 8E20 (single lifted caller 84DD, A=2 per burst).
ck(tu.includes("b6_entry_8E20"), "spend-8E20-lifted");
ck((tu.match(/b6_entry_8E20\(\);/g) || []).length === 1, "spend-single-caller", (tu.match(/b6_entry_8E20\(\);/g) || []).length);
{ const i = tu.indexOf("b6_entry_8E20();");
  ck(tu.slice(Math.max(0, i - 700), i).includes("A = 0x02"), "spend-caller-A2"); }
{ const i = tu.indexOf("b6_entry_8E20(void) {");
  const end = tu.indexOf("b6_entry_8E39(void) {", i);
  const body = tu.slice(i, end);
  ck(body.includes("WR(0xB1, A)") && body.includes("WR(0xB8, A)"), "spend-body-B1-B8-writes");
  ck(body.includes("RD(0xB1)") && body.includes("RD(0x00)"), "spend-body-B1-minus-00"); }
// Live B1 drain on TAS prefix (first 1001 frames): 63 -> 57 (3 bursts x 2).
async function runTas1000() {
  let inst;
  const tape = [[0,0],[18,8],[19,0],[31,8],[32,0],[189,8],[190,0],[280,8],[281,0],[307,128],[308,0],[319,128],[325,129],[326,16],[348,144],[351,16],[383,18],[384,16],[388,18],[389,16],[393,18],[394,16],[398,18],[399,16],[435,17],[436,16],[438,18],[439,16],[443,18],[444,16],[448,18],[449,16],[453,18],[454,16],[458,18],[459,16],[463,19],[464,16],[468,18],[469,16],[475,18],[476,16],[535,17],[547,16],[553,18],[554,16],[576,18],[577,16],[581,18],[582,16],[626,17],[627,16],[642,18],[643,16],[647,18],[648,16],[652,18],[653,16],[657,18],[658,16],[662,18],[663,16],[673,17],[674,16],[694,18],[695,16],[698,17],[699,19],[700,17],[704,18],[705,16],[709,18],[710,16],[720,26],[721,0],[744,12],[745,0],[768,16],[769,0],[785,2],[786,0],[787,16],[838,17],[841,16],[866,17],[878,16],[892,18],[893,16],[912,17],[919,16],[942,18],[943,16],[970,17],[973,16],[992,18],[993,16]];
  const padAt = f => { let v = 0; for (const [ff, pp] of tape) if (f >= ff) v = pp; return v; };
  const pr = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
    inst.exports.jts_set_pad(padAt(f));
    if (f + 1 >= 1001) throw new Error("STOP");
  } } });
  inst = pr.instance; const ex = inst.exports;
  const m = () => new Uint8Array(ex.memory.buffer);
  m().set(prg, ex.jts_stage_ptr()); ex.jts_load_prg();
  m().set(rom.slice(16 + 131072, 16 + 262144), ex.jts_stage_ptr()); ex.jts_load_chr();
  ex.jts_stats_reset();
  try { ex.jts_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  return { trap: ex.jts_trap_flag(), b1: ex.jts_ram_rd(177), b2: ex.jts_ram_rd(178) };
}
const t1 = await runTas1000();
const t2 = await runTas1000();
ck(t1.trap === 0 && t2.trap === 0, "live-tas-trap-free");
ck(t1.b1 === t2.b1, "live-tas-det-x2", t1.b1);
ck(t1.b1 === 57, "live-tas-B1-57", t1.b1);
ck(t1.b2 === 63, "live-tas-B2-untouched", t1.b2);
ck(b1a.counts[0x22] === undefined && b1a.counts[0x28] === undefined && b1a.counts[0x54] === undefined, "live-18-every-frame-no-pickup", JSON.stringify(b1a.counts));
// Code-lock proof still holds: bulk ROM patches cannot move baked values
// (they now also cannot move hooked values: hooks read globals, not ROM).
const bulk = Uint8Array.from(prg);
let nHp = 0, nLv = 0;
for (let i = 0; i < bulk.length - 1; i++) {
  if (bulk[i] === 0xA9 && bulk[i + 1] === 0x0F) { bulk[i + 1] = 0x07; nHp++; }
  if (bulk[i] === 0xA9 && bulk[i + 1] === 0x03) { bulk[i + 1] = 0x05; nLv++; }
}
const rb = await runLive(null, 500, [420]);
ck(nHp === 38 && nLv === 70, "bulk-counts", nHp + "/" + nLv);
ck(rb.trap === 0, "bulk-trap-free");
ck(rb.out[420][0] === 15 && rb.out[420][1] === 3, "bulk-neutral-hp15-lives3", JSON.stringify(rb.out[420]));
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail);
