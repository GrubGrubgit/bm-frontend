// verify-pack-jtsstats.mjs: JTS HP/lives/damage code-locked research pins.
// Usage (cwd = frontend/): node tools/verify-pack-jtsstats.mjs
import { readFileSync } from "fs";
import * as stats from "../src/pack/jtsstats.js";
import { parseJtsStats, jtsStatRowDescs, JTSHP_INITS, JTSHP_DEAD, JTSLIVES_INITS, JTSDMG4, JTSDMG2, JTSDMGV, JTSREGEN } from "../src/pack/jtsstats.js";
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? " " + extra : "")); if (!ok) fail = 1; };
const rom = new Uint8Array(readFileSync("build/jts-rom.nes"));
const prg = rom.slice(16, 16 + 131072);
const banks = [];
for (let b = 0; b < 8; b++) banks.push(prg.slice(b * 16384, (b + 1) * 16384));
const p = parseJtsStats(banks);
ck(p.ok, "parse-ok-stock", p.errors.join(" "));
ck(JTSHP_INITS.length === 4, "hp-4");
ck(JTSHP_DEAD.length === 2, "dead-2");
ck(JTSLIVES_INITS.length === 3, "lives-3");
ck(JTSDMG4.length === 6, "dmg4-6");
ck(JTSDMG2.length === 5, "dmg2-5");
ck(JTSDMGV.length === 2, "dmgV-2");
// Spot goldens: GDB-proven live writers DE14 (HP) / DE1A (lives).
ck(banks[7][0x1E14] === 0xA9 && banks[7][0x1E15] === 0x0F && banks[7][0x1E16] === 0x85 && banks[7][0x1E17] === 0xB0, "golden-DE14-hp15");
ck(banks[7][0x1E18] === 0xA9 && banks[7][0x1E19] === 0x03 && banks[7][0x1E1A] === 0x85 && banks[7][0x1E1B] === 0x53, "golden-DE18-lives3");
ck(banks[7][0x06CE] === 0xA9 && banks[7][0x06CF] === 0x10, "golden-06CE-dead10");
ck(banks[7][0x0FA9] === 0xA9 && banks[7][0x0FAA] === 0x80, "golden-0FA9-deathflag");
ck(banks[6][0x1E6D] === 0xC6 && banks[6][0x1E6E] === 0xB0 && banks[6][0x1E6F] === 0xC6 && banks[6][0x1E70] === 0xB0, "golden-9E68-dec-pair");
ck(banks[6][0x152E] === 0x04 && banks[6][0x152A] === 0xA5, "golden-dmg4-first");
ck(banks[7][JTSREGEN.rel] === 0xE6 && banks[7][JTSREGEN.rel + 1] === 0xB0, "golden-regen-inc");
const rows = jtsStatRowDescs();
ck(rows.length === 4 + 2 + 3 + 6 + 5 + 2 + 1, "rows-23", "got=" + rows.length);
ck(rows.every(r => r.lock === "code"), "rows-all-code-locked");
ck(rows[0].bank === 7 && rows[0].rel === 0x0093 && rows[0].val === 0x0F, "row0-hp");
ck(typeof stats.serializeJtsStats === "undefined" && typeof stats.setJtsStatByte === "undefined", "no-writer-api");
// Live goldens + code-lock proof (confirm-tape: Start 240/900 + Right 940).
const bytes = readFileSync("build/jts.wasm");
async function runLive(prgBytes, K, sampleAt) {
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
  m().set(prgBytes, ex.jts_stage_ptr()); ex.jts_load_prg();
  m().set(rom.slice(16 + 131072, 16 + 262144), ex.jts_stage_ptr()); ex.jts_load_chr();
  try { ex.jts_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  return { trap: ex.jts_trap_flag(), out };
}
const r1 = await runLive(prg, 1600, [420, 1500]);
const r2 = await runLive(prg, 1600, [420, 1500]);
ck(r1.trap === 0 && r2.trap === 0, "live-trap-free");
ck(JSON.stringify(r1.out) === JSON.stringify(r2.out), "live-det-x2", JSON.stringify(r1.out));
ck(r1.out[420][0] === 15 && r1.out[420][1] === 3, "live-f420-hp15-lives3", JSON.stringify(r1.out[420]));
ck(r1.out[1500][0] === 9, "live-f1500-damage-tick-9", JSON.stringify(r1.out[1500]));
// Code-lock proof: bulk-patch every LDA #$0F -> $07 and #$03 -> $05 ROM-wide.
const bulk = Uint8Array.from(prg);
let nHp = 0, nLv = 0;
for (let i = 0; i < bulk.length - 1; i++) {
  if (bulk[i] === 0xA9 && bulk[i + 1] === 0x0F) { bulk[i + 1] = 0x07; nHp++; }
  if (bulk[i] === 0xA9 && bulk[i + 1] === 0x03) { bulk[i + 1] = 0x05; nLv++; }
}
const rb = await runLive(bulk, 500, [420]);
ck(nHp === 38 && nLv === 70, "bulk-counts", nHp + "/" + nLv);
ck(rb.trap === 0, "bulk-trap-free");
ck(rb.out[420][0] === 15 && rb.out[420][1] === 3, "bulk-neutral-hp15-lives3", JSON.stringify(rb.out[420]));
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail);
