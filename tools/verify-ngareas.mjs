// verify-ngareas.mjs: NG area-palette selector tables (F6B5 + LE438 latch) vs real ROMs + live.
// Model: src/pack/ngarea.js. Live: h21 room-1 replay on build/ng.wasm (POT ground truth = PPU pal RAM;
// the $700 PPU command buffer is transient scratch, reused by later uploads: never pin it).
import { readFileSync } from 'fs';
import { parseAreas, serializeAreas, areaCanonical32, entrySub, areaSeedFor, ngAreaRole, isSafeBgIdx, isSafeSpIdx, isSafeSubIdx, isSafeFillByte, isSafeAfc6, NGAREA_BANK, NGAREA_N, NGAREA_SP_N, NGAREA_T_BG1, NGAREA_T_BG2, NGAREA_T_BG3, NGAREA_T_SUB, NGAREA_T_AFC6, NGAREA_T_SP2, NGAREA_T_SP3, NGAREA_T_FILLT, NGAREA_BG_POOL, NGAREA_SP_POOL, NGAREA_FILL_BLK, NGAREA_FILL_N, NGAREA_BG_TRIPLES, NGAREA_SP_TRIPLES } from "../src/pack/ngarea.js";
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
  ck(p.ok, fn + "-parse22+48", p.errors.join(","));
  if (!p.ok) continue;
  const s = p.s;
  ck(s.bg1[0] === 1 && s.bg2[0] === 2 && s.bg3[0] === 3, fn + "-a0-bg123", JSON.stringify([s.bg1[0], s.bg2[0], s.bg3[0]]));
  ck(s.bg1[1] === 4 && s.bg2[1] === 5 && s.bg3[1] === 0, fn + "-a1-bg", JSON.stringify([s.bg1[1], s.bg2[1], s.bg3[1]]));
  ck(s.bg1[2] === 6 && s.bg2[2] === 7 && s.bg3[2] === 8, fn + "-a2-bg", JSON.stringify([s.bg1[2], s.bg2[2], s.bg3[2]]));
  ck(s.map[0] === 0 && s.map[1] === 1 && s.map[2] === 2 && s.map[3] === 6, fn + "-map-head", JSON.stringify(s.map.slice(0, 6)));
  ck(s.map[5] === 10 && s.map[10] === 17 && s.map[15] === 34 && s.map[21] === 47, fn + "-map-high", JSON.stringify([s.map[5], s.map[10], s.map[15], s.map[21]]));
  ck(s.afc6.join(",") === "3,6,4,5,6,45,11,6,5,12,48,6,7,3,49,7,4,11,3,43,6,7", fn + "-afc6-golden", s.afc6.join(","));
  ck(areaSeedFor(s, 0) === 3 && areaSeedFor(s, 1) === 6 && areaSeedFor(s, 5) === 45, fn + "-seed-accessor");
  ck(s.sp2[1] === 8 && s.sp3[1] === 5 && s.fillT[1] === 8, fn + "-a1-spfill");
  ck(s.sp2[5] === 2 && s.sp3[10] === 4 && s.fillT[10] === 0x32, fn + "-tbl-spots");
  let range = true;
  for (let i = 0; i < NGAREA_N; i++) range = range && isSafeBgIdx(s.bg1[i]) && isSafeBgIdx(s.bg2[i]) && isSafeBgIdx(s.bg3[i]) && isSafeSubIdx(s.map[i]) && isSafeAfc6(s.afc6[i]);
  for (let i = 0; i < NGAREA_SP_N; i++) range = range && isSafeSpIdx(s.sp2[i]) && isSafeSpIdx(s.sp3[i]) && isSafeFillByte(s.fillT[i]);
  ck(range, fn + "-all-in-range");
  const ser = serializeAreas(s);
  let rt = true;
  const pairs = [["bg1", NGAREA_T_BG1, NGAREA_N], ["bg2", NGAREA_T_BG2, NGAREA_N], ["bg3", NGAREA_T_BG3, NGAREA_N], ["map", NGAREA_T_SUB, NGAREA_N], ["afc6", NGAREA_T_AFC6, NGAREA_N], ["sp2", NGAREA_T_SP2, NGAREA_SP_N], ["sp3", NGAREA_T_SP3, NGAREA_SP_N], ["fillT", NGAREA_T_FILLT, NGAREA_SP_N]];
  for (const pr of pairs) for (let i = 0; i < pr[2]; i++) if (ser[pr[0]][i] !== b0[pr[1] + i]) rt = false;
  ck(rt, fn + "-roundtrip7");
  ck(NGAREA_T_FILLT + NGAREA_SP_N === NGAREA_T_SP2 && NGAREA_T_SP2 + NGAREA_SP_N === NGAREA_T_SP3, fn + "-tiling48");
  const c1 = areaCanonical32(b0, s, 1);
  ck(c1.sub === 1 && c1.fill === 0x0f && hex(c1.bytes.slice(0, 16)) === "0f25300f0f0214330f0616270f25300f", fn + "-canon1-bg32");
  ck(!isSafeBgIdx(48) && isSafeBgIdx(47), fn + "-bg-range");
  ck(!isSafeSpIdx(20) && isSafeSpIdx(19), fn + "-sp-range");
  ck(!isSafeSubIdx(48) && isSafeSubIdx(47), fn + "-sub-range");
  ck(!isSafeFillByte(0x90) && isSafeFillByte(0x8f), fn + "-fill-range");
  ck(!parseAreas(b0.slice(0, 100)).ok, fn + "-bad-bank");
  ck(NGAREA_T_AFC6 === 0x2FC6 && isSafeAfc6(49) && !isSafeAfc6(50), fn + "-afc6-const-range");
  ck(NGAREA_BANK === 0 && NGAREA_N === 22 && NGAREA_SP_N === 48 && NGAREA_BG_POOL === 0x3000 && NGAREA_SP_POOL === 0x3100 && NGAREA_FILL_BLK === 0x3200 && NGAREA_BG_TRIPLES === 48 && NGAREA_SP_TRIPLES === 20 && NGAREA_FILL_N === 9, fn + "-consts");
  ck(ngAreaRole(0).indexOf("room-0") === 0 && ngAreaRole(1).indexOf("room-1") === 0 && ngAreaRole(7, 12).indexOf("$6D=7") >= 0, fn + "-roles");
  ck(hex(b0.slice(NGAREA_FILL_BLK, NGAREA_FILL_BLK + 9)) === "0f21382c070405222b", fn + "-fillblk");
  const b4 = rom.slice(16 + 4 * 16384, 16 + 5 * 16384);
  ck(b4[0x0BB4] === 0xB8 && b4[0x0BB5] === 0x8B, fn + "-cine-ptr0", b4[0x0BB5].toString(16) + b4[0x0BB4].toString(16));
  ck(hex(b4.slice(0x0BB8, 0x0BB8 + 24)) === "0f30360f22360f382b0f19290f10160f26370f1016352616", fn + "-cine-row0");
}
// ---- live ----
const D = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe";
const raw = readFileSync(D + "/frontend/work/ng-room1-h21.pads.b64", "utf8").trim();
let pads = new Uint8Array(Buffer.from(raw, "base64"));
{ const KS = -3, sp = new Uint8Array(pads.length); for (let i = 0; i < sp.length; i++) { const t = i + KS; sp[i] = (t >= 0 && t < pads.length) ? pads[t] : 0; } pads = sp; }
const rom = new Uint8Array(readFileSync(R + "ng-usa.nes"));
const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const b0 = prg.slice(0, 16384);
const s0 = parseAreas(b0).s;
const bytes = readFileSync("build/ng.wasm");
const mod = await WebAssembly.compile(bytes);
const gcNow = () => { if (global.gc) global.gc(); };
async function runTo(prgBytes, frame, force6d) {
  let inst, pal = null, trap = 0;
  const p = await WebAssembly.instantiate(mod, { env: { host_frame: f => {
    if (force6d >= 0 && f >= 8920 && f <= 8945) inst.exports.ng_ram_wr(0x6D, force6d);
    if (f === frame) {
      const ex = inst.exports;
      ex.ng_snap();
      const mem = new Uint8Array(ex.memory.buffer);
      const sp = ex.ng_stage_ptr();
      pal = [...mem.slice(sp + 4096, sp + 4096 + 32)].map(hx).join("");
    }
    if (f + 1 >= frame + 5) throw new Error("STOP");
  } } });
  inst = p;
  const ex = inst.exports;
  const mem0 = new Uint8Array(ex.memory.buffer);
  mem0.set(pads, ex.ng_tape_ptr());
  mem0.set(prgBytes, ex.ng_stage_ptr()); ex.ng_load_prg();
  mem0.set(chr, ex.ng_stage_ptr()); ex.ng_load_chr();
  try { ex.ng_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  trap = ex.ng_trap_flag();
  return { pal, trap };
}
const palMatchCanon = (palHex, c) => {
  if (!palHex) return false;
  const wantBg = [...c.bytes.slice(0, 16)].map(hx).join("");
  if (palHex.slice(0, 32) !== wantBg) return false;
  for (let s = 0; s < 4; s++) for (let k = 0; k < 3; k++) {
    if (palHex[32 + s * 8 + (1 + k) * 2] + palHex[32 + s * 8 + (1 + k) * 2 + 1] !== hx(c.bytes[16 + s * 4 + 1 + k])) return false;
  }
  return true;
};
{
  const c1 = areaCanonical32(b0, s0, 1);
  const { pal, trap } = await runTo(prg, 9100, -1);
  ck(trap === 0, "live trap-free");
  ck(palMatchCanon(pal, c1), "live room-1 == canonical(1)", (pal || "?").slice(0, 32));
}
// ---- live edit: T_bg1[1] 04->06 => bg1 (02,14,33)->(07,10,20), det x2 ----
{
  const edited = prg.slice();
  edited[NGAREA_T_BG1 + 1] = 0x06;
  const r1 = await runTo(edited, 9100, -1);
  const r2 = await runTo(edited, 9100, -1);
  ck(r1.trap === 0 && r2.trap === 0, "edit trap-free");
  ck(r1.pal === r2.pal, "edit deterministic");
  ck(r1.pal.slice(8, 16) === "0f071020", "edit bg1 remapped", r1.pal.slice(8, 16));
}
// ---- live: boot-cinema scene bg == bank4 row0 bg12 (trap-free, det x2) ----
async function runBootCinema() {
  let inst, pal = null, trap = 0;
  const q = await WebAssembly.instantiate(mod, { env: { host_frame: f => {
    if (f === 2000) { inst.exports.ng_snap(); const mem = new Uint8Array(inst.exports.memory.buffer); const sp = inst.exports.ng_stage_ptr(); pal = [...mem.slice(sp + 4096, sp + 4096 + 32)].map(hx).join(""); }
    if (f + 1 >= 2100) throw new Error("STOP");
  } } });
  inst = q;
  const ex = inst.exports;
  const mem0 = new Uint8Array(ex.memory.buffer);
  mem0.set(new Uint8Array(131072), ex.ng_tape_ptr());
  mem0.set(prg, ex.ng_stage_ptr()); ex.ng_load_prg();
  mem0.set(chr, ex.ng_stage_ptr()); ex.ng_load_chr();
  try { ex.ng_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  trap = ex.ng_trap_flag();
  return { pal, trap };
}
{
  const row0bg = "0f30360f22360f382b0f1929";
  const c1 = await runBootCinema();
  const c2 = await runBootCinema();
  ck(c1.trap === 0 && c2.trap === 0, "cine trap-free");
  ck(c1.pal === c2.pal, "cine deterministic");
  let mok = !!c1.pal;
  if (mok) for (let s = 0; s < 4 && mok; s++) for (let k = 0; k < 3; k++) {
    if (c1.pal[s * 8 + (1 + k) * 2] + c1.pal[s * 8 + (1 + k) * 2 + 1] !== row0bg.slice(s * 6 + k * 2, s * 6 + k * 2 + 2)) mok = false;
  }
  ck(mok, "cine scene bg == bank4 row0", (c1.pal || "?").slice(0, 32));
}
// ---- e2e: editor ngAreaPatches applied to prg copy => same live palette ----
{
  const se = { bg1: s0.bg1.slice(), bg2: s0.bg2.slice(), bg3: s0.bg3.slice(), map: s0.map.slice(), afc6: s0.afc6.slice(), sp2: s0.sp2.slice(), sp3: s0.sp3.slice(), fillT: s0.fillT.slice() };
  se.bg1[1] = 0x06;
  const runs = ngAreaPatches(b0, se, null);
  ck(runs.length === 1 && runs[0].bank === 0 && runs[0].off === NGAREA_T_BG1 + 1 && runs[0].bytes[0] === 6, "e2e one run", JSON.stringify(runs.map(r => [r.bank, r.off])));
  const patched = prg.slice();
  for (const r of runs) patched.set(r.bytes, r.off);
  const { pal, trap } = await runTo(patched, 9100, -1);
  ck(trap === 0 && pal.slice(8, 16) === "0f071020", "e2e live palette", (pal || "?").slice(8, 16));
}
// ---- live: AFC6 $0600 staging log on the h21 route (stock-identical hook) ----
async function runStages(prgBytes) {
  let inst, last = 0;
  const stages = [];
  let trap = 0;
  const q = await WebAssembly.instantiate(mod, { env: { host_frame: f => {
    const ex = inst.exports;
    const n = ex.ng_afc6_n_get();
    while (last < n) { stages.push([f, ex.ng_afc6_pc_get(last), ex.ng_afc6_x_get(last), ex.ng_afc6_a_get(last)]); last++; }
    if (f + 1 >= 9350) throw new Error("STOP");
  } } });
  inst = q;
  const ex = inst.exports;
  const mem0 = new Uint8Array(ex.memory.buffer);
  mem0.set(pads, ex.ng_tape_ptr());
  mem0.set(prgBytes, ex.ng_stage_ptr()); ex.ng_load_prg();
  mem0.set(chr, ex.ng_stage_ptr()); ex.ng_load_chr();
  ex.ng_afc6_reset();
  try { ex.ng_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  trap = ex.ng_trap_flag();
  return { stages, trap };
}
{
  const want = [[667, 0xe54e, 0, 3], [4354, 0xe429, 0, 3], [8942, 0xe8c9, 1, 6]];
  const r1 = await runStages(prg);
  const r2 = await runStages(prg);
  ck(r1.trap === 0 && r2.trap === 0, "afc6 trap-free");
  ck(JSON.stringify(r1.stages) === JSON.stringify(r2.stages), "afc6 deterministic", JSON.stringify(r1.stages));
  ck(JSON.stringify(r1.stages) === JSON.stringify(want), "afc6 staging (0,3)x2 + (1,6)", JSON.stringify(r1.stages));
}
// ---- live edit: AFC6[1] 6->9 stages (1,9) at room-1 entry, det x2 ----
{
  const edited = prg.slice();
  edited[NGAREA_T_AFC6 + 1] = 9;
  const r1 = await runStages(edited);
  const r2 = await runStages(edited);
  ck(r1.trap === 0 && r2.trap === 0, "afc6edit trap-free");
  ck(JSON.stringify(r1.stages) === JSON.stringify(r2.stages), "afc6edit deterministic");
  const last3 = r1.stages[r1.stages.length - 1];
  ck(last3[2] === 1 && last3[3] === 9, "afc6edit stages (1,9)", JSON.stringify(last3));
  ck(r1.stages.length === 3 && r1.stages[0][3] === 3, "afc6edit earlier intact", JSON.stringify(r1.stages));
}
// ---- e2e: ngAreaPatches afc6 edit => same live (1,9) staging ----
{
  const se2 = { bg1: s0.bg1.slice(), bg2: s0.bg2.slice(), bg3: s0.bg3.slice(), map: s0.map.slice(), afc6: s0.afc6.slice(), sp2: s0.sp2.slice(), sp3: s0.sp3.slice(), fillT: s0.fillT.slice() };
  se2.afc6[1] = 9;
  const runs = ngAreaPatches(b0, se2, null);
  ck(runs.length === 1 && runs[0].bank === 0 && runs[0].off === NGAREA_T_AFC6 + 1 && runs[0].bytes[0] === 9, "afc6e2e one run", JSON.stringify(runs.map(r => [r.bank, r.off])));
  const patched = prg.slice();
  for (const r of runs) patched.set(r.bytes, r.off);
  const { stages, trap } = await runStages(patched);
  const l3 = stages[stages.length - 1];
  ck(trap === 0 && l3[2] === 1 && l3[3] === 9, "afc6e2e live staging", JSON.stringify(l3));
}
// ---- forced $6D visits: canonical ($6D,$AF2C[$6D]) palette live, trap-free, det x2 ----
// stage 1 covered by the natural room-1 live pin above; all other 21 forced here (22/22 total)
for (const a of [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21]) {
  const c = areaCanonical32(b0, s0, a);
  const r1 = await runTo(prg, 9100, a);
  const r2 = await runTo(prg, 9100, a);
  ck(r1.trap === 0 && r2.trap === 0, "force" + a + " trap-free", "sub=" + c.sub + " fill=" + hx(c.fill));
  ck(r1.pal === r2.pal, "force" + a + " deterministic");
  ck(palMatchCanon(r1.pal, c), "force" + a + " == canonical", "sub=" + c.sub + " live=" + (r1.pal || "?").slice(0, 32));
  gcNow();
}
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail ? 1 : 0);
