// B91A regression: bank6 behavior word[140]==B91A direct-path thunk to B949.
// Direct path was unmapped (only +3 twin B91D observed), trapped vec007A-unmapped.
// Fix: manual_B91A thunk (JMP B949 RTS) + guarded vec case. This suite
// proves the static premise + synthetic direct-path dispatch trap-free.
import { readFileSync } from "fs";
import { buildPack } from "../src/pack/builder.js";
const PROJ = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe";
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log("PASS " + n); } else { fail++; console.log("FAIL " + n + (x ? " :: " + x : "")); } };
const rom = new Uint8Array(readFileSync(PROJ + "/work/roms-dev/blaster-master-usa.nes"));
const stock = buildPack(rom, "ref.nes").pack;
ok("stock pack builds", stock && stock.ok !== false);
{
  const b6 = stock.prg[6];
  const w140 = b6[2 + 2 * 139] | (b6[3 + 2 * 139] << 8);
  ok("bank6 behavior word[140]==B91A (direct-path premise)", w140 === 0xB91A, "got 0x" + w140.toString(16));
}
async function replay() {
  const WASMB = new Uint8Array(readFileSync(PROJ + "/frontend/build/game.wasm"));
  const cat = (banks) => { const q = new Uint8Array(banks[0].length * banks.length); banks.forEach((b, i) => q.set(b, i * banks[0].length)); return q; };
  let win = null, trap = null;
  const maxF = 1200;
  const inst = (await WebAssembly.instantiate(WASMB, { env: { host_frame: (f) => {
    const ex = win.exports;
    try {
      ex.bm_set_pad(0);
      if (f === 10) ex.bm_warp_raw(8);
      try { ex.bm_ram_wr(0x40D, 255); } catch (e) {}
      if (f === 800) {
        for (let s = 0; s < 18; s++) { if (ex.bm_ram_rd(0x400 + s * 14) === 0) { ex.bm_ram_wr(0x400 + s * 14, 140); break; } }
        ex.bm_ram_wr(0x15, 1);
      }
      if (ex.bm_trap_flag() !== 0) throw new Error("STOP-TRAP");
      if (f >= maxF) throw new Error("STOP");
    } catch (e) { if (String(e.message).startsWith("STOP")) throw e; }
  } } })).instance;
  win = { exports: inst.exports };
  try {
    const mm = new Uint8Array(inst.exports.memory.buffer);
    mm.set(cat(stock.prg), inst.exports.bm_stage_ptr()); inst.exports.bm_load_prg();
    mm.set(cat(stock.chr), inst.exports.bm_stage_ptr()); inst.exports.bm_load_chr();
    inst.exports.bm_enhanced_set(1); inst.exports.bm_saving_set(1);
    inst.exports.bm_boot();
  } catch (e) { if (e.message !== "STOP") trap = String((e && e.message) || e).slice(0, 80); }
  const ex = win.exports;
  const g = (a) => { try { return ex.bm_ram_rd(a); } catch (e) { return -99; } };
  let slots = "";
  for (let s = 0; s < 18; s++) { const t = g(0x400 + s * 14); if (t !== 0) slots += s + ":" + t + " "; }
  return { trap, flag: ex.bm_trap_flag(), area: g(0x14), slots };
}
const R = await replay();
ok("direct-path type-140 dispatches trap-free", R.trap === null && R.flag === 0, R.trap || ("flag=" + R.flag));
ok("ends in area 8 dungeon gameplay", R.area === 8, "area=" + R.area);
ok("type-140 actor present (the B91A dispatcher)", R.slots.indexOf(":140 ") >= 0, R.slots);
const K = R.slots, R2 = await replay();
ok("determinism x2", R2.trap === null && R2.flag === 0 && R2.slots === K, "");
console.log("---- B91A: " + pass + " pass / " + fail + " ----");
if (fail > 0) process.exit(1);
