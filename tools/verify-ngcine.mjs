// verify-ngcine.mjs: NG cinema triple pool (bank4 @0x8BB8, 120 triples) vs real ROMs + live.
// Model: src/pack/ngcine.js. Live: boot cinema (no pads) on build/ng.wasm;
// ground truth = PPU pal RAM; selectors in RAM $038C, fill in $038B (script-driven).
import { readFileSync } from 'fs';
import { parseCine, serializeCine, isSafeCineByte, cineTriple, cineTripleIdx, isSafeCineSel, cineScene32, NGCINE_BANK, NGCINE_POOL_OFF, NGCINE_TRIPLES, NGCINE_POOL_LEN, NGCINE_SCENES } from "../src/pack/ngcine.js";
import { ngCinePatches } from "../src/ui/ngeditor.js";
const R = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/";
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? " " + extra : "")); if (!ok) fail = 1; };
const hx = n => n.toString(16).padStart(2, "0");
const hex = u8 => [...u8].map(hx).join("");
const POOLGOLD = "0f30360f22360f382b0f19290f10160f26370f10163526163010110f331412341412160f2726173222352310302212250f22120f16360327370322372722370f30270f26173630250f30100f10261424340f26160f26270f16270f2c360f2c0c3032223d37173626170f35170f34140f23241626300f11350f11303731300f35160f10160f31160215271624271417271427303524161232362332361217230f35000f11010f21012212310212220f12360f12173017360002023038350f37190f02030f00100f35120f07050f27350f31350f180a0f36260f27171116082616080f18300f30172334220f20170f36170f14172334120f00072630220f0f0f0616260f30300f10300f10000f103030303026300f26290f26240f260f0f0514241524341514243426153026062516051638261606260f07130f02170f12130f10070f10000f0f070730300f303030300f0f151515150f0f16060626380f2636121614302222040000";
for (const fn of ["ng-usa.nes", "ng-redux-v1.nes"]) {
  const rom = new Uint8Array(readFileSync(R + fn));
  const b4 = rom.slice(16 + 4 * 16384, 16 + 5 * 16384);
  ck(b4.length === 16384, fn + "-bank4-16K");
  const p = parseCine(b4);
  ck(p.ok, fn + "-parse120", p.errors.join(","));
  if (!p.ok) continue;
  ck(hex(b4.slice(NGCINE_POOL_OFF, NGCINE_POOL_OFF + NGCINE_POOL_LEN)) === POOLGOLD, fn + "-pool-golden");
  ck(p.pool.length === NGCINE_POOL_LEN && p.pool.every(isSafeCineByte), fn + "-all-valid");
  const ser = serializeCine(p.pool);
  let rt = ser.length === NGCINE_POOL_LEN;
  for (let i = 0; i < NGCINE_POOL_LEN && rt; i++) if (ser[i] !== b4[NGCINE_POOL_OFF + i]) rt = false;
  ck(rt, fn + "-roundtrip360");
  ck(!parseCine(b4.slice(0, 100)).ok, fn + "-bad-bank");
}
ck(NGCINE_BANK === 4 && NGCINE_POOL_OFF === 0xBB8 && NGCINE_TRIPLES === 120 && NGCINE_POOL_LEN === 360, "consts");
ck(cineTripleIdx(0) === 0 && cineTripleIdx(0x1b) === 27 && cineTripleIdx(0x80) === 85 && cineTripleIdx(0x96) === 107 && cineTripleIdx(0xa2) === 119, "triple-index");
ck(isSafeCineSel(0) && isSafeCineSel(0xa2) && !isSafeCineSel(0xa3) && !isSafeCineSel(0xff) && !isSafeCineByte(0x40) && isSafeCineByte(0x3f), "sel-byte-ranges");
ck(JSON.stringify(NGCINE_SCENES.B.sels) === "[0,1,2,3,5,4,0,0]" && NGCINE_SCENES.B.fill === 1, "scene-B-golden");
ck(JSON.stringify(NGCINE_SCENES.C.sels) === "[0,3,150,0,5,17,27,150]" && NGCINE_SCENES.C.fill === 2, "scene-C-golden");
ck(JSON.stringify(NGCINE_SCENES.D.sels) === "[0,18,19,20,21,0,0,0]" && NGCINE_SCENES.D.fill === 15, "scene-D-golden");
ck(JSON.stringify(NGCINE_SCENES.E.sels) === "[0,14,0,0,15,0,0,0]" && NGCINE_SCENES.E.fill === 15, "scene-E-golden");
const rom0 = new Uint8Array(readFileSync(R + "ng-usa.nes"));
const b40 = rom0.slice(16 + 4 * 16384, 16 + 5 * 16384);
const pool0 = parseCine(b40).pool;
for (const k of ["B", "C", "D", "E"]) {
  const got = hex(cineScene32(pool0, k));
  const want = { B: "010f3036010f2236010f382b010f1929010f2637010f1016010f3036010f3036", C: "020f3036020f1929020f1000020f3036020f2637020f1636020f2616020f1000", D: "0f0f30360f0327370f0322370f2722370f0f30270f0f30360f0f30360f0f3036", E: "0f0f30360f2310300f0f30360f0f30360f2212250f0f30360f0f30360f0f3036" }[k];
  ck(got === want, "stage-" + k, got.slice(0, 32));
}
const prg0 = rom0.slice(16, 16 + 131072), chr0 = rom0.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync("build/ng.wasm");
const palMatchCine = (live, want) => {
  if (!live || live.length !== 64 || !want || want.length !== 64) return false;
  for (let s = 0; s < 8; s++) {
    for (let k = 0; k < 3; k++) {
      const o = s * 8 + 2 + k * 2;
      if (live.slice(o, o + 2) !== want.slice(o, o + 2)) return false;
    }
    if (s < 4) { const o2 = s * 8; if (live.slice(o2, o2 + 2) !== want.slice(o2, o2 + 2)) return false; }
  }
  return true;
};
const SCENE_FRAMES = [[2000, "B"], [2500, "C"], [3500, "D"], [4050, "E"]];
async function runScenes(prgBytes) {
  let inst;
  const out = {};
  let trap = 0;
  const want = new Set(SCENE_FRAMES.map(s => s[0]));
  const q = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
    if (want.has(f)) {
      const ex = inst.exports, g = a => ex.ng_ram_rd(a);
      const sels = []; for (let i = 0; i < 8; i++) sels.push(g(0x38c + i));
      ex.ng_snap();
      const mem = new Uint8Array(ex.memory.buffer); const sp = ex.ng_stage_ptr();
      out[f] = { sels, fill: g(0x38b), pal: hex(mem.slice(sp + 4096, sp + 4096 + 32)) };
    }
    if (f + 1 >= 4100) throw new Error("STOP");
  } } });
  inst = q.instance;
  const ex = inst.exports;
  const mem0 = new Uint8Array(ex.memory.buffer);
  mem0.set(new Uint8Array(131072), ex.ng_tape_ptr());
  mem0.set(prgBytes, ex.ng_stage_ptr()); ex.ng_load_prg();
  mem0.set(chr0, ex.ng_stage_ptr()); ex.ng_load_chr();
  try { ex.ng_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  trap = ex.ng_trap_flag();
  return { out, trap };
}
{
  const r1 = await runScenes(prg0);
  const r2 = await runScenes(prg0);
  ck(r1.trap === 0 && r2.trap === 0, "cine trap-free");
  ck(JSON.stringify(r1.out) === JSON.stringify(r2.out), "cine deterministic");
  for (const [f, k] of SCENE_FRAMES) {
    const o = r1.out[f];
    ck(JSON.stringify(o.sels) === JSON.stringify(NGCINE_SCENES[k].sels), "cine " + k + " sels", JSON.stringify(o.sels));
    ck(o.fill === NGCINE_SCENES[k].fill, "cine " + k + " fill", "got=" + o.fill);
    ck(palMatchCine(o.pal, hex(cineScene32(pool0, k))), "cine " + k + " pal==staged", o.pal.slice(0, 32));
  }
  ck([2000, 2500, 3500, 4050].every(f => r1.out[f].pal.slice(32, 34) === "00" && r1.out[f].pal.slice(48, 50) === "00"), "cine sp slot0 mirror 00");
}
{
  const edited = prg0.slice();
  edited[4 * 16384 + NGCINE_POOL_OFF] = 7; edited[4 * 16384 + NGCINE_POOL_OFF + 1] = 16; edited[4 * 16384 + NGCINE_POOL_OFF + 2] = 32;
  const r1 = await runScenes(edited);
  const r2 = await runScenes(edited);
  ck(r1.trap === 0 && r2.trap === 0, "cineedit trap-free");
  ck(JSON.stringify(r1.out) === JSON.stringify(r2.out), "cineedit deterministic");
  ck(r1.out[2000].pal.slice(2, 8) === "071020", "cineedit B bg0 remapped", r1.out[2000].pal.slice(0, 16));
  ck(r1.out[2000].sels.join(",") === NGCINE_SCENES.B.sels.join(","), "cineedit sels intact");
}
{
  const se = pool0.slice();
  se[0] = 7; se[1] = 16; se[2] = 32;
  const runs = ngCinePatches(b40, se);
  ck(runs.length === 1 && runs[0].bank === 4 && runs[0].off === NGCINE_POOL_OFF && runs[0].bytes.length === 3 && runs[0].bytes[0] === 7, "cinee2e one run", JSON.stringify(runs.map(r => [r.bank, r.off])));
  const patched = prg0.slice();
  for (const r of runs) patched.set(r.bytes, 4 * 16384 + r.off);
  const { out, trap } = await runScenes(patched);
  ck(trap === 0 && out[2000].pal.slice(2, 8) === "071020", "cinee2e live", out[2000].pal.slice(0, 16));
}
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail ? 1 : 0);
