// IndexedDB cache: rom identity, versioned packs, save slots. Browser only.
import { DB_NAME, STORES } from "./schema.js";
// Phase B per-game IDB namespaces. BM keeps the legacy keys ('v1', 'id',
// 'slot-N::pack', 'entrance-N::pack', 'visits::pack') so existing caches and
// saves keep loading; FQ/JTS/NG get game-infixed keys. Save-load falls back
// new -> legacy-pack -> bare slot so nothing ever orphans.
export function packKey(game) {
  if (typeof game === 'string' && game && game !== 'bm' && /^[A-Za-z0-9-]+$/.test(game)) return 'v1-' + game;
  return 'v1';
}
export function romKey(game) {
  if (typeof game === 'string' && game && game !== 'bm' && /^[A-Za-z0-9-]+$/.test(game)) return 'id-' + game;
  return 'id';
}
export function gameInfix(game) {
  if (typeof game === 'string' && game && game !== 'bm' && /^[A-Za-z0-9-]+$/.test(game)) return '::' + game;
  return '';
}
export function keyGame(key) {
  var parts = String(key).split('::');
  if (parts.length >= 3 && (parts[1] === 'fq' || parts[1] === 'jts' || parts[1] === 'ng')) return parts[1];
  if (parts.length >= 2 && parts[0] === 'visits' && (parts[1] === 'fq' || parts[1] === 'jts' || parts[1] === 'ng')) return parts[1];
  return 'bm';
}

