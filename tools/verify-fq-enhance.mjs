// verify-fq-enhance.mjs: headless E1/E2/E3/E5/E8 + #3 tests for FQ (wasm only).
import { readFileSync } from "fs";
import { resolve } from "path";
const ROMPATH = resolve(process.argv[2] || "build/fq-rom.nes");
const rom = new Uint8Array(readFileSync(ROMPATH));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync("build/fq.wasm");
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? "PASS" : "FAIL") + " " + name + (extra ? " " + extra : "")); if (!ok) fail = 1; };
function ramhash(ex) {
  const mem = new Uint8Array(ex.memory.buffer);
  const p = ex.fq_ram_ptr();
  let h = 2166136261;
  for (let i = 0; i < 2048; i++) { h ^= mem[p + i]; h = Math.imul(h, 16777219); }
  return h >>> 0;
}
function blobramhash(ex, ptr) {
  const mem = new Uint8Array(ex.memory.buffer);
  let h = 2166136261;
  for (let i = 0; i < 2048; i++) { h ^= mem[ptr + 320 + i]; h = Math.imul(h, 16777219); }
  return h >>> 0;
}
async function run(stopAt, onFrame) {
  let inst, calls = 0;
  const p = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
    if (onFrame) onFrame(inst.exports, f, calls);
    if (++calls >= stopAt) throw new Error("STOP");
  } } });
  inst = p.instance;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(new Uint8Array(131072), ex.fq_tape_ptr());
  mem.set(prg, ex.fq_stage_ptr()); ex.fq_load_prg();
  mem.set(chr, ex.fq_stage_ptr()); ex.fq_load_chr();
  ex.fq_enhanced_set(1);
  ex.fq_saving_set(1);
  try { ex.fq_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  return ex;
}
// T1: E2 opens on START at cinematic
{
  let opened = -1, modeAt = "";
  const ex = await run(200, (ex, f) => {
    if (f === 60) ex.fq_set_pad(8);
    if (f === 61) ex.fq_set_pad(0);
    if ((ex.fq_menu_dbg() & 255) === 1 && opened < 0) { opened = f; modeAt = ex.fq_ram_rd(17).toString(16); }
  });
  ck(opened >= 60 && opened <= 70, "E2-opens-cinematic-START", "wall=" + opened + " m11=" + modeAt);
  ck(ex.fq_trap_flag() === 0, "E2-trap-free");
}
// T2: E2 nav (LOAD page + SETTINGS) then START dismiss boots game
{
  let loadSeen = 0, setSeen = 0;
  const ex = await run(500, (ex, f) => {
    const ph = ex.fq_menu_dbg() & 255;
    if (ph === 2) loadSeen = 1;
    if (ph === 3) setSeen = 1;
    if (f === 60) ex.fq_set_pad(8); else if (f === 61) ex.fq_set_pad(0);
    else if (f === 80) ex.fq_set_pad(32); else if (f === 81) ex.fq_set_pad(0);
    else if (f === 90) ex.fq_set_pad(32); else if (f === 91) ex.fq_set_pad(0);
    else if (f === 100) ex.fq_set_pad(8); else if (f === 101) ex.fq_set_pad(0);
    else if (f === 110) ex.fq_set_pad(2); else if (f === 111) ex.fq_set_pad(0);
    else if (f === 120) ex.fq_set_pad(32); else if (f === 121) ex.fq_set_pad(0);
    else if (f === 130) ex.fq_set_pad(8); else if (f === 131) ex.fq_set_pad(0);
    else if (f === 140) ex.fq_set_pad(2); else if (f === 141) ex.fq_set_pad(0);
    else if (f === 150) ex.fq_set_pad(16); else if (f === 151) ex.fq_set_pad(0);
    else if (f === 160) ex.fq_set_pad(8); else if (f === 161) ex.fq_set_pad(0);
    else if (f === 170) ex.fq_set_pad(2); else if (f === 171) ex.fq_set_pad(0);
    else if (f === 180) ex.fq_set_pad(16); else if (f === 181) ex.fq_set_pad(0);
    else if (f === 190) ex.fq_set_pad(16); else if (f === 191) ex.fq_set_pad(0);
    else if (f === 200) ex.fq_set_pad(8); else if (f === 201) ex.fq_set_pad(0);
  });
  ck(loadSeen === 1, "E2-load-page");
  ck(setSeen === 1, "E2-settings-page");
  ck(ex.fq_ram_rd(17) === 3, "E2-START-dismiss-boots-game", "m11=" + ex.fq_ram_rd(17));
  ck(ex.fq_trap_flag() === 0, "E2-nav-trap-free");
}
// T3: E3 open/close/nav freeze-reconverge
{
  let opened = -1, hOpen = 0, hMid = 0, loadSeen = 0, closedAt = -1;
  const ex = await run(500, (ex, f) => {
    const ph = ex.fq_pmenu_dbg() & 255;
    if (ph === 1 && opened < 0) opened = f;
    if (ph === 2) loadSeen = 1;
    if (ph === 0 && opened >= 0 && closedAt < 0 && f > opened + 5) closedAt = f;
    if (f === 300) ex.fq_set_pad(4); else if (f === 301) ex.fq_set_pad(0);
    else if (f === 320) hOpen = ramhash(ex);
    else if (f === 360) hMid = ramhash(ex);
    else if (f === 380) ex.fq_set_pad(2); else if (f === 381) ex.fq_set_pad(0);
    else if (f === 400) ex.fq_set_pad(4); else if (f === 401) ex.fq_set_pad(0);
    else if (f === 410) ex.fq_set_pad(32); else if (f === 411) ex.fq_set_pad(0);
    else if (f === 420) ex.fq_set_pad(8); else if (f === 421) ex.fq_set_pad(0);
    else if (f === 430) ex.fq_set_pad(2); else if (f === 431) ex.fq_set_pad(0);
  });
  ck(opened >= 300 && opened <= 305, "E3-opens-Select", "wall=" + opened);
  ck(hOpen === hMid, "E3-freeze-holds", hOpen.toString(16) + " vs " + hMid.toString(16));
  ck(closedAt >= 380 && closedAt <= 385, "E3-B-closes", "wall=" + closedAt);
  ck(loadSeen === 1, "E3-load-page-nav");
  ck(ex.fq_trap_flag() === 0, "E3-trap-free");
}
// T4: E5 autosave + visits (with byte debug)
{
  let dbg = "";
  const ex = await run(600, (ex, f) => {
    if (f === 599) dbg = "10=" + ex.fq_ram_rd(16) + " 11=" + ex.fq_ram_rd(17) + " 13=" + ex.fq_ram_rd(19) + " DA=" + ex.fq_ram_rd(218) + " DB=" + ex.fq_ram_rd(219) + " DC=" + ex.fq_ram_rd(220) + " DD=" + ex.fq_ram_rd(221) + " hold=" + ex.fq_visit_held();
  });
  ck((ex.fq_auto_dbg() & 255) === 1, "E5-autosave-fired", "autoframe=" + ex.fq_auto_frame_get());
  const cur = ex.fq_visit_cur();
  ck(cur >= 0, "E8-visit-cur", "cur=" + cur + " " + dbg);
  if (cur >= 0) {
    const z = (cur / 1024) | 0, sx = cur % 32, sy = ((cur / 32) | 0) % 32;
    ck(ex.fq_visit_get(z, sx, sy) === 1, "E8-visit-marked");
  }
  ck(ex.fq_trap_flag() === 0, "E5-E8-trap-free");
}
console.log(fail ? "RESULT HAS-FAILURES" : "RESULT ALL-GREEN");
process.exit(fail ? 1 : 0);
