// src/pack/lib-bm.js -- BM driver for the canonical asset library.
// All BM knowledge lives here. Core (library.js) stays game-agnostic.
// Reuses proven P1-P3 modules read-only. Pure, no DOM, no engine.
import { parseBank, serializeBank, mapLenOf } from "./levels.js";
import { chrPatchDescs } from "./chr.js";
import { diffRuns } from "./overlay.js";
export const BM_GAME = "bm";
export function bmFindLevel(parsed, level) {
  if (!parsed || !parsed.ok || !Array.isArray(parsed.levels)) return null;
  for (let i = 0; i < parsed.levels.length; i++) {
    if (parsed.levels[i].level === level) return parsed.levels[i];
  }
  return null;
}
export function bmExportMap(parsed, level) {
  const L = bmFindLevel(parsed, level);
  if (!L) return { ok: false, errors: ["no-level:" + level] };
  const len = mapLenOf(level);
  if (!L.map || L.map.length !== len) return { ok: false, errors: ["map-len"] };
  return { ok: true, errors: [], map: { cols: 32, rows: len / 32, cells: L.map.slice() } };
}
export function bmImportMap(parsed, level, canonical) {
  const L = bmFindLevel(parsed, level);
  if (!L) return { ok: false, errors: ["no-level:" + level] };
  if (!canonical || !(canonical.cells instanceof Uint8Array)) return { ok: false, errors: ["bad-canonical"] };
  const len = mapLenOf(level);
  if (canonical.cols !== 32 || canonical.rows !== len / 32) return { ok: false, errors: ["bad-dims"] };
  if (canonical.cells.length !== len) return { ok: false, errors: ["bad-len"] };
  const edited = {};
  edited[level] = { map: canonical.cells.slice() };
  return serializeBank(parsed, edited);
}
export function bmExportPalette(parsed, level) {
  const L = bmFindLevel(parsed, level);
  if (!L) return { ok: false, errors: ["no-level:" + level] };
  if (!L.pal || L.pal.length !== 16) return { ok: false, errors: ["pal-len"] };
  return { ok: true, errors: [], pal: L.pal.slice() };
}
export function bmImportPalette(parsed, level, pal) {
  const L = bmFindLevel(parsed, level);
  if (!L) return { ok: false, errors: ["no-level:" + level] };
  if (!(pal instanceof Uint8Array) || pal.length !== 16) return { ok: false, errors: ["bad-pal"] };
  const edited = {};
  edited[level] = { pal: pal.slice() };
  return serializeBank(parsed, edited);
}
export function bmTilePatches(stockChr, baseChr, chrEdits) {
  return chrPatchDescs(stockChr, baseChr, chrEdits);
}
export function bmPrgPatches(stockBank, newBank) {
  if (!(stockBank instanceof Uint8Array) || !(newBank instanceof Uint8Array)) throw new RangeError("bm: need banks");
  if (stockBank.length !== 16384 || newBank.length !== 16384) throw new RangeError("bm: bad bank size");
  return diffRuns(stockBank, newBank);
}
