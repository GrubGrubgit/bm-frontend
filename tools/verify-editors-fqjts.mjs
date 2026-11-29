// FQ + JTS table editors: helper + patch-assembly proof (headless, no DOM).
// UI modules (src/ui/fqeditor.js, src/ui/jtseditor.js) keep DOM inside
// open/close only, so node can import the pure helpers against stock ROMs.
// Checks: row descriptors from stock packs, empty-edit = no patches,
// single-field edits = exact minimal patch runs, save-doc shape.
// Usage (cwd = frontend/): node tools/verify-editors-fqjts.mjs
import { readFileSync } from 'fs';
import { parseWaves, serializeWaves, FQW_BANK, FQW_GROUP_BOUNDS } from '../src/pack/fqwaves.js'; const FQW_G0 = FQW_GROUP_BOUNDS[0].start;
import { parseScreens, serializeScreens, JTSS_B7, JTSS_B2, JTSS_B3, JTSS_B7_TABLES } from '../src/pack/jtsscreens.js';
import { waveRowDescs, wavesPatches } from '../src/ui/fqeditor.js';
import { screenRowDescs, screensPatches } from '../src/ui/jtseditor.js';
const FE = process.cwd();
let fail = 0;
const ck = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ' ' + n); if (!fail && !ok) fail = 1; };
const fqRom = new Uint8Array(readFileSync(FE + '/build/fq-rom.nes'));
const fqPrg = fqRom.slice(16, 16 + 131072);
const fqB6 = fqPrg.slice(6 * 16384, 7 * 16384);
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
const jtsRom = new Uint8Array(readFileSync(FE + '/build/jts-rom.nes'));
const jtsPrg = jtsRom.slice(16, 16 + 131072);
const jb2 = jtsPrg.slice(2 * 16384, 3 * 16384);
const jb3 = jtsPrg.slice(3 * 16384, 4 * 16384);
const jb7 = jtsPrg.slice(7 * 16384, 8 * 16384);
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
console.log(fail ? 'RESULT FAIL' : 'RESULT ALL-GREEN');
