// verify-pack-ngstats.mjs: NG live stats-override pins (v2 engine hooks).
// Usage (cwd = frontend/): node --expose-gc --max-old-space-size=512 tools/verify-pack-ngstats.mjs
import { readFileSync } from "fs";
import { validateCustomPack } from "../src/pack/overlay.js";
import { ngStatsDocVals, ngKindKeyOk } from "../src/pack/ngstats.js";
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? " " + extra : "")); if (!ok) fail = 1; };
const gcNow = () => { if (global.gc) global.gc(); };
// ---- A. ROM census: 16x LDA $B530,Y (B9 30 B5), all bank7 ----
const rom = new Uint8Array(readFileSync("/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/ng-usa.nes"));
const prg = rom.slice(16, 16 + 131072);
let spawnOffs = [];
for (let o = 0; o + 2 < prg.length; o++) if (prg[o] === 0xB9 && prg[o + 1] === 0x30 && prg[o + 2] === 0xB5) spawnOffs.push(o);
ck(spawnOffs.length === 16, "rom-spawn16", "got=" + spawnOffs.length);
ck(spawnOffs.every(o => o >= 0x1C000 && o < 0x20000), "rom-spawn-bank7", spawnOffs.map(o => o.toString(16)).join(","));
let dmgSites = 0;
for (let o = 0; o + 2 < prg.length; o++) if (prg[o] === 0xF9 && prg[o + 1] === 0x60 && prg[o + 2] === 0xB5) dmgSites++;
ck(dmgSites === 1, "rom-dmg1", "got=" + dmgSites);
// ---- B. TU hook coverage ----
const tu = readFileSync("build/vendor_ng/combined_ng.c", "utf8");
ck((tu.match(/ng_kind_hp\(/g) || []).length === 16, "hook-hp-16", String((tu.match(/ng_kind_hp\(/g) || []).length));
ck((tu.match(/ng_kind_dmg\(/g) || []).length === 1, "hook-dmg-1");
ck((tu.match(/ng_sword_dmg/g) || []).length === 2, "hook-sword-2", String((tu.match(/ng_sword_dmg/g) || []).length));
// ---- C. overlay + model ----
const good = validateCustomPack({ customVersion: 1, id: "c-ng1", name: "t", baseCrc: "01234567", patches: [], stats: { ng: { sword: 6, kinds: { 3: { hp: 66 }, 11: { dmg: 0 } } } } });
ck(good.ok && good.stats.ng.sword === 6 && good.stats.ng.kinds["3"].hp === 66 && good.stats.ng.kinds["11"].dmg === 0, "overlay-ng-ok");
ck(!validateCustomPack({ customVersion: 1, id: "c-ng1", name: "t", baseCrc: "01234567", patches: [], stats: { ng: { sword: 99 } } }).ok, "overlay-ng-sword-reject");
ck(!validateCustomPack({ customVersion: 1, id: "c-ng1", name: "t", baseCrc: "01234567", patches: [], stats: { ng: { kinds: { 77: { hp: 1 } } } } }).ok, "overlay-ng-kind-reject");
ck(JSON.stringify(ngStatsDocVals({ 3: { hp: 66 }, 77: { hp: 1 } }, 6)) === JSON.stringify({ kinds: { 3: { hp: 66 } }, sword: 6 }), "model-docvals");
ck(ngKindKeyOk("49") && !ngKindKeyOk("50"), "model-kindkey");
// ---- D. live ----
const chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync("build/ng.wasm");
const mod = await WebAssembly.compile(bytes);
const K = 5500;
function makeTape() {
  const t = new Uint8Array(131072);
  for (let f = 300; f < 3000; f += 300) for (let i = f; i < f + 12; i++) t[i] = 0x08;
  for (let i = 3200; i < 131072; i++) t[i] = 0x80;
  for (let f = 3400; f < 9000; f += 150) for (let i = f; i < f + 10; i++) t[i] |= 0x01;
  for (let f = 3600; f < 9000; f += 260) for (let i = f; i < f + 10; i++) t[i] |= 0x02;
  return t;
}
const tape = makeTape();
async function runLive(setup, K2) {
  let inst;
  const slots = [], hp = [], spawns = [];
  const prev = new Array(8).fill(-1);
  inst = await WebAssembly.instantiate(mod, { env: { host_frame: (f) => {
    const ex = inst.exports;
    if (f % 10 === 0) { const row = []; for (let s = 0; s < 8; s++) { const k = ex.ng_ram_rd(0x400 + s), h = ex.ng_ram_rd(0x490 + s); row.push(k, h); if (k !== prev[s]) { if (k !== 0) spawns.push([f, s, k, h]); prev[s] = k; } } slots.push(row); }
    if (f % 50 === 0) hp.push(ex.ng_ram_rd(0x65));
    if (f + 1 >= K2) throw new Error("STOP");
  } } });
  const ex = inst.exports;
  const m = () => new Uint8Array(ex.memory.buffer);
  m().set(tape, ex.ng_tape_ptr());
  m().set(prg, ex.ng_stage_ptr()); ex.ng_load_prg();
  m().set(chr, ex.ng_stage_ptr()); ex.ng_load_chr();
  ex.ng_stats_reset();
  if (setup) setup(ex);
  try { ex.ng_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  gcNow();
  return { trap: ex.ng_trap_flag(), slots, hp, spawns };
}
const eq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const r1 = await runLive(null, K);
const r2 = await runLive(null, K);
ck(r1.trap === 0 && r2.trap === 0, "live-trap-free");
ck(eq(r1.hp, r2.hp) && r1.slots.length === r2.slots.length && r1.slots.every((row, i) => eq(row, r2.slots[i])), "live-det-x2");
ck(r1.hp.some((v, i) => i > 0 && v < r1.hp[i - 1]), "live-contact-damage-seen", "min=" + Math.min(...r1.hp));
const kindsSeen = [...new Set(r1.spawns.map(s => s[2]))].sort((a, b) => a - b);
ck(kindsSeen.includes(3), "live-kind3-spawns", kindsSeen.join(","));
// HP override: kind 3 -> 0x42, all kind-3 spawns staged; others identical.
const e1 = await runLive(ex => ex.ng_kind_set(3, 0x42, -1), K);
const e1b = await runLive(ex => ex.ng_kind_set(3, 0x42, -1), K);
ck(e1.trap === 0, "live-hpovr-trap-free");
const k3e = e1.spawns.filter(s => s[2] === 3);
ck(k3e.length > 0 && k3e.every(s => s[3] === 0x42), "live-hpovr-kind3-42", k3e.length + " spawns");
ck(eq(e1.hp, e1b.hp), "live-hpovr-det-x2");
const b0tab = prg.slice(0, 16384);
ck(r1.spawns.filter(s => s[2] < 48).every(s => s[3] === b0tab[0x3530 + s[2]]), "live-stock-hp-matches-table");
ck(e1.spawns.filter(s => s[2] !== 3 && s[2] < 48).every(s => s[3] === b0tab[0x3530 + s[2]]), "live-hpovr-selective");
// Sword knob: kind-3 HP 10; sword1 must show mid-range HPs, sword6 must not.
const s1 = await runLive(ex => { ex.ng_kind_set(3, 10, -1); ex.ng_stats_set_sword(1); }, K);
const s6 = await runLive(ex => { ex.ng_kind_set(3, 10, -1); ex.ng_stats_set_sword(6); }, K);
ck(s1.trap === 0 && s6.trap === 0, "live-sword-trap-free");
const mid1 = s1.slots.some(row => { for (let s = 0; s < 8; s++) { if (row[2 * s] === 3) { const h = row[2 * s + 1]; if (h >= 5 && h <= 9) return true; } } return false; });
const mid6 = s6.slots.some(row => { for (let s = 0; s < 8; s++) { if (row[2 * s] === 3) { const h = row[2 * s + 1]; if (h >= 5 && h <= 9) return true; } } return false; });
ck(mid1 === true, "live-sword1-mid-hp");
ck(mid6 === false, "live-sword6-no-mid-hp");
// Damage knob: dmg0 all spawn kinds => HP never below stock; strictly above somewhere.
const d0 = await runLive(ex => { for (const k of kindsSeen) ex.ng_kind_set(k, -1, 0); }, K);
ck(d0.trap === 0, "live-dmg0-trap-free");
ck(d0.hp.every((v, i) => v >= r1.hp[i]) && d0.hp.some((v, i) => v > r1.hp[i]), "live-dmg0-protects", "d0min=" + Math.min(...d0.hp));
const d9 = await runLive(ex => { for (const k of kindsSeen) ex.ng_kind_set(k, -1, 9); }, K);
const firstRespawn = (h) => h.findIndex((v, i) => i > 40 && v === 16 && h[i - 1] !== 16 && h[i - 2] !== 16);
ck(d9.trap === 0 && firstRespawn(d9.hp) !== -1 && firstRespawn(d9.hp) < firstRespawn(r1.hp), "live-dmg9-dies-faster", "d9resp=" + firstRespawn(d9.hp) + " stockresp=" + firstRespawn(r1.hp));
// Bad inputs ignored, short-run parity.
const b1 = await runLive(ex => { ex.ng_kind_set(99, 10, 10); ex.ng_kind_set(-1, -1, -1); ex.ng_stats_set_sword(0); ex.ng_stats_set_sword(99); }, 1200);
const b0 = await runLive(null, 1200);
ck(b1.trap === 0 && eq(b1.hp, b0.hp), "live-badinput-parity");
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail);
