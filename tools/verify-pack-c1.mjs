// verify-pack-c1.mjs: Phase C1 - per-game pack management (select/import/spawn), no editor.
// Usage (cwd = frontend/): node tools/verify-pack-c1.mjs
// CI-safe: synthetic ROM bytes only (no reference ROM, no IDB, no DOM).
// Checks: synthetic 8x16 stock buildPack; cooked custom overlay apply +
// base-mismatch refusal; IPS record offsets/sort/trailer + zero-image
// round-trip; sites-map portability (validates, host ignores for non-BM);
// app.js C1 wiring statics (pack row ungated, editor still gated, custom
// packs for all games, import + picker use the active game).
import { readFileSync } from 'fs';
import { buildPack } from '../src/pack/builder.js';
import { validatePack } from '../src/pack/reader.js';
import { validateCustomPack, applyOverlay, makePatch } from '../src/pack/overlay.js';
import { buildIps, ipsFileOffset } from '../src/pack/ips.js';
let pass = 0, fail = 0;
const ck = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };
let seed = 0x12345678;
const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
// Synthetic stock ROM: valid header (NES magic, prg 8, chr 16, mapper 1 family) + random banks.
const hdr = new Uint8Array([0x4E, 0x45, 0x53, 0x1A, 8, 16, 0x10, 0x08, 0, 0, 0, 0, 0, 0, 0, 0]);
const prgB = []; for (let i = 0; i < 8; i++) { const b = new Uint8Array(16384); for (let j = 0; j < b.length; j++) b[j] = rnd(256); prgB.push(b); }
const chrB = []; for (let i = 0; i < 16; i++) { const b = new Uint8Array(8192); for (let j = 0; j < b.length; j++) b[j] = rnd(256); chrB.push(b); }
const rom = new Uint8Array(16 + 8 * 16384 + 16 * 8192);
rom.set(hdr, 0);
for (let i = 0; i < 8; i++) rom.set(prgB[i], 16 + i * 16384);
for (let j = 0; j < 16; j++) rom.set(chrB[j], 16 + 8 * 16384 + j * 8192);
const bp = buildPack(rom, 'c1-synth.nes');
ck('buildPack ok', bp.ok && bp.pack.prg.length === 8 && bp.pack.chr.length === 16, (bp.errors || []).join(' '));
ck('stock validates', validatePack(bp.pack).ok);
const baseCrc = String(bp.pack.meta.crc32);
// Cooked custom pack: prg b0 @0x100 (16B), prg b7 @0x3FFE (2B edge), chr b15 @0x1FFE (2B edge).
const p1 = new Uint8Array(16); for (let i = 0; i < 16; i++) p1[i] = (i * 7 + 3) & 255;
const p2 = new Uint8Array([0xAA, 0x55]);
const p3 = new Uint8Array([0xCC, 0x33]);
const doc = { customVersion: 1, id: 'c-c1test01', name: 'c1 probe', baseCrc: baseCrc,
  patches: [makePatch('prg', 0, 0x100, p1), makePatch('prg', 7, 0x3FFE, p2), makePatch('chr', 15, 0x1FFE, p3)],
  editorVersion: 'c1', builtAt: '2026-11-29' };
