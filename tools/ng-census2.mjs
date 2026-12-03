import { readFileSync } from "fs";
const D = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe";
const ROMPATH = D + "/work/roms-new/ng-usa.nes";
const rom = new Uint8Array(readFileSync(ROMPATH));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync("build/ng.wasm");
const tapeBuf = new Uint8Array(131072);
for (let f = 300; f < 3000; f += 300) for (let i = f; i < f + 12; i++) tapeBuf[i] = 0x08;
for (let i = 3200; i < 131072; i++) tapeBuf[i] = 0x80;
for (let f = 3400; f < 4500; f += 150) for (let i = f; i < f + 10; i++) tapeBuf[i] |= 0x01;
for (let f = 3600; f < 4500; f += 260) for (let i = f; i < f + 10; i++) tapeBuf[i] |= 0x02;
const K = 4500;
let inst;
const p = await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => {
  if (f + 1 >= K) throw new Error("STOP");
}}});
inst = p.instance;
const ex = inst.exports;
const mem0 = new Uint8Array(ex.memory.buffer);
mem0.set(tapeBuf, ex.ng_tape_ptr());
mem0.set(prg, ex.ng_stage_ptr()); ex.ng_load_prg();
mem0.set(chr, ex.ng_stage_ptr()); ex.ng_load_chr();
try { ex.ng_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
// entry-below resolution: entries grouped per bank, sorted by pc
const per = {};
for (const line of readFileSync(D + "/ng-recomp/tools/lift/build/addrmap.txt", "utf8").trim().split("\n")) {
  const [pc, bank, func] = line.trim().split(/\s+/);
  (per[bank] = per[bank] || []).push([parseInt(pc, 16), func]);
}
for (const b in per) per[b].sort((x, y) => x[0] - y[0]);
function resolve(eb, pc) {
  const arr = per[String(eb)] || [];
  let best = "?";
  for (const [p, f] of arr) { if (p <= pc) best = f; else break; }
  return (eb === 7 ? "b7:" : "b" + eb + ":") + best + "@" + pc.toString(16);
}
const dv = new DataView(ex.memory.buffer);
const hp = ex.ng_bankhist_ptr(), pp = ex.ng_bankpc_ptr();
const TH = { 0: 20, 1: 20, 2: 20 };
for (const b of [0, 1, 2]) {
  const cells = [];
  for (let o = 0; o < 16384; o++) {
    const c = dv.getUint32(hp + (b * 16384 + o) * 4, true);
    if (c >= TH[b]) {
      const packed = dv.getUint32(pp + (b * 16384 + o) * 4, true);
      cells.push({ o, c, fn: resolve(packed >>> 16, packed & 0xFFFF) });
    }
  }
  cells.sort((x, y) => y.c - x.c);
  console.log("BANK" + b + " cells>=" + TH[b] + ": " + cells.length + " (top 60)");
  for (const q of cells.slice(0, 60))
    console.log("  +" + q.o.toString(16).padStart(4, "0") + " n=" + q.c + " " + q.fn);
  if (b === 2) {
    const pool = cells.filter(q => q.o >= 0x0C00 && q.o < 0x2000).slice(0, 300);
    console.log("BANK2 pool-window +0C00-1FFF: " + pool.length + " cells");
    for (const q of pool)
      console.log("  +" + q.o.toString(16).padStart(4, "0") + " n=" + q.c + " " + q.fn);
  }
}
// mmc: value distribution per (pc,reg)
const lp = ex.ng_mmc_log_ptr(), lh = ex.ng_mmc_log_head();
const KN = ["CTRL", "CHR0", "CHR1", "PRG"];
const dist = {};
const m0 = Math.max(0, lh - 4096);
for (let i = m0; i < lh; i++) {
  const v = dv.getUint32(lp + (i & 4095) * 4, true);
  const key = (v >>> 7).toString(16) + ":" + KN[(v >>> 5) & 3];
  (dist[key] = dist[key] || []).push(v & 31);
}
console.log("mmc commits=" + lh + " (last " + (lh - m0) + ") sites=" + Object.keys(dist).length);
for (const k of Object.keys(dist).sort()) {
  const vals = dist[k];
  const uniq = [...new Set(vals)];
  console.log("  " + k + " n=" + vals.length + " vals=" + uniq.map(v => v.toString(16)).join(","));
}
console.log("trap=" + ex.ng_trap_flag());
