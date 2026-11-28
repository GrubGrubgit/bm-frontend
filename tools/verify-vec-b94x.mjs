// B94A/B94D regression: bank6 behavior word[141]==B94A direct-path thunk to B979
// (+3 twin B94D init to B965). Both unmapped; L1 top-row Right survey trapped
// vec007A-unmapped B94D naturally. Fix: manual_B94A (JMP B979 RTS) + manual_B94D
// (init, mirrors B91D with A0/20 + 60/60 + target B965 LDA-1D) + guarded vec cases.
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
  const w141 = b6[2 + 2 * 140] | (b6[3 + 2 * 140] << 8);
  ok("bank6 behavior word[141]==B94A (direct-path premise)", w141 === 0xB94A, "got 0x" + w141.toString(16));
}
async function replay(z15) {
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
        for (let s = 0; s < 18; s++) { if (ex.bm_ram_rd(0x400 + s * 14) === 0) { ex.bm_ram_wr(0x400 + s * 14, 141); break; } }
        ex.bm_ram_wr(0x15, z15);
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
const R1 = await replay(1);
ok("direct-path type-141 dispatches trap-free (B94A)", R1.trap === null && R1.flag === 0, R1.trap || ("flag=" + R1.flag));
ok("ends in area 8 dungeon gameplay", R1.area === 8, "area=" + R1.area);
ok("type-141 actor present (the B94A dispatcher)", R1.slots.indexOf(":141 ") >= 0, R1.slots);
const R0 = await replay(0);
ok("plus3-path type-141 dispatches trap-free (B94D init)", R0.trap === null && R0.flag === 0, R0.trap || ("flag=" + R0.flag));
const R12 = await replay(1);
ok("determinism x2 (direct slots)", R12.trap === null && R12.flag === 0 && R12.slots === R1.slots, "");
console.log("---- B94X: " + pass + " pass / " + fail + " ----");
if (fail > 0) process.exit(1);
