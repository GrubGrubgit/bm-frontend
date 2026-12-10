// verify-ngscene.mjs: NG cinema scene table (bank4 @0x8EE0, 14 scenes) vs real ROMs + live.
import { readFileSync } from 'fs';
import { parseScenes, serializeSceneTable, sceneRangeBank, isScenePtr, NGSCENE_BANK, NGSCENE_TAB_OFF, NGSCENE_TAB_LEN, NGSCENE_N, NGSCENE_END, NGSCENE_CONSUMED } from "../src/pack/ngscene.js";
import { ngScenePatches, ngSceneRowDescs } from "../src/ui/ngeditor.js";
const R = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/";
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? " " + extra : "")); if (!ok) fail = 1; };
const hx = n => n.toString(16).padStart(2, "0");
const hex = u8 => [...u8].map(hx).join("");
const PTREXPECT = [0x8EFC,0x91D7,0x93B1,0x9606,0x99E7,0x9A21,0x9C40,0x9CE8,0x9D52,0x9F5B,0xA14F,0xA254,0xA78F,0xA7BB];
const CONSUMED = ["91ad","93a8","94ca","9716","9a21","9c0f","9ce8","9d52","9f3e","a14f","a254","a358","a7bb","a7d9"];
const TABGOLD = "fc8ed791b1930696e799219a409ce89c529d5b9f4fa154a28fa7bba7ef00051e";
const VECGOLD = "8020002180224024c420d021ce210c210821482100258024002404214825142114250a21c0208024cc25c02408258c229821cc24a421c02104250c250a254c21";
for (const fn of ["ng-usa.nes", "ng-redux-v1.nes"]) {
  const rom = new Uint8Array(readFileSync(R + fn));
  const b4 = rom.slice(16 + 4 * 16384, 16 + 5 * 16384);
  ck(b4.length === 16384, fn + "-bank4-16K");
  const p = parseScenes(b4);
  ck(p.ok, fn + "-parse14", p.errors.join(","));
  if (!p.ok) continue;
  ck(hex(b4.slice(NGSCENE_TAB_OFF, NGSCENE_TAB_OFF + 32)) === TABGOLD, fn + "-table-golden-32");
  ck(JSON.stringify(p.ptrs) === JSON.stringify(PTREXPECT), fn + "-ptrs14");
  ck(hex(b4.slice(0xEA0, 0xEA0 + 64)) === VECGOLD, fn + "-vec-golden");
  let idt = true;
  for (let i = 0; i < 32; i++) if (b4[0x8AF + i] !== i) idt = false;
  ck(idt, fn + "-idt-identity");
  ck(!parseScenes(b4.slice(0, 100)).ok, fn + "-bad-bank");
}
ck(NGSCENE_BANK === 4 && NGSCENE_TAB_OFF === 0xEE0 && NGSCENE_TAB_LEN === 28 && NGSCENE_N === 14 && NGSCENE_END === 0x27D9, "consts");
ck(JSON.stringify(NGSCENE_CONSUMED) === JSON.stringify(CONSUMED), "consumed14");
ck(isScenePtr(0x8EFC) && isScenePtr(0xBFFF) && !isScenePtr(0x7FFF) && !isScenePtr(0xC000), "ptr-range");
const rom0 = new Uint8Array(readFileSync(R + "ng-usa.nes"));
const b40 = rom0.slice(16 + 4 * 16384, 16 + 5 * 16384);
const pq = parseScenes(b40);
ck(JSON.stringify(sceneRangeBank(pq.ptrs, 0)) === JSON.stringify([0xEFC, 0x11D7]), "range0");
ck(JSON.stringify(sceneRangeBank(pq.ptrs, 13)) === JSON.stringify([0x27BB, 0x27D9]), "range13");
{
  const ser = serializeSceneTable(pq.ptrs);
  let rt = ser.length === NGSCENE_TAB_LEN;
  for (let i = 0; i < NGSCENE_TAB_LEN && rt; i++) if (ser[i] !== b40[NGSCENE_TAB_OFF + i]) rt = false;
  ck(rt, "table-roundtrip");
}
function blobsOf(ptrs) {
  const out = [];
  for (let i = 0; i < NGSCENE_N; i++) { const r = sceneRangeBank(ptrs, i); out.push(b40.slice(r[0], r[1])); }
  return out;
}
const sc0 = { ptrs: pq.ptrs.slice(), stockPtrs: pq.ptrs.slice(), blobs: blobsOf(pq.ptrs) };
ck(ngSceneRowDescs(sc0).length === 14 && ngSceneRowDescs(sc0)[0].ptr === 0x8EFC, "rowdescs14");
ck(ngScenePatches(b40, sc0).length === 0, "no-change-no-patches");
{
  const sc = { ptrs: pq.ptrs.slice(), stockPtrs: pq.ptrs.slice(), blobs: blobsOf(pq.ptrs) };
  sc.ptrs[1] = 0x91D8;
  const runs = ngScenePatches(b40, sc);
  ck(runs.length === 1 && runs[0].bank === 4 && runs[0].off === 0xEE2 && runs[0].bytes[0] === 0xD8, "table-edit-one-run", JSON.stringify(runs.map(r => [r.bank, r.off])));
}
{
  const sc = { ptrs: pq.ptrs.slice(), stockPtrs: pq.ptrs.slice(), blobs: blobsOf(pq.ptrs) };
  sc.blobs[0][146] = 0;
  const runs = ngScenePatches(b40, sc);
  ck(runs.length === 1 && runs[0].bank === 4 && runs[0].off === 0xF8E && runs[0].bytes[0] === 0, "blob-edit-one-run", JSON.stringify(runs.map(r => [r.bank, r.off])));
}
const prg0 = rom0.slice(16, 16 + 131072), chr0 = rom0.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync("build/ng.wasm");
async function runBoot(prgBytes, frames, maxF) {
  let inst = null;
  const out = {};
  let threw = null;
  const want = new Set(frames);
  const q = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
    if (want.has(f)) {
      const ex = inst.exports, g = a => ex.ng_ram_rd(a);
      const sels = []; for (let i = 0; i < 8; i++) sels.push(g(0x38c + i));
      out[f] = { sels, fill: g(0x38b), a: g(0x0a), b: g(0x0b) };
    }
    if (f + 1 >= maxF) throw new Error("STOP");
  } } });
  inst = q.instance;
  const ex = inst.exports;
  const m0 = new Uint8Array(ex.memory.buffer);
  m0.set(new Uint8Array(131072), ex.ng_tape_ptr());
  m0.set(prgBytes, ex.ng_stage_ptr()); ex.ng_load_prg();
  m0.set(chr0, ex.ng_stage_ptr()); ex.ng_load_chr();
  try { ex.ng_boot(); } catch (e) { if (e.message !== "STOP") threw = e; }
  return { out, trap: ex.ng_trap_flag(), threw };
}
const B900 = [0,1,2,3,4,5,0,0], B2000 = [0,1,2,3,5,4,0,0], C2200 = [0,3,150,0,5,17,27,150];
{
  const r1 = await runBoot(prg0, [2,900,2000,2200,2300], 2350);
  const r2 = await runBoot(prg0, [2,900,2000,2200,2300], 2350);
  ck(r1.trap === 0 && !r1.threw && r2.trap === 0 && !r2.threw, "stock trap-free");
  ck(JSON.stringify(r1.out) === JSON.stringify(r2.out), "stock deterministic");
  ck(r1.out[2].a === 0xFC && r1.out[2].b === 0x8E, "stock f2 entry0", r1.out[2].a + "," + r1.out[2].b);
  ck(JSON.stringify(r1.out[900].sels) === JSON.stringify(B900) && r1.out[900].fill === 1, "stock f900 scene-B", JSON.stringify(r1.out[900].sels));
  ck(JSON.stringify(r1.out[2000].sels) === JSON.stringify(B2000) && r1.out[2000].fill === 1, "stock f2000 scene-B-final", JSON.stringify(r1.out[2000].sels));
  ck(JSON.stringify(r1.out[2200].sels) === JSON.stringify(C2200) && r1.out[2200].fill === 2, "stock f2200 scene-C", JSON.stringify(r1.out[2200].sels));
  ck(JSON.stringify(r1.out[2300].sels) === JSON.stringify(C2200) && r1.out[2300].fill === 2, "stock f2300 scene-C-stable", JSON.stringify(r1.out[2300].sels));
}
{
  const red = prg0.slice();
  red[4 * 16384 + 0xEE0] = 0xD7; red[4 * 16384 + 0xEE1] = 0x91;
  const r1 = await runBoot(red, [2,2000], 2050);
  const r2 = await runBoot(red, [2,2000], 2050);
  ck(r1.trap === 0 && !r1.threw && r2.trap === 0 && !r2.threw, "redirect trap-free");
  ck(JSON.stringify(r1.out) === JSON.stringify(r2.out), "redirect deterministic");
  ck(r1.out[2].a === 0xD7 && r1.out[2].b === 0x91, "redirect f2 entry1", r1.out[2].a + "," + r1.out[2].b);
  ck(JSON.stringify(r1.out[2000].sels) !== JSON.stringify(B2000), "redirect f2000 diverges", JSON.stringify(r1.out[2000].sels));
}
{
  const ed = prg0.slice();
  ed[4 * 16384 + 0xF8E] = 0;
  const r1 = await runBoot(ed, [900], 950);
  const r2 = await runBoot(ed, [900], 950);
  ck(r1.trap === 0 && !r1.threw && r2.trap === 0 && !r2.threw, "off146 trap-free");
  ck(JSON.stringify(r1.out) === JSON.stringify(r2.out), "off146 deterministic");
  ck(JSON.stringify(r1.out[900].sels) === JSON.stringify(B900) && r1.out[900].fill === 0, "off146 f900 fill-0", JSON.stringify(r1.out[900]));
}
{
  const ed = prg0.slice();
  ed[4 * 16384 + 0xFCE] = 0;
  const r1 = await runBoot(ed, [2300], 2350);
  const r2 = await runBoot(ed, [2300], 2350);
  ck(r1.trap === 0 && !r1.threw && r2.trap === 0 && !r2.threw, "off210 trap-free");
  ck(JSON.stringify(r1.out) === JSON.stringify(r2.out), "off210 deterministic");
  ck(JSON.stringify(r1.out[2300].sels) === JSON.stringify([0,18,19,20,21,0,0,0]) && r1.out[2300].fill === 15, "off210 f2300 scene-D", JSON.stringify(r1.out[2300]));
}
{
  const ed = prg0.slice();
  ed[4 * 16384 + 0xFD3] = 0;
  const r = await runBoot(ed, [2300], 2350);
  ck(r.trap !== 0 || !!r.threw, "off215 traps", "trap=" + r.trap);
}
{
  const sc = { ptrs: pq.ptrs.slice(), stockPtrs: pq.ptrs.slice(), blobs: blobsOf(pq.ptrs) };
  sc.blobs[0][146] = 0;
  const runs = ngScenePatches(b40, sc);
  ck(runs.length === 1 && runs[0].off === 0xF8E, "e2e one run", JSON.stringify(runs.map(r => [r.bank, r.off])));
  const patched = prg0.slice();
  for (const r of runs) patched.set(r.bytes, r.bank * 16384 + r.off);
  const { out, trap, threw } = await runBoot(patched, [900], 950);
  ck(trap === 0 && !threw && out[900].fill === 0, "e2e live", JSON.stringify(out[900]));
}
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail ? 1 : 0);
