// JTS maps v1: L8AD9 9-entry stream pointer table + live pointer-proof suite.
// Lib: src/pack/jtsmaps.js (pure). Dynamics: stock tape (Start at
// 240/900, Right from 940), setup entry 0 at f393, read at f1561.
// Node needs a big stack: node --stack-size=65536 tools/verify-pack-jtsmaps.mjs
// Checks: (1) table statics + parse + round-trip + validation;
// (2) pointer-transplant dynamics trap-free + determinism x2
// (entry2:=entry4 live diff 2; entry0:=entry1 inert; lo+1 inert);
// (3) custom-pack save path e2e (overlay apply carries table bytes).
import { readFileSync } from 'fs';
import { parseMapTable, serializeMapTable, setMapPtr, isSafeMapPtr, mapTableRegion, JTSMAP_BANK, JTSMAP_TBL_OFF, JTSMAP_COUNT, JTSMAP_STOCK } from '../src/pack/jtsmaps.js';
import { parseScreens } from '../src/pack/jtsscreens.js';
import { JTSSTR_ATTR_MASKS, jtsAttrField, JTSSTR_VRAM_ATTRS, screenVramAttrEqual } from '../src/pack/jtsstream.js';
import { decodeTitleRows, goldRowsEqual, jtsBandBase, jtsRowAddr, jtsCmdPtr, jtsWindow, jtsAttrAddr, JTSSTR_SE, JTSSTR_SC, JTSSTR_DB, JTSSTR_ROWS, JTSSTR_ROWBASE, JTSSTR_TITLE_ATTRS, jtsScreenParams, decodeScreenRows, screenGoldEqual, screenMirrorEqual, jtsPayloadLoc, JTSSTR_GOLD, JTSSTR_MIRROR, JTSSTR_ATTRS, JTSSTR_PROBED_SCREENS } from '../src/pack/jtsstream.js';
import { validateCustomPack, applyOverlay, makePatch } from '../src/pack/overlay.js';
const FE = process.cwd();
const rom = new Uint8Array(readFileSync(FE + '/build/jts-rom.nes'));
const prg0 = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
const bytes = readFileSync(FE + '/build/jts.wasm');
const b4 = prg0.slice(4 * 16384, 5 * 16384);
let fail = 0;
const ck = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ' ' + n); if (!fail && !ok) fail = 1; };
const hx = (arr) => Array.from(arr).map(x => x.toString(16)).join(',');
ck('tbl off', JTSMAP_TBL_OFF === 0x0AD9 && JTSMAP_BANK === 4 && JTSMAP_COUNT === 9);
ck('stock bytes', hx(b4.slice(0x0AD9, 0x0AEB)) === 'eb,8a,1a,8b,5b,92,61,93,4b,8b,3e,8c,94,8d,1,8f,5b,90');
const p = parseMapTable(b4);
ck('parse ok', p.ok);
ck('9 entries', p.entries.length === 9);
ck('entry ptrs', p.entries.every((e, i) => e.ptr === JTSMAP_STOCK[i] && e.off === JTSMAP_STOCK[i] - 0x8000));
const ser = serializeMapTable(p.entries);
const ref = mapTableRegion(b4);
ck('round-trip', ser.length === ref.length && ser.every((v, i) => v === ref[i]));
ck('reject bad bank', !parseMapTable(b4.slice(0, 100)).ok);
ck('set ok', setMapPtr(p.entries, 0, 0x8B1A) && p.entries[0].ptr === 0x8B1A);
ck('set rejects range/idx', !setMapPtr(p.entries, 0, 0x7FFF) && !setMapPtr(p.entries, 0, 0xC000) && !setMapPtr(p.entries, 9, 0x8000) && !isSafeMapPtr(0x7FFF) && isSafeMapPtr(0x8000));
function tape() {
  const t = new Uint8Array(8192);
  for (let f = 240; f < 252; f++) t[f] = 8;
  for (let f = 900; f < 912; f++) t[f] = 8;
  for (let f = 940; f < 8192; f++) t[f] = 128;
  return t;
}
async function run(prgBuf, stop) {
  stop = stop || 1561;
  const inst = (await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => { if (f + 1 >= stop) throw new Error('STOP'); } } })).instance;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(tape(), ex.jts_tape_ptr());
  mem.set(prgBuf, ex.jts_stage_ptr()); ex.jts_load_prg();
  mem.set(chr, ex.jts_stage_ptr()); ex.jts_load_chr();
  try { ex.jts_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  ex.jts_snap();
  const sp = ex.jts_stage_ptr();
  const snap = Buffer.from(new Uint8Array(ex.memory.buffer).slice(sp, sp + 4160));
  return { snap, trap: ex.jts_trap_flag() };
}
const ndiff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++; return n; };
const stock = await run(prg0);
ck('stock trap-free', stock.trap === 0);
const stock2 = await run(prg0);
ck('stock determinism x2', ndiff(stock.snap, stock2.snap) === 0);
// live: entry2 := entry4 (925B -> 8B4B): boot-A art -> area-1 gameplay stream
let pA = prg0.slice();
pA[4 * 16384 + 0x0ADD] = prg0[4 * 16384 + 0x0AE1];
pA[4 * 16384 + 0x0ADE] = prg0[4 * 16384 + 0x0AE2];
const rA = await run(pA), rA2 = await run(pA);
ck('t24 trap-free live diff 2', rA.trap === 0 && ndiff(stock.snap, rA.snap) === 2);
ck('t24 determinism', ndiff(rA.snap, rA2.snap) === 0);
// inert: entry0 := entry1 (both boot streams w/o palette, unused on this path)
let pB = prg0.slice();
pB[4 * 16384 + 0x0AD9] = prg0[4 * 16384 + 0x0ADB];
pB[4 * 16384 + 0x0ADA] = prg0[4 * 16384 + 0x0ADC];
const rB = await run(pB), rB2 = await run(pB);
ck('t01 inert trap-free', rB.trap === 0 && ndiff(stock.snap, rB.snap) === 0);
ck('t01 determinism', ndiff(rB.snap, rB2.snap) === 0);
// e2e: custom pack carrying the t24 transplant applies via overlay
const { buildPack } = await import('../src/pack/builder.js');
const romFile = new Uint8Array(readFileSync(FE + '/build/jts-rom.nes'));
const built = buildPack(romFile, 'jts-rom.nes');
ck('buildPack ok', built.ok);
const doc = { customVersion: 1, id: 'c-jtsmaps-test', name: 'jtsmaps', baseCrc: built.pack.meta.crc32, patches: [makePatch('prg', 4, 0x0ADD, pA.slice(4 * 16384 + 0x0ADD, 4 * 16384 + 0x0ADF))] };
ck('doc validates', validateCustomPack(doc).ok);
const over = applyOverlay(built.pack, doc);
ck('overlay applies', over.ok && over.pack.prg[4][0x0ADD] === prg0[4 * 16384 + 0x0AE1]);
// R2: title-screen stream-program decoder (src/pack/jtsstream.js) + live title pins.
// Ground truth: jts-map-probe.wasm v5 (band/cmd/read/PPU log, 990/990 payload
// + 30/30 row parity, trap-free + det x2). Pads: tools/jts-title-pads.b64.
const b0 = prg0.slice(0, 16384);
ck('r2 consts', JTSSTR_SE === 0x8390 && JTSSTR_SC === 0x8010 && JTSSTR_DB === 0x8570 && JTSSTR_ROWS === 30 && JTSSTR_ROWBASE === 0x23A0);
ck('r2 bandbase', jtsBandBase(0) === 56 && jtsBandBase(1) === 56 && jtsBandBase(2) === 48 && jtsBandBase(26) === 0 && jtsBandBase(29) === 0);
ck('r2 rowaddr', jtsRowAddr(0) === 0x23A0 && jtsRowAddr(29) === 0x2000 && jtsAttrAddr(29) === 0x23F8 && jtsAttrAddr(0) === 0x23C0);
ck('r2 cmdptr', jtsCmdPtr(0x59) === 0x84F4 && jtsCmdPtr(0x5A) === 0x84F8 && jtsCmdPtr(0) === 0x8390);
ck('r2 window', jtsWindow(0x2A) === 0x8618 && jtsWindow(0x2B) === 0x861C && jtsWindow(0x2C) === 0x8620 && jtsWindow(0x2D) === 0x8624);
const dec0 = decodeTitleRows(b0);
ck('r2 decode ok', dec0.ok && dec0.rows.length === 30);
ck('r2 golden rows', goldRowsEqual(dec0.rows));
ck('r2 attrs', JTSSTR_TITLE_ATTRS.length === 30 && JTSSTR_TITLE_ATTRS[0] === '0000000000000000' && JTSSTR_TITLE_ATTRS[4] === '0a0a0a0a0a0a0a0a');
const titlePads = Buffer.from(readFileSync('tools/jts-title-pads.b64', 'utf8').trim(), 'base64');
ck('r2 pads-312', titlePads.length === 312);
async function runTitle(pb) {
  const inst = (await WebAssembly.instantiate(bytes, { env: { host_frame: (f) => { if (f + 1 >= 312) throw new Error('STOP'); } } })).instance;
  const ex = inst.exports;
  const mem = new Uint8Array(ex.memory.buffer);
  mem.set(titlePads, ex.jts_tape_ptr());
  mem.set(pb, ex.jts_stage_ptr()); ex.jts_load_prg();
  mem.set(chr, ex.jts_stage_ptr()); ex.jts_load_chr();
  try { ex.jts_boot(); } catch (e) { if (e.message !== 'STOP') throw e; }
  ex.jts_snap();
  const sp = ex.jts_stage_ptr();
  return { snap: Buffer.from(new Uint8Array(ex.memory.buffer).slice(sp, sp + 4160)), trap: ex.jts_trap_flag() };
}
const t0 = await runTitle(prg0);
let vbad = 0;
for (let r = 0; r < 30; r++) { const a = 0x23A0 - r * 0x20; for (let k = 0; k < 32; k++) if (t0.snap[2048 + a - 0x2000 + k] !== dec0.rows[r][k]) vbad++; }
ck('r2 live vram parity', t0.trap === 0 && vbad === 0, 'bad=' + vbad);
const t02 = await runTitle(prg0);
ck('r2 title det-x2', ndiff(t0.snap, t02.snap) === 0);
const pR2A = prg0.slice(); pR2A[0x61A] = 0x81;
const tA = await runTitle(pR2A), tA2 = await runTitle(pR2A);
ck('r2 payload edit live', tA.trap === 0 && tA.snap[2048 + 0x3A0] === 0x81 && ndiff(t0.snap, tA.snap) > 0);
ck('r2 payload edit det', ndiff(tA.snap, tA2.snap) === 0);
const pR2B = prg0.slice(); pR2B[0x50] = 0x03;
const tB = await runTitle(pR2B);
ck('r2 inert edit', tB.trap === 0 && ndiff(t0.snap, tB.snap) === 0);
// R3: multi-screen stream-program decoder (entries 0-4, live-proven).
// Ground truth: entry-transplant runs (jtsMapTrans.mjs N=0..4, trap-free + det x2)
// + TU C combined_jts.c b7 D38F/D3AD outer loop, b7 D376 band recompute,
// b7 D566 (3C/3D) recompute 2x/row via LD41E at $0D==0, formula
// (3C)=ROR2(B0)+D9 / (3D)=DA+(B0>>2)+C1, Y setup/row-end 0 + mid-row 1
// (inferred from exact 5-screen match; re-probe Y if entries 5+ decoded).
const b2 = prg0.slice(2 * 16384, 3 * 16384), b3 = prg0.slice(3 * 16384, 4 * 16384), b7 = prg0.slice(7 * 16384, 8 * 16384);
const scr = parseScreens(b2, b3, b7);
ck('r3 screens ok', scr.ok && scr.entries.length === 11 && scr.entries[0].base === 0x8570);
ck('r3 probed count', JTSSTR_PROBED_SCREENS === 5 && JTSSTR_GOLD.length === 5 && JTSSTR_MIRROR.length === 5 && JTSSTR_ATTRS.length === 5);
const EXP_SE = [0x8390, 0x8D17, 0x9A3D, 0xA9DF, 0xB54F];
const EXP_DB = [0x8570, 0x8FDB, 0x9DA9, 0xADD7, 0xB8EF];
const EXP_D9 = [0x8010, 0x8897, 0x91FD, 0xA05F, 0xB04F];
const EXP_SA = [0x8000, 0x885E, 0x91AD, 0xA01F, 0xB039];
const EXP_RB = [0x8010, 0x8897, 0x9A3D, 0xA05F, 0xB04F];
const EXP_S9 = [0x8010, 0x88D7, 0x9A3D, 0xA09F, 0xB08F];
let r3paramsOk = true, r3decOk = true, r3goldOk = true, r3mirOk = true, r3payOk = true;
const r3decs = [];
for (let i = 0; i < 5; i++) {
  const e = scr.entries[i];
  const P = jtsScreenParams(b0, e);
  if (!P || P.se !== EXP_SE[i] || P.db !== EXP_DB[i] || P.d9 !== EXP_D9[i] || P.sa !== EXP_SA[i] || P.rowbase !== EXP_RB[i] || P.scw9 !== EXP_S9[i]) r3paramsOk = false;
  if (!P || e.a3e3f !== P.se || e.base !== P.db || e.d9da !== P.d9 || e.a3a3b !== P.sa) r3paramsOk = false;
  const d = P ? decodeScreenRows(b0, P) : null;
  r3decs.push(d);
  if (!d || !d.ok || d.rows.length !== 30 || d.mirrors.length !== 30) r3decOk = false;
  if (!d || !screenGoldEqual(d.rows, i)) r3goldOk = false;
  if (!d || !screenMirrorEqual(d.mirrors, i)) r3mirOk = false;
  if (d && d.ok) {
    const cells = [[0, 0], [0, 31], [15, 7], [29, 31]];
    for (const cc of cells) {
      const loc = jtsPayloadLoc(b0, cc[0], cc[1], P);
      if (!loc || b0[loc.winOff] !== d.rows[cc[0]][cc[1]]) { r3payOk = false; break; }
    }
  } else r3payOk = false;
}
ck('r3 params-from-ROM 0-4', r3paramsOk);
ck('r3 decode ok 0-4', r3decOk);
ck('r3 golden rows 0-4', r3goldOk);
ck('r3 mirror bytes 0-4', r3mirOk);
ck('r3 payload-loc consistency 0-4', r3payOk);
ck('r3 attrs shape', JTSSTR_ATTRS.every(function(a) { return Array.isArray(a) && a.length === 30; }) && JTSSTR_ATTRS[0] === JTSSTR_TITLE_ATTRS && JTSSTR_TITLE_ATTRS[0] === '0000000000000000');
// Live VRAM parity per screen via entry-transplant into entry-0 slots
// (same recipe as jtsMapTrans.mjs: 5x b7 words + b2 p54 + b3 p44, p46 stock).
function transplant(prg, n) {
  const offs = [0x127B, 0x1291, 0x12A7, 0x12BD, 0x12D3];
  for (const off of offs) {
    prg[7 * 16384 + off] = prg[7 * 16384 + off + n * 2];
    prg[7 * 16384 + off + 1] = prg[7 * 16384 + off + 1 + n * 2];
  }
  prg[2 * 16384] = prg[2 * 16384 + n * 2]; prg[2 * 16384 + 1] = prg[2 * 16384 + 1 + n * 2];
  prg[3 * 16384] = prg[3 * 16384 + n * 2]; prg[3 * 16384 + 1] = prg[3 * 16384 + 1 + n * 2];
}
let r3liveOk = true, r3detOk = true;
for (let i = 1; i < 5; i++) {
  const pt = prg0.slice(); transplant(pt, i);
  const lt = await runTitle(pt), lt2 = await runTitle(pt.slice());
  if (lt.trap !== 0 || lt2.trap !== 0) { r3liveOk = false; r3detOk = false; continue; }
  if (ndiff(lt.snap, lt2.snap) !== 0) r3detOk = false;
  let bad = 0;
  const want = r3decs[i].rows;
  for (let r = 0; r < 30; r++) { const a = 0x23A0 - r * 0x20; for (let k = 0; k < 32; k++) if (lt.snap[2048 + a - 0x2000 + k] !== want[r][k]) bad++; }
  if (bad !== 0) r3liveOk = false;
}
ck('r3 live vram parity 1-4', r3liveOk);
ck('r3 live det-x2 1-4', r3detOk);
// R4: attr ROM-source (mapped 2026-12-09).
// D636 merge primitive: Y=$49 CMD fetch; cmd=($00+Y); $0A=bank0[c42+cmd];
// $09=b7ROM[D673+Y49]; $0A<<=2*$49; slot=$0F(+$40 if $08.4).
const b7rom = prg0.slice(7 * 16384, 8 * 16384);
ck('r4 d673 masks', b7rom[0x1673] === 0xFC && b7rom[0x1674] === 0xF3 && b7rom[0x1675] === 0xCF && b7rom[0x1676] === 0x3F);
ck('r4 jsr-d636 site', b7rom[0x138F] === 0x20 && b7rom[0x1390] === 0x36 && b7rom[0x1391] === 0xD6);
ck('r4 masks const', JTSSTR_ATTR_MASKS.length === 4 && JTSSTR_ATTR_MASKS[0] === 0xFC && JTSSTR_ATTR_MASKS[1] === 0xF3 && JTSSTR_ATTR_MASKS[2] === 0xCF && JTSSTR_ATTR_MASKS[3] === 0x3F);
ck('r4 field primitive', jtsAttrField(0x03, 0) === 0x03 && jtsAttrField(0x03, 1) === 0x0C && jtsAttrField(0x03, 2) === 0x30 && jtsAttrField(0x03, 3) === 0xC0 && jtsAttrField(0xFF, 1) === 0xFC);
// Structural model: per-row flush bytes (JTSSTR_ATTRS, probe-measured) applied
// last-wins at NES-geometry addrs (rows r bottom-up: 0-1->$23F8, 2-5->$23F0,
// 6-9->$23E8, 10-13->$23E0, 14-17->$23D8, 18-21->$23D0, 22-25->$23C8,
// 26-29->$23C0) over the zero init reproduce the shipped VRAM images 5/5.
function r4addrOf(r) { if (r < 2) return 0x23F8; if (r < 6) return 0x23F0; if (r < 10) return 0x23E8; if (r < 14) return 0x23E0; if (r < 18) return 0x23D8; if (r < 22) return 0x23D0; if (r < 26) return 0x23C8; return 0x23C0; }
let r4structOk = true;
for (let i = 0; i < 5; i++) {
  const v = new Uint8Array(64);
  for (let r = 0; r < 30; r++) {
    const row = JTSSTR_ATTRS[i][r], a = r4addrOf(r);
    for (let k = 0; k < 8; k++) v[a - 0x23C0 + k] = parseInt(row.slice(k * 2, k * 2 + 2), 16);
  }
  if (!screenVramAttrEqual(v, i)) r4structOk = false;
}
ck('r4 structural flush->vram 0-4', r4structOk);
// Shipped-VRAM attr images: transplant runs already executed above (lt snaps
// cover screens 1-4; t0 covers screen 0). Re-derive deterministically here.
let r4vramOk = JTSSTR_VRAM_ATTRS.length === 5;
for (let i = 0; i < 5; i++) {
  const pt2 = prg0.slice(); if (i) transplant(pt2, i);
  const lt2 = await runTitle(pt2);
  if (lt2.trap !== 0) { r4vramOk = false; continue; }
  const va = lt2.snap.slice(2048 + 0x3C0, 2048 + 0x3C0 + 64);
  if (!screenVramAttrEqual(va, i)) r4vramOk = false;
}
ck('r4 shipped vram attrs 0-4', r4vramOk);
console.log(fail ? 'RESULT FAIL' : 'RESULT ALL-GREEN');
process.exit(fail);
