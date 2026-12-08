// verify-ngareas.mjs: NG area-palette selector tables (F6B5) vs real ROMs + live.
// Model: src/pack/ngarea.js. Live: h21 room-1 replay on build/ng.wasm.
import { readFileSync } from 'fs';
import { parseAreas, serializeAreas, areaPalette32, ngAreaRole, isSafeBgIdx, isSafeSpIdx, isSafeFillByte, NGAREA_BANK, NGAREA_N, NGAREA_T_BG1, NGAREA_T_BG2, NGAREA_T_BG3, NGAREA_T_SP2, NGAREA_T_SP3, NGAREA_T_FILL, NGAREA_BG_POOL, NGAREA_SP_POOL, NGAREA_FILL_BLK, NGAREA_FILL_N, NGAREA_BG_TRIPLES, NGAREA_SP_TRIPLES } from "../src/pack/ngarea.js";
import { ngAreaPatches } from "../src/ui/ngeditor.js";
const R = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/";
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? " " + extra : "")); if (!ok) fail = 1; };
const hx = n => n.toString(16).padStart(2, "0");
const hex = u8 => [...u8].map(hx).join("");
// ---- statics, both ROMs ----
for (const fn of ["ng-usa.nes", "ng-redux-v1.nes"]) {
  const rom = new Uint8Array(readFileSync(R + fn));
  const b0 = rom.slice(16, 16 + 16384);
  ck(b0.length === 16384, fn + "-bank0-16K");
  const p = parseAreas(b0);
  ck(p.ok && p.areas.length === NGAREA_N, fn + "-areas22", "got=" + (p.areas ? p.areas.length : "?"));
  if (!p.ok) continue;
  const e0 = p.areas[0], e1 = p.areas[1], e2 = p.areas[2];
  ck(e0.bg1 === 1 && e0.bg2 === 2 && e0.bg3 === 3, fn + "-a0-bg123", JSON.stringify([e0.bg1, e0.bg2, e0.bg3]));
  ck(e0.sp2 === 2 && e0.sp3 === 3 && e0.fill === 0, fn + "-a0-spfill", JSON.stringify([e0.sp2, e0.sp3, e0.fill]));
  ck(e1.bg1 === 4 && e1.bg2 === 5 && e1.bg3 === 0, fn + "-a1-bg", JSON.stringify([e1.bg1, e1.bg2, e1.bg3]));
  ck(e1.sp2 === 8 && e1.sp3 === 5 && e1.fill === 8, fn + "-a1-spfill", JSON.stringify([e1.sp2, e1.sp3, e1.fill]));
  ck(e2.bg1 === 6 && e2.bg2 === 7 && e2.bg3 === 8, fn + "-a2-bg", JSON.stringify([e2.bg1, e2.bg2, e2.bg3]));
  // every entry in range + roundtrip
  let range = true;
  for (const a of p.areas) range = range && isSafeBgIdx(a.bg1) && isSafeBgIdx(a.bg2) && isSafeBgIdx(a.bg3) && isSafeSpIdx(a.sp2) && isSafeSpIdx(a.sp3) && isSafeFillByte(a.fill);
  ck(range, fn + "-all-in-range");
  const ser = serializeAreas(p.areas);
  let rt = true;
  const pairs = [["bg1", NGAREA_T_BG1], ["bg2", NGAREA_T_BG2], ["bg3", NGAREA_T_BG3], ["sp2", NGAREA_T_SP2], ["sp3", NGAREA_T_SP3], ["fill", NGAREA_T_FILL]];
  for (const [k, off] of pairs) for (let i = 0; i < NGAREA_N; i++) if (ser[k][i] !== b0[off + i]) rt = false;
  ck(rt, fn + "-roundtrip6");
  // golden staged palettes (index0=$0F as staged)
  ck(hex(areaPalette32(b0, e0).slice(0, 16)) === "0f25300f0f0010320f1726360f151030", fn + "-a0-bg32");
  ck(hex(areaPalette32(b0, e1).slice(0, 16)) === "0f25300f0f0214330f0616270f25300f", fn + "-a1-bg32");
  const sp1 = areaPalette32(b0, e1).slice(16, 32);
  ck(sp1[1] === 7 && sp1[2] === 0x22 && sp1[3] === 0x35 && sp1[5] === 0x16 && sp1[9] === 0x0f && sp1[10] === 0x23 && sp1[13] === 0x0f && sp1[14] === 0x10, fn + "-a1-sp-triples");
  // fill block golden
  ck(hex(b0.slice(NGAREA_FILL_BLK, NGAREA_FILL_BLK + 9)) === "0f21382c070405222b", fn + "-fillblk");
  ck(!isSafeBgIdx(48) && isSafeBgIdx(47), fn + "-bg-range");
  ck(!isSafeSpIdx(20) && isSafeSpIdx(19), fn + "-sp-range");
  ck(!isSafeFillByte(0x90) && isSafeFillByte(0x8f), fn + "-fill-range");
  ck(!parseAreas(b0.slice(0, 100)).ok, fn + "-bad-bank");
  ck(NGAREA_BANK === 0 && NGAREA_N === 22 && NGAREA_BG_POOL === 0x3000 && NGAREA_SP_POOL === 0x3100 && NGAREA_FILL_BLK === 0x3200 && NGAREA_BG_TRIPLES === 48 && NGAREA_SP_TRIPLES === 20 && NGAREA_FILL_N === 9, fn + "-consts");
  ck(ngAreaRole(0).indexOf("room-0") === 0 && ngAreaRole(1).indexOf("room-1") === 0 && ngAreaRole(7).indexOf("OPEN") >= 0, fn + "-roles");
}
// ---- live: h21 room-1 base == areaPalette32(entry1) ----
const D = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe";
const raw = readFileSync(D + "/frontend/work/ng-room1-h21.pads.b64", "utf8").trim();
let pads = new Uint8Array(Buffer.from(raw, "base64"));
{ const KS = -3, sp = new Uint8Array(pads.length); for (let i = 0; i < sp.length; i++) { const t = i + KS; sp[i] = (t >= 0 && t < pads.length) ? pads[t] : 0; } pads = sp; }
const rom = new Uint8Array(readFileSync(R + "ng-usa.nes"));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const b0 = prg.slice(0, 16384);
const model1 = areaPalette32(b0, parseAreas(b0).areas[1]);
const bytes = readFileSync("build/ng.wasm");
async function runTo(prgBytes, frame) {
  let inst, pal = null, trap = 0;
  const p = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
    if (f === frame) {
      const ex = inst.exports;
      ex.ng_snap();
      const mem = new Uint8Array(ex.memory.buffer);
      const sp = ex.ng_stage_ptr();
      pal = [...mem.slice(sp + 4096, sp + 4096 + 32)].map(hx).join("");
    }
    if (f + 1 >= frame + 5) throw new Error("STOP");
  } } });
  inst = p.instance;
  const ex = inst.exports;
  const mem0 = new Uint8Array(ex.memory.buffer);
  mem0.set(pads, ex.ng_tape_ptr());
  mem0.set(prgBytes, ex.ng_stage_ptr()); ex.ng_load_prg();
  mem0.set(chr, ex.ng_stage_ptr()); ex.ng_load_chr();
  try { ex.ng_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  trap = ex.ng_trap_flag();
  return { pal, trap };
}
{
  const { pal, trap } = await runTo(prg, 9100);
  ck(trap === 0, "live trap-free");
  // bg fully (index0=$0F live); sp triple bytes only (live index0=$00 mirror)
  let match = pal.slice(0, 32) === hex(model1.slice(0, 16));
  for (let s = 0; s < 4 && match; s++) for (let k = 1; k < 4; k++) if (pal[32 + s * 8 + k * 2] + pal[32 + s * 8 + k * 2 + 1] !== hex(model1.slice(16))[s * 8 + k * 2] + hex(model1.slice(16))[s * 8 + k * 2 + 1]) match = false;
  ck(match, "live room-1 == model", (pal || "?").slice(0, 32));
}
// ---- live edit: T_bg1[1] 04->06 => bg1 (02,14,33)->(07,10,20), det x2 ----
{
  const edited = prg.slice();
  edited[NGAREA_T_BG1 + 1] = 0x06;
  const r1 = await runTo(edited, 9100);
  const r2 = await runTo(edited, 9100);
  ck(r1.trap === 0 && r2.trap === 0, "edit trap-free");
  ck(r1.pal === r2.pal, "edit deterministic");
  ck(r1.pal.slice(8, 16) === "0f071020", "edit bg1 remapped", r1.pal.slice(8, 16));
}
// ---- e2e: editor ngAreaPatches applied to prg copy => same live palette ----
{
  const areas = parseAreas(b0).areas.map(a => ({ ...a }));
  areas[1].bg1 = 0x06;
  const runs = ngAreaPatches(b0, areas, null);
  ck(runs.length === 1 && runs[0].bank === 0 && runs[0].off === NGAREA_T_BG1 + 1 && runs[0].bytes[0] === 6, "e2e one run", JSON.stringify(runs.map(r => [r.bank, r.off])));
  const patched = prg.slice();
  for (const r of runs) patched.set(r.bytes, r.off);
  const { pal, trap } = await runTo(patched, 9100);
  ck(trap === 0 && pal.slice(8, 16) === "0f071020", "e2e live palette", (pal || "?").slice(8, 16));
}
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail ? 1 : 0);
