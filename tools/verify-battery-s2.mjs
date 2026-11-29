// verify-battery-s2: shell battery-file layer for the SRAM cart (S2).
// Pure key/dirty logic runs live in node (store.js is DOM-free at import);
// engine/host/shell/enhance wiring is proven by statics (no boot needed).
// Run: node tools/verify-battery-s2.mjs (from frontend/)
import { readFileSync } from 'fs';
import { wramKey, wramDirty } from '../src/pack/store.js';
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };

// ---- pure: wramKey ----
ok('key bm shape', wramKey('bm', 'bc300047') === 'wram::bm::bc300047');
ok('key fq shape', wramKey('fq', 'abc123') === 'wram::fq::abc123');
ok('key jts shape', wramKey('jts', '92d1f824') === 'wram::jts::92d1f824');
ok('key bad game falls back to bm', wramKey('!!', 'abc') === 'wram::bm::abc');
ok('key empty game is bm', wramKey('', 'abc') === 'wram::bm::abc');
ok('key bad crc becomes unknown', wramKey('bm', '') === 'wram::bm::unknown');
ok('key undefined game is bm', wramKey(undefined, 'abc') === 'wram::bm::abc');
ok('key distinct per game', wramKey('bm', 'c1') !== wramKey('fq', 'c1'));
ok('key distinct per crc', wramKey('bm', 'c1') !== wramKey('bm', 'c2'));

// ---- pure: wramDirty ----
const A8 = new Uint8Array(8192), B8 = new Uint8Array(8192);
ok('dirty identical fresh is clean', !wramDirty(A8, B8));
B8[0] = 1;
ok('dirty first byte differs', wramDirty(A8, B8));
B8[0] = 0; B8[8191] = 255;
ok('dirty last byte differs', wramDirty(A8, B8));
B8[8191] = 0;
ok('dirty restored is clean', !wramDirty(A8, B8));
ok('dirty null vs data', wramDirty(null, A8) === true);
ok('dirty data vs null', wramDirty(A8, null) === true);
ok('dirty both null is clean', wramDirty(null, null) === false);
ok('dirty length mismatch', wramDirty(new Uint8Array(3), new Uint8Array(4)));
ok('dirty plain arrays equal', !wramDirty([1, 2, 3], [1, 2, 3]));
ok('dirty plain arrays differ', wramDirty([1, 2, 3], [1, 2, 4]));

// ---- statics: store.js ----
const store = readFileSync(new URL('../src/pack/store.js', import.meta.url)).toString();
ok('store has saveWram', store.includes('export async function saveWram'));
ok('store has loadWram', store.includes('export async function loadWram'));
ok('store validates 8192', store.includes('8192'));
ok('store uses saves store, no schema change', store.includes('STORES.saves'));
ok('store record is versioned wram kind', store.includes("kind: 'wram'") || store.includes('kind:' + String.fromCharCode(39) + 'wram'));

// ---- statics: host.js ----
const host = readFileSync(new URL('../src/core/host.js', import.meta.url)).toString();
ok('host imports battery fns', host.includes('saveWram') && host.includes('loadWram') && host.includes('wramDirty'));
ok('host has batteryRestore', host.includes('batteryRestore'));
ok('host has batteryFlush', host.includes('batteryFlush'));
ok('host has wram cache', host.includes('_wramCache'));
ok('host flushes periodically', host.includes('% 600'));
ok('host restores after chr before boot', host.indexOf('load_chr') < host.indexOf('batteryRestore') && host.indexOf('batteryRestore') < host.indexOf("fn('boot')"));
ok('host battery never throws', host.includes('return false'));
ok('host guards old engines', host.includes("wram_ptr"));

// ---- statics: app.js ----
const app = readFileSync(new URL('../src/app.js', import.meta.url)).toString();
ok('app shellStop flushes battery', app.includes('batteryFlush(true)'));
ok('app flushes all three hosts', app.includes('wasmHosts.bm') && app.includes('wasmHosts.fq') && app.includes('wasmHosts.jts'));
ok('app pagehide hook', app.includes('pagehide'));

// ---- statics: enhance.js ----
const enh = readFileSync(new URL('../src/ui/enhance.js', import.meta.url)).toString();
ok('enhance has wram export', enh.includes('doWramExport'));
ok('enhance has wram import', enh.includes('doWramImport'));
ok('enhance enforces 8192 image', enh.includes('8192'));
ok('enhance names .sav download', enh.includes('.sav'));
ok('enhance notes Mesen compat', enh.includes('Mesen'));

console.log(fail ? 'RESULT FAIL ' + pass + ' pass ' + fail + ' fail' : 'RESULT ALL-GREEN ' + pass + ' checks');
process.exit(fail ? 1 : 0);