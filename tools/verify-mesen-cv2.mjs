// verify-mesen-cv2: Mesen CV2 proof (device-only: needs work ROMs + mesen-wasm).
// cv2-usa boots on the accurate core (determinism, video, snapshot roundtrip);
// Mesen saves namespace per game. Audio is INFO-only (CV2 title/prologue are
// silent on HW; music starts in gameplay). Run: node tools/verify-mesen-cv2.mjs
import { readFileSync } from 'fs';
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
const { buildPack } = await import('../src/pack/builder.js');
const { applyOverlay, makePatch } = await import('../src/pack/overlay.js');
const { CV2WHIP_STOCK, CV2WHIP_OFF, cv2StatsPatches } = await import('../src/pack/cv2stats.js');
const { GAMES } = await import('../src/games.js');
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
const cv2 = packFromRom('/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/cv2-usa.nes', 'test-cv2');
ok('cv2 header mapper1 8+16 layout', cv2.meta.mapper === 1 && cv2.nb === 262144 && cv2.prg[0].length === 16384 && cv2.chr[0].length === 8192);
ok('games registry grants mesen to cv2', (GAMES.cv2.engines || []).indexOf('mesen') >= 0);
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
  const h0 = (h.hash() >>> 0).toString(16);
  const sd = await h.save(slot);
  const snapOk = sd.frame === h.frame() && sd.hash === h0 && sd.game === game && (sd.snap || '').length > 1000;
  await h.go(40, 0);
  const lf = await h.load(slot);
  const restored = lf === sd.frame && (h.hash() >>> 0).toString(16) === h0;
  h.terminate();
  return { det, vid, snapOk, restored };
}
const C = await bootCheck(cv2, 'cv2', 7);
ok('cv2 mesen determinism x2', C.det);
ok('cv2 mesen video non-blank', C.vid);
ok('cv2 mesen snapshot save tagged', C.snapOk);
ok('cv2 mesen snapshot restore exact', C.restored);
ok('cv2 save key namespaced per game', [...mem.saves.keys()].indexOf('slot-7::cv2::stock') >= 0);
{ const h = new MesenHost(); h.game = 'cv2'; await h.spawn(cv2); let threw = ''; try { await h.load(6); } catch (e) { threw = String((e && e.message) || e); } h.terminate(); ok('cross-game mesen load finds nothing', threw.indexOf('no-save') === 0); }
{ const h = new MesenHost(); h.game = 'cv2'; await h.spawn(cv2); await h.go(560, 0); await h.go(12, 8); await h.go(2500, 0); const n = h.pcmDrain().length; h.terminate(); console.log('INFO cv2 mesen pcm bytes after START+2500f: ' + n + ' (silent title/prologue expected, music starts in gameplay)'); }
const mFull = new Uint8Array(readFileSync('/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/cv2-usa.nes'));
const mStock = buildPack(mFull, 'cv2-mtest');
ok('mesen pack stock builds', mStock.ok);
const mWE = CV2WHIP_STOCK.slice(); mWE[0] = 9;
const mRuns = cv2StatsPatches(mStock.pack.prg[1], { whip: mWE });
const mDoc = { customVersion: 1, id: 'c-mtest', name: 'mtest', baseCrc: mStock.pack.meta.crc32, patches: mRuns.map((r) => makePatch('prg', r.bank, r.off, r.bytes)) };
const mOv = applyOverlay(mStock.pack, mDoc);
ok('mesen pack overlay applies', mOv.ok);
const mProbe = new MesenHost(); mProbe.game = 'cv2';
const mStaged = mProbe._buildRomBytes(mOv.pack);
ok('mesen staged ROM carries patch', mStaged[16 + 16384 + CV2WHIP_OFF] === 9);
mProbe.terminate();
const MC = await bootCheck(mOv.pack, 'cv2', 8);
ok('mesen patched pack determinism x2', MC.det);
ok('mesen patched pack video non-blank', MC.vid);
ok('mesen patched pack snapshot roundtrip', MC.snapOk && MC.restored);
console.log(fail ? 'RESULT FAIL ' + pass + ' pass ' + fail + ' fail' : 'RESULT ALL-GREEN ' + pass + ' checks');
process.exit(fail ? 1 : 0);
