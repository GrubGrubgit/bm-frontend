// verify-pack-jtsstats.mjs: JTS HP/lives/damage/heal EDITABLE pins (v2).
// Usage (cwd = frontend/): node --expose-gc tools/verify-pack-jtsstats.mjs
// (--expose-gc lets the verifier drop each wasm instance between the many
// live sections; without it a low-memory device can OOM-kill the run.)
import { readFileSync } from "fs";
import { parseJtsStats, jtsStatRowDescs, jtsStatKnobs, jtsStatsPatches, jtsStatsDocVals, JTS_STATS_DEF, JTSHP_INITS, JTS_CLAMP_CMP, JTSLIVES_INITS, JTSHEAL, JTSDMG4, JTSDMG2, JTSDMGV, JTSREGEN, setJtsHp, setJtsLives, setJtsDmg4, setJtsHeal } from "../src/pack/jtsstats.js";
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? " " + extra : "")); if (!ok) fail = 1; };
const gcNow = () => { try { if (global.gc) global.gc(); } catch (e) {} };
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
const jtsMod = await WebAssembly.compile(bytes);
async function runLive(setup, K, sampleAt) {
  let inst;
  const out = {};
  const tape = [[0, 0], [240, 8], [250, 0], [900, 8], [910, 0], [940, 128]];
  const padAt = f => { let v = 0; for (const [ff, pp] of tape) if (f >= ff) v = pp; return v; };
  const pr = await WebAssembly.instantiate(jtsMod, { env: { host_frame: f => {
    inst.exports.jts_set_pad(padAt(f));
    if (sampleAt.includes(f)) out[f] = [inst.exports.jts_ram_rd(176), inst.exports.jts_ram_rd(83)];
    if (f + 1 >= K) throw new Error("STOP");
  } } });
  inst = pr.instance || pr; // instantiate(Module) resolves to the Instance directly
  const ex = inst.exports;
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
gcNow();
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
gcNow();
ck(eH.trap === 0 && eH.out[420][0] === 15 && eH.out[1500][0] === 9, "live-heal10-parity-no-trigger", JSON.stringify(eH.out));
// B1 narrowed: init 63 (max) on confirm-tape, stays maxed (so the +16 pickup
// is a live no-op here); readers census pinned above.
async function runB1() {
  let inst;
  const tape = [[0, 0], [240, 8], [250, 0], [900, 8], [910, 0], [940, 128]];
  const padAt = f => { let v = 0; for (const [ff, pp] of tape) if (f >= ff) v = pp; return v; };
  const vals = {};
  const counts = {};
  const pr = await WebAssembly.instantiate(jtsMod, { env: { host_frame: f => {
    inst.exports.jts_set_pad(padAt(f));
    const t = inst.exports.jts_ram_rd(24); counts[t] = (counts[t] || 0) + 1;
    if (f === 420 || f === 1500) vals[f] = [inst.exports.jts_ram_rd(177), t];
    if (f + 1 >= 1600) throw new Error("STOP");
  } } });
  inst = pr.instance || pr; // instantiate(Module) resolves to the Instance directly
  const ex = inst.exports;
  const m = () => new Uint8Array(ex.memory.buffer);
  m().set(prg, ex.jts_stage_ptr()); ex.jts_load_prg();
  m().set(rom.slice(16 + 131072, 16 + 262144), ex.jts_stage_ptr()); ex.jts_load_chr();
  ex.jts_stats_reset();
  try { ex.jts_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  return { trap: ex.jts_trap_flag(), vals, counts };
}
const b1a = await runB1();
const b1b = await runB1();
gcNow();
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
  const pr = await WebAssembly.instantiate(jtsMod, { env: { host_frame: f => {
    inst.exports.jts_set_pad(padAt(f));
    if (f + 1 >= 1001) throw new Error("STOP");
  } } });
  inst = pr.instance || pr; // instantiate(Module) resolves to the Instance directly
  const ex = inst.exports;
  const m = () => new Uint8Array(ex.memory.buffer);
  m().set(prg, ex.jts_stage_ptr()); ex.jts_load_prg();
  m().set(rom.slice(16 + 131072, 16 + 262144), ex.jts_stage_ptr()); ex.jts_load_chr();
  ex.jts_stats_reset();
  try { ex.jts_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  return { trap: ex.jts_trap_flag(), b1: ex.jts_ram_rd(177), b2: ex.jts_ram_rd(178) };
}
const t1 = await runTas1000();
const t2 = await runTas1000();
gcNow();
ck(t1.trap === 0 && t2.trap === 0, "live-tas-trap-free");
ck(t1.b1 === t2.b1, "live-tas-det-x2", t1.b1);
ck(t1.b1 === 57, "live-tas-B1-57", t1.b1);
ck(t1.b2 === 63, "live-tas-B2-untouched", t1.b2);
// Pickup spawners (static census 2026-12-10, behavior revised 2026-12-09):
// A607 (heal $18=0x54) has one lifted caller (b6_L8CD5), A622 ($18=0x28)
// has three, A635 ($18==0x22 compare) has zero *direct* lifted callers.
// The B1+16 refill nevertheless FIRES LIVE: producer b6 A5EC is lifted and
// unconditional ($18=0x22 staged), consumer E7D2->LE7F5->LE803->LE82C is
// lifted (heal path proves the chain). Prior no-B1up pins held only because
// B1 sat at cap 63 (refill invisible at cap). Pinned below: drain to 10 @f430
// then 10->26 @f697 (LE82C +16, trap-free, det-x2).
ck((tu.match(/b6_entry_A607\(\);/g) || []).length === 1, "spawn-A607-single-caller");
ck((tu.match(/b6_entry_A622\(\);/g) || []).length === 3, "spawn-A622-3-callers");
ck((tu.match(/b6_entry_A635\(\);/g) || []).length === 0, "spawn-A635-no-lifted-caller");
// Live: 8000f TAS stretch. B1 drains with no refill tick, B0 never heals,
// $18 never stages a pickup value (full-27k probe: same, B1 63->3).
// $1A never 0x80 either (A607's other signature write; probe max 144).
const TAS_TAPE = [[0,0],[18,8],[19,0],[31,8],[32,0],[189,8],[190,0],[280,8],[281,0],[307,128],[308,0],[319,128],[325,129],[326,16],[348,144],[351,16],[383,18],[384,16],[388,18],[389,16],[393,18],[394,16],[398,18],[399,16],[435,17],[436,16],[438,18],[439,16],[443,18],[444,16],[448,18],[449,16],[453,18],[454,16],[458,18],[459,16],[463,19],[464,16],[468,18],[469,16],[475,18],[476,16],[535,17],[547,16],[553,18],[554,16],[576,18],[577,16],[581,18],[582,16],[626,17],[627,16],[642,18],[643,16],[647,18],[648,16],[652,18],[653,16],[657,18],[658,16],[662,18],[663,16],[673,17],[674,16],[694,18],[695,16],[698,17],[699,19],[700,17],[704,18],[705,16],[709,18],[710,16],[720,26],[721,0],[744,12],[745,0],[768,16],[769,0],[785,2],[786,0],[787,16],[838,17],[841,16],[866,17],[878,16],[892,18],[893,16],[912,17],[919,16],[942,18],[943,16],[970,17],[973,16],[992,18],[993,16],[1027,17],[1030,16],[1042,18],[1043,17],[1046,16],[1062,18],[1063,16],[1074,17],[1081,16],[1112,18],[1113,16],[1118,17],[1119,16],[1121,18],[1122,16],[1127,18],[1128,16],[1154,17],[1155,16],[1161,18],[1162,16],[1199,17],[1209,16],[1235,18],[1236,16],[1241,17],[1246,16],[1247,18],[1248,16],[1305,18],[1306,16],[1326,17],[1327,16],[1390,17],[1396,19],[1397,17],[1402,16],[1407,18],[1408,16],[1457,18],[1458,16],[1476,17],[1481,19],[1482,17],[1484,16],[1507,18],[1508,16],[1557,18],[1558,16],[1576,17],[1577,16],[1633,17],[1634,16],[1645,18],[1646,16],[1659,17],[1671,16],[1704,18],[1705,16],[1719,17],[1722,16],[1777,18],[1778,16],[1813,17],[1816,16],[1828,18],[1829,16],[1856,18],[1857,16],[1896,17],[1899,16],[1919,18],[1920,16],[1928,17],[1935,16],[1967,17],[1970,16],[1971,18],[1972,16],[1993,17],[1994,19],[1995,17],[1996,16],[2025,18],[2026,16],[2053,18],[2054,16],[2084,17],[2096,16],[2212,17],[2213,16],[2282,17],[2288,16],[2289,18],[2290,16],[2369,17],[2372,16],[2457,17],[2463,16],[2544,17],[2545,16],[2578,17],[2579,16],[2607,18],[2608,16],[2660,17],[2664,16],[2696,18],[2697,16],[2706,18],[2707,16],[2709,0],[2710,128],[2711,16],[2713,18],[2714,16],[2715,128],[2716,16],[2718,18],[2719,16],[2720,128],[2721,16],[2723,18],[2724,16],[2728,18],[2729,128],[2733,130],[2734,16],[2738,19],[2739,16],[2742,0],[2816,32],[2817,0],[2843,32],[2844,0],[2851,32],[2852,0],[2859,32],[2860,0],[2867,32],[2868,0],[2875,32],[2876,0],[2883,32],[2884,0],[2891,32],[2892,0],[2899,32],[2900,0],[2907,32],[2908,0],[2915,32],[2916,0],[2923,32],[2924,0],[2931,32],[2932,0],[2939,32],[2940,0],[2947,32],[2948,0],[2960,1],[2961,65],[2962,1],[2964,0],[2965,128],[2966,0],[2969,64],[2970,0],[2973,128],[2974,0],[2977,64],[2978,0],[2981,128],[2982,0],[2985,64],[2986,0],[2989,128],[2990,0],[2993,64],[2994,0],[2997,128],[2998,0],[3001,64],[3002,0],[3005,128],[3006,0],[3009,64],[3010,0],[3015,64],[3017,65],[3020,64],[3027,128],[3028,0],[3031,64],[3053,129],[3054,1],[3071,3],[3072,1],[3084,0],[3085,64],[3086,0],[3089,128],[3090,32],[3109,128],[3113,129],[3116,128],[3137,64],[3138,16],[3173,64],[3184,81],[3185,144],[3186,16],[3189,80],[3190,16],[3193,144],[3194,16],[3197,80],[3198,16],[3201,144],[3202,16],[3205,80],[3206,16],[3209,0],[3216,128],[3217,0],[3220,32],[3221,0],[3232,64],[3233,0],[3236,32],[3237,0],[3247,64],[3249,65],[3250,64],[3257,80],[3260,144],[3261,16],[3276,17],[3277,80],[3278,16],[3281,144],[3282,16],[3285,80],[3286,16],[3289,144],[3290,16],[3293,80],[3294,16],[3297,144],[3298,16],[3301,32],[3302,0],[3309,64],[3310,0],[3313,32],[3314,0],[3325,128],[3326,0],[3329,32],[3330,0],[3337,32],[3338,0],[3345,32],[3346,0],[3354,1],[3356,65],[3357,1],[3363,129],[3364,1],[3366,0],[3370,64],[3371,0],[3376,128],[3377,0],[3382,64],[3383,0],[3388,128],[3389,0],[3394,64],[3395,0],[3399,1],[3400,129],[3401,1],[3406,65],[3407,1],[3411,128],[3412,0],[3416,64],[3417,0],[3421,128],[3422,0],[3425,64],[3426,0],[3429,128],[3430,0],[3433,64],[3434,0],[3437,128],[3438,0],[3441,64],[3442,0],[3445,129],[3446,0],[3449,64],[3450,0],[3453,128],[3454,0],[3457,64],[3458,0],[3461,128],[3462,0],[3465,64],[3466,0],[3469,128],[3470,0],[3481,32],[3482,0],[3493,64],[3494,0],[3497,32],[3498,0],[3506,128],[3518,17],[3519,16],[3522,80],[3523,16],[3532,144],[3538,80],[3539,16],[3647,0],[3648,64],[3649,16],[3666,64],[3669,16],[3670,64],[3673,16],[3675,19],[3676,17],[3680,19],[3681,129],[3682,16],[3708,128],[3710,16],[3724,128],[3734,16],[3737,128],[3740,16],[3750,19],[3751,16],[3754,64],[3755,66],[3756,64],[3792,65],[3793,128],[3817,16],[3818,128],[3825,18],[3826,17],[3830,19],[3831,16],[3835,80],[3836,16],[3839,144],[3840,16],[3843,80],[3844,16],[3847,144],[3848,16],[3851,80],[3852,16],[3855,144],[3856,16],[3860,0],[3881,64],[3882,0],[3887,128],[3888,0],[3893,64],[3894,0],[3899,128],[3900,0],[3905,64],[3906,0],[3911,128],[3912,0],[3917,64],[3918,0],[3921,128],[3922,0],[3925,64],[3926,0],[3929,128],[3930,0],[3933,64],[3934,0],[3937,128],[3938,0],[3941,65],[3942,1],[3945,129],[3946,1],[3949,65],[3950,1],[3953,128],[3954,0],[3957,64],[3958,0],[3961,128],[3962,0],[3965,64],[3966,0],[3969,128],[3970,0],[3973,64],[3974,0],[3977,128],[3978,0],[3981,64],[3982,0],[3986,129],[3987,0],[3990,64],[3991,0],[3994,128],[3995,0],[3998,64],[3999,0],[4002,128],[4003,0],[4006,64],[4007,0],[4010,128],[4011,0],[4014,129],[4015,128],[4016,0],[4018,64],[4019,0],[4026,64],[4028,0],[4032,16],[4477,17],[4478,16],[4490,128],[4495,16],[4528,17],[4529,16],[4548,64],[4594,128],[4644,96],[4645,64],[4689,160],[4690,128],[4735,17],[4736,80],[4737,16],[4740,144],[4741,16],[4744,80],[4745,16],[4748,144],[4749,16],[4752,80],[4753,16],[4789,17],[4790,144],[4791,16],[4794,80],[4795,16],[4798,144],[4799,16],[4802,80],[4803,16],[4806,144],[4807,16],[4810,80],[4811,16],[4814,64],[4834,16],[4836,17],[4837,144],[4838,16],[4841,80],[4842,16],[4845,144],[4846,16],[4849,80],[4850,16],[4853,144],[4854,16],[4902,1],[4903,128],[4916,16],[4920,128],[4922,16],[4940,17],[4946,1],[4948,0],[4949,130],[4950,128],[4958,16],[4968,18],[4969,16],[4979,1],[4980,0],[5014,128],[5020,16],[5030,128],[5032,16],[5035,17],[5036,65],[5046,64],[5051,66],[5052,64],[5056,66],[5057,64],[5061,66],[5062,64],[5066,66],[5067,64],[5078,0],[5499,8],[5500,0],[5517,128],[5527,0],[5538,128],[5544,129],[5545,16],[5567,144],[5570,16],[5619,18],[5620,16],[5624,18],[5625,16],[5660,17],[5661,16],[5682,17],[5686,16],[5702,17],[5712,16],[5807,18],[5808,16],[5813,18],[5814,16],[5831,17],[5836,16],[5942,17],[5948,16],[5963,18],[5964,16],[6008,17],[6009,16],[6120,17],[6130,16],[6162,17],[6172,16],[6193,18],[6194,16],[6219,18],[6220,16],[6229,18],[6230,16],[6289,18],[6290,16],[6295,18],[6296,16],[6328,18],[6329,16],[6349,17],[6352,19],[6353,17],[6356,16],[6364,18],[6365,16],[6419,17],[6431,18],[6432,16],[6435,0],[6436,16],[6447,0],[6457,64],[6489,66],[6490,64],[6491,16],[6494,18],[6495,16],[6498,64],[6499,18],[6500,16],[6504,18],[6505,64],[6509,66],[6510,16],[6522,64],[6525,128],[6552,130],[6553,128],[6557,130],[6558,128],[6559,16],[6562,18],[6563,16],[6567,18],[6568,16],[6572,18],[6573,16],[6575,17],[6578,65],[6581,64],[6621,65],[6622,16],[6633,0],[6646,128],[6684,17],[6686,16],[6687,0],[6735,64],[6772,66],[6773,64],[6775,16],[6779,65],[6780,17],[6784,16],[6787,0],[6788,128],[6839,16],[6840,128],[6844,16],[6859,17],[6862,16],[6916,17],[6917,16],[6972,17],[6975,16],[7008,17],[7009,16],[7066,17],[7067,16],[7100,18],[7101,16],[7127,17],[7131,16],[7161,18],[7162,16],[7167,128],[7171,130],[7172,128],[7173,0],[7176,2],[7177,0],[7181,2],[7182,0],[7186,2],[7187,0],[7191,2],[7192,0],[7196,2],[7197,0],[7201,2],[7202,0],[7205,64],[7206,66],[7207,64],[7216,16],[7263,128],[7275,16],[7294,17],[7306,0],[7481,66],[7482,64],[7492,16],[7521,128],[7533,17],[7534,16],[7543,18],[7544,16],[7556,144],[7559,16],[7569,17],[7574,16],[7610,17],[7611,16],[7668,17],[7669,16],[7693,17],[7694,16],[7718,17],[7739,16],[7741,18],[7742,16],[7795,18],[7796,16],[7804,18],[7805,16],[7810,17],[7822,16],[7823,17],[7825,16],[7835,18],[7836,16],[7897,17],[7901,16],[7966,17],[7978,16]];
async function runTas8000() {
  let inst;
  const tape = TAS_TAPE;
  const padAt = f => { let v = 0; for (const [ff, pp] of tape) if (f >= ff) v = pp; return v; };
  let b1up = 0, heal = 0, pk = 0, hit80 = 0, pB0 = -1, pB1 = -1, pLv = -1;
  const pr = await WebAssembly.instantiate(jtsMod, { env: { host_frame: f => {
    inst.exports.jts_set_pad(padAt(f));
    const ex = inst.exports;
    const b0 = ex.jts_ram_rd(176), b1 = ex.jts_ram_rd(177), lv = ex.jts_ram_rd(83), a18 = ex.jts_ram_rd(24), a1a = ex.jts_ram_rd(26);
    if (f >= 400) {
      if (pB1 >= 0 && b1 > pB1) b1up++;
      if (pB0 >= 0 && b0 > pB0 && lv === pLv) heal++;
      if (a18 === 0x22 || a18 === 0x28 || a18 === 0x54) pk++;
      if (a1a === 0x80) hit80++;
    }
    pB0 = b0; pB1 = b1; pLv = lv;
    if (f + 1 >= 8000) throw new Error("STOP");
  } } });
  inst = pr.instance || pr; // instantiate(Module) resolves to the Instance directly
  const ex = inst.exports;
  const m = () => new Uint8Array(ex.memory.buffer);
  m().set(prg, ex.jts_stage_ptr()); ex.jts_load_prg();
  m().set(rom.slice(16 + 131072, 16 + 262144), ex.jts_stage_ptr()); ex.jts_load_chr();
  ex.jts_stats_reset();
  try { ex.jts_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  return { trap: ex.jts_trap_flag(), b1: ex.jts_ram_rd(177), b1up, heal, pk, hit80 };
}
const u1 = await runTas8000();
const u2 = await runTas8000();
gcNow();
ck(u1.trap === 0 && u2.trap === 0, "live-tas8k-trap-free");
ck(u1.b1 === u2.b1, "live-tas8k-det-x2", u1.b1);
ck(u1.b1up === 0 && u2.b1up === 0, "live-tas8k-no-B1up", u1.b1up);
ck(u1.heal === 0 && u2.heal === 0, "live-tas8k-no-heal", u1.heal);
ck(u1.pk === 0 && u2.pk === 0, "live-tas8k-no-pickup-18", u1.pk);
ck(u1.hit80 === 0 && u2.hit80 === 0, "live-tas8k-no-1A80", u1.hit80);
// Live HEAL, observed end-to-end on the TAS route: wound B0 below max and
// the f424 A607 staging is consumed same-frame (+2 = jts_heal step, 9->11
// @f425) with no gate staging at all. Trap-free, det-x2.
async function runTasWoundHeal() {
  let inst;
  const padAt = f => { let v = 0; for (const [ff, pp] of TAS_TAPE) if (f >= ff) v = pp; return v; };
  let b0at500 = -1;
  const pr = await WebAssembly.instantiate(jtsMod, { env: { host_frame: f => {
    inst.exports.jts_set_pad(padAt(f));
    const ex = inst.exports;
    if (f >= 401 && f <= 423) ex.jts_ram_wr(176, 9);
    if (f === 500) b0at500 = ex.jts_ram_rd(176);
    if (f + 1 >= 600) throw new Error("STOP");
  } } });
  inst = pr.instance || pr; // instantiate(Module) resolves to the Instance directly
  const ex = inst.exports;
  const m = () => new Uint8Array(ex.memory.buffer);
  m().set(prg, ex.jts_stage_ptr()); ex.jts_load_prg();
  m().set(rom.slice(16 + 131072, 16 + 262144), ex.jts_stage_ptr()); ex.jts_load_chr();
  ex.jts_stats_reset();
  try { ex.jts_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  return { trap: ex.jts_trap_flag(), b0at500 };
}
const w1 = await runTasWoundHeal();
const w2 = await runTasWoundHeal();
gcNow();
ck(w1.trap === 0 && w2.trap === 0, "live-tas-wound-heal-trap-free");
ck(w1.b0at500 === w2.b0at500, "live-tas-wound-heal-det-x2", w1.b0at500);
ck(w1.b0at500 === 11, "live-tas-wound-heal-9to11", w1.b0at500);
// Live B1 REFILL end-to-end (see comment above): drain below cap, watch +16.
async function runTasB1Refill() {
  let inst;
  const padAt = f => { let v = 0; for (const [ff, pp] of TAS_TAPE) if (f >= ff) v = pp; return v; };
  let b1at750 = -1;
  const pr = await WebAssembly.instantiate(jtsMod, { env: { host_frame: f => {
    inst.exports.jts_set_pad(padAt(f));
    const ex = inst.exports;
    if (f === 430) ex.jts_ram_wr(177, 10);
    if (f === 750) b1at750 = ex.jts_ram_rd(177);
    if (f + 1 >= 1001) throw new Error("STOP");
  } } });
  inst = pr.instance || pr;
  const ex = inst.exports;
  const m = () => new Uint8Array(ex.memory.buffer);
  m().set(prg, ex.jts_stage_ptr()); ex.jts_load_prg();
  m().set(rom.slice(16 + 131072, 16 + 262144), ex.jts_stage_ptr()); ex.jts_load_chr();
  ex.jts_stats_reset();
  try { ex.jts_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  return { trap: ex.jts_trap_flag(), b1at750 };
}
const q1 = await runTasB1Refill();
const q2 = await runTasB1Refill();
gcNow();
ck(q1.trap === 0 && q2.trap === 0, "live-tas-b1refill-trap-free");
ck(q1.b1at750 === q2.b1at750, "live-tas-b1refill-det-x2", q1.b1at750);
ck(q1.b1at750 === 26, "live-tas-b1refill-10to26", q1.b1at750);
ck(b1a.counts[0x22] === undefined && b1a.counts[0x28] === undefined && b1a.counts[0x54] === undefined, "live-18-every-frame-no-pickup", JSON.stringify(b1a.counts));
// Code-lock proof still holds: bulk ROM patches cannot move baked values
// (they now also cannot move hooked values: hooks read globals, not ROM).
gcNow();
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
