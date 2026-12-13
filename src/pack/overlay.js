// src/pack/overlay.js -- custom packs: stock base + patch list. Pure, no DOM.
// A custom pack never stores full banks:
//   {customVersion:1, id, name, baseCrc, patches:[{area,bank,offset,bytes}],
//    editorVersion, builtAt}
// Applied over the validated stock pack at spawn (app.js l2ensurePack) for
// BOTH engines, so the wasm stage path and the mesen rebuild path consume
// identical bytes. Bounds-checked; baseCrc must match the stock pack or the
// overlay is refused (never silently boot wrong content).
import { validatePack } from "./reader.js";
import { cv2KindKeyOk } from "./cv2stats.js";
import { crc32Hex } from "../rom/crc.js";
export const CUSTOM_PACK_VERSION = 1;
export const CUSTOM_ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const BANK_BYTES = { prg: 16384, chr: 8192 };
const BANK_COUNT = { prg: 8, chr: 16 };
const MAX_PATCHES = 4096;
function b64enc(u8) {
  let s = "";
  for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, Math.min(i + 8192, u8.length)));
  return btoa(s);
}
function b64dec(b64) {
  const s = atob(String(b64));
  const o = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i) & 255;
  return o;
}
export function newCustomId() {
  return "c-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}
export function makePatch(area, bank, offset, bytes) {
  const b = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes);
  return { area: area, bank: bank | 0, offset: offset | 0, bytes: b64enc(b) };
}
function checkPatch(p, i, errors) {
  if (!p || typeof p !== "object") { errors.push("patch:" + i + ":not-object"); return null; }
  if (p.area !== "prg" && p.area !== "chr") { errors.push("patch:" + i + ":bad-area"); return null; }
  const nb = BANK_COUNT[p.area], sz = BANK_BYTES[p.area];
  if (!Number.isInteger(p.bank) || p.bank < 0 || p.bank >= nb) { errors.push("patch:" + i + ":bad-bank"); return null; }
  if (!Number.isInteger(p.offset) || p.offset < 0 || p.offset >= sz) { errors.push("patch:" + i + ":bad-offset"); return null; }
  let raw = null;
  try { raw = b64dec(p.bytes); } catch (e) { errors.push("patch:" + i + ":bad-bytes"); return null; }
  if (raw.length === 0) { errors.push("patch:" + i + ":empty"); return null; }
  if (p.offset + raw.length > sz) { errors.push("patch:" + i + ":overflow"); return null; }
  return { area: p.area, bank: p.bank, offset: p.offset, bytes: raw };
}
// S6 per-site song overrides: optional sites map {siteKey: songId} on a
// custom pack (siteKey = bank + ":" + lowercase hex cpu, e.g. "6:9757").
// Format-validated here; the editor only writes known SITES keys. Unknown
// but well-formed keys are inert (no hooked LDA consults them). Applied to
// the wasm engine at spawn (host.js); mesen ignores them (ROM bytes govern).
const SITES_KEY_RE = /^[467]:[0-9a-f]{1,4}$/;
const SITES_MAX = 110;
function checkSites(sites, errors) {
  if (sites === undefined) return undefined;
  if (!sites || typeof sites !== "object" || Array.isArray(sites)) { errors.push("sites:not-object"); return null; }
  const keys = Object.keys(sites);
  if (keys.length > SITES_MAX) { errors.push("sites:too-many"); return null; }
  const n0 = errors.length;
  const out = {};
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i], v = sites[k];
    if (!SITES_KEY_RE.test(k) || !Number.isInteger(v) || v < 0 || v > 84) errors.push("sites:" + k);
    else out[k] = v;
  }
  return errors.length === n0 ? out : null;
}
// Stats overrides (editor-driven wasm hooks; BM-sites precedent). `stats` is
// optional: {jts:{hp,lives,dmg,heal}, fq:{dmg, sites:{"bank:relhex":hp}}}.
// Applied to the wasm engine at spawn (host.js); mesen ignores them (ROM
// bytes in patches govern there). Ranges match the model defs; fq site keys
// mirror the SITES_KEY_RE shape (bank 0-7, lowercase hex rel).
const STATS_SITE_RE = /^[0-7]:[0-9a-f]{1,4}$/;
const STATS_SITES_MAX = 160;
function checkStats(st, errors) {
  if (!st || typeof st !== "object" || Array.isArray(st)) { errors.push("stats:not-object"); return null; }
  const gkeys = Object.keys(st);
  if (gkeys.length > 4) { errors.push("stats:too-many"); return null; }
  for (const gk of gkeys) if (gk !== "jts" && gk !== "fq" && gk !== "ng" && gk !== "cv2") { errors.push("stats:bad-game:" + gk); return null; }
  const out = {};
  if (st.jts !== undefined) {
    const j = st.jts;
    if (!j || typeof j !== "object" || Array.isArray(j)) { errors.push("stats:jts:not-object"); return null; }
    for (const k of Object.keys(j)) if (k !== "hp" && k !== "lives" && k !== "dmg" && k !== "heal") { errors.push("stats:jts:bad-key:" + k); return null; }
    const o = {};
    for (const k of ["hp", "lives"]) {
      if (j[k] !== undefined) {
        if (!Number.isInteger(j[k]) || j[k] < 1 || j[k] > 255) { errors.push("stats:jts:" + k); return null; }
        o[k] = j[k] | 0;
      }
    }
    if (j.dmg !== undefined) {
      if (!Number.isInteger(j.dmg) || j.dmg < -1 || j.dmg > 16) { errors.push("stats:jts:dmg"); return null; }
      o.dmg = j.dmg | 0;
    }
    if (j.heal !== undefined) {
      if (!Number.isInteger(j.heal) || j.heal < 0 || j.heal > 64) { errors.push("stats:jts:heal"); return null; }
      o.heal = j.heal | 0;
    }
    if (Object.keys(o).length) out.jts = o;
  }
  if (st.ng !== undefined) {
    const n = st.ng;
    if (!n || typeof n !== "object" || Array.isArray(n)) { errors.push("stats:ng:not-object"); return null; }
    for (const k of Object.keys(n)) if (k !== "sword" && k !== "kinds") { errors.push("stats:ng:bad-key:" + k); return null; }
    const o = {};
    if (n.sword !== undefined) {
      if (!Number.isInteger(n.sword) || n.sword < 1 || n.sword > 16) { errors.push("stats:ng:sword"); return null; }
      o.sword = n.sword | 0;
    }
    if (n.kinds !== undefined) {
      const km = n.kinds;
      if (!km || typeof km !== "object" || Array.isArray(km)) { errors.push("stats:ng:kinds:not-object"); return null; }
      const kks = Object.keys(km);
      if (kks.length > 50) { errors.push("stats:ng:kinds:too-many"); return null; }
      const ko = {};
      for (const k of kks) {
        if (!/^\d+$/.test(k) || +k < 0 || +k > 49) { errors.push("stats:ng:kinds:" + k); return null; }
        const kv = km[k];
        if (!kv || typeof kv !== "object" || Array.isArray(kv)) { errors.push("stats:ng:kinds:" + k); return null; }
        for (const kk of Object.keys(kv)) if (kk !== "hp" && kk !== "dmg") { errors.push("stats:ng:kinds:" + k + ":" + kk); return null; }
        const entry = {};
        if (kv.hp !== undefined) {
          if (!Number.isInteger(kv.hp) || kv.hp < 0 || kv.hp > 255) { errors.push("stats:ng:kinds:" + k + ":hp"); return null; }
          entry.hp = kv.hp | 0;
        }
        if (kv.dmg !== undefined) {
          if (!Number.isInteger(kv.dmg) || kv.dmg < 0 || kv.dmg > 255) { errors.push("stats:ng:kinds:" + k + ":dmg"); return null; }
          entry.dmg = kv.dmg | 0;
        }
        if (Object.keys(entry).length) ko[k] = entry;
      }
      if (Object.keys(ko).length) o.kinds = ko;
    }
    if (Object.keys(o).length) out.ng = o;
  }
  if (st.cv2 !== undefined) {
    const c = st.cv2;
    if (!c || typeof c !== "object" || Array.isArray(c)) { errors.push("stats:cv2:not-object"); return null; }
    for (const k of Object.keys(c)) if (k !== "kinds") { errors.push("stats:cv2:bad-key:" + k); return null; }
    const o = {};
    if (c.kinds !== undefined) {
      const km = c.kinds;
      if (!km || typeof km !== "object" || Array.isArray(km)) { errors.push("stats:cv2:kinds:not-object"); return null; }
      const kks = Object.keys(km);
      if (kks.length > 64) { errors.push("stats:cv2:kinds:too-many"); return null; }
      const ko = {};
      for (const k of kks) {
        if (!cv2KindKeyOk(k)) { errors.push("stats:cv2:kinds:" + k); return null; }
        const kv = km[k];
        if (!kv || typeof kv !== "object" || Array.isArray(kv)) { errors.push("stats:cv2:kinds:" + k); return null; }
        for (const kk of Object.keys(kv)) if (kk !== "hp" && kk !== "touch") { errors.push("stats:cv2:kinds:" + k + ":" + kk); return null; }
        const entry = {};
        if (kv.hp !== undefined) {
          if (!Number.isInteger(kv.hp) || kv.hp < 0 || kv.hp > 255) { errors.push("stats:cv2:kinds:" + k + ":hp"); return null; }
          entry.hp = kv.hp | 0;
        }
        if (kv.touch !== undefined) {
          if (!Number.isInteger(kv.touch) || kv.touch < 0 || kv.touch > 255) { errors.push("stats:cv2:kinds:" + k + ":touch"); return null; }
          entry.touch = kv.touch | 0;
        }
        if (Object.keys(entry).length) ko[k] = entry;
      }
      if (Object.keys(ko).length) o.kinds = ko;
    }
    if (Object.keys(o).length) out.cv2 = o;
  }
  if (st.fq !== undefined) {
    const f = st.fq;
    if (!f || typeof f !== "object" || Array.isArray(f)) { errors.push("stats:fq:not-object"); return null; }
    for (const k of Object.keys(f)) if (k !== "dmg" && k !== "sites") { errors.push("stats:fq:bad-key:" + k); return null; }
    const o = {};
    if (f.dmg !== undefined) {
      if (!Number.isInteger(f.dmg) || f.dmg < 0 || f.dmg > 16) { errors.push("stats:fq:dmg"); return null; }
      o.dmg = f.dmg | 0;
    }
    if (f.sites !== undefined) {
      const sm = f.sites;
      if (!sm || typeof sm !== "object" || Array.isArray(sm)) { errors.push("stats:fq:sites:not-object"); return null; }
      const sks = Object.keys(sm);
      if (sks.length > STATS_SITES_MAX) { errors.push("stats:fq:sites:too-many"); return null; }
      const so = {};
      for (const k of sks) {
        const v = sm[k];
        if (!STATS_SITE_RE.test(k) || !Number.isInteger(v) || v < 0 || v > 255) { errors.push("stats:fq:sites:" + k); return null; }
        so[k] = v | 0;
      }
      if (sks.length) o.sites = so;
    }
    if (Object.keys(o).length) out.fq = o;
  }
  return out;
}
export function validateCustomPack(p) {
  const errors = [];
  if (!p || typeof p !== "object") return { ok: false, errors: ["not-object"] };
  if (p.customVersion !== CUSTOM_PACK_VERSION) errors.push("bad-version");
  if (typeof p.id !== "string" || !CUSTOM_ID_RE.test(p.id)) errors.push("bad-id");
  if (typeof p.name !== "string" || p.name.length === 0 || p.name.length > 80) errors.push("bad-name");
  if (typeof p.baseCrc !== "string" || !/^[0-9a-f]{8}$/i.test(p.baseCrc)) errors.push("bad-baseCrc");
  if (!Array.isArray(p.patches)) errors.push("bad-patches");
  else if (p.patches.length > MAX_PATCHES) errors.push("too-many-patches");
  const clean = [];
  let sites = undefined;
  let stats = undefined;
  if (errors.length === 0) {
    for (let i = 0; i < p.patches.length; i++) {
      const c = checkPatch(p.patches[i], i, errors);
      if (c) clean.push(c);
      if (errors.length > 8) { errors.push("..."); break; }
    }
    if (p.sites !== undefined) sites = checkSites(p.sites, errors);
    if (p.stats !== undefined) stats = checkStats(p.stats, errors);
  }
  if (errors.length) return { ok: false, errors: errors };
  return { ok: true, errors: [], clean: clean, sites: sites, stats: stats };
}
// Byte-run diff with small-gap coalescing (<16B equal gaps fold into the
// surrounding run to keep patch counts low). Pure; used by the editor save
// path for prg banks and by chr.js patch assembly for chr banks.
export function diffRuns(a, b) {
  const runs = [];
  let i = 0;
  while (i < a.length) {
    if (a[i] === b[i]) { i++; continue; }
    let j = i;
    while (j < a.length && a[j] !== b[j]) j++;
    // coalesce small equal gaps (<16B) to keep patch count low
    let k = j;
    while (k < a.length) {
      let eq = 0;
      while (k + eq < a.length && a[k + eq] === b[k + eq] && eq < 16) eq++;
      if (eq >= 16 || k + eq >= a.length) break;
      k += eq;
      while (k < a.length && a[k] !== b[k]) k++;
    }
    runs.push({ off: i, bytes: b.slice(i, k) });
    i = k;
  }
  return runs;
}
export function resolvedBytesCrc(prg, chr) {
  const all = new Uint8Array(8 * 16384 + 16 * 8192);
  for (let i = 0; i < 8; i++) all.set(prg[i], i * 16384);
  all.set(chr[0], 8 * 16384);
  let o = 8 * 16384;
  for (let j = 0; j < 16; j++) { all.set(chr[j], o); o += 8192; }
  return crc32Hex(all);
}
export function applyOverlay(stockPack, customPack) {
  const sv = validatePack(stockPack);
  if (!sv.ok) return { ok: false, errors: ["stock:" + sv.errors.join(" ")], pack: null };
  const cv = validateCustomPack(customPack);
  if (!cv.ok) return { ok: false, errors: cv.errors, pack: null };
  if (String(customPack.baseCrc).toLowerCase() !== String(stockPack.meta.crc32).toLowerCase())
    return { ok: false, errors: ["base-mismatch pack=" + customPack.baseCrc + " stock=" + stockPack.meta.crc32], pack: null };
  const prg = stockPack.prg.map(function (b) { return b.slice(); });
  const chr = stockPack.chr.map(function (b) { return b.slice(); });
  for (const c of cv.clean) {
    const bank = c.area === "prg" ? prg[c.bank] : chr[c.bank];
    bank.set(c.bytes, c.offset);
  }
  const crc = resolvedBytesCrc(prg, chr);
  return {
    ok: true, errors: [],
    pack: {
      meta: Object.assign({}, stockPack.meta),
      prg: prg, chr: chr,
      custom: { id: customPack.id, name: customPack.name, crc: crc, sites: cv.sites, stats: cv.stats }
    }
  };
}
export function packIdOf(pack) {
  return (pack && pack.custom && pack.custom.id) || "stock";
}
export function packCrcOf(pack) {
  if (pack && pack.custom && pack.custom.crc) return pack.custom.crc;
  if (pack && pack.meta && pack.meta.crc32) return String(pack.meta.crc32);
  return "unknown";
}
