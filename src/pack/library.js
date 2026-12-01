// src/pack/library.js -- canonical asset-library schema (scaffold, new layer).
// Purpose: share decoded assets across bm/fq/jts without sharing bank bytes.
// A library entry is canonical JSON. Per-game importers encode it to patches
// through the existing overlay path. Pure module: no DOM, no engine imports.
// Status: tile plus palette round-trip wired. Map, song, text shapes are
// versioned placeholders awaiting per-game decoders. FQ interior mode is
// out of scope until its maze format is decoded.
export const LIBRARY_VERSION = 1;
export const GAMES = ["bm", "fq", "jts"];
export const KINDS = ["tile", "palette", "map", "song", "text"];
export function validId(id) {
  if (typeof id !== "string") return false;
  if (id.length < 3 || id.length > 64) return false;
  const a = id.charCodeAt(0);
  const az = (a >= 97 && a <= 122) || (a >= 48 && a <= 57);
  if (!az) return false;
  for (let i = 1; i < id.length; i++) {
    const c = id.charCodeAt(i);
    const ok = (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 45;
    if (!ok) return false;
  }
  return true;
}
export function validTile(px) {
  if (!(px instanceof Uint8Array)) return false;
  if (px.length !== 64) return false;
  for (let i = 0; i < 64; i++) if (px[i] > 3) return false;
  return true;
}
export function validPalette(p) {
  if (!(p instanceof Uint8Array)) return false;
  if (p.length !== 16) return false;
  for (let i = 0; i < 16; i++) if (p[i] > 63) return false;
  return true;
}
export function tileToBytes(px) {
  if (!validTile(px)) throw new RangeError("tile: need 64 px values 0-3");
  const out = new Uint8Array(16);
  for (let y = 0; y < 8; y++) {
    let lo = 0, hi = 0;
    for (let x = 0; x < 8; x++) {
      const v = px[y * 8 + x];
      const bit = 7 - x;
      if (v & 1) lo |= (1 << bit);
      if (v & 2) hi |= (1 << bit);
    }
    out[y] = lo; out[8 + y] = hi;
  }
  return out;
}
export function bytesToTile(b) {
  if (!(b instanceof Uint8Array)) throw new RangeError("tile: need bytes");
  if (b.length !== 16) throw new RangeError("tile: need 16 bytes");
  const px = new Uint8Array(64);
  for (let y = 0; y < 8; y++) {
    const lo = b[y], hi = b[8 + y];
    for (let x = 0; x < 8; x++) {
      const bit = 7 - x;
      px[y * 8 + x] = ((lo >> bit) & 1) | (((hi >> bit) & 1) << 1);
    }
  }
  return px;
}
export function validMap(m) {
  if (!m || typeof m !== "object") return false;
  if (!Number.isInteger(m.cols) || !Number.isInteger(m.rows)) return false;
  if (m.cols < 1 || m.rows < 1 || m.cols > 64 || m.rows > 64) return false;
  if (!(m.cells instanceof Uint8Array)) return false;
  if (m.cells.length !== m.cols * m.rows) return false;
  return true;
}
export function validSong(s) {
  if (!s || typeof s !== "object") return false;
  if (!Array.isArray(s.notes)) return false;
  if (s.notes.length > 4096) return false;
  for (let i = 0; i < s.notes.length; i++) {
    const n = s.notes[i];
    if (!Number.isInteger(n.t) || !Number.isInteger(n.p) || !Number.isInteger(n.d)) return false;
    if (n.p < 0 || n.p > 127 || n.d < 1) return false;
  }
  return true;
}
export function validText(t) {
  if (!t || typeof t !== "object") return false;
  if (typeof t.key !== "string" || t.key.length < 1 || t.key.length > 80) return false;
  if (typeof t.body !== "string" || t.body.length > 4000) return false;
  if (typeof t.encoding !== "string") return false;
  if (t.encoding !== "raw" && t.encoding !== "jts-tbl" && t.encoding !== "fq-ascii") return false;
  return true;
}
export function makeEntry(kind, game, data) {
  if (KINDS.indexOf(kind) < 0) throw new RangeError("entry: bad kind");
  if (GAMES.indexOf(game) < 0) throw new RangeError("entry: bad game");
  return { v: LIBRARY_VERSION, kind: kind, game: game, data: data };
}
export const IMPORTERS = {
  bm: { tile: "codec", palette: "direct", map: null, song: null, text: null },
  fq: { tile: "codec", palette: "remap", map: null, song: null, text: null },
  jts: { tile: "codec", palette: "remap", map: null, song: null, text: null }
};
export function importStatus(game, kind) {
  if (GAMES.indexOf(game) < 0) return "unknown-game";
  if (KINDS.indexOf(kind) < 0) return "unknown-kind";
  return IMPORTERS[game][kind] || "open";
}
IMPORTERS.bm.map = "driver";
IMPORTERS.bm.palette = "driver";
