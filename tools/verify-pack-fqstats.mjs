// verify-pack-fqstats.mjs: FQ spawn-HP code-locked research pins.
// Usage (cwd = frontend/): node tools/verify-pack-fqstats.mjs
import { readFileSync } from "fs";
import * as stats from "../src/pack/fqstats.js";
import { parseFqStats, fqStatRowDescs, FQSPAWN03_B4, FQSPAWN03_B5, FQSPAWN03_B6, FQSPAWN_FF_B6, FQSPAWN_04_B7, FQSPAWN_01, FQSPAWN_00, FQSLOTS, FQDMG } from "../src/pack/fqstats.js";
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? " " + extra : "")); if (!ok) fail = 1; };
const rom = new Uint8Array(readFileSync("build/fq-rom.nes"));
const prg = rom.slice(16, 16 + 131072);
const banks = [];
for (let b = 0; b < 8; b++) banks.push(prg.slice(b * 16384, (b + 1) * 16384));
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
// Spot goldens: standard spawn idiom + boss-tier + slot fill + damage.
ck(banks[4][0x0140] === 0xA9 && banks[4][0x0141] === 0x03 && banks[4][0x0142] === 0x85 && banks[4][0x0143] === 0x11, "golden-b4-spawn3");
ck(banks[6][0x0530] === 0xA9 && banks[6][0x0531] === 0xFF && banks[6][0x0532] === 0x85 && banks[6][0x0533] === 0x11, "golden-b6-spawnFF");
ck(banks[7][FQSPAWN_04_B7[0]] === 0xA9 && banks[7][FQSPAWN_04_B7[0] + 1] === 0x04, "golden-b7-spawn4");
ck(banks[6][0x1428] === 0x99 && banks[6][0x1429] === 0x0D && banks[6][0x142A] === 0x03, "golden-slot-first");
ck(banks[6][0x0674] === 0xDE && banks[6][0x0675] === 0x0D && banks[6][0x0676] === 0x03, "golden-dmg-first");
const rows = fqStatRowDescs();
ck(rows.length === 49 + 8 + 71 + 8 + 14 + 5 + 1 + 6 + 6, "rows-168", "got=" + rows.length);
ck(rows.every(r => r.lock === "code"), "rows-all-code-locked");
ck(rows[0].bank === 4 && rows[0].rel === 0x0140 && rows[0].val === 3, "row0-spawn3");
ck(typeof stats.serializeFqStats === "undefined" && typeof stats.setFqStatByte === "undefined", "no-writer-api");
// Live: walk-run (Starts + Right) trap-free deterministic x2; $11 stages 3.
const bytes = readFileSync("build/fq.wasm");
async function runLive(K) {
  let inst;
  const tape = [[0, 0], [60, 8], [72, 0], [200, 8], [212, 0], [400, 8], [412, 0], [600, 128]];
  const padAt = f => { let v = 0; for (const [ff, pp] of tape) if (f >= ff) v = pp; return v; };
  const hashes = [];
  let z11 = null;
  const pr = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
    inst.exports.fq_set_pad(padAt(f));
    hashes.push(inst.exports.fq_hash() >>> 0);
    if (f === 900) z11 = inst.exports.fq_ram_rd(17);
    if (f + 1 >= K) throw new Error("STOP");
  } } });
  inst = pr.instance; const ex = inst.exports;
  const m = () => new Uint8Array(ex.memory.buffer);
  m().set(prg, ex.fq_stage_ptr()); ex.fq_load_prg();
  m().set(rom.slice(16 + 131072, 16 + 262144), ex.fq_stage_ptr()); ex.fq_load_chr();
  try { ex.fq_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  return { trap: ex.fq_trap_flag(), hashes, z11 };
}
const r1 = await runLive(1500);
const r2 = await runLive(1500);
ck(r1.trap === 0 && r2.trap === 0, "live-trap-free");
ck(r1.hashes.length === r2.hashes.length && r1.hashes.every((v, i) => v === r2.hashes[i]), "live-det-x2");
ck(r1.z11 === 3 && r2.z11 === 3, "live-f900-z11-stages-3", r1.z11 + "/" + r2.z11);
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail);
