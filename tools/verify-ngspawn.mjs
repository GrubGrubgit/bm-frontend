// verify-ngspawn.mjs: NG bank3 seed->spawn pointer table ($877D, 85 entries) vs real ROMs + live.
import { readFileSync } from 'fs';
import { parseSpawns, serializeSpawnTable, spawnRecPreview, isSpawnPtr, NGSPAWN_BANK, NGSPAWN_TAB_OFF, NGSPAWN_TAB_LEN, NGSPAWN_N, NGSPAWN_END, NGSPAWN_TAB_GOLD } from "../src/pack/ngspawn.js";
import { ngSpawnPatches, ngSpawnRowDescs } from "../src/ui/ngeditor.js";
const R = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/";
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? " " + extra : "")); if (!ok) fail = 1; };
const hx = n => n.toString(16).padStart(2, "0");
const hex = u8 => [...u8].map(hx).join("");
for (const fn of ["ng-usa.nes", "ng-redux-v1.nes"]) {
  const rom = new Uint8Array(readFileSync(R + fn));
  const b3 = rom.slice(16 + 3 * 16384, 16 + 4 * 16384);
  ck(b3.length === 16384, fn + "-bank3-16K");
  const p = parseSpawns(b3);
  ck(p.ok, fn + "-parse85", p.errors.join(","));
  if (!p.ok) continue;
  ck(hex(b3.slice(NGSPAWN_TAB_OFF, NGSPAWN_TAB_OFF + NGSPAWN_TAB_LEN)) === NGSPAWN_TAB_GOLD, fn + "-table-golden");
  ck(!parseSpawns(b3.slice(0, 100)).ok, fn + "-bad-bank");
}
ck(NGSPAWN_BANK === 3 && NGSPAWN_TAB_OFF === 0x77D && NGSPAWN_N === 85 && NGSPAWN_TAB_LEN === 170 && NGSPAWN_END === 0x8827, "consts");
ck(NGSPAWN_TAB_GOLD.length === 340, "gold-170B");
ck(isSpawnPtr(0x8000) && isSpawnPtr(0xBFFF) && !isSpawnPtr(0x7FFF) && !isSpawnPtr(0xC000), "ptr-range");
const rom0 = new Uint8Array(readFileSync(R + "ng-usa.nes"));
const romR = new Uint8Array(readFileSync(R + "ng-redux-v1.nes"));
const b30 = rom0.slice(16 + 3 * 16384, 16 + 4 * 16384);
const b3r = romR.slice(16 + 3 * 16384, 16 + 4 * 16384);
ck(hex(b30.slice(NGSPAWN_TAB_OFF, NGSPAWN_TAB_OFF + NGSPAWN_TAB_LEN)) === hex(b3r.slice(NGSPAWN_TAB_OFF, NGSPAWN_TAB_OFF + NGSPAWN_TAB_LEN)), "redux-identical");
const pq = parseSpawns(b30);
{
  const groups = {};
  for (let i = 0; i < NGSPAWN_N; i++) {
    const k = pq.ptrs[i].toString(16);
    if (!groups[k]) groups[k] = [];
    groups[k].push(i + 1);
  }
  ck(JSON.stringify(groups["8f73"]) === JSON.stringify([8,9,10,13,31,58,60,68,69]), "shared-8f73", JSON.stringify(groups["8f73"]));
  ck(JSON.stringify(groups["882b"]) === JSON.stringify([2,79,80,81,82,83,84,85]), "shared-882b", JSON.stringify(groups["882b"]));
  ck(JSON.stringify(groups["ae4b"]) === JSON.stringify([72,73]), "shared-ae4b", JSON.stringify(groups["ae4b"]));
}
{
  const ser = serializeSpawnTable(pq.ptrs);
  let rt = ser.length === NGSPAWN_TAB_LEN;
  for (let i = 0; i < NGSPAWN_TAB_LEN && rt; i++) if (ser[i] !== b30[NGSPAWN_TAB_OFF + i]) rt = false;
  ck(rt, "table-roundtrip");
}
function spawnObj() {
  const q = parseSpawns(b30);
  return { ptrs: q.ptrs.slice(), stockPtrs: q.ptrs.slice() };
}
ck(ngSpawnRowDescs(spawnObj()).length === 85, "rowdescs85");
ck(ngSpawnPatches(b30, spawnObj()).length === 0, "no-change-no-patches");
{
  const sc = spawnObj();
  sc.ptrs[2] = 0x8B08;
  const runs = ngSpawnPatches(b30, sc);
  ck(runs.length === 1 && runs[0].bank === 3 && runs[0].off === 0x781 && runs[0].bytes[0] === 0x08, "table-edit-one-run", JSON.stringify(runs.map(r => [r.bank, r.off])));
}
{
  const pv = spawnRecPreview(b30, 0x8844);
  ck(pv && hex(pv) === "045488055889026d", "rec-preview", pv ? hex(pv) : "null");
  ck(spawnRecPreview(b30, 0x7FFF) === null, "rec-preview-oob");
}
const prg0 = rom0.slice(16, 16 + 131072), chr0 = rom0.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync("build/ng.wasm");
const FF = 800;
async function runBoot(prgBytes, seed) {
  let inst = null;
  const q = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
    if (f === FF - 1) { inst.exports.ng_spf_reset(); inst.exports.ng_spr_reset(); }
    if (f === FF) { for (let x = 0; x < 6; x++) inst.exports.ng_ram_wr(0x600 + x, x === 0 ? seed : 0); }
    if (f > FF + 13) throw new Error("STOP");
  } } });
  inst = q.instance;
  const ex = inst.exports;
  const m0 = new Uint8Array(ex.memory.buffer);
  m0.set(new Uint8Array(131072), ex.ng_tape_ptr());
  m0.set(prgBytes, ex.ng_stage_ptr()); ex.ng_load_prg();
  m0.set(chr0, ex.ng_stage_ptr()); ex.ng_load_chr();
  try { ex.ng_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  const nf = ex.ng_spf_n_get(), nr = ex.ng_spr_n_get();
  const fl = [];
  for (let i = 0; i < Math.min(nf, 512); i++) fl.push([ex.ng_spf_x_get(i), ex.ng_spf_y_get(i), ex.ng_spf_f0_get(i), ex.ng_spf_f1_get(i)]);
  const rl = [];
  for (let i = 0; i < Math.min(nr, 512); i++) rl.push(ex.ng_spr_b_get(i));
  return { fl, rl, trap: ex.ng_trap_flag() };
}
const SEEDS = [1,2,3,4,5,6,7,8,11,12,43,45,48,49,60,76,85];
for (const seed of SEEDS) {
  const wantY = (seed - 1) * 2;
  const wantPtr = b30[NGSPAWN_TAB_OFF + wantY] | (b30[NGSPAWN_TAB_OFF + wantY + 1] << 8);
  const rec0 = b30[wantPtr - 0x8000];
  const r1 = await runBoot(prg0, seed);
  const r2 = await runBoot(prg0, seed);
  const tag = "seed" + seed;
  ck(r1.trap === 0 && r2.trap === 0, tag + " trap-free");
  ck(JSON.stringify(r1) === JSON.stringify(r2), tag + " deterministic");
  const hit = r1.fl.findIndex(e => e[0] === 0 && e[1] === wantY);
  ck(hit >= 0, tag + " fetch-logged", "nf=" + r1.fl.length);
  if (hit >= 0) ck((r1.fl[hit][2] | (r1.fl[hit][3] << 8)) === wantPtr, tag + " ptr", (r1.fl[hit][2] | (r1.fl[hit][3] << 8)).toString(16));
  ck(r1.rl.length >= 1 && r1.rl[0] === rec0, tag + " rec0", r1.rl.slice(0, 3).join(","));
}
{
  const sc = spawnObj();
  const a = sc.ptrs[2]; sc.ptrs[2] = sc.ptrs[3]; sc.ptrs[3] = a;
  const runs = ngSpawnPatches(b30, sc);
  ck(runs.length === 1 && runs[0].bank === 3 && runs[0].off === 0x77D + 4 && runs[0].bytes.length === 4, "swap one run", JSON.stringify(runs.map(r => [r.bank, r.off, r.bytes.length])));
  const patched = prg0.slice();
  for (const r of runs) patched.set(r.bytes, r.bank * 16384 + r.off);
  for (const [seed, want] of [[3, 0x8B08], [4, 0x8844]]) {
    const r1 = await runBoot(patched, seed);
    const r2 = await runBoot(patched, seed);
    ck(r1.trap === 0 && r2.trap === 0, "swap seed" + seed + " trap-free");
    ck(JSON.stringify(r1) === JSON.stringify(r2), "swap seed" + seed + " deterministic");
    const hit = r1.fl.findIndex(e => e[0] === 0 && e[1] === (seed - 1) * 2);
    ck(hit >= 0 && (r1.fl[hit][2] | (r1.fl[hit][3] << 8)) === want, "swap seed" + seed + " redirected", want.toString(16));
  }
}
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail ? 1 : 0);
