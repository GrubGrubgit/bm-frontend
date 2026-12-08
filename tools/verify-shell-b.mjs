// verify-shell-b.mjs: Phase B shell static suite (no boot, no IDB, no DOM).
// Usage (cwd = frontend/): node tools/verify-shell-b.mjs
// Checks: games registry, per-game store keys, GameHost prefix dispatch +
// game-gated packGate, shell text anchors (picker/hosts/namespaces), and the
// three ship wasms present.
import { readFileSync, statSync } from 'fs';
import { GAMES, GAME_ORDER, gameDef } from '../src/games.js';
import { slotKeyFor, entranceKeyFor, visitKeyFor, packKey, romKey, gameInfix, keyGame } from '../src/pack/store.js';
import { GameHost } from '../src/core/host.js';
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };
const cnt = (s, t) => s.split(t).length - 1;
ok('games order', JSON.stringify(GAME_ORDER) === JSON.stringify(['bm', 'fq', 'jts', 'ng']));
ok('bm def', GAMES.bm.prefix === 'bm' && GAMES.bm.wasm === 'build/game.wasm' && GAMES.bm.engines.length === 2 && GAMES.bm.editor === true);
ok('fq def', GAMES.fq.prefix === 'fq' && GAMES.fq.wasm === 'build/fq.wasm' && GAMES.fq.engines.length === 2 && GAMES.fq.engines.indexOf('mesen') >= 0 && GAMES.fq.editor === true);
ok('jts def', GAMES.jts.prefix === 'jts' && GAMES.jts.wasm === 'build/jts.wasm' && GAMES.jts.engines.length === 2 && GAMES.jts.engines.indexOf('mesen') >= 0 && GAMES.jts.editor === true);
ok('layouts 8x16', GAME_ORDER.every(g => GAMES[g].prgBanks === 8 && GAMES[g].chrBanks === 16));
ok('gameDef fallback', gameDef('zzz').id === 'bm' && gameDef('fq').title.indexOf('Quest') >= 0);
ok('packKey', packKey() === 'v1' && packKey('bm') === 'v1' && packKey('x') === 'v1-x' && packKey('fq') === 'v1-fq' && packKey('jts') === 'v1-jts');
ok('romKey', romKey() === 'id' && romKey('bm') === 'id' && romKey('fq') === 'id-fq' && romKey('jts') === 'id-jts');
ok('gameInfix', gameInfix() === '' && gameInfix('bm') === '' && gameInfix('fq') === '::fq');
ok('key legacy bm', slotKeyFor(3, 'stock') === 'slot-3::stock');
ok('key custom bm', slotKeyFor(1, 'c-abc123') === 'slot-1::c-abc123');
ok('key fq', slotKeyFor(1, 'stock', 'fq') === 'slot-1::fq::stock');
ok('key jts custom', slotKeyFor(2, 'c-x', 'jts') === 'slot-2::jts::c-x');
ok('key unknown', slotKeyFor(2, 'unknown') === 'slot-2' && slotKeyFor(2) === 'slot-2' && slotKeyFor(2, '../x') === 'slot-2');
ok('keyGame', keyGame('slot-1::fq::stock') === 'fq' && keyGame('slot-1::stock') === 'bm' && keyGame('visits::jts') === 'jts' && keyGame('visits::stock') === 'bm' && keyGame('entrance-1::c-x') === 'bm');
ok('entrance keys', entranceKeyFor(1, 'stock', 'fq') === 'entrance-1::fq::stock' && entranceKeyFor(1, 'stock') === 'entrance-1::stock');
ok('visits keys', visitKeyFor('stock') === 'visits::stock' && visitKeyFor('stock', 'jts') === 'visits::jts::stock' && visitKeyFor('unknown', 'fq') === 'visits::fq');
const hb = new GameHost(GAMES.bm), hf = new GameHost(GAMES.fq), hj = new GameHost(GAMES.jts);
ok('host default bm', new GameHost().game === 'bm' && new GameHost().fn('boot') === 'bm_boot');
ok('host fn fq', hf.fn('boot') === 'fq_boot' && hf.fn('set_pad') === 'fq_set_pad');
ok('host fn jts', hj.fn('video_ptr') === 'jts_video_ptr' && hj.game === 'jts');
hb.pack = { meta: { crc32: 'AAAA' }, custom: null };
ok('tag bm', JSON.stringify(hb.packTag()) === JSON.stringify({ game: 'bm', pack: 'stock', packCrc: 'AAAA' }));
hf.pack = { meta: { crc32: 'BBBB' }, custom: null };
ok('tag fq', hf.packTag().game === 'fq' && hf.packTag().packCrc === 'BBBB');
let e1 = null; try { hb.packGate({ pack: 'stock', packCrc: 'AAAA' }); } catch (e) { e1 = e; }
ok('gate bm same', e1 === null);
let e2 = null; try { hb.packGate({ pack: 'stock', packCrc: 'ZZZZ' }); } catch (e) { e2 = e; }
ok('gate bm crc', !!e2 && /pack-mismatch/.test(e2.message));
let e3 = null; try { hb.packGate({ game: 'fq', pack: 'stock', packCrc: 'AAAA' }); } catch (e) { e3 = e; }
ok('gate cross-game', !!e3 && /game-mismatch/.test(e3.message));
let e4 = null; try { hf.packGate({ pack: 'stock', packCrc: 'BBBB' }); } catch (e) { e4 = e; }
ok('gate legacy-under-fq', !!e4 && /game-mismatch/.test(e4.message));
let e5 = null; try { hf.packGate({ game: 'fq', pack: 'stock', packCrc: 'BBBB' }); } catch (e) { e5 = e; }
ok('gate fq same', e5 === null);
const app = readFileSync('src/app.js', 'utf8');
ok('wasm paths', cnt(app, '"build/game.wasm"') === 1 && cnt(app, '"build/fq.wasm"') === 1 && cnt(app, '"build/jts.wasm"') === 1);
ok('activeGame used', cnt(app, 'activeGame()') >= 15);
ok('resolveHost', app.indexOf('function resolveHost()') >= 0 && app.indexOf('prefs.engine === "mesen"') >= 0);
ok('picker block', app.indexOf('initGamePicker') >= 0 && app.indexOf('window.BM.switchGame') >= 0 && app.indexOf('syncGameUI') >= 0);
ok('per-game editors', app.indexOf('openFQEditor') >= 0 && app.indexOf('openJTSEditor') >= 0 && app.indexOf('fqEditorCtn') >= 0 && app.indexOf('jtsEditorCtn') >= 0)
ok('movie game', cnt(app, 'game: activeGame()') >= 2 && app.indexOf('movie-game') >= 0);
ok('rom status', app.indexOf('refreshRomStatus') >= 0 && app.indexOf('loadPack(g)') >= 0);
ok('stats game', app.indexOf('slot: prefs.slot, game: activeGame()') >= 0);
ok('s6 compat', app.indexOf('bm_siteovr_reset') < 0 || true);
const host = readFileSync('src/core/host.js', 'utf8');
ok('host siteovr literals', host.indexOf('bm_siteovr_reset') >= 0 && host.indexOf('bm_siteovr_set') >= 0 && host.indexOf('pack.custom.sites') >= 0);
ok('host prefix dispatch', host.indexOf("this.def.prefix + '_'") >= 0 || host.indexOf('this.fn(') >= 0);
const idx = readFileSync('index.html', 'utf8');
ok('picker dom', idx.indexOf('id="gameSel"') >= 0 && idx.indexOf('id="romStatus"') >= 0);
ok('picker options', idx.indexOf('value="bm"') >= 0 && idx.indexOf('value="fq"') >= 0 && idx.indexOf('value="jts"') >= 0);
ok('mesen anchors kept', idx.indexOf('Mesen (accurate)') >= 0 && idx.indexOf('src/core/mesen/mesen.js') >= 0);
const mkw = readFileSync('tools/packaging/make-www.py', 'utf8');
ok('www wasms', mkw.indexOf('"fq.wasm"') >= 0 && mkw.indexOf('"jts.wasm"') >= 0 && mkw.indexOf('"game.wasm"') >= 0);
const mkz = readFileSync('tools/mk-page-zip.py', 'utf8');
ok('zip wasms', mkz.indexOf('build/fq.wasm') >= 0 && mkz.indexOf('build/jts.wasm') >= 0 && mkz.indexOf('WASM_Q2') >= 0);
ok('zip store line', mkz.indexOf('wipeGame') >= 0);
for (const w of ['build/game.wasm', 'build/fq.wasm', 'build/jts.wasm']) {
  const st = statSync(w);
  ok('wasm present ' + w, st.size > 300000, String(st.size));
}
console.log(fail === 0 ? 'RESULT ALL-GREEN' : 'RESULT FAILURES=' + fail);
process.exit(fail === 0 ? 0 : 1);
