// VEC8 regression: 8 unmapped trap vectors + B70C repair.
// Dungeon (behavior index = actor): DUN[50]=9C46 rung, DUN[79]=B20C->B23F,
//   DUN[111]=AD08->ADA9, DUN[137]=B6F4->B787. Pack words at offset 2, index actor-1.
// Tank (behavior[i]=rom[i]=engine(i+1)): VEC8 vectors serve actors 50/52/57/59/72
//   (B4E1->B4ED RTS, B560->B57D, B6A6->B6AE RTS, B70C->B718 RTS repair, BBC2->BBE2 RTS).
//   True stock tank vectors are covered by verify-vec-prime9.
// Proves static premises (ROM tables + bytes) + synthetic direct-path dispatch trap-free.
import { readFileSync } from "fs";
import { buildPack } from "../src/pack/builder.js";
const PROJ = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe";
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log("PASS " + n); } else { fail++; console.log("FAIL " + n + (x ? " :: " + x : "")); } };
const rom = new Uint8Array(readFileSync(PROJ + "/work/roms-dev/blaster-master-usa.nes"));
const stock = buildPack(rom, "ref.nes").pack;
ok("stock pack builds", stock && stock.ok !== false);
const b6 = stock.prg[6], b4 = stock.prg[4];
const w6 = (i) => b6[2 + 2 * i] | (b6[3 + 2 * i] << 8);
const w4 = (i) => b4[6 + 2 * i] | (b4[7 + 2 * i] << 8);
const DW = [[50, 0x9C46], [79, 0xB20C], [111, 0xAD08], [137, 0xB6F4]];
const TW = [[50, 0xB4E1], [52, 0xB560], [57, 0xB6A6], [59, 0xB70C], [72, 0xBBC2]];
for (const [a, v] of DW) ok("DUN actor " + a + "==" + v.toString(16).toUpperCase(), w6(a - 1) === v, "got 0x" + w6(a - 1).toString(16));
for (const [a, v] of TW) ok("TANK actor " + a + "==" + v.toString(16).toUpperCase(), w4(a - 1) === v, "got 0x" + w4(a - 1).toString(16));
const rb = (bank, cpu) => stock.prg[bank][cpu - 0x8000];
ok("9C46 rung bytes", rb(6, 0x9C46) === 0xEA && rb(6, 0x9C47) === 0xEA && rb(6, 0x9C48) === 0xEA && rb(6, 0x9C49) === 0xA9 && rb(6, 0x9C4A) === 0x06, "");
for (const [bn, a, t] of [[6, 0xB20C, 0xB23F], [6, 0xAD08, 0xADA9], [6, 0xB6F4, 0xB787], [4, 0xB4E1, 0xB4ED], [4, 0xB560, 0xB57D], [4, 0xB6A6, 0xB6AE], [4, 0xB70C, 0xB718], [4, 0xBBC2, 0xBBE2]])
  ok("JMP " + a.toString(16).toUpperCase() + "->" + t.toString(16).toUpperCase(), rb(bn, a) === 0x4C && (rb(bn, a + 1) | (rb(bn, a + 2) << 8)) === t, "");
for (const [bn, a] of [[4, 0xB4ED], [4, 0xB718], [4, 0xBBE2]])
  ok("RTS " + a.toString(16).toUpperCase(), rb(bn, a) === 0x60, "");
async function replay(warp, actor) {
  const WASMB = new Uint8Array(readFileSync(PROJ + "/frontend/build/game.wasm"));
  const cat = (banks) => { const q = new Uint8Array(banks[0].length * banks.length); banks.forEach((b, i) => q.set(b, i * banks[0].length)); return q; };
  let win = null, trap = null;
  const maxF = 1200;
  const inst = (await WebAssembly.instantiate(WASMB, { env: { host_frame: (f) => {
    const ex = win.exports;
    try {
      ex.bm_set_pad(0);
      if (f === 10) { if (warp === 8) ex.bm_warp_raw(8); else ex.bm_warp_raw(0); }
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
  { warp: 8, actor: 50, tag: "9C46" }, { warp: 8, actor: 79, tag: "B20C" },
  { warp: 8, actor: 111, tag: "AD08" }, { warp: 8, actor: 137, tag: "B6F4" },
  { warp: 0, actor: 50, tag: "B4E1" }, { warp: 0, actor: 52, tag: "B560" },
  { warp: 0, actor: 57, tag: "B6A6" }, { warp: 0, actor: 59, tag: "B70C" },
  { warp: 0, actor: 72, tag: "BBC2" },
];
const RTS = { B4E1: 50, B6A6: 57, B70C: 59, BBC2: 72 };
for (const v of VECS) {
  const R = await replay(v.warp, v.actor);
  ok(v.tag + " dispatches trap-free", R.trap === null && R.flag === 0, R.trap || ("flag=" + R.flag));
  ok(v.tag + " stays in area " + v.warp, R.area === v.warp, "area=" + R.area + " slots=" + R.slots);
  if (RTS[v.tag] !== undefined)
    ok(v.tag + " actor holds (RTS no-op)", R.slots.indexOf(":" + RTS[v.tag] + " ") >= 0, R.slots);
  const R2 = await replay(v.warp, v.actor);
  ok(v.tag + " determinism x2", R2.trap === null && R2.flag === 0 && R2.slots === R.slots && R2.area === R.area, R2.slots);
}
console.log("---- VEC8: " + pass + " pass / " + fail + " ----");
if (fail > 0) process.exit(1);
