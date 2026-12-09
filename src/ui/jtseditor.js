// JTS screen-record + CHR editor (table UI over src/pack/jtsscreens.js + CHR banks).
// DOM only inside open/close; pure helpers exported for headless tests.
import { parseScreens, serializeScreens, setScreenField, JTSS_B7, JTSS_B2, JTSS_B3, JTSS_B7_TABLES, JTSS_B2_OFF, JTSS_B2_COUNT, JTSS_B2F_OFF, JTSS_B2F_COUNT, JTSS_B3_OFF, JTSS_B3_COUNT, JTSS_KEYS } from "../pack/jtsscreens.js";
import { parseMapTable, serializeMapTable, setMapPtr, isSafeMapPtr, JTSMAP_BANK, JTSMAP_TBL_OFF, JTSMAP_COUNT, JTSMAP_STOCK } from "../pack/jtsmaps.js";
import { decodeTitleRows, decodeScreenRows, jtsScreenParams, jtsPayloadLoc, JTSSTR_PROBED_SCREENS } from "../pack/jtsstream.js";
import { parseJtsStats, jtsStatRowDescs, jtsStatKnobs, jtsStatsPatches, jtsStatsDocVals, JTS_STATS_DEF } from "../pack/jtsstats.js";
import { jtsChrRole, jtsChrBankLabel } from "../pack/jtschr.js";
import { decodeTile, encodeTile, chrPatchDescs, TILES_PER_BANK4K } from "../pack/chr.js";
import { chrBankBytes } from "../pack/tiles.js";
import { parseJtPal, serializeJtPal, setJtPalColor, jtPalRole, jtPalGet, jtPalSlotCount, jtPalStockByte, JTPAL_ORDER, JTPAL_B7, JTPAL_B1, JTPAL_B4, JTPAL_B7_OFF, JTPAL_STORY2_OFF, JTPAL_TITLE_BG1_OFF, JTPAL_TITLE_ROW0_OFF, JTPAL_TITLE_ROW1_OFF, JTPAL_SPARSE } from "../pack/jtspal.js";
import { parseSongs, songsPatches, setSongPtr, sharedGroups, JTSSONG_BANK, JTSSONG_COUNT } from "../pack/jtssongs.js";
import { makePatch, newCustomId, diffRuns } from "../pack/overlay.js";
import { saveCustomPack } from "../pack/store.js";
import { packIpsResult, downloadPackJson, downloadPackIps } from "../pack/exportdl.js";
import { chrImportBankLabel } from "./editor.js";
let api = null;
let S = null;
const JTS_UI_KEY = "jts-chr-ui";
export function snapJtsState(st) { return { entries: structuredClone(st.entries), chr: structuredClone(st.chr), pal: structuredClone(st.pal), songs: structuredClone(st.songs), maps: structuredClone(st.maps), stats: st.stats ? Object.assign({}, st.stats) : { hp: 15, lives: 3, dmg: -1, heal: 2, dmg4: 4 }, jtsData: st.jtsData ? st.jtsData.slice() : st.jtsData, jtsOff: st.jtsOff | 0, jtsRow: st.jtsRow | 0, jtsCol: st.jtsCol | 0, jtsScreen: st.jtsScreen | 0 }; }
export function restoreJtsState(st, snap) { st.entries = snap.entries; st.chr = snap.chr; st.pal = snap.pal; st.songs = snap.songs; st.maps = snap.maps; st.stats = (snap.stats) ? Object.assign({}, snap.stats) : { hp: 15, lives: 3, dmg: -1, heal: 2, dmg4: 4 }; st.jtsData = snap.jtsData ? snap.jtsData.slice() : snap.jtsData; st.jtsOff = snap.jtsOff | 0; st.jtsRow = snap.jtsRow | 0; st.jtsCol = snap.jtsCol | 0; st.jtsScreen = snap.jtsScreen | 0; }
function pushJtsHist(label) {
  if (!S) return;
  try { S.undo.push({ label, snap: snapJtsState(S) }); if (S.undo.length > 60) S.undo.shift(); S.redo.length = 0; S.chrStroke = null; } catch (e) {}
  updateJtsHistBtns();
}
function updateJtsHistBtns() {
  try {
    const u = el("jtsUndoBtn"); if (u) u.disabled = !(S && S.undo && S.undo.length);
    const r = el("jtsRedoBtn"); if (r) r.disabled = !(S && S.redo && S.redo.length);
  } catch (e) {}
}
export function undoJts() {
  if (!S || !S.undo.length) return false;
  try { S.redo.push(snapJtsState(S)); const h = S.undo.pop(); restoreJtsState(S, h.snap); S.chrStroke = null; } catch (e) { return false; }
  updateJtsHistBtns(); render(); return true;
}
export function redoJts() {
  if (!S || !S.redo.length) return false;
  try { S.undo.push({ label: "redo", snap: snapJtsState(S) }); const h = S.redo.pop(); restoreJtsState(S, h.snap); S.chrStroke = null; } catch (e) { return false; }
  updateJtsHistBtns(); render(); return true;
}
export function jtsFieldRoles() {
  return { d9da: "ZP D9/DA word (bank7 D27B table)", a3a3b: "ZP 3A/3B word (bank7 D291 table)", a3e3f: "ZP 3E/3F word (bank7 D2A7 table)", base: "level-stream base 40/41 (bank7 D2BD table)", c42: "ZP 42/43 word (bank7 D2D3 table)", p54: "bank2 stream ptr 54/55", p44: "bank3 stream ptr 44/45", p46: "bank2 ptr 46/47 (entry-1 921C, vectors lifted)" };
}
function saveJtsUi() { try { if (S) localStorage.setItem(JTS_UI_KEY, JSON.stringify({ bank: S.chrBank, tile: S.chrTile, ink: S.chrInk })); } catch (e) {} }
function loadJtsUi() { try { const u = JSON.parse(localStorage.getItem(JTS_UI_KEY) || "{}"); if (u && S) { if ((u.bank | 0) >= 0 && (u.bank | 0) < 32) S.chrBank = u.bank | 0; if ((u.tile | 0) >= 0 && (u.tile | 0) < 256) S.chrTile = u.tile | 0; if (u.ink >= 0 && u.ink <= 3) S.chrInk = u.ink; } } catch (e) {} }
function jtsStroke(b, t) { if (!S) return; const k = b + ":" + t; if (S.chrStroke !== k) { pushJtsHist("chr"); S.chrStroke = k; } }