const vc = validateCustomPack(doc);
ck('custom validates', vc.ok && vc.clean.length === 3, (vc.errors || []).join(' '));
const ap = applyOverlay(bp.pack, doc);
ck('overlay applies', ap.ok && ap.pack.custom.id === 'c-c1test01', (ap.errors || []).join(' '));
let landed = ap.ok;
if (landed) {
  for (let i = 0; i < 16; i++) if (ap.pack.prg[0][0x100 + i] !== p1[i]) landed = false;
  if (ap.pack.prg[7][0x3FFE] !== 0xAA || ap.pack.prg[7][0x3FFF] !== 0x55) landed = false;
  if (ap.pack.chr[15][0x1FFE] !== 0xCC || ap.pack.chr[15][0x1FFF] !== 0x33) landed = false;
  if (ap.pack.prg[0][0xFF] !== prgB[0][0xFF] || ap.pack.prg[0][0x110] !== prgB[0][0x110]) landed = false;
  if (ap.pack.prg[1][0] !== prgB[1][0] || ap.pack.chr[0][0] !== chrB[0][0]) landed = false;
}
ck('patch bytes land, neighbors clean', landed);
ck('overlay crc changes', ap.ok && String(ap.pack.custom.crc) !== baseCrc);
const badBase = JSON.parse(JSON.stringify(doc)); badBase.baseCrc = 'deadbeef';
const apBad = applyOverlay(bp.pack, badBase);
ck('base-mismatch refused', !apBad.ok && /base-mismatch/.test(apBad.errors.join(' ')));
const badHex = JSON.parse(JSON.stringify(doc)); badHex.baseCrc = 'zzz';
ck('bad-baseCrc refused', !validateCustomPack(badHex).ok);
// IPS: offsets, sort, trailer, round-trip onto a zeroed image.
const ip = buildIps(vc.clean);
ck('ips builds', ip.ok && ip.bytes.length > 8, (ip.errors || []).join(' '));
let ipsOk = ip.ok;
let atList = [];
if (ipsOk) {
  const b = ip.bytes;
  ipsOk = b[0] === 0x50 && b[1] === 0x41 && b[2] === 0x54 && b[3] === 0x43 && b[4] === 0x48;
  ipsOk = ipsOk && b[b.length - 3] === 0x45 && b[b.length - 2] === 0x4F && b[b.length - 1] === 0x46;
  let o = 5;
  const seen = [];
  while (o < b.length - 3) {
    const at = (b[o] << 16) | (b[o + 1] << 8) | b[o + 2];
    const ln = (b[o + 3] << 8) | b[o + 4];
    if (ln === 0 || o + 5 + ln > b.length) { ipsOk = false; break; }
    seen.push([at, ln]); o += 5 + ln;
  }
  atList = seen.map(s => s[0]);
  const exp = [ipsFileOffset('prg', 0, 0x100), ipsFileOffset('prg', 7, 0x3FFE), ipsFileOffset('chr', 15, 0x1FFE)];
  ipsOk = ipsOk && JSON.stringify(atList) === JSON.stringify(exp);
  ipsOk = ipsOk && exp[0] === 272 && exp[1] === 131086 && exp[2] === 262158;
}
ck('ips offsets sorted + trailer', ipsOk, JSON.stringify(atList));
let rt = false;
if (ipsOk) {
  const img = new Uint8Array(16 + 8 * 16384 + 16 * 8192);
  const b = ip.bytes; let o = 5;
  while (o < b.length - 3) {
    const at = (b[o] << 16) | (b[o + 1] << 8) | b[o + 2];
    const ln = (b[o + 3] << 8) | b[o + 4];
    img.set(b.slice(o + 5, o + 5 + ln), at); o += 5 + ln;
  }
  rt = true;
  for (let i = 0; i < 16; i++) if (img[272 + i] !== p1[i]) rt = false;
  if (img[271] !== 0 || img[288] !== 0) rt = false;
  if (img[131086] !== 0xAA || img[262158] !== 0xCC) rt = false;
}
ck('ips zero-image round-trip', rt);
// Sites map stays portable (validates); host applies it for BM only.
const withSites = JSON.parse(JSON.stringify(doc)); withSites.sites = { '6:9757': 45 };
ck('sites pack validates', validateCustomPack(withSites).ok);
const host = readFileSync('src/core/host.js', 'utf8');
ck('host sites BM-guarded', host.indexOf("this.game === 'bm'") >= 0 && host.indexOf('bm_siteovr_reset') >= 0);
// C1 wiring statics in app.js.
const app = readFileSync('src/app.js', 'utf8');
ck('pack row ungated', app.indexOf('packRow.hidden = !isBM') < 0 && app.indexOf('packRow.hidden = false') >= 0);
ck('editor button per-game (all games editor:true)', app.indexOf('eb.hidden = !gameDef(g).editor') >= 0)
ck('custom packs all games', app.indexOf('(g === "bm" && typeof prefs') < 0);
ck('import uses active game', app.indexOf('loadPack(activeGame())') >= 0);
ck('picker filters baseCrc', app.indexOf('c.baseCrc') >= 0);
ck('switch refreshes picker', app.indexOf('await refreshPackSel()') >= 0);
ck('per-game editors', app.indexOf('openFQEditor') >= 0 && app.indexOf('openJTSEditor') >= 0)
console.log(fail ? 'RESULT FAIL' : 'RESULT ALL-GREEN');
