// verify-mesen-fqjts: Mesen multi-game proof (device-only: needs work ROMs + mesen-wasm).
// FQ + JTS boot on the accurate core (determinism, video, audio, snapshot
// roundtrip) and Mesen saves namespace per game with legacy-guard rejects.
// Run: node tools/verify-mesen-fqjts.mjs (from frontend/)
import { readFileSync } from 'fs';
const stores = new Map();
function mkStores() { return { saves: new Map(), packs: new Map(), rom: new Map() }; }
let mem = mkStores();
function fakeReq(run) {
  const q = {};
  queueMicrotask(() => { try { q.result = run(); if (q.onsuccess) q.onsuccess(); } catch (e) { q.error = e; if (q.onerror) q.onerror(); } });
  return q;
}
function fakeDb() {
  const names = {};
  return {
    objectStoreNames: { contains(n) { return !!names[n]; } },
    createObjectStore(n) { names[n] = 1; if (!mem[n]) mem[n] = new Map(); },
    transaction(n) { return { objectStore(s) {
      const m = mem[s];
      return {
        get: (k) => fakeReq(() => (m.has(k) ? m.get(k) : undefined)),
        put: (v, k) => fakeReq(() => { m.set(k, v); return k; }),
        delete: (k) => fakeReq(() => { m.delete(k); }),
        clear: () => fakeReq(() => { m.clear(); }),
        getAllKeys: () => fakeReq(() => [...m.keys()]),
      };
    } }; },
    close() {},
  };
}
globalThis.indexedDB = { open() { const q = {}; queueMicrotask(() => { const db = fakeDb(); q.result = db; if (q.onupgradeneeded) q.onupgradeneeded({ target: { result: db } }); if (q.onsuccess) q.onsuccess(); }); return q; } };
const MDIR = '/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/mesen-wasm';
const createMesen = (await import(MDIR + '/mesen.js')).default;
globalThis.window = { createMesen: () => createMesen({ locateFile: (f) => MDIR + '/' + f }) };
const { MesenHost } = await import('../src/core/mesen_host.js');
const { GAMES } = await import('../src/games.js');
const { saveSlot } = await import('../src/pack/store.js');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };
function packFromRom(path, tag) {
  const rom = new Uint8Array(readFileSync(path));
  if (rom[0] !== 78 || rom[1] !== 69) throw new Error('bad-nes ' + tag);
  const mapper = ((rom[6] >> 4) | (rom[7] & 240)) >>> 0;
  const mir = (rom[6] & 8) ? '4' : ((rom[6] & 1) ? 'v' : 'h');
  const fmt = ((rom[7] & 12) === 8) ? 'nes2' : 'nes';
  const nb = rom.length - 16;
  const prg = [], chr = [];
  for (let i = 0; i < 8; i++) prg.push(rom.slice(16 + i * 16384, 16 + (i + 1) * 16384));
  for (let j = 0; j < 16; j++) chr.push(rom.slice(16 + 131072 + j * 8192, 16 + 131072 + (j + 1) * 8192));
  return { meta: { mapper, mirror: mir, format: fmt, crc32: tag }, prg, chr, nb };
}
const fq = packFromRom('/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/' + 'festers-quest-usa.nes', 'test-fq');
const jts = packFromRom('/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/' + 'journey-to-silius-usa.nes', 'test-jts');
ok('fq header mapper1 8+16 layout', fq.meta.mapper === 1 && fq.nb === 262144 && fq.prg[0].length === 16384 && fq.chr[0].length === 8192);
ok('jts header mapper1 8+16 layout', jts.meta.mapper === 1 && jts.nb === 262144 && jts.prg[0].length === 16384 && jts.chr[0].length === 8192);
ok('games registry grants mesen to fq', (GAMES.fq.engines || []).indexOf('mesen') >= 0);
ok('games registry grants mesen to jts', (GAMES.jts.engines || []).indexOf('mesen') >= 0);
const need = ['_mesen_boot', '_mesen_setpad', '_mesen_run', '_mesen_frame', '_mesen_statesize', '_mesen_save', '_mesen_loadstate'];
{ const probe = await globalThis.window.createMesen(); ok('core exports snapshot api', need.every((f) => typeof probe[f] === 'function')); }
function nzCount(v) { let n = 0; for (let i = 0; i < v.length; i += 997) if (v[i] !== 0) n++; return n; }
async function bootCheck(pack, game, slot) {
  const h = new MesenHost();
  h.game = game;
  await h.spawn(pack);
  const A = await h.go(40, 0);
  await h.reset();
  const B = await h.go(40, 0);
  const det = A.length === B.length && A.every((v, i) => v === B[i]);
  const vid = nzCount(h.videoBytes()) >= 10;
  let pcm = h.pcmDrain().length > 0;
  if (!pcm) { await h.go(560, 0); await h.go(12, 8); await h.go(100, 0); pcm = h.pcmDrain().length > 0; }
  const h0 = (h.hash() >>> 0).toString(16);
  const sd = await h.save(slot);
  const snapOk = sd.frame === h.frame() && sd.hash === h0 && sd.game === game && (sd.snap || '').length > 1000;
  await h.go(40, 0);
  const lf = await h.load(slot);
  const restored = lf === sd.frame && (h.hash() >>> 0).toString(16) === h0;
  h.terminate();
  return { det, vid, pcm, snapOk, restored };
}
const F = await bootCheck(fq, 'fq', 5);
ok('fq mesen determinism x2', F.det);
ok('fq mesen video non-blank', F.vid);
ok('fq mesen audio present', F.pcm);
ok('fq mesen snapshot save tagged', F.snapOk);
ok('fq mesen snapshot restore exact', F.restored);
const J = await bootCheck(jts, 'jts', 6);
ok('jts mesen determinism x2', J.det);
ok('jts mesen video non-blank', J.vid);
ok('jts mesen audio present', J.pcm);
ok('jts mesen snapshot save tagged', J.snapOk);
ok('jts mesen snapshot restore exact', J.restored);
ok('fq save key namespaced per game', [...mem.saves.keys()].indexOf('slot-5::fq::stock') >= 0);
ok('jts save key namespaced per game', [...mem.saves.keys()].indexOf('slot-6::jts::stock') >= 0);
{ const h = new MesenHost(); h.game = 'jts'; await h.spawn(jts); let threw = ''; try { await h.load(5); } catch (e) { threw = String((e && e.message) || e); } h.terminate(); ok('cross-game mesen load finds nothing', threw.indexOf('no-save') === 0); }
{ mem.saves.set('slot-8::stock', { v: 2, engine: 'mesen', game: 'fq', frame: 1, pads: [0], pack: 'stock', packCrc: 'x' }); const h = new MesenHost(); h.game = 'jts'; await h.spawn(jts); let threw = ''; try { await h.load(8); } catch (e) { threw = String((e && e.message) || e); } h.terminate(); ok('wrong-game tag on shared key rejected', threw.indexOf('game-mismatch') === 0); }
{ await saveSlot(4, { v: 2, engine: 'mesen', frame: 1, pads: [0], pack: 'stock', packCrc: 'test-fq' }); const h = new MesenHost(); h.game = 'fq'; await h.spawn(fq); let threw = ''; try { await h.load(4); } catch (e) { threw = String((e && e.message) || e); } h.terminate(); ok('legacy mesen save rejected for fq', threw.indexOf('game-mismatch') === 0); }
{ const h = new MesenHost(); h.game = 'bm'; await h.spawn(fq); let threw = ''; try { await h.load(4); } catch (e) { threw = String((e && e.message) || e); } h.terminate(); ok('legacy mesen save still loads for bm', threw === ''); }
const app = readFileSync(new URL('../src/app.js', import.meta.url)).toString();
ok('resolveHost grants mesen to all games', app.indexOf('activeGame() === ' + String.fromCharCode(34) + 'bm' + String.fromCharCode(34) + ' && prefs.engine') < 0);
ok('engineSel no longer disables mesen', app.indexOf('mo.disabled = !isBM') < 0);
console.log(fail ? 'RESULT FAIL ' + pass + ' pass ' + fail + ' fail' : 'RESULT ALL-GREEN ' + pass + ' checks');
process.exit(fail ? 1 : 0);