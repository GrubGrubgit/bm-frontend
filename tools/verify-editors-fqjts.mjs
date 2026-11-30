// FQ + JTS table editors: helper + patch-assembly proof (headless, no DOM).
// UI modules (src/ui/fqeditor.js, src/ui/jtseditor.js) keep DOM inside
// open/close only, so node can import the pure helpers against stock ROMs.
// Checks: row descriptors from stock packs, empty-edit = no patches,
// single-field edits = exact minimal patch runs, save-doc shape,
// CHR role labels, CHR save path, import helper.
// Usage (cwd = frontend/): node tools/verify-editors-fqjts.mjs
import { readFileSync } from 'fs';
import { parseWaves, serializeWaves, parseWaveList, serializeWaveList, FQW_BANK, FQW_GROUP_BOUNDS, FQW_LIST_BANK, FQW_LIST_OFF, FQW_LIST_COUNT } from '../src/pack/fqwaves.js'; const FQW_G0 = FQW_GROUP_BOUNDS[0].start;
import { parseScreens, serializeScreens, JTSS_B7, JTSS_B2, JTSS_B3, JTSS_B7_TABLES } from '../src/pack/jtsscreens.js';
import { waveRowDescs, wavesPatches, listRowDescs, listPatches, fqChrPatches, fqChrEditsFromBank } from '../src/ui/fqeditor.js';
import { screenRowDescs, screensPatches, JTS_P46_READONLY, jtsChrPatches, jtsChrEditsFromBank } from '../src/ui/jtseditor.js';
import { fqChrRole, fqChrBankLabel } from '../src/pack/fqchr.js';
import { jtsChrRole, jtsChrBankLabel } from '../src/pack/jtschr.js';
import { chrImportEdits, chrImportBankLabel } from '../src/ui/editor.js';
import { chrBankBytes } from '../src/pack/tiles.js';
import { encodeTile } from '../src/pack/chr.js';
const FE = process.cwd();
let fail = 0;
const ck = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ' ' + n); if (!fail && !ok) fail = 1; };
const fqRom = new Uint8Array(readFileSync(FE + '/build/fq-rom.nes'));
const fqPrg = fqRom.slice(16, 16 + 131072);
const fqB6 = fqPrg.slice(6 * 16384, 7 * 16384);
const fqChrRaw = fqRom.slice(16 + 131072, 16 + 262144);
const fqChr = [];
for (let i = 0; i < 16; i++) fqChr.push(fqChrRaw.slice(i * 8192, (i + 1) * 8192));
const fq = parseWaves(fqB6);
ck('fq parse ok', fq.ok);
const fqRows = waveRowDescs(fq.groups);
ck('fq 14 rows', fqRows.length === 14);
ck('fq row0 g0r0 79', fqRows[0].gi === 0 && fqRows[0].ri === 0 && fqRows[0].type === 0x79 && fqRows[0].prefix === 0);
const fqSer0 = serializeWaves({ groups: fq.groups });
ck('fq no-change no patches', wavesPatches(fqB6, FQW_G0, fqSer0).length === 0);
const fq2 = parseWaves(fqB6).groups;
fq2[0].records[0].type = 0x7D;
const fqSer1 = serializeWaves({ groups: fq2 });
const fqRuns = wavesPatches(fqB6, FQW_G0, fqSer1);
ck('fq type edit one run', fqRuns.length === 1 && fqRuns[0].bank === 6 && fqRuns[0].off === 0x1DBC && fqRuns[0].bytes.length === 1 && fqRuns[0].bytes[0] === 0x7D);
const fqB7 = fqPrg.slice(7 * 16384, 8 * 16384);
const fql = parseWaveList(fqB7);
ck('fq list parse ok', fql.ok && fql.entries.join(',') === '1,1,1,0,2,2,2,0,0');
ck('fq list 9 rows', listRowDescs(fql.entries).length === 9);
ck('fq list no-change no patches', listPatches(fqB7, fql.entries).length === 0);
const fql2 = fql.entries.slice(); fql2[1] = 0x57;
const fqlRuns = listPatches(fqB7, fql2);
ck('fq list edit one run', fqlRuns.length === 1 && fqlRuns[0].bank === 7 && fqlRuns[0].off === 0x141C && fqlRuns[0].bytes[0] === 0x57);
ck('jts p46 readonly', JTS_P46_READONLY === true);
const jtsRom = new Uint8Array(readFileSync(FE + '/build/jts-rom.nes'));
const jtsPrg = jtsRom.slice(16, 16 + 131072);
const jb2 = jtsPrg.slice(2 * 16384, 3 * 16384);
const jb3 = jtsPrg.slice(3 * 16384, 4 * 16384);
const jb7 = jtsPrg.slice(7 * 16384, 8 * 16384);
const jtsChrRaw = jtsRom.slice(16 + 131072, 16 + 262144);
const jtsChr = [];
for (let i = 0; i < 16; i++) jtsChr.push(jtsChrRaw.slice(i * 8192, (i + 1) * 8192));
const jt = parseScreens(jb2, jb3, jb7);
ck('jts parse ok', jt.ok);
const jtRows = screenRowDescs(jt.entries);
ck('jts 11 rows', jtRows.length === 11);
ck('jts row0 base 8570', jtRows[0].base === 0x8570 && jtRows[0].p46 === 0x9108);
const jtSer0 = serializeScreens({ entries: jt.entries });
const jtStock = { b7: jb7, b2: jb2, b3: jb3 };
ck('jts no-change no patches', screensPatches(jtStock, jtSer0).length === 0);
const jt2 = parseScreens(jb2, jb3, jb7).entries;
jt2[0].base = 0x8578;
const jtSer1 = serializeScreens({ entries: jt2 });
const jtRuns = screensPatches(jtStock, jtSer1);
ck('jts base edit one run', jtRuns.length === 1 && jtRuns[0].bank === 7 && jtRuns[0].off === 0x12BD && jtRuns[0].bytes.length === 1 && jtRuns[0].bytes[0] === 0x78);
// CHR role labels (FQ/JTS bank tables for CHR-tab role labels)
ck('fq role 16 is CHR1 Y2,3', fqChrRole(16) === 'CHR1 Y=2,3');
ck('fq role 30 is CHR0 LC1AC', fqChrRole(30) === 'CHR0 LC1AC');
ck('fq role 31 unused', fqChrRole(31) === 'unused');
ck('fq bank label has role', fqChrBankLabel(16).indexOf('bank 16') === 0 && fqChrBankLabel(16).indexOf('Y=2,3') >= 0);
ck('jts role 8 is CHR1 Y0,4,5', jtsChrRole(8) === 'CHR1 Y=0,4,5');
ck('jts role 30 is CHR0 B6D1,C6D7', jtsChrRole(30) === 'CHR0 B6D1,C6D7');
ck('jts role 31 is CHR0 B6E7', jtsChrRole(31) === 'CHR0 B6E7');
ck('jts role 0 unused', jtsChrRole(0) === 'unused');
ck('jts bank label has role', jtsChrBankLabel(8).indexOf('bank 8') === 0 && jtsChrBankLabel(8).indexOf('Y=0,4,5') >= 0);
// CHR save path: empty edits = no patches, single-tile edit = exact 16B run
ck('fq chr empty no patches', fqChrPatches(fqChr, fqChr, {}).length === 0);
const fqB4 = chrBankBytes(fqChr, 0);
const fqTile0 = fqB4.slice(0, 16);
const fqNewPx = new Uint8Array(64);
for (let i = 0; i < 64; i++) fqNewPx[i] = (i + 1) & 3;
const fqNewBytes = encodeTile(fqNewPx);
const fqChrEdits = { 0: { 0: fqNewPx } };
const fqChrRuns = fqChrPatches(fqChr, fqChr, fqChrEdits);
ck('fq chr single-tile one run', fqChrRuns.length === 1 && fqChrRuns[0].bank === 0 && fqChrRuns[0].off === 0 && fqChrRuns[0].bytes.length === 16 && fqChrRuns[0].bytes.every((v, i) => v === fqNewBytes[i]));
ck('jts chr empty no patches', jtsChrPatches(jtsChr, jtsChr, {}).length === 0);
const jtsB4 = chrBankBytes(jtsChr, 8);
const jtsNewPx = new Uint8Array(64);
for (let i = 0; i < 64; i++) jtsNewPx[i] = (i * 2 + 1) & 3;
const jtsNewBytes = encodeTile(jtsNewPx);
const jtsChrRuns = jtsChrPatches(jtsChr, jtsChr, { 8: { 5: jtsNewPx } });
ck('jts chr single-tile one run', jtsChrRuns.length === 1 && jtsChrRuns[0].bank === 4 && jtsChrRuns[0].off === 5 * 16 && jtsChrRuns[0].bytes.length === 16 && jtsChrRuns[0].bytes.every((v, i) => v === jtsNewBytes[i]));
// Import helper: 256 decoded tiles, 64px each, values 0-3, bank label per game
const fqSrc = chrBankBytes(fqChr, 0);
const fqImp = fqChrEditsFromBank(fqSrc);
const fqImpKeys = Object.keys(fqImp);
ck('fq import 256 tiles', fqImpKeys.length === 256 && fqImpKeys.every((k) => fqImp[k] instanceof Uint8Array && fqImp[k].length === 64 && Array.from(fqImp[k]).every((v) => v >= 0 && v <= 3)));
const bmImp = chrImportEdits(fqSrc);
ck('bm import 256 tiles from fq bank', Object.keys(bmImp).length === 256 && bmImp[0] instanceof Uint8Array && bmImp[0].length === 64);
ck('bm import label per game', chrImportBankLabel('fq', 16).indexOf('FQ') === 0 && chrImportBankLabel('jts', 8).indexOf('JTS') === 0 && chrImportBankLabel('bm', 8).indexOf('BM') === 0);
console.log(fail ? 'RESULT FAIL' : 'RESULT ALL-GREEN');
if (fail) process.exitCode = 1;
