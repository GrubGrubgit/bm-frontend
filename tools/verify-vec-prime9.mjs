// VEC9 regression: 3 new true-stock tank vectors + 2 pre-fixed regression (actor-1 correction).
// Dispatch indexes slot_actor-1 (C9AE sbc #1): tank behavior[i]=rom[i]=engine(i+1),
// so stock actors 51/56/58 use rom[50/55/57].
// B4EE->B54F, B65B->B680, B6AF->B6E0 (new); B78F->B7BD, BE61->BE95 (pre-existing in HEAD, regression only).
// Actors 39/42/49/71 (B931/BA47/B44F/BEF8) were already safe (verified by inspection).
// Proves static premises (ROM tables + bytes) + synthetic direct-path dispatch trap-free.
import { readFileSync } from "fs";
import { buildPack } from "../src/pack/builder.js";
const PROJ = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe";
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log("PASS " + n); } else { fail++; console.log("FAIL " + n + (x ? " :: " + x : "")); } };
const rom = new Uint8Array(readFileSync(PROJ + "/work/roms-dev/blaster-master-usa.nes"));
const stock = buildPack(rom, "ref.nes").pack;
ok("stock pack builds", stock && stock.ok !== false);
const b4 = stock.prg[4];
const w4 = (i) => b4[6 + 2 * i] | (b4[7 + 2 * i] << 8);
const TW = [[51, 0xB4EE], [56, 0xB65B], [58, 0xB6AF], [62, 0xB78F], [69, 0xBE61]];
for (const [a, v] of TW) ok("TANK actor " + a + "==" + v.toString(16).toUpperCase(), w4(a - 1) === v, "got 0x" + w4(a - 1).toString(16));
const rb = (bank, cpu) => stock.prg[bank][cpu - 0x8000];
for (const [a, t] of [[0xB4EE, 0xB54F], [0xB65B, 0xB680], [0xB6AF, 0xB6E0], [0xB78F, 0xB7BD], [0xBE61, 0xBE95]])
  ok("JMP " + a.toString(16).toUpperCase() + "->" + t.toString(16).toUpperCase(), rb(4, a) === 0x4C && (rb(4, a + 1) | (rb(4, a + 2) << 8)) === t, "");
async function replay(actor) {
  const WASMB = new Uint8Array(readFileSync(PROJ + "/frontend/build/game.wasm"));
  const cat = (banks) => { const q = new Uint8Array(banks[0].length * banks.length); banks.forEach((b, i) => q.set(b, i * banks[0].length)); return q; };
  let win = null, trap = null;
  const maxF = 1200;
  const inst = (await WebAssembly.instantiate(WASMB, { env: { host_frame: (f) => {
    const ex = win.exports;
    try {
      ex.bm_set_pad(0);
      if (f === 10) ex.bm_warp_raw(0);
      try { ex.bm_ram_wr(0x40D, 255); } catch (e) {}
      if (f === 800) {
        for (let s = 0; s < 18; s++) { if (ex.bm_ram_rd(0x400 + s * 14) === 0) { ex.bm_ram_wr(0x400 + s * 14, actor); break; } }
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
const VECS = [
  { actor: 51, tag: "B4EE" }, { actor: 56, tag: "B65B" }, { actor: 58, tag: "B6AF" },
  { actor: 62, tag: "B78F" }, { actor: 69, tag: "BE61" },
];
for (const v of VECS) {
  const R = await replay(v.actor);
  ok(v.tag + " dispatches trap-free", R.trap === null && R.flag === 0, R.trap || ("flag=" + R.flag));
  ok(v.tag + " stays in area 0", R.area === 0, "area=" + R.area + " slots=" + R.slots);
  const R2 = await replay(v.actor);
  ok(v.tag + " determinism x2", R2.trap === null && R2.flag === 0 && R2.slots === R.slots && R2.area === R.area, R2.slots);
}
console.log("---- VEC9: " + pass + " pass / " + fail + " ----");
if (fail > 0) process.exit(1);
