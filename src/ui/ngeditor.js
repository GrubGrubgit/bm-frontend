// NG editors: stats (D1/D2/D5) + rooms (D3/D4) + spawns + timelines (D7) + songs + CHR.
// Value-edits only (fixed lengths, no add/remove): room tags, pair counts and
// table lengths never change, so every patch is an in-place byte diff over
// stock banks (same discipline as the JTS screen field edits). Save-as-pack
// writes prg overlay patches (bank 0 stats, bank 2 rooms/spawns/timelines,
// bank 3 songs) + chr patches, active immediately via the pack selector.
import { parseDamage, serializeDamage, isSafeDamageValue, ngKindLabel, NGDMG_COUNT, NGDMG_BANK, NGDMG_OFF, parseHp, serializeHp, isSafeHpValue, NGHP_COUNT, NGHP_BANK, NGHP_OFF, parseDefense, serializeDefense, isSafeDefenseValue, NGDEF_COUNT, NGDEF_BANK, NGDEF_OFF, ngStatsDocVals } from "../pack/ngstats.js";
import { roomTable, room0Records, isSafeRoomByte, isSafeSpawnKind, spawnTablePtr, parseSpawnTriples, followerEntry, isSafeTableIdx, NGROOM_BANK, NGROOM_STAGE11_N, NGROOM1_POOL, NGROOM1_POOL_LEN, NGTHR_TBL, NGPOS_TBL, NGKIND_TBL, NGFOLLOW_MAX_ID, NGSENT_SCORE, NGSENT_BR0, NGSENT_BR1 } from "../pack/ngrooms.js";
import { songTable, pulseTable, triTable, NGSONG_BANK, NGPULSE_BANK, NGSONG_N, NGPULSE_N, NGTRI_N, NGSONG_STAGE, NGSONG_TITLE, ngSongAreas } from "../pack/ngsongs.js";
import { makePatch, newCustomId, diffRuns } from "../pack/overlay.js";
import { saveCustomPack } from "../pack/store.js";
import { packIpsResult, downloadPackJson, downloadPackIps } from "../pack/exportdl.js";
import { decodeTile, encodeTile, chrPatchDescs, TILES_PER_BANK4K } from "../pack/chr.js";
import { chrBankBytes } from "../pack/tiles.js";
import { chrImportBankLabel } from "./editor.js";
import { ngChrRole, ngChrBankLabel as ngChrRoleLabel } from "../pack/ngchr.js";
import { parsePalettes, isSafePalVal, serializePalettes, NGPAL_BANK, NGPAL_BG_OFF, NGPAL_SP_OFF, NGPAL_ROW } from "../pack/ngpal.js";
import { parseAreas, serializeAreas, areaCanonical32, entrySub, ngAreaRole, isSafeBgIdx, isSafeSpIdx, isSafeSubIdx, isSafeFillByte, NGAREA_BANK, NGAREA_N, NGAREA_SP_N, NGAREA_T_BG1, NGAREA_T_BG2, NGAREA_T_BG3, NGAREA_T_SUB, NGAREA_T_SP2, NGAREA_T_SP3, NGAREA_T_FILLT, NGAREA_T_AFC6, NGAREA_FILL_BLK, NGAREA_FILL_N, isSafeAfc6 } from "../pack/ngarea.js";
import { parseCine, serializeCine, isSafeCineByte, cineScene32, NGCINE_BANK, NGCINE_POOL_OFF, NGCINE_TRIPLES, NGCINE_POOL_LEN } from "../pack/ngcine.js";
import { parseScenes, serializeSceneTable, sceneRangeBank, isScenePtr, NGSCENE_BANK, NGSCENE_TAB_OFF, NGSCENE_TAB_LEN, NGSCENE_N, NGSCENE_END, NGSCENE_CONSUMED } from "../pack/ngscene.js";
import { parseSpawns, serializeSpawnTable, spawnRecPreview, isSpawnPtr, NGSPAWN_BANK, NGSPAWN_TAB_OFF, NGSPAWN_TAB_LEN, NGSPAWN_N } from "../pack/ngspawn.js";
var api = null;
var S = null;
var NG_TABS = ["stats", "rooms", "spawns", "timelines", "songs", "pal", "areas", "chr"];
var NG_SPAWN_LEN = 27;
var NG_TAB_KEY = "ng-editor-tab";
function el(id) { return document.getElementById(id); }
function say(m) {
  var s = el("ngEdStatus");
  if (s) s.textContent = String(m);
  try { if (api) api.log("ngeditor: " + m); } catch (e) {}
}
function cloneChr(c) {
  try { return structuredClone(c); } catch (e) {
    try { return JSON.parse(JSON.stringify(c)); } catch (e2) { return {}; }
  }
}
function cloneScenes(sc) {
  if (!sc) return sc;
  return { ptrs: sc.ptrs.slice(), stockPtrs: sc.stockPtrs.slice(), blobs: sc.blobs.map(function (b) { return b.slice(); }) };
}
function parseSceneBlobs(bank4) {
  var q = parseScenes(bank4);
  if (!q.ok) return null;
  var blobs = [];
  for (var i = 0; i < NGSCENE_N; i++) { var r = sceneRangeBank(q.ptrs, i); blobs.push(bank4.slice(r[0], r[1])); }
  return { ptrs: q.ptrs.slice(), stockPtrs: q.ptrs.slice(), blobs: blobs };
}
function cloneSpawn(sp) {
  if (!sp) return sp;
  return { ptrs: sp.ptrs.slice(), stockPtrs: sp.stockPtrs.slice() };
}
function parseSpawnPtrs(bank3) {
  var q = parseSpawns(bank3);
  if (!q.ok) return null;
  return { ptrs: q.ptrs.slice(), stockPtrs: q.ptrs.slice() };
}
function snapState() {
  return { dmg: S.dmg.slice(), hp: S.hp.slice(), def: S.def.slice(), b2: S.b2.slice(), b3: S.b3.slice(), chr: cloneChr(S.chr), pal: structuredClone(S.pal), cine: S.cine.slice(), scenes: cloneScenes(S.scenes), spawn: cloneSpawn(S.spawn), areas: structuredClone(S.areas), fill: S.fill.slice(), live: structuredClone(S.live) };
}
function restoreState(snap) {
  S.dmg = snap.dmg.slice(); S.hp = snap.hp.slice(); S.def = snap.def.slice();
  S.b2 = snap.b2.slice(); S.b3 = snap.b3.slice(); S.chr = cloneChr(snap.chr); S.pal = structuredClone(snap.pal); S.cine = snap.cine.slice(); S.scenes = cloneScenes(snap.scenes); S.spawn = cloneSpawn(snap.spawn); S.areas = structuredClone(snap.areas); S.fill = snap.fill.slice(); S.live = snap.live ? structuredClone(snap.live) : { kinds: {}, sword: 1 }; S.chrStroke = null;
}
function pushHist(label) {
  if (!S) return;
  try {
    S.undo.push({ label: label || "edit", snap: snapState() });
    if (S.undo.length > 60) S.undo.shift();
    S.redo.length = 0;
  } catch (e) {}
  updateHistBtns();
}
function updateHistBtns() {
  try {
    var u = el("ngUndoBtn"); if (u) u.disabled = !(S && S.undo && S.undo.length);
    var r = el("ngRedoBtn"); if (r) r.disabled = !(S && S.redo && S.redo.length);
  } catch (e) {}
}
export function undoNg() {
  if (!S || !S.undo.length) return false;
  try { S.redo.push({ label: "undo", snap: snapState() }); var h = S.undo.pop(); restoreState(h.snap); } catch (e) { return false; }
  updateHistBtns(); render(); return true;
}
export function redoNg() {
  if (!S || !S.redo.length) return false;
  try { S.undo.push({ label: "redo", snap: snapState() }); var h = S.redo.pop(); restoreState(h.snap); } catch (e) { return false; }
  updateHistBtns(); render(); return true;
}
function banksDirty() {
  if (!S || !S.stock) return false;
  var p2 = S.stock.prg[NGROOM_BANK], p3 = S.stock.prg[NGSONG_BANK];
  var i;
  for (i = 0; i < S.b2.length; i++) if (S.b2[i] !== p2[i]) return true;
  for (i = 0; i < S.b3.length; i++) if (S.b3[i] !== p3[i]) return true;
  for (var k in S.chr) return true;
  return false;
}
function statsDirty() {
  return S.dmg.some(function (x, j) { return x !== S.dmgBase[j]; }) || S.hp.some(function (x, j) { return x !== S.hpBase[j]; }) || S.def.some(function (x, j) { return x !== S.defBase[j]; }) || liveDirty();
}
function liveDirty() {
  if (!S || !S.live) return false;
  return S.live.sword !== 1 || Object.keys(S.live.kinds).length > 0;
}
function palDirty() {
  if (!S || !S.pal || !S.stock) return false;
  var b0 = S.stock.prg[NGPAL_BANK];
  var t = S.pal.bg;
  for (var r = 0; r < t.length; r++) for (var i = 0; i < NGPAL_ROW; i++) if ((t[r][i] | 0) !== b0[NGPAL_BG_OFF + r * NGPAL_ROW + i]) return true;
  t = S.pal.sp;
  for (var r2 = 0; r2 < t.length; r2++) for (var i2 = 0; i2 < NGPAL_ROW; i2++) if ((t[r2][i2] | 0) !== b0[NGPAL_SP_OFF + r2 * NGPAL_ROW + i2]) return true;
  return false;
}
function dirty() { return statsDirty() || banksDirty() || palDirty(); }
function hex2(v) { v = v & 255; return (v < 16 ? "0" : "") + v.toString(16); }
function hex4(v) { v = v & 65535; var s = v.toString(16); while (s.length < 4) s = "0" + s; return s; }
function grayCss(v) { var g = [0, 85, 170, 255][v & 3]; return "rgb(" + g + "," + g + "," + g + ")"; }
function setNgTab(id) {
  if (NG_TABS.indexOf(id) < 0) id = "stats";
  try { localStorage.setItem(NG_TAB_KEY, id); } catch (e) {}
  var secs = { stats: el("ngSecStats"), rooms: el("ngSecRooms"), spawns: el("ngSecSpawns"), timelines: el("ngSecTimelines"), songs: el("ngSecSongs"), pal: el("ngSecPal"), areas: el("ngSecAreas"), chr: el("ngSecChr") };
  for (var i = 0; i < NG_TABS.length; i++) { var s = secs[NG_TABS[i]]; if (s) s.hidden = (NG_TABS[i] !== id); }
  var btns = { stats: el("ngTabStats"), rooms: el("ngTabRooms"), spawns: el("ngTabSpawns"), timelines: el("ngTabTimelines"), songs: el("ngTabSongs"), pal: el("ngTabPal"), areas: el("ngTabAreas"), chr: el("ngTabChr") };
  for (var j = 0; j < NG_TABS.length; j++) {
    var b = btns[NG_TABS[j]];
    if (!b) continue;
    var on = NG_TABS[j] === id;
    try { b.style.fontWeight = on ? "bold" : ""; b.style.background = on ? "#246" : ""; } catch (e2) {}
  }
}
function loadNgTab() {
  var v = null;
  try { v = localStorage.getItem(NG_TAB_KEY); } catch (e) {}
  setNgTab(v || "stats");
}
function numInput(kind, arr, base, safe, tag) {
  var inp = document.createElement("input");
  inp.type = "number"; inp.min = "0"; inp.max = "255";
  inp.value = String(arr[kind]);
  inp.style.cssText = "width:56px";
  inp.dataset.kind = String(kind);
  var pendSnap = null;
  inp.addEventListener("focus", function () { pendSnap = snapState(); });
  inp.addEventListener("change", function () {
    var k = parseInt(inp.dataset.kind, 10);
    var v = Math.round(Number(inp.value));
    if (!Number.isFinite(v)) v = base[k];
    v = Math.max(0, Math.min(255, v | 0));
    if (!safe(v)) v = base[k];
    if (pendSnap) { S.undo.push({ label: tag + k, snap: pendSnap }); if (S.undo.length > 60) S.undo.shift(); S.redo.length = 0; pendSnap = null; }
    arr[k] = v;
    inp.value = String(v);
    updateHistBtns(); refreshInfos();
  });
  return inp;
}
function byteInput(pos, bank, safe, tag) {
  var inp = document.createElement("input");
  inp.type = "number"; inp.min = "0"; inp.max = "255";
  inp.value = String(bank[pos]);
  inp.style.cssText = "width:56px";
  inp.dataset.pos = String(pos);
  var pendSnap = null;
  inp.addEventListener("focus", function () { pendSnap = snapState(); });
  inp.addEventListener("change", function () {
    var p = parseInt(inp.dataset.pos, 10);
    var v = Math.round(Number(inp.value));
    if (!Number.isFinite(v)) v = bank[p];
    v = Math.max(0, Math.min(255, v | 0));
    if (!safe(v)) v = bank[p];
    if (pendSnap) { S.undo.push({ label: tag + p, snap: pendSnap }); if (S.undo.length > 60) S.undo.shift(); S.redo.length = 0; pendSnap = null; }
    bank[p] = v;
    inp.value = String(v);
    updateHistBtns(); refreshInfos();
  });
  return inp;
}
function hexInput(pos, bank, lo, hi, tag) {
  var inp = document.createElement("input");
  inp.type = "text"; inp.size = 4;
  var cur = bank[pos] | (bank[pos + 1] << 8);
  inp.value = hex4(cur);
  inp.style.cssText = "width:56px";
  inp.dataset.pos = String(pos);
  var pendSnap = null;
  inp.addEventListener("focus", function () { pendSnap = snapState(); });
  inp.addEventListener("change", function () {
    var p = parseInt(inp.dataset.pos, 10);
    var v = parseInt(inp.value, 16);
    if (!(v >= lo && v <= hi)) { inp.value = hex4(bank[p] | (bank[p + 1] << 8)); say("range " + hex4(lo) + "-" + hex4(hi)); return; }
    if (pendSnap) { S.undo.push({ label: tag + p, snap: pendSnap }); if (S.undo.length > 60) S.undo.shift(); S.redo.length = 0; pendSnap = null; }
    bank[p] = v & 255; bank[p + 1] = (v >> 8) & 255;
    inp.value = hex4(v);
    updateHistBtns(); refreshInfos();
  });
  return inp;
}
function liveKindVal(kind, field, base) {
  if (!S || !S.live) return base;
  var e = S.live.kinds[String(kind)];
  return (e && e[field] !== undefined) ? e[field] : base;
}
function isLiveKindEdited(kind, field) {
  if (!S || !S.live) return false;
  var e = S.live.kinds[String(kind)];
  return !!(e && e[field] !== undefined);
}
function setLiveKind(kind, field, v, base) {
  var k = String(kind);
  var e = S.live.kinds[k];
  if (v === base) {
    if (e) { delete e[field]; if (e.hp === undefined && e.dmg === undefined) delete S.live.kinds[k]; }
  } else {
    if (!e) { e = {}; S.live.kinds[k] = e; }
    e[field] = v;
  }
}
function liveKindInput(kind, field, baseArr) {
  var inp = document.createElement("input");
  inp.type = "text"; inp.size = 4;
  inp.value = String(liveKindVal(kind, field, baseArr[kind]));
  inp.style.cssText = "width:56px";
  if (isLiveKindEdited(kind, field)) inp.style.background = "#243";
  inp.dataset.kind = String(kind); inp.dataset.field = field;
  var pendSnap = null;
  inp.addEventListener("focus", function () { pendSnap = snapState(); });
  inp.addEventListener("change", function () {
    var k = parseInt(inp.dataset.kind, 10), f = inp.dataset.field;
    var base = (f === "hp") ? S.hpBase[k] : S.dmgBase[k];
    var v = parseInt(inp.value, 10);
    if (!(v >= 0 && v <= 255)) { inp.value = String(liveKindVal(k, f, base)); say("range 0-255"); return; }
    if (pendSnap) { S.undo.push({ label: "live-" + f + " " + k, snap: pendSnap }); if (S.undo.length > 60) S.undo.shift(); S.redo.length = 0; pendSnap = null; }
    setLiveKind(k, f, v, base);
    inp.style.background = isLiveKindEdited(k, f) ? "#243" : "";
    updateHistBtns(); refreshInfos();
  });
  return inp;
}
function liveSwordInput() {
  var inp = document.createElement("input");
  inp.type = "text"; inp.size = 4;
  inp.value = String(S.live.sword);
  inp.style.cssText = "width:56px";
  if (S.live.sword !== 1) inp.style.background = "#243";
  var pendSnap = null;
  inp.addEventListener("focus", function () { pendSnap = snapState(); });
  inp.addEventListener("change", function () {
    var v = parseInt(inp.value, 10);
    if (!(v >= 1 && v <= 16)) { inp.value = String(S.live.sword); say("range 1-16"); return; }
    if (pendSnap) { S.undo.push({ label: "live-sword", snap: pendSnap }); if (S.undo.length > 60) S.undo.shift(); S.redo.length = 0; pendSnap = null; }
    S.live.sword = v;
    inp.style.background = (v !== 1) ? "#243" : "";
    updateHistBtns(); refreshInfos();
  });
  return inp;
}
function liveInfoText() {
  if (!S || !S.live) return "";
  var n = Object.keys(S.live.kinds).length;
  if (!n && S.live.sword === 1) return "";
  return "; live " + n + " kind(s)" + (S.live.sword !== 1 ? " + sword " + S.live.sword : "") + " (wasm override now)";
}
function refreshInfos() {
  var inf = el("ngDmgInfo");
  if (inf) inf.textContent = (dirty() ? "modified (unsaved)" : "stock tables (dmg 50 + hp 48 + def 48 kinds)") + liveInfoText();
}
function renderStats() {
  var t = el("ngDmgTbl");
  if (!t || !S) return;
  while (t.firstChild) t.removeChild(t.firstChild);
  var head = document.createElement("tr");
  var hs = ["kind", "enemy", "dmg", "hp", "def", "stock", "lhp", "ldmg"];
  for (var hi = 0; hi < hs.length; hi++) {
    var th = document.createElement("th");
    th.textContent = hs[hi];
    th.style.cssText = "padding:2px 8px";
    head.appendChild(th);
  }
  t.appendChild(head);
  (function () {
    var tr = document.createElement("tr");
    var c0 = document.createElement("td"); c0.textContent = "-"; tr.appendChild(c0);
    var c1 = document.createElement("td"); c1.textContent = "sword"; tr.appendChild(c1);
    var c2 = document.createElement("td"); c2.textContent = "-"; tr.appendChild(c2);
    var c3 = document.createElement("td"); c3.textContent = "-"; tr.appendChild(c3);
    var c4 = document.createElement("td"); c4.textContent = "-"; tr.appendChild(c4);
    var c5 = document.createElement("td"); c5.textContent = "stock 1"; tr.appendChild(c5);
    var c6 = document.createElement("td"); c6.appendChild(liveSwordInput()); tr.appendChild(c6);
    var c7 = document.createElement("td"); c7.textContent = "per hit"; tr.appendChild(c7);
    t.appendChild(tr);
  })();
  for (var i = 0; i < NGDMG_COUNT; i++) {
    var tr = document.createElement("tr");
    var tdK = document.createElement("td");
    tdK.textContent = ("0" + i.toString(16)).slice(-2);
    tdK.style.cssText = "padding:2px 8px;color:#8cf";
    tr.appendChild(tdK);
    var tdN = document.createElement("td");
    tdN.textContent = ngKindLabel(i);
    tdN.style.cssText = "padding:2px 8px;text-align:left";
    tr.appendChild(tdN);
    var tdD = document.createElement("td");
    tdD.appendChild(numInput(i, S.dmg, S.dmgBase, isSafeDamageValue, "dmg "));
    tr.appendChild(tdD);
    var tdH = document.createElement("td");
    if (i < NGHP_COUNT) tdH.appendChild(numInput(i, S.hp, S.hpBase, isSafeHpValue, "hp "));
    else tdH.textContent = "-";
    tr.appendChild(tdH);
    var tdF = document.createElement("td");
    if (i < NGDEF_COUNT) tdF.appendChild(numInput(i, S.def, S.defBase, isSafeDefenseValue, "def "));
    else tdF.textContent = "-";
    tr.appendChild(tdF);
    var tdS = document.createElement("td");
    tdS.textContent = String(S.dmgBase[i]) + (i < NGHP_COUNT ? "/" + S.hpBase[i] : "") + (i < NGDEF_COUNT ? "/" + S.defBase[i] : "");
    tdS.style.cssText = "padding:2px 8px;color:#9c9";
    tr.appendChild(tdS);
    var tdLh = document.createElement("td");
    if (i < NGHP_COUNT) tdLh.appendChild(liveKindInput(i, "hp", S.hpBase));
    else tdLh.textContent = "-";
    tr.appendChild(tdLh);
    var tdLd = document.createElement("td");
    tdLd.appendChild(liveKindInput(i, "dmg", S.dmgBase));
    tr.appendChild(tdLd);
    t.appendChild(tr);
  }
  refreshInfos();
}
function renderRooms() {
  var t = el("ngRoomTbl");
  if (!t || !S) return;
  while (t.firstChild) t.removeChild(t.firstChild);
  var rt = roomTable(S.b2, 0);
  var rec = room0Records(S.b2, rt.ok ? rt.entries : [], NGROOM_STAGE11_N);
  var head = document.createElement("tr");
  var hs = ["entry", "ptr", "tag", "grp", "b0", "b1", "b2"];
  for (var hi = 0; hi < hs.length; hi++) { var th = document.createElement("th"); th.textContent = hs[hi]; head.appendChild(th); }
  t.appendChild(head);
  if (!rec.ok && rec.records) { /* fall through with partial records */ }
  var rows = rec.records || [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    for (var g = 0; g < r.tag; g++) {
      var tr = document.createElement("tr");
      var c0 = document.createElement("td"); c0.textContent = String(r.i); tr.appendChild(c0);
      var c1 = document.createElement("td"); c1.textContent = hex4(r.off + 0x8000); c1.style.cssText = "color:#8cf"; tr.appendChild(c1);
      var c2 = document.createElement("td"); c2.textContent = g === 0 ? String(r.tag) : ""; tr.appendChild(c2);
      var c3 = document.createElement("td"); c3.textContent = String(g); tr.appendChild(c3);
      for (var k = 0; k < 3; k++) {
        var td = document.createElement("td");
        td.appendChild(byteInput(r.off + 1 + g * 3 + k, S.b2, isSafeRoomByte, "room "));
        tr.appendChild(td);
      }
      t.appendChild(tr);
    }
  }
  var inf = el("ngRoomInfo");
  if (inf) inf.textContent = rows.length + " room0 records (stage 1-1 entries 0-79, tags fixed: value-edits only)";
  var t1 = el("ngRoom1Tbl");
  if (t1) {
    while (t1.firstChild) t1.removeChild(t1.firstChild);
    var h1 = document.createElement("tr");
    var hh = document.createElement("th"); hh.textContent = "off"; h1.appendChild(hh);
    for (var b = 0; b < 16; b++) { var hb = document.createElement("th"); hb.textContent = (b).toString(16); h1.appendChild(hb); }
    t1.appendChild(h1);
    for (var row = 0; row < NGROOM1_POOL_LEN / 16; row++) {
      var tr1 = document.createElement("tr");
      var oc = document.createElement("td"); oc.textContent = hex4(NGROOM1_POOL + row * 16); oc.style.cssText = "color:#8cf"; tr1.appendChild(oc);
      for (var c = 0; c < 16; c++) {
        var td1 = document.createElement("td");
        td1.appendChild(byteInput(NGROOM1_POOL + row * 16 + c, S.b2, isSafeRoomByte, "room1 "));
        tr1.appendChild(td1);
      }
      t1.appendChild(tr1);
    }
  }
  var inf1 = el("ngRoom1Info");
  if (inf1) inf1.textContent = "room1 pool (opaque tile/collision bytes, value-edits only)";
}
function renderSpawns() {
  var t = el("ngSpawnTbl");
  if (!t || !S) return;
  while (t.firstChild) t.removeChild(t.firstChild);
  var th = spawnTablePtr(S.b2, NGTHR_TBL, 0), ps = spawnTablePtr(S.b2, NGPOS_TBL, 0), kd = spawnTablePtr(S.b2, NGKIND_TBL, 0);
  var head = document.createElement("tr");
  var hs = ["#", "thr", "pos", "kind", "note"];
  for (var hi = 0; hi < hs.length; hi++) { var thc = document.createElement("th"); thc.textContent = hs[hi]; head.appendChild(thc); }
  t.appendChild(head);
  var st = (th.off !== null && ps.off !== null && kd.off !== null) ? parseSpawnTriples(S.b2, th.off, ps.off, kd.off, NG_SPAWN_LEN) : null;
  var rows = (st && st.triples) || [];
  for (var i = 0; i < rows.length; i++) {
    var tr = document.createElement("tr");
    var c0 = document.createElement("td"); c0.textContent = String(i); tr.appendChild(c0);
    var c1 = document.createElement("td"); c1.appendChild(byteInput(th.off + i, S.b2, isSafeRoomByte, "thr ")); tr.appendChild(c1);
    var c2 = document.createElement("td"); c2.appendChild(byteInput(ps.off + i, S.b2, isSafeRoomByte, "pos ")); tr.appendChild(c2);
    var c3 = document.createElement("td"); c3.appendChild(byteInput(kd.off + i, S.b2, isSafeSpawnKind, "kind ")); tr.appendChild(c3);
    var c4 = document.createElement("td");
    c4.textContent = rows[i].kindUnsafe ? "unsafe kind (>43)" : ngKindLabel(rows[i].kind);
    c4.style.cssText = "text-align:left";
    tr.appendChild(c4);
    t.appendChild(tr);
  }
  var inf = el("ngSpawnInfo");
  if (inf) inf.textContent = rows.length + " area-0 spawn triples (kind safe 0-43; thr fires when scroll-cursor matches)";
}
function renderTimelines() {
  var sel = el("ngTimelineId");
  if (sel && !sel.options) { /* plain select without options helper */ }
  if (sel && sel.children.length === 0) {
    for (var id = 0; id <= NGFOLLOW_MAX_ID; id++) {
      var o = document.createElement("option");
      o.value = String(id);
      o.textContent = "0x" + ("0" + id.toString(16)).slice(-2);
      sel.appendChild(o);
    }
    sel.value = String(S.timelineId);
  }
  if (sel) sel.value = String(S.timelineId);
  var t = el("ngTimelineTbl");
  if (!t || !S) return;
  while (t.firstChild) t.removeChild(t.firstChild);
  var e = followerEntry(S.b2, S.timelineId);
  var head = document.createElement("tr");
  var hs = ["step", "delay", "tableIdx", "note"];
  for (var hi = 0; hi < hs.length; hi++) { var th = document.createElement("th"); th.textContent = hs[hi]; head.appendChild(th); }
  t.appendChild(head);
  var pairs = (e && e.pairs) || [];
  for (var i = 0; i < pairs.length; i++) {
    var tr = document.createElement("tr");
    var c0 = document.createElement("td"); c0.textContent = String(i); tr.appendChild(c0);
    var c1 = document.createElement("td"); c1.appendChild(byteInput(e.off + i * 2, S.b2, isSafeRoomByte, "fdelay ")); tr.appendChild(c1);
    var c2 = document.createElement("td"); c2.appendChild(byteInput(e.off + i * 2 + 1, S.b2, isSafeTableIdx, "fidx ")); tr.appendChild(c2);
    var c3 = document.createElement("td");
    var note = "";
    if (pairs[i][0] === 0) note = "loop marker";
    else if (pairs[i][1] === NGSENT_SCORE) note = "score/collect sentinel";
    else if (pairs[i][1] === NGSENT_BR0 || pairs[i][1] === NGSENT_BR1) note = "branch sentinel";
    else if (pairs[i][0] === 255) note = "long delay (area view)";
    c3.textContent = note;
    c3.style.cssText = "text-align:left;color:#9c9";
    tr.appendChild(c3);
    t.appendChild(tr);
  }
  var inf = el("ngTimelineInfo");
  if (inf) inf.textContent = "id 0x" + ("0" + S.timelineId.toString(16)).slice(-2) + (e.ok ? " ptr " + hex4(e.ptr) + " loop " + (e.loop ? "yes" : "no") : " parse failed") + " (same bytes drive areas + followers + channel C)";
}
function renderSongs() {
  if (!S) return;
  var st = songTable(S.b3);
  var t = el("ngSongTbl");
  if (t) {
    while (t.firstChild) t.removeChild(t.firstChild);
    var head = document.createElement("tr");
    var h0 = document.createElement("th"); h0.textContent = "song"; head.appendChild(h0);
    var h1 = document.createElement("th"); h1.textContent = "header ptr"; head.appendChild(h1);
    var h2 = document.createElement("th"); h2.textContent = "areas"; head.appendChild(h2);
    t.appendChild(head);
    var rows = (st && st.entries) || [];
    for (var i = 0; i < rows.length; i++) {
      var tr = document.createElement("tr");
      var c0 = document.createElement("td"); c0.textContent = String(i + 1); tr.appendChild(c0);
      var c1 = document.createElement("td"); c1.appendChild(hexInput(0x077D + i * 2, S.b3, 0x8000, 0xBFFF, "song ")); tr.appendChild(c1);
      var c2 = document.createElement("td"); var aa = ngSongAreas(i); c2.textContent = (i === NGSONG_TITLE.idx ? "title" + (aa.length ? " + " : "") : "") + (aa.length ? aa.join(",") : "-"); tr.appendChild(c2);
      t.appendChild(tr);
    }
  }
  var inf = el("ngSongInfo");
  if (inf) inf.textContent = "32 song header ptrs (song 2 = title song; areas = live-proven stage-music map)";
  var pt = pulseTable(S.b2);
  var tp = el("ngPulseTbl");
  if (tp) {
    while (tp.firstChild) tp.removeChild(tp.firstChild);
    var hp = document.createElement("tr");
    var p0 = document.createElement("th"); p0.textContent = "#"; hp.appendChild(p0);
    var p1 = document.createElement("th"); p1.textContent = "track ptr"; hp.appendChild(p1);
    tp.appendChild(hp);
    var pr = (pt && pt.entries) || [];
    for (var j = 0; j < pr.length; j++) {
      var trp = document.createElement("tr");
      var d0 = document.createElement("td"); d0.textContent = String(j); trp.appendChild(d0);
      var d1 = document.createElement("td"); d1.appendChild(hexInput(0x0600 + j * 2, S.b2, 0x8800, 0x93FF, "pulse ")); trp.appendChild(d1);
      tp.appendChild(trp);
    }
  }
  var pinf = el("ngPulseInfo");
  if (pinf) pinf.textContent = "109 pulse track ptrs ([13] = stage lead lick)";
  var tt = triTable(S.b3);
  var trt = el("ngTriTbl");
  if (trt) {
    while (trt.firstChild) trt.removeChild(trt.firstChild);
    var ht = document.createElement("tr");
    var t0 = document.createElement("th"); t0.textContent = "#"; ht.appendChild(t0);
    var t1h = document.createElement("th"); t1h.textContent = "track ptr"; ht.appendChild(t1h);
    trt.appendChild(ht);
    var trr = (tt && tt.entries) || [];
    for (var k = 0; k < trr.length; k++) {
      var trk = document.createElement("tr");
      var e0 = document.createElement("td"); e0.textContent = String(k); trk.appendChild(e0);
      var e1 = document.createElement("td"); e1.appendChild(hexInput(0x05B1 + k * 2, S.b3, 0x8500, 0x9000, "tri ")); trk.appendChild(e1);
      trt.appendChild(trk);
    }
  }
  var tinf = el("ngTriInfo");
  if (tinf) tinf.textContent = "23 second track ptrs (descending runs at +0x05DF)";
}
function ngChrBankLabel(b) { try { return ngChrRoleLabel(b | 0); } catch (e) { return "bank " + (b | 0); } }
function ngChrBankView(b4) {
  var bytes = chrBankBytes(S.baseChr, b4);
  var ov = S.chr[b4];
  if (ov) {
    bytes = bytes.slice();
    for (var t in ov) bytes.set(encodeTile(ov[t]), (t | 0) * 16);
  }
  return bytes;
}
function ngChrTilePx(b4, tile) {
  var ov = S.chr[b4];
  if (ov && ov[tile]) return ov[tile];
  return decodeTile(chrBankBytes(S.baseChr, b4), tile * 16);
}
function setNgChrPx(b4, tile, px) {
  if (!S.chr[b4]) S.chr[b4] = {};
  S.chr[b4][tile] = px;
}
function ngStroke(b, t) { if (!S) return; var k = b + ":" + t; if (S.chrStroke !== k) { pushHist("chr"); S.chrStroke = k; } }
function renderChr() {
  if (!S || !S.baseChr) return;
  var sel = el("ngChrBank");
  if (sel) {
    if (sel.children.length !== 32) {
      while (sel.firstChild) sel.removeChild(sel.firstChild);
      for (var b = 0; b < 32; b++) {
        var o = document.createElement("option");
        o.value = String(b);
        o.textContent = ngChrBankLabel(b);
        sel.appendChild(o);
      }
    }
    sel.value = String(S.chrBank);
  }
  var info = el("ngChrInfo");
  if (info) {
    var n = S.chr[S.chrBank] ? Object.keys(S.chr[S.chrBank]).length : 0;
    info.textContent = "editing tile " + S.chrTile + (n ? " (" + n + " tile(s) edited)" : "");
  }
  var grid = el("ngChrGrid");
  if (grid && grid.getContext) {
    grid.width = 128; grid.height = 128;
    grid.style.width = "512px"; grid.style.height = "512px";
    var ctx = grid.getContext("2d");
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, 128, 128);
    for (var t = 0; t < TILES_PER_BANK4K; t++) {
      var px = ngChrTilePx(S.chrBank, t);
      var tx = (t % 16) * 8, ty = Math.floor(t / 16) * 8;
      for (var y = 0; y < 8; y++) for (var x = 0; x < 8; x++) {
        ctx.fillStyle = grayCss(px[y * 8 + x]);
        ctx.fillRect(tx + x, ty + y, 1, 1);
      }
    }
    ctx.strokeStyle = "#ff0"; ctx.lineWidth = 2;
    ctx.strokeRect((S.chrTile % 16) * 8 + 1, Math.floor(S.chrTile / 16) * 8 + 1, 6, 6);
  }
  var big = el("ngChrTile");
  if (big && big.getContext) {
    var bctx = big.getContext("2d");
    var bp = ngChrTilePx(S.chrBank, S.chrTile);
    for (var yy = 0; yy < 8; yy++) for (var xx = 0; xx < 8; xx++) {
      bctx.fillStyle = grayCss(bp[yy * 8 + xx]);
      bctx.fillRect(xx * 16, yy * 16, 16, 16);
    }
  }
  var inks = el("ngChrInk");
  if (inks) {
    while (inks.firstChild) inks.removeChild(inks.firstChild);
    for (var v = 0; v < 4; v++) {
      var ib = document.createElement("button");
      ib.textContent = String(v);
      ib.title = "ink " + v;
      ib.style.cssText = "width:36px;height:28px;margin:1px;background:" + grayCss(v) + ";color:#fff;border:" + (S.chrInk === v ? "3px solid #ff0" : "1px solid #666");
      ib.addEventListener("click", function () { S.chrInk = v; renderChr(); });
      inks.appendChild(ib);
    }
  }
}
function ngChrGridPick(ev) {
  var grid = el("ngChrGrid");
  if (!grid || !S) return;
  var r = grid.getBoundingClientRect();
  if (!r.width || !r.height) return;
  var tx = Math.floor((ev.clientX - r.left) / r.width * 16);
  var ty = Math.floor((ev.clientY - r.top) / r.height * 16);
  if (tx < 0 || ty < 0 || tx > 15 || ty > 15) return;
  S.chrTile = ty * 16 + tx;
  say("chr bank " + S.chrBank + " tile " + S.chrTile);
  renderChr();
  updateHistBtns();
}
function ngChrTilePaint(ev) {
  var big = el("ngChrTile");
  if (!big || !S) return;
  var r = big.getBoundingClientRect();
  if (!r.width || !r.height) return;
  var px = Math.floor((ev.clientX - r.left) / r.width * 8);
  var py = Math.floor((ev.clientY - r.top) / r.height * 8);
  if (px < 0 || py < 0 || px > 7 || py > 7) return;
  ngStroke(S.chrBank, S.chrTile);
  var cur = ngChrTilePx(S.chrBank, S.chrTile).slice();
  cur[py * 8 + px] = S.chrInk;
  setNgChrPx(S.chrBank, S.chrTile, cur);
  renderChr();
  updateHistBtns();
}
function render() {
  renderStats();
  renderRooms();
  renderSpawns();
  renderTimelines();
  renderSongs();
  renderPal();
  renderCine();
  renderScene();
  renderSpawnPtrs();
  renderAreas();
  renderChr();
  updateHistBtns();
}
export function buildNgDoc(stock, dmg, hp, def, name, live) {
  if (!stock) throw new Error("no stock pack (pick a ROM first)");
  var patches = [];
  var dBytes = serializeDamage(dmg);
  var dBase = stock.prg[NGDMG_BANK].slice(NGDMG_OFF, NGDMG_OFF + NGDMG_COUNT);
  var dSame = true;
  for (var i = 0; i < dBytes.length; i++) if (dBytes[i] !== dBase[i]) { dSame = false; break; }
  if (!dSame) patches.push(makePatch("prg", NGDMG_BANK, NGDMG_OFF, dBytes));
  var hBytes = serializeHp(hp);
  var hBase = stock.prg[NGHP_BANK].slice(NGHP_OFF, NGHP_OFF + NGHP_COUNT);
  var hSame = true;
  for (var j = 0; j < hBytes.length; j++) if (hBytes[j] !== hBase[j]) { hSame = false; break; }
  if (!hSame) patches.push(makePatch("prg", NGHP_BANK, NGHP_OFF, hBytes));
  var fBytes = serializeDefense(def);
  var fBase = stock.prg[NGDEF_BANK].slice(NGDEF_OFF, NGDEF_OFF + NGDEF_COUNT);
  var fSame = true;
  for (var k = 0; k < fBytes.length; k++) if (fBytes[k] !== fBase[k]) { fSame = false; break; }
  if (!fSame) patches.push(makePatch("prg", NGDEF_BANK, NGDEF_OFF, fBytes));
  var id = newCustomId();
  var doc = { customVersion: 1, id: id, name: name, baseCrc: stock.meta.crc32, patches: patches, editorVersion: "nge2", builtAt: new Date().toISOString() };
  if (live) { var lv = null; try { lv = ngStatsDocVals(live.kinds || {}, live.sword); } catch (e) { lv = null; } if (lv && (lv.kinds || lv.sword !== undefined)) { doc.stats = { ng: lv }; doc.editorVersion = "nge6"; } }
  return doc;
}
export function ngBankPatches(stock, b2, b3) {
  var out = [];
  var r2 = diffRuns(stock.prg[NGROOM_BANK], b2);
  for (var i = 0; i < r2.length; i++) out.push({ bank: NGROOM_BANK, off: r2[i].off, bytes: r2[i].bytes });
  var r3 = diffRuns(stock.prg[NGSONG_BANK], b3);
  for (var j = 0; j < r3.length; j++) out.push({ bank: NGSONG_BANK, off: r3[j].off, bytes: r3[j].bytes });
  return out;
}
export function ngChrPatches(stockChr, baseChr, chrEdits) {
  var out = [];
  var ds = chrPatchDescs(stockChr, baseChr, chrEdits);
  for (var i = 0; i < ds.length; i++) out.push({ bank: ds[i].bank, off: ds[i].offset, bytes: ds[i].bytes });
  return out;
}
function liveKindsForDoc() {
  var out = {};
  for (var k in S.live.kinds) {
    var e = S.live.kinds[k], entry = {};
    if (e.hp !== undefined && e.hp !== S.hpBase[+k]) entry.hp = e.hp;
    if (e.dmg !== undefined && e.dmg !== S.dmgBase[+k]) entry.dmg = e.dmg;
    if (entry.hp !== undefined || entry.dmg !== undefined) out[k] = entry;
  }
  return out;
}
function fullDoc(name) {
  var doc = buildNgDoc(S.stock, S.dmg, S.hp, S.def, name, { kinds: liveKindsForDoc(), sword: S.live.sword });
  var runs = ngBankPatches(S.stock, S.b2, S.b3);
  for (var i = 0; i < runs.length; i++) doc.patches.push(makePatch("prg", runs[i].bank, runs[i].off, runs[i].bytes));
  if (S.baseChr) {
    var cds = ngChrPatches(S.stock.chr, S.baseChr, S.chr);
    for (var j = 0; j < cds.length; j++) doc.patches.push(makePatch("chr", cds[j].bank, cds[j].off, cds[j].bytes));
  }
  if (S.pal) {
    var prs = ngPalPatches(S.stock.prg[NGPAL_BANK], S.pal);
    for (var m = 0; m < prs.length; m++) doc.patches.push(makePatch("prg", prs[m].bank, prs[m].off, prs[m].bytes));
  }
  var nCineRuns = 0;
  if (S.cine) {
    var crs = ngCinePatches(S.stock.prg[NGCINE_BANK], S.cine);
    nCineRuns = crs.length;
    for (var c = 0; c < crs.length; c++) doc.patches.push(makePatch("prg", crs[c].bank, crs[c].off, crs[c].bytes));
  }
  var nAreaRuns = 0;
  if (S.areas) {
    var ars = ngAreaPatches(S.stock.prg[NGAREA_BANK], S.areas, S.fill);
    nAreaRuns = ars.length;
    for (var q = 0; q < ars.length; q++) doc.patches.push(makePatch("prg", ars[q].bank, ars[q].off, ars[q].bytes));
  }
  var nSceneRuns = 0;
  if (S.scenes) {
    var srs = ngScenePatches(S.stock.prg[NGSCENE_BANK], S.scenes);
    nSceneRuns = srs.length;
    for (var s = 0; s < srs.length; s++) doc.patches.push(makePatch("prg", srs[s].bank, srs[s].off, srs[s].bytes));
  }
  if (!doc.stats) var nSpawnRuns = 0;
  if (S.spawn) {
    var prs = ngSpawnPatches(S.stock.prg[NGSPAWN_BANK], S.spawn);
    nSpawnRuns = prs.length;
    for (var p = 0; p < prs.length; p++) doc.patches.push(makePatch("prg", prs[p].bank, prs[p].off, prs[p].bytes));
  }
  if (!doc.stats) doc.editorVersion = nSpawnRuns ? "nge11" : (nSceneRuns ? "nge10" : (nCineRuns ? "nge9" : (nAreaRuns ? "nge8" : "nge5")));
  return doc;
}
function ngDocName() {
  var nameEl = el("ngPackName");
  return ((nameEl && nameEl.value) || "").trim().slice(0, 80) || ("ng-pack-" + Date.now().toString(36));
}
async function exportNgJson() {
  try {
    if (!S || !S.stock) throw new Error("no stock pack (pick a ROM first)");
    var doc = fullDoc(ngDocName());
    if (!doc.patches.length && !doc.stats) { say("no changes to export"); return; }
    await downloadPackJson(api, doc, "ng-pack");
    say("exported json " + doc.id);
  } catch (e) { say("export failed: " + String((e && e.message) || e).slice(0, 120)); }
}
async function exportNgIps() {
  try {
    if (!S || !S.stock) throw new Error("no stock pack (pick a ROM first)");
    var doc = fullDoc(ngDocName());
    var r = await downloadPackIps(api, doc, "ng-pack");
    if (!r.ok) { say("ips export rejected: " + r.errors.join(" ")); return; }
    if (r.note) say("ips note: " + r.note);
    else say("ips exported (" + r.count + " patches, " + r.bytes.length + "B)");
  } catch (e) { say("ips export failed: " + String((e && e.message) || e).slice(0, 120)); }
}
async function saveAsPack() {
  var name = ngDocName();
  try {
    var doc = fullDoc(name);
    if (!doc.patches.length && !doc.stats) { say("no changes to save"); return; }
    if (api.saveCustomPack) await api.saveCustomPack(doc);
    else await saveCustomPack(doc);
    try { await api.refreshPacks(); } catch (e) {}
    try { if (api.setPack) api.setPack(doc.id); } catch (e2) {}
    say("saved pack " + name + " [" + doc.id + "] (" + doc.patches.length + " patches, now active)");
  } catch (e) { say("save failed: " + String((e && e.message) || e).slice(0, 120)); }
}
function resetToStock() {
  if (!S) return;
  pushHist("reset");
  S.dmg = S.dmgBase.slice(); S.hp = S.hpBase.slice(); S.def = S.defBase.slice();
  S.b2 = S.stock.prg[NGROOM_BANK].slice(); S.b3 = S.stock.prg[NGSONG_BANK].slice(); S.pal = parsePalettes(S.stock.prg[NGPAL_BANK]).tables; S.cine = parseCine(S.stock.prg[NGCINE_BANK]).pool; S.scenes = parseSceneBlobs(S.stock.prg[NGSCENE_BANK]); S.spawn = parseSpawnPtrs(S.stock.prg[NGSPAWN_BANK]); S.areas = parseAreas(S.stock.prg[NGAREA_BANK]).s; S.fill = S.stock.prg[NGAREA_BANK].slice(NGAREA_FILL_BLK, NGAREA_FILL_BLK + NGAREA_FILL_N);
  S.chr = {}; S.chrStroke = null; S.live = { kinds: {}, sword: 1 };
  render();
  say("reset to stock");
}
async function ngImpSourceChr(game) {
  if (game === "ng") return S ? S.baseChr : null;
  try {
    if (!api || !api.loadStock) return null;
    var p = await api.loadStock(game);
    return (p && p.chr) ? p.chr : null;
  } catch (e) { return null; }
}
async function renderNgImpPrev() {
  var pv = el("ngChrImpPrev"), info = el("ngChrImpInfo");
  var gs = el("ngImpGame"), bs = el("ngImpBank");
  if (!pv) return;
  if (bs && bs.children.length !== 32) {
    while (bs.firstChild) bs.removeChild(bs.firstChild);
    for (var b = 0; b < 32; b++) {
      var o = document.createElement("option");
      o.value = String(b);
      o.textContent = "bank " + b;
      bs.appendChild(o);
    }
  }
  var g = gs ? (gs.value || "bm") : "bm";
  var sb = bs ? (bs.value | 0) : 0;
  var srcBytes = null;
  try { srcBytes = await ngImpSourceChr(g); } catch (e) { srcBytes = null; }
  if (!pv.getContext) return;
  var ctx = pv.getContext("2d");
  if (!srcBytes) {
    if (info) info.textContent = g === "ng" ? "no active pack" : ("no " + g.toUpperCase() + " ROM: pick it on the play page first");
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, 128, 128);
    return;
  }
  var bytes = chrBankBytes(srcBytes, sb);
  if (!bytes) { if (info) info.textContent = "no bank bytes"; return; }
  pv.width = 128; pv.height = 128;
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, 128, 128);
  for (var ti = 0; ti < TILES_PER_BANK4K; ti++) {
    var px = decodeTile(bytes, ti * 16);
    var tx = (ti % 16) * 8, ty = Math.floor(ti / 16) * 8;
    for (var y = 0; y < 8; y++) for (var x = 0; x < 8; x++) {
      ctx.fillStyle = grayCss(px[y * 8 + x]);
      ctx.fillRect(tx + x, ty + y, 1, 1);
    }
  }
  if (info) info.textContent = chrImportBankLabel(g, sb) + " preview";
}
function jtsChrEditsFromBank(srcBankBytes) {
  var out = {};
  for (var t = 0; t < TILES_PER_BANK4K; t++) out[t] = decodeTile(srcBankBytes, t * 16);
  return out;
}
async function doNgChrImport() {
  var gs = el("ngImpGame"), bs = el("ngImpBank");
  var info = el("ngChrImpInfo");
  var g = gs ? (gs.value || "bm") : "bm";
  var sb = bs ? (bs.value | 0) : 0;
  var dest = S ? (S.chrBank | 0) : 0;
  var srcBytes = null;
  try { srcBytes = await ngImpSourceChr(g); } catch (e) { srcBytes = null; }
  if (!srcBytes) { if (info) info.textContent = "import failed: no source (" + g + ")"; return; }
  var bytes = chrBankBytes(srcBytes, sb);
  if (!bytes) { if (info) info.textContent = "import failed: no bank bytes"; return; }
  pushHist("chr import " + g + " " + sb + "->" + dest);
  S.chr[dest] = jtsChrEditsFromBank(bytes);
  render();
  renderNgImpPrev();
  if (info) info.textContent = "imported " + g.toUpperCase() + " bank " + sb + " -> bank " + dest;
}
function wireTabs() {
  var map = { stats: "ngTabStats", rooms: "ngTabRooms", spawns: "ngTabSpawns", timelines: "ngTabTimelines", songs: "ngTabSongs", pal: "ngTabPal", areas: "ngTabAreas", chr: "ngTabChr" };
  for (var i = 0; i < NG_TABS.length; i++) {
    (function (id) {
      var b = el(map[id]);
      if (b) b.onclick = function () { setNgTab(id); };
    })(NG_TABS[i]);
  }
}
export async function openNGEditor(a, opts) {
  api = a;
  var game = (opts && opts.game) || "ng";
  var stock = await api.loadStock(game);
  if (!stock) { say("Pick a ROM on the play page first - the editor needs the stock pack."); return false; }
  var parsed = parseDamage(stock.prg[NGDMG_BANK]);
  if (!parsed.ok) { say("damage parse failed: " + parsed.errors.join(" ")); return false; }
  var parsedH = parseHp(stock.prg[NGHP_BANK]);
  if (!parsedH.ok) { say("hp parse failed: " + parsedH.errors.join(" ")); return false; }
  var parsedF = parseDefense(stock.prg[NGDEF_BANK]);
  if (!parsedF.ok) { say("def parse failed: " + parsedF.errors.join(" ")); return false; }
  var baseChr = stock.chr || null;
  try {
    if (api.ensurePack) {
      var act = await api.ensurePack();
      if (act && act.meta && stock.meta && act.meta.crc32 === stock.meta.crc32 && act.chr) baseChr = act.chr;
    }
  } catch (e) {}
  try { var cc = document.getElementById("ngEditorCtn"); if (cc) cc.hidden = false; } catch (e2) {}
  var parsedP = parsePalettes(stock.prg[NGPAL_BANK]);
  var parsedC = parseCine(stock.prg[NGCINE_BANK]);
  if (!parsedP.ok) { say("palette parse failed: " + parsedP.errors.join(" ")); return false; }
  var parsedA = parseAreas(stock.prg[NGAREA_BANK]);
  var parsedS = parseSceneBlobs(stock.prg[NGSCENE_BANK]);
  var parsedSpawn = parseSpawnPtrs(stock.prg[NGSPAWN_BANK]);
  if (!parsedSpawn) { say("spawn parse failed"); return false; }
  if (!parsedS) { say("scene parse failed"); return false; }
  if (!parsedA.ok) { say("area parse failed: " + parsedA.errors.join(" ")); return false; }
  S = { stock: stock, baseChr: baseChr, dmgBase: parsed.values.slice(), dmg: parsed.values.slice(), hpBase: parsedH.values.slice(), hp: parsedH.values.slice(), defBase: parsedF.values.slice(), def: parsedF.values.slice(), b2: stock.prg[NGROOM_BANK].slice(), b3: stock.prg[NGSONG_BANK].slice(), timelineId: 0x1A, chr: {}, chrBank: 0, chrTile: 0, chrInk: 3, chrStroke: null, undo: [], redo: [], pal: parsedP.tables, cine: parsedC.pool, scenes: parsedS, spawn: parsedSpawn, areas: parsedA.s, fill: stock.prg[NGAREA_BANK].slice(NGAREA_FILL_BLK, NGAREA_FILL_BLK + NGAREA_FILL_N), live: { kinds: {}, sword: 1 } };
  wireTabs();
  loadNgTab();
  render();
  try {
    var sv = el("ngSaveBtn"); if (sv) sv.onclick = function () { saveAsPack().catch(function (e) { say("save err " + String((e && e.message) || e).slice(0, 80)); }); };
    var nx = el("ngExportBtn"); if (nx) nx.onclick = function () { exportNgJson(); };
    var ni = el("ngIpsBtn"); if (ni) ni.onclick = function () { exportNgIps(); };
    var rs = el("ngResetBtn"); if (rs) rs.onclick = function () { try { resetToStock(); } catch (e) {} };
    var un = el("ngUndoBtn"); if (un) un.onclick = function () { undoNg(); };
    var rd = el("ngRedoBtn"); if (rd) rd.onclick = function () { redoNg(); };
    var tl = el("ngTimelineId"); if (tl) tl.onchange = function () { S.timelineId = tl.value | 0; if (S.timelineId < 0) S.timelineId = 0; if (S.timelineId > NGFOLLOW_MAX_ID) S.timelineId = NGFOLLOW_MAX_ID; renderTimelines(); };
    var cb = el("ngChrBank"); if (cb) cb.onchange = function () { S.chrBank = cb.value | 0; S.chrTile = 0; renderChr(); };
    var grid = el("ngChrGrid");
    if (grid) { grid.onpointerdown = ngChrGridPick; try { grid.style.touchAction = "none"; } catch (e) {} }
    var big = el("ngChrTile");
    if (big) {
      big.onpointerdown = function (ev) { if (ev.cancelable) ev.preventDefault(); ngChrTilePaint(ev); };
      big.onpointerup = function () { if (S) S.chrStroke = null; };
      big.onpointercancel = function () { if (S) S.chrStroke = null; };
      big.onpointerleave = function () { if (S) S.chrStroke = null; };
      try { big.style.touchAction = "none"; } catch (e) {}
    }
    var ig = el("ngImpGame"); if (ig) ig.onchange = function () { renderNgImpPrev(); };
    var ib = el("ngImpBank"); if (ib) ib.onchange = function () { renderNgImpPrev(); };
    var ic = el("ngChrImpBtn"); if (ic) ic.onclick = function () { doNgChrImport(); };
  } catch (e) {}
  renderNgImpPrev();
  say("stats + rooms + spawns + timelines + songs + pal + areas + chr loaded (value-edits only; tags/lengths fixed)");
  return true;
}
export function closeNGEditor() {
  try { var cc = document.getElementById("ngEditorCtn"); if (cc) cc.hidden = true; } catch (e) {}
  S = null; api = null;
}
export function ngPalRowDescs(pal) {
  var rows = [];
  var ids = ['bg', 'sp'];
  for (var ti = 0; ti < ids.length; ti++) {
    var id = ids[ti];
    var arr = pal[id];
    for (var r = 0; r < arr.length; r++) {
      for (var i = 0; i < NGPAL_ROW; i++) rows.push({ table: id, row: r, slot: i, v: arr[r][i] });
    }
  }
  return rows;
}
export function ngPalPatches(stockBank0, pal) {
  var out = [];
  var ser = serializePalettes(pal);
  var refB = stockBank0.slice(NGPAL_BG_OFF, NGPAL_BG_OFF + ser.bg.length);
  for (var run of diffRuns(refB, ser.bg)) out.push({ bank: NGPAL_BANK, off: NGPAL_BG_OFF + run.off, bytes: run.bytes });
  var refS = stockBank0.slice(NGPAL_SP_OFF, NGPAL_SP_OFF + ser.sp.length);
  for (var run2 of diffRuns(refS, ser.sp)) out.push({ bank: NGPAL_BANK, off: NGPAL_SP_OFF + run2.off, bytes: run2.bytes });
  return out;
}
function renderPal() {
  var tbl = el('ngPalTbl');
  if (!tbl || !S || !S.pal) return;
  while (tbl.firstChild) tbl.removeChild(tbl.firstChild);
  var head = document.createElement('tr');
  var hs = ['table', 'row', 'slot', 'value', 'stock', 'role'];
  for (var hi = 0; hi < hs.length; hi++) { var th = document.createElement('th'); th.textContent = hs[hi]; head.appendChild(th); }
  tbl.appendChild(head);
  var rows = ngPalRowDescs(S.pal);
  var offs = { bg: NGPAL_BG_OFF, sp: NGPAL_SP_OFF };
  for (var ri = 0; ri < rows.length; ri++) {
    (function (r) {
      var tr = document.createElement('tr');
      var c0 = document.createElement('td'); c0.textContent = r.table; tr.appendChild(c0);
      var c1 = document.createElement('td'); c1.textContent = String(r.row); tr.appendChild(c1);
      var c2 = document.createElement('td'); c2.textContent = String(r.slot); tr.appendChild(c2);
      var td = document.createElement('td');
      var inp = document.createElement('input');
      inp.type = 'text'; inp.size = 4; inp.value = hex2(r.v); inp.style.width = '56px';
      inp.onchange = function () {
        var v = parseInt(inp.value, 16);
        if (!(v >= 0 && v <= 63)) { inp.value = hex2(r.v); say('range 00-3f'); return; }
        pushHist('pal');
        S.pal[r.table][r.row][r.slot] = v;
        renderPal();
      };
      td.appendChild(inp); tr.appendChild(td);
      var c3 = document.createElement('td'); c3.textContent = hex2(S.stock.prg[NGPAL_BANK][offs[r.table] + r.row * NGPAL_ROW + r.slot]); tr.appendChild(c3);
      var c4 = document.createElement('td'); c4.textContent = r.row === 0 ? 'title' : 'OPEN'; tr.appendChild(c4);
      tbl.appendChild(tr);
    })(rows[ri]);
  }
  var info = el('ngPalInfo');
  if (info) info.textContent = '204 bytes (12 bg rows + 5 sp rows x 12B; $0F separators driver-filled; row0 = title proven live; save writes bank-0 patches)';
}