function openDb() {
  return new Promise((res, rej) => {
    const q = indexedDB.open(DB_NAME, 1);
    q.onupgradeneeded = () => {
      for (const k of Object.keys(STORES)) {
        if (!q.result.objectStoreNames.contains(STORES[k])) q.result.createObjectStore(STORES[k]);
      }
    };
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
}
function tx(db, store, mode, fn) {
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode);
    const q = fn(t.objectStore(store));
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
}
export async function savePack(pack, game) {
  const db = await openDb();
  await tx(db, STORES.packs, "readwrite", s => s.put(pack, packKey(game)));
  await tx(db, STORES.rom, "readwrite", s => s.put({ key: romKey(game), game: game || "bm", sourceName: pack.meta.sourceName, crc32: pack.meta.crc32, md5: pack.meta.md5, savedAt: new Date().toISOString() }, romKey(game)));
  db.close();
}
export async function loadPack(game) {
  const db = await openDb();
  const pack = await tx(db, STORES.packs, "readonly", s => s.get(packKey(game)));
  db.close();
  return pack || null;
}
export async function wipeAll() {
  const db = await openDb();
  for (const k of Object.keys(STORES)) await tx(db, STORES[k], "readwrite", s => s.clear());
  db.close();
}
// Phase B: per-game wipe. BM (legacy unmarked keys) owns every save key
// that is not explicitly fq/jts/ng-marked; non-BM wipes only touch their own
// infix-marked keys plus their pack/rom entries. wipeAll (full clear) stays
// for the headless L1 self-tests.
export async function wipeGame(game) {
  const g = (typeof game === "string" && game) ? game : "bm";
  const db = await openDb();
  await tx(db, STORES.packs, "readwrite", s => s.delete(packKey(g)));
  await tx(db, STORES.rom, "readwrite", s => s.delete(romKey(g)));
  const keys = await tx(db, STORES.saves, "readonly", s => s.getAllKeys());
  for (const k of (keys || [])) {
    if (keyGame(k) === g) await tx(db, STORES.saves, "readwrite", s => s.delete(k));
  }
  db.close();
}
export async function loadRomId(game) {
  const db = await openDb();
  const id = await tx(db, STORES.rom, "readonly", s => s.get(romKey(game)));
  db.close();
  return id || null;
}

// Save slots are pack-scoped: key "slot-<n>::<packId>" so stock and custom
// packs never clobber each other's saves (PLAN-EDITOR 3.4). Pre-scope
// saves under the legacy key ("slot-<n>") still load as fallback.
export function slotKeyFor(n, packId, game) {
  const base = "slot-" + (n | 0);
  if (typeof packId !== "string" || !packId.length || packId === "unknown") return base;
  if (!/^[A-Za-z0-9-]+$/.test(packId)) return base;
  return base + gameInfix(game) + "::" + packId;
}
export async function saveSlot(n, data) {
  const key = slotKeyFor(n, data && data.pack, data && data.game);
  const db = await openDb();
  await tx(db, STORES.saves, "readwrite", s => s.put(data, key));
  db.close();
}
export async function loadSlot(n, packId, game) {
  const keys = [];
  if (typeof game === "string" && game && game !== "bm") keys.push(slotKeyFor(n, packId, game));
  keys.push(slotKeyFor(n, packId));
  const legacy = "slot-" + (n | 0);
  if (keys.indexOf(legacy) < 0) keys.push(legacy);
  const db = await openDb();
  let d = null;
  for (let ki = 0; ki < keys.length; ki++) {
    const k = keys[ki];
    d = await tx(db, STORES.saves, "readonly", s => s.get(k));
    if (d != null) break;
  }
  db.close();
  return d || null;
}

// Custom packs (P0 editor): full JSON docs under keys "custom-<id>" in the
// same packs store. Stock pack stays untouched at key "v1".
import { CUSTOM_ID_RE } from "./overlay.js";
function customKey(id) {
  if (typeof id !== "string" || !CUSTOM_ID_RE.test(id)) throw new Error("pack-id:" + id);
  return "custom-" + id;
}
export async function saveCustomPack(pack) {
  const db = await openDb();
  await tx(db, STORES.packs, "readwrite", s => s.put(pack, customKey(pack.id)));
  db.close();
}
export async function loadCustomPack(id) {
  const db = await openDb();
  const p = await tx(db, STORES.packs, "readonly", s => s.get(customKey(id)));
  db.close();
  return p || null;
}
export async function deleteCustomPack(id) {
  const db = await openDb();
  await tx(db, STORES.packs, "readwrite", s => s.delete(customKey(id)));
  db.close();
}
export async function listCustomPackIds() {
  const db = await openDb();
  const keys = await tx(db, STORES.packs, "readonly", s => s.getAllKeys());
  db.close();
  return (keys || []).filter(k => typeof k === "string" && k.indexOf("custom-") === 0).map(k => k.slice(7));
}

// Entrance saves (P4): exact-state snapshots, keyed apart from replay
// slots so the two systems never clobber each other. No legacy fallback
// (new namespace). Shape: {v:3, kind:'entrance', engine:'wasm', pack,
// packCrc, frame, hash, area, x, y, savedAt, bytes:[...]}.
export function entranceKeyFor(n, packId, game) {
  const base = 'entrance-' + (n | 0);
  if (typeof packId !== 'string' || !packId.length || packId === 'unknown') return base;
  if (!/^[A-Za-z0-9-]+$/.test(packId)) return base;
  return base + gameInfix(game) + '::' + packId;
}
export async function saveEntrance(n, data) {
  const key = entranceKeyFor(n, data && data.pack, data && data.game);
  const db = await openDb();
  await tx(db, STORES.saves, 'readwrite', s => s.put(data, key));
  db.close();
}
export async function loadEntrance(n, packId, game) {
  const key = entranceKeyFor(n, packId, game);
  const db = await openDb();
  const d = await tx(db, STORES.saves, 'readonly', s => s.get(key));
  db.close();
  return d || null;
}


// Exploration visits (E8-M2): per-pack 128B visited-screens record.
// Shape: {v:1, kind:'visits', pack, packCrc, savedAt, bytes:[128]}.
// The engine holds a live monotonic cache; this record is the truth the
// shell union-merges (bitwise OR, order-independent) on pack switches,
// pregame edges and every 240 dirty frames.
export function visitKeyFor(packId, game) {
  const base = 'visits';
  if (typeof packId !== 'string' || !packId.length || packId === 'unknown') return base + gameInfix(game);
  if (!/^[A-Za-z0-9-]+$/.test(packId)) return base + gameInfix(game);
  return base + gameInfix(game) + '::' + packId;
}
export async function saveVisits(packId, data, game) {
  const key = visitKeyFor(packId, game || (data && data.game));
  const db = await openDb();
  await tx(db, STORES.saves, 'readwrite', s => s.put(data, key));
  db.close();
}
export async function loadVisits(packId, game) {
  const key = visitKeyFor(packId, game);
  const db = await openDb();
  const d = await tx(db, STORES.saves, 'readonly', s => s.get(key));
  db.close();
  return d || null;
}


// Battery-backed WRAM (S2 SRAM-cart): raw 8KB cart image per game+ROM,
// keyed apart from replay/entrance/visits slots. Shape: {v:1, kind:'wram',
// game, crc, savedAt, bytes:[8192]}. No schema change (lives in STORES.saves).
export function wramKey(game, crc) {
  var g = 'bm';
  if (typeof game === 'string' && game) {
    if (game === 'bm') g = 'bm';
    else if (/^[A-Za-z0-9-]+$/.test(game)) g = game;
  }
  var c = String(crc == null ? '' : crc);
  if (!/^[A-Za-z0-9-]+$/.test(c)) c = 'unknown';
  return 'wram::' + g + '::' + c;
}
export function wramDirty(a, b) {
  if (a == null || b == null) return a !== b;
  var x = (a instanceof Uint8Array) ? a : Uint8Array.from(a);
  var y = (b instanceof Uint8Array) ? b : Uint8Array.from(b);
  if (x.length !== y.length) return true;
  for (var i = 0; i < x.length; i++) if (x[i] !== y[i]) return true;
  return false;
}
function wramBytesArray(bytes) {
  var u = (bytes instanceof Uint8Array) ? bytes : Uint8Array.from(bytes || []);
  if (u.length !== 8192) throw new Error('wram-bytes:' + u.length);
  return Array.from(u);
}
export async function saveWram(game, crc, bytes) {
  var key = wramKey(game, crc);
  if (/::unknown$/.test(key)) throw new Error('wram-crc:unknown');
  var arr = wramBytesArray(bytes);
  var g = (typeof game === 'string' && game) ? game : 'bm';
  var data = { v: 1, kind: 'wram', game: g, crc: String(crc), savedAt: new Date().toISOString(), bytes: arr };
  const db = await openDb();
  await tx(db, STORES.saves, 'readwrite', s => s.put(data, key));
  db.close();
}
export async function loadWram(game, crc) {
  const db = await openDb();
  const d = await tx(db, STORES.saves, 'readonly', s => s.get(wramKey(game, crc)));
  db.close();
  return d || null;
}