function el(id) { return document.getElementById(id); }
export const JTS_P46_READONLY = false;
function say(m) { const st = el("jtsEdStatus"); if (st) st.textContent = m; try { api.log("jtseditor: " + m); } catch (e) {} }
export function screenRowDescs(entries) {
  return entries.map((e) => ({ index: e.index, d9da: e.d9da, a3a3b: e.a3a3b, a3e3f: e.a3e3f, base: e.base, c42: e.c42, p54: e.p54, p44: e.p44, p46: e.p46 }));
}
export function screensPatches(stock, ser) {
  const out = [];
  const put = (bank, baseOff, ref, cur) => {
    const r = ref.slice(baseOff, baseOff + cur.length);
    for (const run of diffRuns(r, cur)) out.push({ bank, off: baseOff + run.off, bytes: run.bytes });
  };
  put(JTSS_B7, JTSS_B7_TABLES[0].off, stock.b7, ser.b7);
  put(JTSS_B2, JTSS_B2_OFF, stock.b2, ser.b2);
  put(JTSS_B2, JTSS_B2F_OFF, stock.b2, ser.b2f);
  put(JTSS_B3, JTSS_B3_OFF, stock.b3, ser.b3);
  return out;
}
export function jtsMapRowDescs(entries) {
  return entries.map(function(e) { return { index: e.index, ptr: e.ptr, off: e.off }; });
}
export function jtsMapsPatches(stockBank4, editedEntries) {
  var ser = serializeMapTable(editedEntries);
  var ref = stockBank4.slice(JTSMAP_TBL_OFF, JTSMAP_TBL_OFF + ser.length);
  var out = [];
  for (var run of diffRuns(ref, ser)) out.push({ bank: JTSMAP_BANK, off: JTSMAP_TBL_OFF + run.off, bytes: run.bytes });
  return out;
}
export function jtsBank0Patches(stockBank0, edited) {
  var out = [];
  if (!(edited instanceof Uint8Array) || edited.length !== 16384) return out;
  if (!(stockBank0 instanceof Uint8Array) || stockBank0.length !== 16384) return out;
  for (var run of diffRuns(stockBank0, edited)) out.push({ bank: 0, off: run.off, bytes: run.bytes });
  return out;
}
function jtsCurScreenIdx() { var i = S ? (S.jtsScreen | 0) : 0; if (!(i >= 0 && i < 5)) i = 0; return i; }
function jtsCurParams() { try { if (!S || !S.jtsData || !S.entries) return null; var e = S.entries[jtsCurScreenIdx()]; if (!e) return null; var P = jtsScreenParams(S.jtsData, e); if (P && P.se >= 32768 && P.se < 49152) return P; } catch (err) {} return null; }
function renderJtsMapDec() {
  var cv = el("jtsMapDec");
  var info = el("jtsMapsDecInfo");
  if (!cv) return;
  if (!S || !S.jtsData || !S.stock || !S.baseChr) { if (info) info.textContent = "decoded view needs stock ROM"; return; }
  var P0 = jtsCurParams();
  var si0 = jtsCurScreenIdx();
  var dec = P0 ? decodeScreenRows(S.jtsData, P0) : decodeTitleRows(S.jtsData);
  if (!dec || !dec.ok) { if (info) info.textContent = "decode failed: " + ((dec && dec.errors.join(" ")) || "?"); return; }
  var chr0 = null;
  try { chr0 = chrBankBytes(S.baseChr, 0); } catch (e) { chr0 = null; }
  cv.width = 256; cv.height = 240;
  var ctx = cv.getContext("2d");
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, 256, 240);
  for (var r = 0; r < 30; r++) {
    var row = dec.rows[r];
    for (var c = 0; c < 32; c++) {
      var t = row[c] & 255;
      if (chr0) {
        var px = decodeTile(chr0, t * 16);
        var tx = c * 8, ty = r * 8;
        for (var y = 0; y < 8; y++) for (var x = 0; x < 8; x++) {
          var g = px[y * 8 + x] & 3;
          var v = g === 0 ? 0 : (g === 1 ? 85 : (g === 2 ? 170 : 255));
          ctx.fillStyle = "rgb(" + v + "," + v + "," + v + ")";
          ctx.fillRect(tx + x, ty + y, 1, 1);
        }
      } else {
        ctx.fillStyle = "rgb(" + t + "," + t + "," + t + ")";
        ctx.fillRect(c * 8, r * 8, 8, 8);
      }
    }
  }
  var sr = (S.jtsRow | 0), sc = (S.jtsCol | 0);
  if (sr >= 0 && sr < 30 && sc >= 0 && sc < 32) {
    ctx.strokeStyle = "#ff0"; ctx.lineWidth = 2;
    ctx.strokeRect(sc * 8 - 1, sr * 8 - 1, 10, 10);
  }
  if (info) info.textContent = "screen " + si0 + " decoded 32x30 (CHR0 grayscale; bank0 live; entries 0-4; yellow = selected cell)";
}
function jtsMapDecPick(ev) {
  if (!S || !S.jtsData) return;
  var cv = el("jtsMapDec");
  if (!cv) return;
  var r;
  try { r = cv.getBoundingClientRect(); } catch (e) { return; }
  if (!r || !r.width || !r.height) return;
  var c = Math.floor((ev.clientX - r.left) / r.width * 32);
  var rr = Math.floor((ev.clientY - r.top) / r.height * 30);
  if (c < 0 || c > 31 || rr < 0 || rr > 29) return;
  S.jtsRow = rr; S.jtsCol = c;
  var loc = null;
  try { loc = jtsPayloadLoc(S.jtsData, rr, c, jtsCurParams()); } catch (e) {}
  if (loc) S.jtsOff = loc.winOff;
  say("screen " + jtsCurScreenIdx() + " r" + rr + " c" + c + (loc ? (" bank0 0x" + loc.winOff.toString(16)) : ""));
  renderJtsMaps();
}
function jtsMapSetFromInputs() {
  if (!S || !S.jtsData) return;
  var offEl = el("jtsMapOff");
  var valEl = el("jtsMapVal");
  var off = offEl ? parseInt(String(offEl.value).trim(), 16) : NaN;
  var v = valEl ? parseInt(String(valEl.value).trim(), 16) : NaN;
  if (!(off >= 0 && off < 16384)) { say("bank0 off range 0000-3fff"); renderJtsMaps(); return; }
  if (!(v >= 0 && v <= 255)) { say("val range 00-ff"); renderJtsMaps(); return; }
  if ((S.jtsData[off] & 255) === v) { S.jtsOff = off; renderJtsMaps(); return; }
  pushJtsHist("maps-bank0");
  S.jtsData[off] = v;
  S.jtsOff = off;
  var found = null;
  try {
    for (var rr = 0; rr < 30 && !found; rr++) for (var cc = 0; cc < 32; cc++) {
      var loc = jtsPayloadLoc(S.jtsData, rr, cc, jtsCurParams());
      if (loc && loc.winOff === off) { found = { r: rr, c: cc }; break; }
    }
  } catch (e) {}
  if (found) { S.jtsRow = found.r; S.jtsCol = found.c; }
  renderJtsMaps();
  say("bank0 0x" + off.toString(16) + " = 0x" + ("0" + v.toString(16)).slice(-2));
}
export function jtsChrPatches(stockChr, baseChr, chrEdits) {
  const out = [];
  for (const d of chrPatchDescs(stockChr, baseChr, chrEdits)) out.push({ bank: d.bank, off: d.offset, bytes: d.bytes });
  return out;
}
export function jtsChrEditsFromBank(srcBankBytes) {
  const out = {};
  for (let t = 0; t < TILES_PER_BANK4K; t++) out[t] = decodeTile(srcBankBytes, t * 16);
  return out;
}
function hex4(v) { v = v & 65535; let s = v.toString(16); while (s.length < 4) s = "0" + s; return s; }
function grayCss(v) { const g = [0, 85, 170, 255][v & 3]; return "rgb(" + g + "," + g + "," + g + ")"; }
function jtsChrBankView(b4) {
  let bytes = chrBankBytes(S.baseChr, b4);
  const ov = S.chr[b4];
  if (ov) {
    bytes = bytes.slice();
    for (const t of Object.keys(ov)) bytes.set(encodeTile(ov[t]), (t | 0) * 16);
  }
  return bytes;
}
function jtsChrTilePx(b4, tile) {
  const ov = S.chr[b4];
  if (ov && ov[tile]) return ov[tile];
  return decodeTile(chrBankBytes(S.baseChr, b4), tile * 16);
}
function setJtsChrPx(b4, tile, px) {
  if (!S.chr[b4]) S.chr[b4] = {};
  S.chr[b4][tile] = px;
}
function render() {
  const tbl = el("jtsScreenTbl");
  if (tbl) {
    while (tbl.firstChild) tbl.removeChild(tbl.firstChild);
    const head = document.createElement("tr");
    const JR = jtsFieldRoles();
    for (const h of ["entry"].concat(JTSS_KEYS)) { const th = document.createElement("th"); th.textContent = h; if (h !== "entry" && JR[h]) th.title = JR[h]; head.appendChild(th); }
    tbl.appendChild(head);
    for (const e of S.entries) {
      const tr = document.createElement("tr");
      const c0 = document.createElement("td"); c0.textContent = String(e.index); tr.appendChild(c0);
      for (const k of JTSS_KEYS) {

        const td = document.createElement("td");
        if (e[k] === null) { td.textContent = "-"; }
        else {
          const inp = document.createElement("input");
          inp.type = "text"; inp.size = 4; inp.value = hex4(e[k]); inp.style.width = "56px";
          inp.onchange = () => {
            const v = parseInt(inp.value, 16);
            if (!(v >= 0 && v <= 65535)) { inp.value = hex4(e[k]); say("range 0000-ffff"); return; }
            pushJtsHist("screen");
            if (!setScreenField(S.entries, e.index, k, v)) { try { S.undo.pop(); } catch (e2) {} updateJtsHistBtns(); inp.value = hex4(e[k]); say("refused"); }
          };
          td.appendChild(inp);
        }
        tr.appendChild(td);
      }
      tbl.appendChild(tr);
    }
    const info = el("jtsScreenInfo");
    if (info) info.textContent = S.entries.length + " entries (bank7/2/3; bank2 off-10+ untouched)";
  }
  renderJtsMaps();
  renderJtsStats();
  renderJtsChr();
  renderJtsPal();
  renderJtsSongs();
  updateJtsHistBtns();
}
function renderJtsMaps() {
  var tbl = el("jtsMapsTbl");
  if (!tbl || !S || !S.maps) return;
  while (tbl.firstChild) tbl.removeChild(tbl.firstChild);
  var head = document.createElement("tr");
  for (var hi = 0; hi < 3; hi++) { var th = document.createElement("th"); th.textContent = ["entry", "ptr", "off"][hi]; head.appendChild(th); }
  tbl.appendChild(head);
  for (var i = 0; i < S.maps.length; i++) {
    (function (e) {
      var tr = document.createElement("tr");
      var c0 = document.createElement("td"); c0.textContent = String(e.index); tr.appendChild(c0);
      var td = document.createElement("td");
      var inp = document.createElement("input");
      inp.type = "text"; inp.size = 6; inp.value = hex4(e.ptr); inp.style.width = "64px";
      inp.onchange = function () {
        var v = parseInt(inp.value, 16);
        if (!(v >= 0 && v <= 65535)) { inp.value = hex4(e.ptr); say("range 0000-ffff"); return; }
        if (!isSafeMapPtr(v)) { inp.value = hex4(e.ptr); say("range 8000-bfff"); return; }
        pushJtsHist("maps");
        setMapPtr(S.maps, e.index, v);
        renderJtsMaps();
      };
      td.appendChild(inp); tr.appendChild(td);
      var c2 = document.createElement("td"); c2.textContent = "0x" + e.off.toString(16); tr.appendChild(c2);
      tbl.appendChild(tr);
    })(S.maps[i]);
  }
  var info = el("jtsMapsInfo");
  if (info) info.textContent = "stream-program screens 0-4 (bank0 live): 30 rows bottom-up NT0 + NT1 mirror; one record byte feeds two rows; click decoded canvas selects source; set byte edits bank0; save writes prg bank0 patches.";
  try {
    var ssel = el("jtsScreenSel");
    if (ssel) {
      var cur = jtsCurScreenIdx();
      if (ssel.options.length !== 5) { ssel.innerHTML = ""; for (var si = 0; si < 5; si++) { var op = document.createElement("option"); op.value = String(si); op.textContent = si === 0 ? "0 title" : String(si); ssel.appendChild(op); } }
      ssel.value = String(cur);
      if (typeof ssel.onchange !== "function") ssel.onchange = function () { var v = parseInt(ssel.value, 10); if (!(v >= 0 && v < 5)) v = 0; S.jtsScreen = v; renderJtsMaps(); };
    }
  } catch (e2) {}
  try {
    var _off = el("jtsMapOff"); if (_off && document.activeElement !== _off) _off.value = "0x" + ((S.jtsOff | 0) & 16384 - 1).toString(16);
    var _val = el("jtsMapVal"); if (_val && S.jtsData && document.activeElement !== _val) _val.value = ("0" + (S.jtsData[(S.jtsOff | 0) & 16383] & 255).toString(16)).slice(-2);
    var _si = el("jtsMapSelInfo"); if (_si && S.jtsData) { var _loc = null; try { _loc = jtsPayloadLoc(S.jtsData, S.jtsRow | 0, S.jtsCol | 0, jtsCurParams()); } catch (e) {} _si.textContent = "r" + (S.jtsRow | 0) + " c" + (S.jtsCol | 0) + " bank0 0x" + (((S.jtsOff | 0) & 16383).toString(16)) + (_loc ? (" cmd 0x" + ("0" + (_loc.cmd & 255).toString(16)).slice(-2) + " win 0x" + _loc.win.toString(16) + " y" + _loc.y + " mate r" + _loc.mateRow) : ""); }
  } catch (e) {}
  try { renderJtsMapDec(); } catch (e) { var _di = el("jtsMapsDecInfo"); if (_di) _di.textContent = "decoded view error: " + ((e && e.message) || e); }
}
function renderJtsStats() {
  var tbl = el("jtsStatsTbl");
  if (!tbl || !S || !S.stock) return;
  if (!S.stats) S.stats = { hp: 15, lives: 3, dmg: -1, heal: 2, dmg4: 4 };
  while (tbl.firstChild) tbl.removeChild(tbl.firstChild);
  var head = document.createElement("tr");
  var hh = ["bank", "off", "cls", "val", "fx", "note"];
  for (var hi = 0; hi < hh.length; hi++) { var th = document.createElement("th"); th.textContent = hh[hi]; head.appendChild(th); }
  tbl.appendChild(head);
  var knobs = jtsStatKnobs();
  for (var ki = 0; ki < knobs.length; ki++) {
    (function (k) {
      var tr = document.createElement("tr");
      var c0 = document.createElement("td"); c0.textContent = "-"; tr.appendChild(c0);
      var c1 = document.createElement("td"); c1.textContent = "-"; tr.appendChild(c1);
      var c2 = document.createElement("td"); c2.textContent = k.key; tr.appendChild(c2);
      var c3 = document.createElement("td");
      var inp = document.createElement("input");
      inp.type = "text"; inp.size = 5; inp.value = String(S.stats[k.key]); inp.style.width = "64px";
      if (S.stats[k.key] !== k.def) inp.style.background = "#243";
      inp.onchange = function () {
        var v = parseInt(inp.value, 10);
        if (!(v >= k.min && v <= k.max)) { inp.value = String(S.stats[k.key]); say("range " + k.min + ".." + k.max); return; }
        pushJtsHist("stats");
        S.stats[k.key] = v;
        inp.style.background = (v !== k.def) ? "#243" : "";
        renderJtsStatsInfo();
      };
      c3.appendChild(inp); tr.appendChild(c3);
      var c4 = document.createElement("td"); c4.textContent = k.effect; tr.appendChild(c4);
      var c5 = document.createElement("td"); c5.textContent = k.label + " (stock " + k.def + "; " + k.note + ")"; tr.appendChild(c5);
      tbl.appendChild(tr);
    })(knobs[ki]);
  }
  var rows = jtsStatRowDescs();
  for (var ri = 0; ri < rows.length; ri++) {
    (function (r) {
      var tr = document.createElement("tr");
      var c0 = document.createElement("td"); c0.textContent = "b" + r.bank; tr.appendChild(c0);
      var c1 = document.createElement("td"); c1.textContent = "0x" + r.rel.toString(16); tr.appendChild(c1);
      var c2 = document.createElement("td"); c2.textContent = r.cls; tr.appendChild(c2);
      var c3 = document.createElement("td"); c3.textContent = (r.val === null || r.val === undefined) ? "-" : ("$" + r.val.toString(16)); tr.appendChild(c3);
      var c4 = document.createElement("td"); c4.textContent = r.effect || "-"; tr.appendChild(c4);
      var c5 = document.createElement("td"); c5.textContent = r.note; tr.appendChild(c5);
      tbl.appendChild(tr);
    })(rows[ri]);
  }
  renderJtsStatsInfo();
}
function renderJtsStatsInfo() {
  var info = el("jtsStatsInfo");
  if (!info || !S || !S.stock) return;
  var q = null;
  try { q = parseJtsStats(S.stock.prg); } catch (e) { q = { ok: false, errors: [String((e && e.message) || e)] }; }
  info.textContent = "hp=" + S.stats.hp + " lives=" + S.stats.lives + " dmg=" + S.stats.dmg + " heal=" + S.stats.heal + " dmg4=" + S.stats.dmg4 + " (" + (q && q.ok ? "verified vs loaded ROM" : "MISMATCH " + ((q && q.errors.join(" ")) || "?")) + "; live = wasm override now, rom-only = ROM bytes for Mesen/HW/future lifts; starts from stock)";
}
function renderJtsChr() {
  if (!S) return;
  const sel = el("jtsChrBank");
  if (sel) {
    if (sel.options.length !== 32) {
      sel.innerHTML = "";
      for (let b = 0; b < 32; b++) {
        const o = document.createElement("option");
        o.value = String(b);
        o.textContent = jtsChrBankLabel(b);
        sel.appendChild(o);
      }
    }
    sel.value = String(S.chrBank);
  }
  const info = el("jtsChrInfo");
  if (info) {
    const n = S.chr[S.chrBank] ? Object.keys(S.chr[S.chrBank]).length : 0;
    info.textContent = jtsChrRole(S.chrBank) + " | editing tile " + S.chrTile + (n ? " (" + n + " tile(s) edited)" : "");
  }
  const grid = el("jtsChrGrid");
  if (grid) {
    grid.width = 128; grid.height = 128;
    grid.style.width = "512px"; grid.style.height = "512px";
    const ctx = grid.getContext("2d");
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, 128, 128);
    for (let t = 0; t < TILES_PER_BANK4K; t++) {
      const px = jtsChrTilePx(S.chrBank, t);
      const tx = (t % 16) * 8, ty = Math.floor(t / 16) * 8;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        ctx.fillStyle = grayCss(px[y * 8 + x]);
        ctx.fillRect(tx + x, ty + y, 1, 1);
      }
    }
    ctx.strokeStyle = "#ff0"; ctx.lineWidth = 2;
    ctx.strokeRect((S.chrTile % 16) * 8 + 1, Math.floor(S.chrTile / 16) * 8 + 1, 6, 6);
  }
  const big = el("jtsChrTile");
  if (big) {
    const ctx = big.getContext("2d");
    const px = jtsChrTilePx(S.chrBank, S.chrTile);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      ctx.fillStyle = grayCss(px[y * 8 + x]);
      ctx.fillRect(x * 16, y * 16, 16, 16);
    }
    ctx.strokeStyle = "#444"; ctx.lineWidth = 1;
    for (let i = 0; i <= 8; i++) {
      ctx.beginPath(); ctx.moveTo(i * 16 + 0.5, 0); ctx.lineTo(i * 16 + 0.5, 128); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * 16 + 0.5); ctx.lineTo(128, i * 16 + 0.5); ctx.stroke();
    }
  }
  const inks = el("jtsChrInk");
  if (inks) {
    inks.innerHTML = "";
    for (let v = 0; v < 4; v++) {
      const b = document.createElement("button");
      b.textContent = String(v);
      b.title = "ink " + v;
      b.style.cssText = "width:36px;height:28px;margin:1px;background:" + grayCss(v) + ";color:#fff;border:" + (S.chrInk === v ? "3px solid #ff0" : "1px solid #666");
      b.addEventListener("click", () => { S.chrInk = v; saveJtsUi(); renderJtsChr(); });
      inks.appendChild(b);
    }
  }
}
function jtsChrGridPick(ev) {
  const grid = el("jtsChrGrid");
  if (!grid || !S) return;
  const r = grid.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const tx = Math.floor((ev.clientX - r.left) / r.width * 16);
  const ty = Math.floor((ev.clientY - r.top) / r.height * 16);
  if (tx < 0 || ty < 0 || tx > 15 || ty > 15) return;
  S.chrTile = ty * 16 + tx;
  saveJtsUi();
  say("chr bank " + S.chrBank + " tile " + S.chrTile);
  renderJtsChr();
  updateJtsHistBtns();
}
function jtsChrTilePaint(ev) {
  const big = el("jtsChrTile");
  if (!big || !S) return;
  const r = big.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const px = Math.floor((ev.clientX - r.left) / r.width * 8);
  const py = Math.floor((ev.clientY - r.top) / r.height * 8);
  if (px < 0 || py < 0 || px > 7 || py > 7) return;
  jtsStroke(S.chrBank, S.chrTile);
  const cur = jtsChrTilePx(S.chrBank, S.chrTile).slice();
  cur[py * 8 + px] = S.chrInk;
  setJtsChrPx(S.chrBank, S.chrTile, cur);
  renderJtsChr();
  updateJtsHistBtns();
}
export function buildJtsDoc(stock, entries, chr, baseChr, name, pal, songs, maps, stats, jtsData) {
  if (!stock) throw new Error("no stock pack (pick a ROM first)");
  const ser = serializeScreens({ entries: entries });
  const b7 = stock.prg[JTSS_B7], b2 = stock.prg[JTSS_B2], b3 = stock.prg[JTSS_B3];
  const runs = screensPatches({ b7: b7, b2: b2, b3: b3 }, ser);
  const patches = runs.map((r) => makePatch("prg", r.bank, r.off, r.bytes));
  for (const d of chrPatchDescs(stock.chr, baseChr, chr)) patches.push(makePatch("chr", d.bank, d.offset, d.bytes));
  if (pal) { for (const r of jtsPalPatches({ b1: stock.prg[JTPAL_B1], b4: stock.prg[JTPAL_B4], b7: stock.prg[JTPAL_B7] }, pal)) patches.push(makePatch("prg", r.bank, r.off, r.bytes)); }
  if (songs && songs.ok) { for (const r of songsPatches(stock.prg[JTSSONG_BANK], songs)) patches.push(makePatch("prg", r.bank, r.off, r.bytes)); }
  if (maps) { for (const r of jtsMapsPatches(stock.prg[JTSMAP_BANK], maps)) patches.push(makePatch("prg", r.bank, r.off, r.bytes)); }
  if (jtsData && stock.prg[0]) { for (const r of jtsBank0Patches(stock.prg[0], jtsData)) patches.push(makePatch("prg", r.bank, r.off, r.bytes)); }
  if (stats) { for (const r of jtsStatsPatches(stock.prg, stats)) patches.push(makePatch("prg", r.bank, r.off, r.bytes)); }
  const id = newCustomId();
  const statVals = jtsStatsDocVals(stats);
  const doc = { customVersion: 1, id: id, name: name, baseCrc: stock.meta.crc32, patches: patches, editorVersion: "jtsc6", builtAt: new Date().toISOString() };
  if (statVals.hp !== undefined || statVals.lives !== undefined || statVals.dmg !== undefined || statVals.heal !== undefined) doc.stats = { jts: statVals };
  return doc;
}
async function saveAsPack() {
  const nameEl = el("jtsPackName");
  const name = ((nameEl && nameEl.value) || "").trim().slice(0, 80) || ("jts-screens-" + Date.now().toString(36));
  try {
    const doc = buildJtsDoc(S.stock, S.entries, S.chr, S.baseChr, name, S.pal, S.songs, S.maps, S.stats, S.jtsData);
    if (!doc.patches.length && !doc.stats) { say("no changes to save"); return; }
    await saveCustomPack(doc);
    try { await api.refreshPacks(); } catch (e) {}
    try { if (api.setPack) api.setPack(doc.id); } catch (e2) {}
    say("saved pack " + name + " [" + doc.id + "] (" + doc.patches.length + " patches, now active)");
  } catch (e) { say("save failed: " + String((e && e.message) || e).slice(0, 120)); }
}
// ---- BM-parity: tabs, export slash IPS, cross-game CHR import ----
const JTS_TABS = [
  { id: "screens", label: "screens" },
  { id: "maps", label: "maps" },
  { id: "stats", label: "stats" },
  { id: "chr", label: "CHR" },
  { id: "pal", label: "Palette" },
  { id: "sound", label: "Sound" }
];
const JTS_TAB_KEY = "jts-editor-tab";
function setJtsTab(id) {
  if (!JTS_TABS.some(function (t) { return t.id === id; })) id = "screens";
  try { localStorage.setItem(JTS_TAB_KEY, id); } catch (e) {}
  const secs = { screens: el("jtsSecScreens"), maps: el("jtsSecMaps"), stats: el("jtsSecStats"), chr: el("jtsSecChr"), pal: el("jtsSecPal"), sound: el("jtsSecSound") };
  for (const t of JTS_TABS) { const s = secs[t.id]; if (s) s.hidden = (t.id !== id); }
  const bar = el("jtsTabBar");
  if (bar) {
    for (const b of Array.from(bar.querySelectorAll("[data-jts-tab-btn]"))) {
      const on = b.dataset.jtsTabBtn === id;
      b.style.fontWeight = on ? "bold" : "";
      b.style.background = on ? "#246" : "";
    }
  }
}
function buildJtsTabs() {
  const ctn = el("jtsEditorCtn");
  if (!ctn || el("jtsTabBar")) return;
  const bar = document.createElement("div");
  bar.id = "jtsTabBar";
  bar.style.cssText = "display:flex;flex-wrap:wrap;gap:4px;margin:6px 0;";
  const h3 = ctn.querySelector("h3");
  if (h3 && h3.nextSibling) ctn.insertBefore(bar, h3.nextSibling);
  else ctn.insertBefore(bar, ctn.firstChild);
  for (const t of JTS_TABS) {
    const b = document.createElement("button");
    b.textContent = t.label;
    b.dataset.jtsTabBtn = t.id;
    b.addEventListener("click", function () { setJtsTab(t.id); });
    bar.appendChild(b);
  }
}
function loadJtsTab() {
  let v = null;
  try { v = localStorage.getItem(JTS_TAB_KEY); } catch (e) {}
  setJtsTab(v || "screens");
}
function jtsDocName() {
  const nameEl = el("jtsPackName");
  return ((nameEl && nameEl.value) || "").trim().slice(0, 80) || ("jts-screens-" + Date.now().toString(36));
}
async function exportJtsJson() {
  try {
    if (!S || !S.stock) throw new Error("no stock pack (pick a ROM first)");
    const doc = buildJtsDoc(S.stock, S.entries, S.chr, S.baseChr, jtsDocName(), S.pal, S.songs, S.maps, S.stats, S.jtsData);
    if (!doc.patches.length && !doc.stats) { say("no changes to export"); return; }
    await downloadPackJson(api, doc, "jts-pack");
    say("exported json " + doc.id);
  } catch (e) { say("export failed: " + String((e && e.message) || e).slice(0, 120)); }
}
async function exportJtsIps() {
  try {
    if (!S || !S.stock) throw new Error("no stock pack (pick a ROM first)");
    const doc = buildJtsDoc(S.stock, S.entries, S.chr, S.baseChr, jtsDocName(), S.pal, S.songs, S.maps, S.stats, S.jtsData);
    const r = await downloadPackIps(api, doc, "jts-pack");
    if (!r.ok) { say("ips export rejected: " + r.errors.join(" ")); return; }
    if (r.note) say("ips note: " + r.note);
    else say("ips exported (" + r.count + " patches, " + r.bytes.length + "B)");
  } catch (e) { say("ips export failed: " + String((e && e.message) || e).slice(0, 120)); }
}
async function jtsImpSourceChr(game) {
  if (game === "jts") return S ? S.baseChr : null;
  try {
    if (!api || !api.loadStock) return null;
    const p = await api.loadStock(game);
    return (p && p.chr) ? p.chr : null;
  } catch (e) { return null; }
}
async function renderJtsImpPrev() {
  const pv = el("jtsChrImpPrev"), info = el("jtsChrImpInfo");
  const gs = el("jtsImpGame"), bs = el("jtsImpBank");
  if (!pv) return;
  if (bs && bs.options.length !== 32) {
    bs.innerHTML = "";
    for (let b = 0; b < 32; b++) {
      const o = document.createElement("option");
      o.value = String(b);
      o.textContent = "bank " + b;
      bs.appendChild(o);
    }
  }
  const g = gs ? (gs.value || "bm") : "bm";
  const b = bs ? (bs.value | 0) : 0;
  let srcBytes = null;
  try { srcBytes = await jtsImpSourceChr(g); } catch (e) { srcBytes = null; }
  const ctx = pv.getContext("2d");
  if (!srcBytes) {
    if (info) info.textContent = g === "jts" ? "no active pack" : ("no " + g.toUpperCase() + " ROM: pick it on the play page first");
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, 128, 128);
    return;
  }
  const bytes = chrBankBytes(srcBytes, b);
  if (!bytes) {
    if (info) info.textContent = "no bank bytes";
    return;
  }
  pv.width = 128; pv.height = 128;
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, 128, 128);
  for (let ti = 0; ti < TILES_PER_BANK4K; ti++) {
    const px = decodeTile(bytes, ti * 16);
    const tx = (ti % 16) * 8, ty = Math.floor(ti / 16) * 8;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      ctx.fillStyle = grayCss(px[y * 8 + x]);
      ctx.fillRect(tx + x, ty + y, 1, 1);
    }
  }
  if (info) info.textContent = chrImportBankLabel(g, b) + " preview";
}
async function doJtsChrImport() {
  const gs = el("jtsImpGame"), bs = el("jtsImpBank");
  const info = el("jtsChrImpInfo");
  const g = gs ? (gs.value || "bm") : "bm";
  const sb = bs ? (bs.value | 0) : 0;
  const dest = S ? (S.chrBank | 0) : 0;
  let srcBytes = null;
  try { srcBytes = await jtsImpSourceChr(g); } catch (e) { srcBytes = null; }
  if (!srcBytes) {
    if (info) info.textContent = "import failed: no source (" + g + ")";
    return;
  }
  const bytes = chrBankBytes(srcBytes, sb);
  if (!bytes) {
    if (info) info.textContent = "import failed: no bank bytes";
    return;
  }
  pushJtsHist("chr import " + g + " " + sb + "->" + dest);
  S.chr[dest] = jtsChrEditsFromBank(bytes);
  render();
  renderJtsImpPrev();
  if (info) info.textContent = "imported " + g.toUpperCase() + " bank " + sb + " -> bank " + dest;
}
export async function openJTSEditor(a, opts) {
  api = a;
  const game = (opts && opts.game) || "jts";
  const stock = await api.loadStock(game);
  if (!stock) { say("Pick a ROM on the play page first - the editor needs the stock pack."); return false; }
  const parsed = parseScreens(stock.prg[JTSS_B2], stock.prg[JTSS_B3], stock.prg[JTSS_B7]);
  if (!parsed.ok) { say("parse failed: " + parsed.errors.join(" ")); return false; }
  let baseChr = stock.chr;
  try {
    if (api.ensurePack) {
      const act = await api.ensurePack();
      if (act && act.meta && act.meta.crc32 === stock.meta.crc32 && act.chr) baseChr = act.chr;
    }
  } catch (e) {}
  try { const cc = document.getElementById("jtsEditorCtn"); if (cc) cc.hidden = false; } catch (e) {}
  S = { stock, baseChr, entries: parsed.entries, chr: {}, chrBank: 0, chrTile: 0, chrInk: 3, pal: null, songs: null, maps: parseMapTable(stock.prg[4]).entries, stats: { hp: 15, lives: 3, dmg: -1, heal: 2, dmg4: 4 }, jtsData: (stock.prg && stock.prg[0]) ? stock.prg[0].slice() : null, jtsOff: 0x61A, jtsRow: 0, jtsCol: 0, jtsScreen: 0 };
  try { const palParsed = parseJtPal(stock.prg[JTPAL_B1], stock.prg[JTPAL_B4], stock.prg[JTPAL_B7]); if (palParsed.ok) S.pal = palParsed.tables; } catch (e) {}
  try { const sngParsed = parseSongs(stock.prg[JTSSONG_BANK]); if (sngParsed.ok) S.songs = sngParsed; } catch (e) {}
  S.undo = []; S.redo = []; S.chrStroke = null;
  loadJtsUi();
  render();
  const sv = el("jtsSaveBtn");
  if (sv) sv.onclick = saveAsPack;
  const jx = el("jtsExportBtn");
  if (jx) jx.onclick = () => { exportJtsJson(); };
  const ji = el("jtsIpsBtn");
  if (ji) ji.onclick = () => { exportJtsIps(); };
  buildJtsTabs();
  loadJtsTab();
  const ig = el("jtsImpGame");
  if (ig) ig.onchange = () => { renderJtsImpPrev(); };
  const ib = el("jtsImpBank");
  if (ib) ib.onchange = () => { renderJtsImpPrev(); };
  const ic = el("jtsChrImpBtn");
  if (ic) ic.onclick = () => { doJtsChrImport(); };
  renderJtsImpPrev();
  const md = el("jtsMapDec");
  if (md) { md.onpointerdown = jtsMapDecPick; md.style.touchAction = "none"; md.style.cursor = "crosshair"; }
  const msb = el("jtsMapSetBtn");
  if (msb) msb.onclick = () => { jtsMapSetFromInputs(); };
  const ju = el("jtsUndoBtn");
  if (ju) ju.onclick = () => { if (undoJts()) say("undo"); else say("nothing to undo"); };
  const jr = el("jtsRedoBtn");
  if (jr) jr.onclick = () => { if (redoJts()) say("redo"); else say("nothing to redo"); };
  const rs = el("jtsResetBtn");
  if (rs) rs.onclick = () => {
    const q = parseScreens(stock.prg[JTSS_B2], stock.prg[JTSS_B3], stock.prg[JTSS_B7]);
    if (q.ok) { S.entries = q.entries; S.maps = parseMapTable(stock.prg[4]).entries; S.chr = {}; S.pal = null; try { const qp = parseJtPal(stock.prg[JTPAL_B1], stock.prg[JTPAL_B4], stock.prg[JTPAL_B7]); if (qp.ok) S.pal = qp.tables; } catch (e) {} S.songs = null; try { const qs = parseSongs(stock.prg[JTSSONG_BANK]); if (qs.ok) S.songs = qs; } catch (e) {} S.stats = { hp: 15, lives: 3, dmg: -1, heal: 2, dmg4: 4 }; S.jtsData = (stock.prg && stock.prg[0]) ? stock.prg[0].slice() : null; S.jtsOff = 0x61A; S.jtsRow = 0; S.jtsCol = 0; S.jtsScreen = 0; S.undo = []; S.redo = []; S.chrStroke = null; render(); say("reset to stock"); }
  };
  const cbs = el("jtsChrBank");
  if (cbs) cbs.onchange = () => { S.chrBank = cbs.value | 0; S.chrTile = 0; saveJtsUi(); renderJtsChr(); };
  const grid = el("jtsChrGrid");
  if (grid) { grid.onpointerdown = jtsChrGridPick; grid.style.touchAction = "none"; }
  const big = el("jtsChrTile");
  if (big) {
    big.onpointerdown = (ev) => { if (ev.cancelable) ev.preventDefault(); jtsChrTilePaint(ev); };
    big.onpointerup = () => { if (S) S.chrStroke = null; };
    big.onpointercancel = () => { if (S) S.chrStroke = null; };
    big.onpointerleave = () => { if (S) S.chrStroke = null; };
    big.style.touchAction = "none";
  }
  say("loaded " + parsed.entries.length + " screen entries");
  return true;
}
export function closeJTSEditor() { try { const cc = document.getElementById("jtsEditorCtn"); if (cc) cc.hidden = true; } catch (e) {} S = null; api = null; }
export function jtsPalRowDescs(pal) {
  const rows = [];
  for (const section of JTPAL_ORDER) {
    const n = jtPalSlotCount(section);
    for (let slot = 0; slot < n; slot++) rows.push({ section, slot, v: jtPalGet(pal, section, slot) });
  }
  return rows;
}
export function jtsPalPatches(stockBanks, pal) {
  const out = [];
  const ser = serializeJtPal(pal);
  const put = (bank, baseOff, ref, cur) => {
    const r = ref.slice(baseOff, baseOff + cur.length);
    for (const run of diffRuns(r, cur)) out.push({ bank, off: baseOff + run.off, bytes: run.bytes });
  };
  put(JTPAL_B7, JTPAL_B7_OFF, stockBanks.b7, ser.recBytes);
  put(JTPAL_B1, JTPAL_STORY2_OFF, stockBanks.b1, ser.story2);
  put(JTPAL_B1, JTPAL_TITLE_BG1_OFF, stockBanks.b1, ser.titleBg1);
  put(JTPAL_B1, JTPAL_TITLE_ROW0_OFF, stockBanks.b1, ser.titleRow0Full);
  put(JTPAL_B1, JTPAL_TITLE_ROW1_OFF, stockBanks.b1, ser.titleRow1Full);
  for (const s of JTPAL_SPARSE) put(JTPAL_B4, s.off, stockBanks.b4, ser.sparseRaw[s.id]);
  return out;
}
function jtHex2(v) {
  return ("0" + (v & 255).toString(16)).slice(-2);
}
function renderJtsPal() {
  const tbl = el("jtsPalTbl");
  if (!tbl || !S || !S.pal) return;
  while (tbl.firstChild) tbl.removeChild(tbl.firstChild);
  const head = document.createElement("tr");
  for (const h of ["section", "slot", "value", "stock"]) { const th = document.createElement("th"); th.textContent = h; head.appendChild(th); }
  tbl.appendChild(head);
  const stockBanks = { b1: S.stock.prg[JTPAL_B1], b4: S.stock.prg[JTPAL_B4], b7: S.stock.prg[JTPAL_B7] };
  for (const r of jtsPalRowDescs(S.pal)) {
    const tr = document.createElement("tr");
    const c0 = document.createElement("td"); c0.textContent = r.section; c0.title = jtPalRole(r.section); tr.appendChild(c0);
    const c1 = document.createElement("td"); c1.textContent = String(r.slot); tr.appendChild(c1);
    const td = document.createElement("td");
    const inp = document.createElement("input");
    inp.type = "text"; inp.size = 4; inp.value = jtHex2(r.v); inp.style.width = "56px";
    inp.onchange = () => {
      const v = parseInt(inp.value, 16);
      if (!(v >= 0 && v <= 63)) { inp.value = jtHex2(r.v); say("range 00-3f"); return; }
      pushJtsHist("pal");
      if (!setJtPalColor(S.pal, r.section, r.slot, v)) { try { S.undo.pop(); } catch (e2) {} updateJtsHistBtns(); inp.value = jtHex2(r.v); say("refused"); return; }
      renderJtsPal();
  renderJtsSongs();
    };
    td.appendChild(inp); tr.appendChild(td);
    const c3 = document.createElement("td"); c3.textContent = jtHex2(jtPalStockByte(stockBanks, r.section, r.slot)); tr.appendChild(c3);
    tbl.appendChild(tr);
  }
  const info = el("jtsPalInfo");
  if (info) info.textContent = "481 palette color bytes: 11 bank7 rows x32 (rec0 story1 live; rec1-10 open) + story2 32 (live + blink) + title 22 (bg1 4 + rows 2x9) + 6 sparse sections (area1/bootA/bootB live + 3 open); values 00-3f; save writes bank1/4/7 patches";
}
export function jtsSongRowDescs(P) {
  const rows = [];
  if (!P || !P.ok) return rows;
  const groups = sharedGroups(P);
  const sharedOf = {};
  for (const k in groups) for (const id of groups[k]) sharedOf[id] = groups[k].slice();
  for (const sn of P.songs) rows.push({ id: sn.id, ptr: sn.ptr, len: sn.len, nv: sn.voices.length, shared: sharedOf[sn.id] || [sn.id] });
  return rows;
}
function jtHex4(v) {
  return ("000" + (v & 65535).toString(16)).slice(-4);
}
function renderJtsSongs() {
  const tbl = el("jtsSongTbl");
  if (!tbl || !S || !S.songs || !S.songs.ok) return;
  while (tbl.firstChild) tbl.removeChild(tbl.firstChild);
  const head = document.createElement("tr");
  for (const h of ["song", "ptr", "voices", "len", "remap to", "shared"]) { const th = document.createElement("th"); th.textContent = h; head.appendChild(th); }
  tbl.appendChild(head);
  const rows = jtsSongRowDescs(S.songs);
  for (const r of rows) {
    const tr = document.createElement("tr");
    const c0 = document.createElement("td"); c0.textContent = String(r.id); tr.appendChild(c0);
    const c1 = document.createElement("td"); c1.textContent = "$" + jtHex4(r.ptr); tr.appendChild(c1);
    const sn = S.songs.songs[r.id];
    const c2 = document.createElement("td"); c2.textContent = sn.voices.map(function (v) { return v.id + "->$" + jtHex4(v.stream); }).join(" "); c2.title = "header voices id->stream ptr (streams opaque in v1)"; tr.appendChild(c2);
    const c3 = document.createElement("td"); c3.textContent = String(r.len) + "B"; tr.appendChild(c3);
    const td = document.createElement("td");
    const sel = document.createElement("select");
    const cur = document.createElement("option"); cur.value = String(r.ptr); cur.textContent = "keep $" + jtHex4(r.ptr); sel.appendChild(cur);
    for (const o of rows) {
      if (o.ptr === r.ptr) continue;
      const op = document.createElement("option"); op.value = String(o.ptr); op.textContent = "song " + o.id + " $" + jtHex4(o.ptr); sel.appendChild(op);
    }
    sel.value = String(r.ptr);
    sel.onchange = () => {
      const v = parseInt(sel.value, 10);
      pushJtsHist("song");
      if (!setSongPtr(S.songs, r.id, v)) { try { S.undo.pop(); } catch (e2) {} updateJtsHistBtns(); sel.value = String(r.ptr); say("refused"); return; }
      renderJtsSongs();
    };
    td.appendChild(sel); tr.appendChild(td);
    const c5 = document.createElement("td"); c5.textContent = r.shared.length > 1 ? r.shared.join(",") : "-"; c5.title = "songs sharing this header (pointer-word copy)"; tr.appendChild(c5);
    tbl.appendChild(tr);
  }
  const info = el("jtsSongInfo");
  if (info) info.textContent = "43 songs bank5 $BEFB (headers 5/9/20B + FF; streams opaque v1; DMC 28x4B read-only below; sites OPEN) - remap copies header ptr (BM parity); save writes bank5 patches";

}