export function ngCinePatches(stockBank4, pool) {
  var out = [];
  var ser = serializeCine(pool);
  var ref = stockBank4.slice(NGCINE_POOL_OFF, NGCINE_POOL_OFF + NGCINE_POOL_LEN);
  for (var run of diffRuns(ref, ser)) out.push({ bank: NGCINE_BANK, off: NGCINE_POOL_OFF + run.off, bytes: run.bytes });
  return out;
}
export function ngCineRowDescs(pool) {
  var rows = [];
  for (var i = 0; i < NGCINE_POOL_LEN; i++) rows.push({ idx: i, v: pool[i], max: 63 });
  return rows;
}
function cineSceneHex(pool) {
  var b = cineScene32(pool, "B");
  var o = "";
  for (var k = 0; k < b.length; k++) o += hex2(b[k]);
  return o;
}
function renderCine() {
  var tbl = el("ngCineTbl");
  if (!tbl || !S || !S.cine) return;
  while (tbl.firstChild) tbl.removeChild(tbl.firstChild);
  var head = document.createElement("tr");
  var th0 = document.createElement("th"); th0.textContent = "pool"; head.appendChild(th0);
  for (var c = 0; c < 16; c++) { var th = document.createElement("th"); th.textContent = "x" + c.toString(16); head.appendChild(th); }
  tbl.appendChild(head);
  var nRows = Math.ceil(NGCINE_POOL_LEN / 16);
  for (var r = 0; r < nRows; r++) {
    (function (rr) {
      var tr = document.createElement("tr");
      var rh = document.createElement("td");
      var lo = rr * 16, hi = Math.min(lo + 16, NGCINE_POOL_LEN) - 1;
      rh.textContent = String(lo) + "-" + String(hi); tr.appendChild(rh);
      for (var c2 = 0; c2 < 16; c2++) {
        (function (cc) {
          var idx = rr * 16 + cc;
          var td = document.createElement("td");
          if (idx >= NGCINE_POOL_LEN) { td.textContent = "-"; tr.appendChild(td); return; }
          var inp = document.createElement("input");
          inp.type = "text"; inp.size = 4; inp.value = hex2(S.cine[idx]); inp.style.width = "56px";
          inp.onchange = function () {
            var v = parseInt(inp.value, 16);
            if (!isSafeCineByte(v)) { inp.value = hex2(S.cine[idx]); say("range 00-3f"); return; }
            pushHist("cine");
            S.cine[idx] = v;
            renderCine();
          };
          td.appendChild(inp); tr.appendChild(td);
        })(c2);
      }
      tbl.appendChild(tr);
    })(r);
  }
  var pv = el("ngCinePrev");
  if (pv) pv.textContent = cineSceneHex(S.cine);
  var info = el("ngCineInfo");
  if (info) info.textContent = "360 bytes (120 triples @0x8BB8 bank4; selector bit7 = triple 85+; scenes B-E proven live; save writes bank-4 patches)";
}
export function ngScenePatches(stockBank4, sc) {
  var out = [];
  if (!sc || !sc.ptrs) return out;
  var ser = serializeSceneTable(sc.ptrs);
  var ref = stockBank4.slice(NGSCENE_TAB_OFF, NGSCENE_TAB_OFF + NGSCENE_TAB_LEN);
  for (var run of diffRuns(ref, ser)) out.push({ bank: NGSCENE_BANK, off: NGSCENE_TAB_OFF + run.off, bytes: run.bytes });
  var stock = sc.stockPtrs || sc.ptrs;
  for (var i = 0; i < NGSCENE_N; i++) {
    var r = sceneRangeBank(stock, i);
    var refB = stockBank4.slice(r[0], r[1]);
    var cur = sc.blobs[i];
    if (!cur) continue;
    var n = Math.min(refB.length, cur.length);
    for (var run2 of diffRuns(refB.slice(0, n), cur.slice(0, n))) out.push({ bank: NGSCENE_BANK, off: r[0] + run2.off, bytes: run2.bytes });
  }
  return out;
}
export function ngSceneRowDescs(sc) {
  var rows = [];
  for (var i = 0; i < NGSCENE_N; i++) rows.push({ idx: i, ptr: sc.ptrs[i] });
  return rows;
}
var NGSCENE_NOTES = ["boot A-E seq", "act1 intro", "act2", "act3", "loops 58Bx8", "mid", "partial loop", "short", "long 492B", "loops 500B", "short", "ends early", "loops 44Bx19", "loops 30Bx7 end A7D9"];
function renderScene() {
  var tbl = el("ngSceneTbl");
  if (!tbl || !S || !S.scenes) return;
  while (tbl.firstChild) tbl.removeChild(tbl.firstChild);
  var head = document.createElement("tr");
  var hs = ["scene", "ptr", "stock range", "consumed", "note"];
  for (var hi = 0; hi < hs.length; hi++) { var th = document.createElement("th"); th.textContent = hs[hi]; head.appendChild(th); }
  tbl.appendChild(head);
  for (var i = 0; i < NGSCENE_N; i++) {
    (function (si) {
      var tr = document.createElement("tr");
      var c0 = document.createElement("td"); c0.textContent = String(si); tr.appendChild(c0);
      var td = document.createElement("td");
      var inp = document.createElement("input");
      inp.type = "text"; inp.size = 6; inp.value = hex4(S.scenes.ptrs[si]); inp.style.width = "70px";
      inp.onchange = function () {
        var v = parseInt(inp.value, 16);
        if (!isScenePtr(v)) { inp.value = hex4(S.scenes.ptrs[si]); say("ptr range 8000-bfff"); return; }
        var lo = si > 0 ? S.scenes.ptrs[si - 1] : 0x7FFF;
        var hi2 = si + 1 < NGSCENE_N ? S.scenes.ptrs[si + 1] : 0xC000;
        if (!(v > lo && v < hi2)) { inp.value = hex4(S.scenes.ptrs[si]); say("ptr must stay ordered"); return; }
        pushHist("scenes");
        S.scenes.ptrs[si] = v;
        renderScene();
      };
      td.appendChild(inp); tr.appendChild(td);
      var r = sceneRangeBank(S.scenes.stockPtrs, si);
      var cr = document.createElement("td");
      cr.textContent = hex4(S.scenes.stockPtrs[si]) + " [" + r[0].toString(16) + "-" + r[1].toString(16) + ")";
      tr.appendChild(cr);
      var cc = document.createElement("td"); cc.textContent = NGSCENE_CONSUMED[si]; tr.appendChild(cc);
      var cn = document.createElement("td"); cn.textContent = NGSCENE_NOTES[si]; tr.appendChild(cn);
      tbl.appendChild(tr);
    })(i);
  }
  var sel = el("ngSceneSel");
  if (sel && sel.children.length === 0) {
    for (var k = 0; k < NGSCENE_N; k++) {
      var op = document.createElement("option");
      op.value = String(k); op.textContent = "scene " + k;
      sel.appendChild(op);
    }
    sel.value = "0";
  }
  var info = el("ngSceneInfo");
  if (info) info.textContent = "14 scenes @0xEE0 bank4; ptr 8000-bfff ordered; script bytes 00-ff (ff = wait, load-bearing: off215 traps); save writes bank-4 patches";
  var btn = el("ngSceneSetBtn");
  if (btn && !btn.onclick) {
    btn.onclick = function () {
      var s2 = el("ngSceneSel"), oe = el("ngSceneOff"), ve = el("ngSceneVal");
      if (!s2 || !oe || !ve || !S || !S.scenes) return;
      var si2 = parseInt(s2.value, 10);
      var off = parseInt(oe.value, 16);
      var v2 = parseInt(ve.value, 16);
      if (!(si2 >= 0 && si2 < NGSCENE_N)) { say("scene 0-13"); return; }
      var rr = sceneRangeBank(S.scenes.stockPtrs, si2);
      if (!(off >= rr[0] && off < rr[1])) { say("off outside scene range " + rr[0].toString(16) + "-" + rr[1].toString(16)); return; }
      if (!(v2 >= 0 && v2 <= 255)) { say("val 00-ff"); return; }
      if (v2 === 255) say("warn: ff-wait byte, load-bearing (off215 traps)");
      pushHist("scenes byte");
      S.scenes.blobs[si2][off - rr[0]] = v2;
      renderScene();
      var bi = el("ngSceneByteInfo");
      if (bi) bi.textContent = "scene " + si2 + " +" + off.toString(16) + " = " + hex2(v2);
    };
  }
  var bi2 = el("ngSceneByteInfo");
  if (bi2 && !bi2.textContent) bi2.textContent = "pick scene + bank-off hex + val hex";
}

export function ngSpawnPatches(stockBank3, sp) {
  var out = [];
  if (!sp || !sp.ptrs) return out;
  var ser = serializeSpawnTable(sp.ptrs);
  var ref = stockBank3.slice(NGSPAWN_TAB_OFF, NGSPAWN_TAB_OFF + NGSPAWN_TAB_LEN);
  for (var run of diffRuns(ref, ser)) out.push({ bank: NGSPAWN_BANK, off: NGSPAWN_TAB_OFF + run.off, bytes: run.bytes });
  return out;
}
export function ngSpawnRowDescs(sp) {
  var rows = [];
  for (var i = 0; i < NGSPAWN_N; i++) rows.push({ kind: i + 1, ptr: sp.ptrs[i] });
  return rows;
}
function renderSpawnPtrs() {
  var tbl = el("ngSpawnPtrTbl");
  if (!tbl || !S || !S.spawn) return;
  while (tbl.firstChild) tbl.removeChild(tbl.firstChild);
  var head = document.createElement("tr");
  var hs = ["kind", "ptr", "stock", "rec0-7", "label"];
  for (var hi = 0; hi < hs.length; hi++) { var th = document.createElement("th"); th.textContent = hs[hi]; head.appendChild(th); }
  tbl.appendChild(head);
  var b3 = S.stock.prg[NGSPAWN_BANK];
  for (var i = 0; i < NGSPAWN_N; i++) {
    (function (ki) {
      var tr = document.createElement("tr");
      var c0 = document.createElement("td"); c0.textContent = String(ki + 1); tr.appendChild(c0);
      var td = document.createElement("td");
      var inp = document.createElement("input");
      inp.type = "text"; inp.size = 6; inp.value = hex4(S.spawn.ptrs[ki]); inp.style.width = "70px";
      inp.onchange = function () {
        var v = parseInt(inp.value, 16);
        if (!isSpawnPtr(v)) { inp.value = hex4(S.spawn.ptrs[ki]); say("ptr range 8000-bfff"); return; }
        pushHist("spawn");
        S.spawn.ptrs[ki] = v;
        renderSpawnPtrs();
      };
      td.appendChild(inp); tr.appendChild(td);
      var cs = document.createElement("td"); cs.textContent = hex4(S.spawn.stockPtrs[ki]); tr.appendChild(cs);
      var cr = document.createElement("td");
      var pv = spawnRecPreview(b3, S.spawn.ptrs[ki]);
      cr.textContent = pv ? Array.prototype.map.call(pv, hex2).join("") : "oob";
      tr.appendChild(cr);
      var cl = document.createElement("td"); cl.textContent = ngKindLabel(ki + 1); tr.appendChild(cl);
      tbl.appendChild(tr);
    })(i);
  }
  var info = el("ngSpawnPtrInfo");
  if (info) info.textContent = "85 kind->record pointers @0x877D bank3 (kind k = entry k-1); ptr-only edits, kind3<->kind4 swap proven live; records read-only (stream language OPEN); save writes bank-3 patches";
}
export function ngAreaRowDescs(s) {
  var rows = [];
  for (var i = 0; i < NGAREA_N; i++) {
    rows.push({ area: i, slot: "bg1", v: s.bg1[i], max: 47 });
    rows.push({ area: i, slot: "bg2", v: s.bg2[i], max: 47 });
    rows.push({ area: i, slot: "bg3", v: s.bg3[i], max: 47 });
    rows.push({ area: i, slot: "sub", v: s.map[i], max: 47 });
    rows.push({ area: i, slot: "seed", v: s.afc6[i], max: 49 });
  }
  for (var e = 0; e < NGAREA_SP_N; e++) {
    rows.push({ table: "sp2", idx: e, slot: "sp2", v: s.sp2[e], max: 19 });
    rows.push({ table: "sp3", idx: e, slot: "sp3", v: s.sp3[e], max: 19 });
    rows.push({ table: "fillT", idx: e, slot: "fillT", v: s.fillT[e], max: 255 });
  }
  return rows;
}
export function ngAreaPatches(stockBank0, s, fill) {
  var out = [];
  var ser = serializeAreas(s);
  var defs = [["bg1", NGAREA_T_BG1], ["bg2", NGAREA_T_BG2], ["bg3", NGAREA_T_BG3], ["map", NGAREA_T_SUB], ["afc6", NGAREA_T_AFC6], ["sp2", NGAREA_T_SP2], ["sp3", NGAREA_T_SP3], ["fillT", NGAREA_T_FILLT]];
  for (var di = 0; di < defs.length; di++) {
    var ref = stockBank0.slice(defs[di][1], defs[di][1] + ser[defs[di][0]].length);
    for (var run of diffRuns(ref, ser[defs[di][0]])) out.push({ bank: NGAREA_BANK, off: defs[di][1] + run.off, bytes: run.bytes });
  }
  if (fill) {
    var fref = stockBank0.slice(NGAREA_FILL_BLK, NGAREA_FILL_BLK + NGAREA_FILL_N);
    for (var fr of diffRuns(fref, fill)) out.push({ bank: NGAREA_BANK, off: NGAREA_FILL_BLK + fr.off, bytes: fr.bytes });
  }
  return out;
}
function areaPreviewHex(bank0pool, s, i) {
  var c = areaCanonical32(bank0pool, s, i);
  var o = "";
  for (var k = 0; k < c.bytes.length; k++) o += hex2(c.bytes[k]);
  return o;
}
function renderAreaGrid(tblId, label, arr, validFn, rangeMsg, histTag, setFn) {
  var tbl = el(tblId);
  if (!tbl) return;
  while (tbl.firstChild) tbl.removeChild(tbl.firstChild);
  var head = document.createElement("tr");
  var th0 = document.createElement("th"); th0.textContent = label; head.appendChild(th0);
  for (var c = 0; c < 16; c++) { var th = document.createElement("th"); th.textContent = "x" + c.toString(16); head.appendChild(th); }
  tbl.appendChild(head);
  for (var r = 0; r < 3; r++) {
    (function (rr) {
      var tr = document.createElement("tr");
      var rh = document.createElement("td"); rh.textContent = String(rr * 16) + "-" + String(rr * 16 + 15); tr.appendChild(rh);
      for (var c2 = 0; c2 < 16; c2++) {
        (function (cc) {
          var idx = rr * 16 + cc;
          var td = document.createElement("td");
          var inp = document.createElement("input");
          inp.type = "text"; inp.size = 4; inp.value = hex2(arr[idx]); inp.style.width = "56px";
          inp.onchange = function () {
            var v = parseInt(inp.value, 16);
            if (!validFn(v)) { inp.value = hex2(arr[idx]); say("range " + rangeMsg); return; }
            pushHist(histTag);
            setFn(idx, v);
            renderAreas();
          };
          td.appendChild(inp); tr.appendChild(td);
        })(c2);
      }
      tbl.appendChild(tr);
    })(r);
  }
}
function renderAreas() {
  var tbl = el("ngAreaTbl");
  if (!tbl || !S || !S.areas) return;
  while (tbl.firstChild) tbl.removeChild(tbl.firstChild);
  var head = document.createElement("tr");
  var hs = ["area", "bg1", "bg2", "bg3", "sub", "seed", "preview32", "stock", "role"];
  for (var hi = 0; hi < hs.length; hi++) { var th = document.createElement("th"); th.textContent = hs[hi]; head.appendChild(th); }
  tbl.appendChild(head);
  var b0 = S.stock.prg[NGAREA_BANK];
  var offs = { bg1: NGAREA_T_BG1, bg2: NGAREA_T_BG2, bg3: NGAREA_T_BG3, sub: NGAREA_T_SUB, seed: NGAREA_T_AFC6 };
  var slots = ["bg1", "bg2", "bg3", "sub", "seed"];
  var srcs = { bg1: S.areas.bg1, bg2: S.areas.bg2, bg3: S.areas.bg3, sub: S.areas.map, seed: S.areas.afc6 };
  var valids = { bg1: isSafeBgIdx, bg2: isSafeBgIdx, bg3: isSafeBgIdx, sub: isSafeSubIdx, seed: isSafeAfc6 };
  for (var i = 0; i < NGAREA_N; i++) {
    (function (ai) {
      var tr = document.createElement("tr");
      var c0 = document.createElement("td"); c0.textContent = String(ai); tr.appendChild(c0);
      for (var si = 0; si < slots.length; si++) {
        (function (slot) {
          var td = document.createElement("td");
          var inp = document.createElement("input");
          inp.type = "text"; inp.size = 4; inp.value = hex2(srcs[slot][ai]); inp.style.width = "56px";
          inp.onchange = function () {
            var v = parseInt(inp.value, 16);
            if (!valids[slot](v)) { inp.value = hex2(srcs[slot][ai]); say(slot === "seed" ? "range 00-31" : "range 00-2f"); return; }
            pushHist("areas");
            srcs[slot][ai] = v;
            renderAreas();
          };
          td.appendChild(inp); tr.appendChild(td);
        })(slots[si]);
      }
      var cp = document.createElement("td"); cp.textContent = areaPreviewHex(b0, S.areas, ai); tr.appendChild(cp);
      var cs = document.createElement("td");
      var sst = [];
      for (var qi = 0; qi < slots.length; qi++) sst.push(hex2(b0[offs[slots[qi]] + ai]));
      cs.textContent = sst.join(" "); tr.appendChild(cs);
      var cr = document.createElement("td"); cr.textContent = ngAreaRole(ai, S.areas.map[ai]); tr.appendChild(cr);
      tbl.appendChild(tr);
    })(i);
  }
  renderAreaGrid("ngAreaSp2Tbl", "sp2", S.areas.sp2, isSafeSpIdx, "00-13", "areas sp2", function (ix, v) { S.areas.sp2[ix] = v; });
  renderAreaGrid("ngAreaSp3Tbl", "sp3", S.areas.sp3, isSafeSpIdx, "00-13", "areas sp3", function (ix, v) { S.areas.sp3[ix] = v; });
  renderAreaGrid("ngAreaFillTTbl", "fillT", S.areas.fillT, isSafeFillByte, "hi<=8", "areas fillT", function (ix, v) { S.areas.fillT[ix] = v; });
  var ft = el("ngAreaFillTbl");
  if (ft) {
    while (ft.firstChild) ft.removeChild(ft.firstChild);
    var fh = document.createElement("tr");
    for (var fi = 0; fi < NGAREA_FILL_N; fi++) { var fh2 = document.createElement("th"); fh2.textContent = "f" + fi; fh.appendChild(fh2); }
    ft.appendChild(fh);
    var fr2 = document.createElement("tr");
    for (var fj = 0; fj < NGAREA_FILL_N; fj++) {
      (function (k) {
        var td = document.createElement("td");
        var inp = document.createElement("input");
        inp.type = "text"; inp.size = 4; inp.value = hex2(S.fill[k]); inp.style.width = "56px";
        inp.onchange = function () {
          var v = parseInt(inp.value, 16);
          if (!isSafePalVal(v)) { inp.value = hex2(S.fill[k]); say("range 00-3f"); return; }
          pushHist("areas fill");
          S.fill[k] = v;
          renderAreas();
        };
        td.appendChild(inp); fr2.appendChild(td);
      })(fj);
    }
    ft.appendChild(fr2);
  }
  var info = el("ngAreaInfo");
  if (info) info.textContent = "22 areas (F6B5 stager; sub=$AF2C[$6D] seed=$AFC6[$6D]->$0600; bg/seed $6D-keyed, sp/fill sub-keyed 48-entry grids below; save writes bank-0 patches)";
}
