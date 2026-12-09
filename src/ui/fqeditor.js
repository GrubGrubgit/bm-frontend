// FQ wave-group + CHR editor (table UI over src/pack/fqwaves.js + CHR banks).
// DOM only inside open/close; pure helpers exported for headless tests.
import { parseWaves, serializeWaves, setGroupType, setGroupAge, parseWaveList, serializeWaveList, setListEntry, isSafeListValue, fqwRoutinePtr, FQW_BANK, FQW_GROUP_BOUNDS, FQW_LIST_BANK, FQW_LIST_OFF, FQW_LIST_COUNT } from "../pack/fqwaves.js";
import { parsePalettes, isSafePalVal, FQPAL_BANK } from "../pack/fqpal.js";
import { parseEntities, setEntityId, layoutBytes, FQENT_BANK } from "../pack/fqentities.js";
import { parseMaps, setMapByte, isSafeMapByte, FQMAP_BANKS, FQMAP_BANK_LEN, FQMAP_FILL, fqMapDecodeByte, FQMAP_BG_CHR4K } from "../pack/fqmaps.js";
import { parseFqStats, fqStatRowDescs, fqStatKnobs, fqStatsPatches, fqStatsDocVals, fqSiteKey, fqParseSiteKey, fqSpawnSites, FQ_STATS_DEF } from "../pack/fqstats.js";
import { parseSongs, songBytes, setSongByte, songsPatches, dmcPtr, dmcRecord, referencedSongIds, FQSONG_BANK, FQSONG_COUNT, FQDMC_COUNT, FQSONG_SITES } from "../pack/fqsongs.js";
import { fqChrRole, fqChrBankLabel } from "../pack/fqchr.js";
import { decodeTile, encodeTile, chrPatchDescs, TILES_PER_BANK4K } from "../pack/chr.js";
import { chrBankBytes, NES_PALETTE } from "../pack/tiles.js";
import { makePatch, newCustomId, diffRuns } from "../pack/overlay.js";
import { saveCustomPack } from "../pack/store.js";
import { packIpsResult, downloadPackJson, downloadPackIps } from "../pack/exportdl.js";
import { chrImportBankLabel } from "./editor.js";
let api = null;
let S = null;
const FQ_UI_KEY = "fq-chr-ui";
export function snapFqState(st) { return { groups: structuredClone(st.groups), list: st.list.slice(), chr: structuredClone(st.chr), pal: structuredClone(st.pal), entities: structuredClone(st.entities), songs: structuredClone(st.songs), maps: st.maps ? st.maps.map(function(b){return b.slice();}) : st.maps, stats: st.stats ? { sites: Object.assign({}, st.stats.sites), dmg: st.stats.dmg } : { sites: {}, dmg: 1 } }; }
export function restoreFqState(st, snap) { st.groups = snap.groups; st.list = snap.list; st.chr = snap.chr; st.pal = snap.pal; st.entities = snap.entities; st.songs = snap.songs; st.maps = snap.maps; st.stats = (snap.stats && snap.stats.sites) ? { sites: Object.assign({}, snap.stats.sites), dmg: snap.stats.dmg } : { sites: {}, dmg: 1 }; }
function pushFqHist(label) {
  if (!S) return;
  try { S.undo.push({ label, snap: snapFqState(S) }); if (S.undo.length > 60) S.undo.shift(); S.redo.length = 0; S.chrStroke = null; } catch (e) {}
  updateFqHistBtns();
}
function updateFqHistBtns() {
  try {
    const u = el("fqUndoBtn"); if (u) u.disabled = !(S && S.undo && S.undo.length);
    const r = el("fqRedoBtn"); if (r) r.disabled = !(S && S.redo && S.redo.length);
  } catch (e) {}
}
export function undoFq() {
  if (!S || !S.undo.length) return false;
  try { S.redo.push(snapFqState(S)); const h = S.undo.pop(); restoreFqState(S, h.snap); S.chrStroke = null; } catch (e) { return false; }
  updateFqHistBtns(); render(); return true;
}
export function redoFq() {
  if (!S || !S.redo.length) return false;
  try { S.undo.push({ label: "redo", snap: snapFqState(S) }); const h = S.redo.pop(); restoreFqState(S, h.snap); S.chrStroke = null; } catch (e) { return false; }
  updateFqHistBtns(); render(); return true;
}
export function wavePrevCells(groups) {
  const rows = [];
  for (let gi = 0; gi < groups.length; gi++) {
    const g = groups[gi];
    for (let ri = 0; ri < g.records.length; ri++) {
      const r = g.records[ri];
      const lane = (ri % 2 === 0) ? "ODD" : "EVEN";
      rows.push({ gi, ri, lane, table: lane === "ODD" ? "T1" : "T2", prefix: r.prefix, type: r.type, age: r.age, squelched: r.prefix !== 0 });
    }
  }
  return rows;
}
function saveFqUi() { try { if (S) localStorage.setItem(FQ_UI_KEY, JSON.stringify({ bank: S.chrBank, tile: S.chrTile, ink: S.chrInk })); } catch (e) {} }
function loadFqUi() { try { const u = JSON.parse(localStorage.getItem(FQ_UI_KEY) || "{}"); if (u && S) { if ((u.bank | 0) >= 0 && (u.bank | 0) < 32) S.chrBank = u.bank | 0; if ((u.tile | 0) >= 0 && (u.tile | 0) < 256) S.chrTile = u.tile | 0; if (u.ink >= 0 && u.ink <= 3) S.chrInk = u.ink; } } catch (e) {} }
function renderFqPrev() {
  const cv = el("fqWavePrev");
  if (!cv || !S) return;
  const rows = wavePrevCells(S.groups);
  const RH = 20, W = 520;
  cv.width = W; cv.height = 30 + rows.length * RH;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#101010"; ctx.fillRect(0, 0, W, cv.height);
  ctx.font = "12px monospace"; ctx.textBaseline = "middle";
  ctx.fillStyle = "#888"; ctx.fillText("rec  lane type age phase", 8, 12);
  rows.forEach((r, i) => {
    const y = 30 + i * RH + RH / 2;
    ctx.fillStyle = r.lane === "ODD" ? "#1d3a5f" : "#1d4a2a";
    ctx.fillRect(4, 30 + i * RH, W - 8, RH - 2);
    ctx.fillStyle = r.squelched ? "#f66" : "#eee";
    ctx.fillText("g" + r.gi + "r" + r.ri + "   " + r.lane + "   " + hex2(r.type) + "  " + hex2(r.age) + "  " + r.table + (r.squelched ? "  SQUELCH" : ""), 8, y);
  });
}
function fqChrStroke(b, t) { if (!S) return; const k = b + ":" + t; if (S.chrStroke !== k) { pushFqHist("chr"); S.chrStroke = k; } }

function el(id) { return document.getElementById(id); }
function say(m) { const st = el("fqEdStatus"); if (st) st.textContent = m; try { api.log("fqeditor: " + m); } catch (e) {} }
export function waveRowDescs(groups) {
  const rows = [];
  for (let gi = 0; gi < groups.length; gi++) {
    const g = groups[gi];
    for (let ri = 0; ri < g.records.length; ri++) {
      const r = g.records[ri];
      rows.push({ gi, ri, prefix: r.prefix, type: r.type, age: r.age });
    }
  }
  return rows;
}
export function listRowDescs(list) {
  return list.map((v, i) => ({ i, v }));
}
export function listPatches(stockBank, editedList) {
  const out = [];
  const ref = stockBank.slice(FQW_LIST_OFF, FQW_LIST_OFF + FQW_LIST_COUNT);
  const cur = serializeWaveList(editedList);
  for (const run of diffRuns(ref, cur)) out.push({ bank: FQW_LIST_BANK, off: FQW_LIST_OFF + run.off, bytes: run.bytes });
  return out;
}
export function wavesPatches(stockBank, baseOff, editedRegion) {
  const out = [];
  const ref = stockBank.slice(baseOff, baseOff + editedRegion.length);
  for (const run of diffRuns(ref, editedRegion)) out.push({ bank: FQW_BANK, off: baseOff + run.off, bytes: run.bytes });
  return out;
}
export function fqChrPatches(stockChr, baseChr, chrEdits) {
  const out = [];
  for (const d of chrPatchDescs(stockChr, baseChr, chrEdits)) out.push({ bank: d.bank, off: d.offset, bytes: d.bytes });
  return out;
}
export function fqMapRowDescs(mapBanks) {
  var rows = [];
  for (var b = 0; b < 3; b++) {
    var bank = mapBanks[b];
    rows.push({ bank: b, off: 0x2000, val: bank[0x2000], note: b === 0 ? "live b0-2000 (diff 6)" : "bank" + b + " +2000" });
  }
  var fb = mapBanks[2];
  var fo = -1;
  for (var i = 0x100; i < 0x400; i++) if (fb[i] === 0x26) { fo = i; break; }
  if (fo >= 0) rows.push({ bank: 2, off: fo, val: fb[fo], note: "fill-inert proof" });
  return rows;
}
export function mapsPatches(stockPrg, editedBanks) {
  var out = [];
  for (var b = 0; b < 3; b++) {
    var ref = stockPrg[b];
    var cur = editedBanks[b];
    for (var run of diffRuns(ref, cur)) out.push({ bank: b, off: run.off, bytes: run.bytes });
  }
  return out;
}
export function fqChrEditsFromBank(srcBankBytes) {
  const out = {};
  for (let t = 0; t < TILES_PER_BANK4K; t++) out[t] = decodeTile(srcBankBytes, t * 16);
  return out;
}
function hex2(v) { v = v & 255; return (v < 16 ? "0" : "") + v.toString(16); }
function grayCss(v) { const g = [0, 85, 170, 255][v & 3]; return "rgb(" + g + "," + g + "," + g + ")"; }
function fqChrBankView(b4) {
  let bytes = chrBankBytes(S.baseChr, b4);
  const ov = S.chr[b4];
  if (ov) {
    bytes = bytes.slice();
    for (const t of Object.keys(ov)) bytes.set(encodeTile(ov[t]), (t | 0) * 16);
  }
  return bytes;
}
function fqChrTilePx(b4, tile) {
  const ov = S.chr[b4];
  if (ov && ov[tile]) return ov[tile];
  return decodeTile(chrBankBytes(S.baseChr, b4), tile * 16);
}
function setFqChrPx(b4, tile, px) {
  if (!S.chr[b4]) S.chr[b4] = {};
  S.chr[b4][tile] = px;
}
function render() {
  const tbl = el("fqWaveTbl");
  if (tbl) {
    while (tbl.firstChild) tbl.removeChild(tbl.firstChild);
    const head = document.createElement("tr");
    for (const h of ["group", "rec", "prefix", "type", "age"]) { const th = document.createElement("th"); th.textContent = h; head.appendChild(th); }
    tbl.appendChild(head);
    const rows = waveRowDescs(S.groups);
    for (const r of rows) {
      const tr = document.createElement("tr");
      const c0 = document.createElement("td"); c0.textContent = "g" + r.gi; tr.appendChild(c0);
      const c1 = document.createElement("td"); c1.textContent = "r" + r.ri; tr.appendChild(c1);
      const c2 = document.createElement("td");
      const ps = document.createElement("select");
      for (const pv of [0, 248]) { const o = document.createElement("option"); o.value = String(pv); o.textContent = "0x" + hex2(pv); ps.appendChild(o); }
      ps.value = String(r.prefix);
      ps.onchange = () => { pushFqHist("prefix"); S.groups[r.gi].records[r.ri].prefix = ps.value | 0; renderFqPrev(); };
      c2.appendChild(ps); tr.appendChild(c2);
      for (const k of ["type", "age"]) {
        const td = document.createElement("td");
        const inp = document.createElement("input");
        inp.type = "text"; inp.size = 4; inp.value = hex2(r[k]); inp.style.width = "56px";
        inp.onchange = () => {
          const v = parseInt(inp.value, 16);
          if (!(v >= 0 && v <= 255)) { inp.value = hex2(r[k]); say("range 00-ff"); return; }
          { pushFqHist(k); if (k === "type") setGroupType(S.groups, r.gi, r.ri, v); else setGroupAge(S.groups, r.gi, r.ri, v); renderFqPrev(); }
        };
        td.appendChild(inp); tr.appendChild(td);
      }
      tbl.appendChild(tr);
    }
    const info = el("fqWaveInfo");
    if (info) info.textContent = rows.length + " records (lane = record position, type free 00-ff; age shifts spawn X; prefix 00 normal / F8 squelches odd lanes; save writes bank-6 patches)";
  }
  const lt = el("fqListTbl");
  if (lt) {
    while (lt.firstChild) lt.removeChild(lt.firstChild);
    const head = document.createElement("tr");
    for (const h of ["idx", "val"]) { const th = document.createElement("th"); th.textContent = h; head.appendChild(th); }
    lt.appendChild(head);
    const rows2 = listRowDescs(S.list);
    for (const r of rows2) {
      const tr = document.createElement("tr");
      const c0 = document.createElement("td"); c0.textContent = String(r.i); tr.appendChild(c0);
      const td = document.createElement("td");
      const inp = document.createElement("input");
      inp.type = "text"; inp.size = 4; inp.value = hex2(r.v); inp.style.width = "56px";
      const tag = document.createElement("span");
      const paint = () => {
        const ptr = fqwRoutinePtr(S.stock.prg[FQW_LIST_BANK], r.v);
        const safe = isSafeListValue(r.v);
        tag.textContent = " ->" + (ptr === null ? "????" : ptr.toString(16)) + (safe ? "" : " HANG");
        tag.style.color = safe ? "" : "#f44";
      };
      paint();
      inp.onchange = () => {
        const v = parseInt(inp.value, 16);
        if (!(v >= 0 && v <= 255)) { inp.value = hex2(r.v); say("range 00-ff"); return; }
        if (!isSafeListValue(v)) { inp.value = hex2(r.v); say("unsafe wave value (hangs) - refused"); return; }
            pushFqHist("list"); setListEntry(S.list, r.i, v); paint();
        paint();
      };
      td.appendChild(inp); td.appendChild(tag); tr.appendChild(td);
      lt.appendChild(tr);
    }
    const li = el("fqListInfo");
    if (li) li.textContent = S.list.length + " wave-list entries (bank-7 D41B; 0-7 live, 8 never read; value selects bytecode routine $D613+2v; even routines 12+ and untested wild values refused)";
  }
  renderFqChr();
  renderFqPal();
  renderFqEntities();
  renderFqMaps();
  renderFqStats();
  renderFqSongs();
  renderFqPrev();
  updateFqHistBtns();
}
function renderFqChr() {
  if (!S) return;
  const sel = el("fqChrBank");
  if (sel) {
    if (sel.options.length !== 32) {
      sel.innerHTML = "";
      for (let b = 0; b < 32; b++) {
        const o = document.createElement("option");
        o.value = String(b);
        o.textContent = fqChrBankLabel(b);
        sel.appendChild(o);
      }
    }
    sel.value = String(S.chrBank);
  }
  const info = el("fqChrInfo");
  if (info) {
    const n = S.chr[S.chrBank] ? Object.keys(S.chr[S.chrBank]).length : 0;
    info.textContent = fqChrRole(S.chrBank) + " | editing tile " + S.chrTile + (n ? " (" + n + " tile(s) edited)" : "");
  }
  const grid = el("fqChrGrid");
  if (grid) {
    grid.width = 128; grid.height = 128;
    grid.style.width = "512px"; grid.style.height = "512px";
    const ctx = grid.getContext("2d");
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, 128, 128);
    for (let t = 0; t < TILES_PER_BANK4K; t++) {
      const px = fqChrTilePx(S.chrBank, t);
      const tx = (t % 16) * 8, ty = Math.floor(t / 16) * 8;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        ctx.fillStyle = grayCss(px[y * 8 + x]);
        ctx.fillRect(tx + x, ty + y, 1, 1);
      }
    }
    ctx.strokeStyle = "#ff0"; ctx.lineWidth = 2;
    ctx.strokeRect((S.chrTile % 16) * 8 + 1, Math.floor(S.chrTile / 16) * 8 + 1, 6, 6);
  }
  const big = el("fqChrTile");
  if (big) {
    const ctx = big.getContext("2d");
    const px = fqChrTilePx(S.chrBank, S.chrTile);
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
  const inks = el("fqChrInk");
  if (inks) {
    inks.innerHTML = "";
    for (let v = 0; v < 4; v++) {
      const b = document.createElement("button");
      b.textContent = String(v);
      b.title = "ink " + v;
      b.style.cssText = "width:36px;height:28px;margin:1px;background:" + grayCss(v) + ";color:#fff;border:" + (S.chrInk === v ? "3px solid #ff0" : "1px solid #666");
      b.addEventListener("click", () => { S.chrInk = v; saveFqUi(); renderFqChr(); });
      inks.appendChild(b);
    }
  }
}
function fqChrGridPick(ev) {
  const grid = el("fqChrGrid");
  if (!grid || !S) return;
  const r = grid.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const tx = Math.floor((ev.clientX - r.left) / r.width * 16);
  const ty = Math.floor((ev.clientY - r.top) / r.height * 16);
  if (tx < 0 || ty < 0 || tx > 15 || ty > 15) return;
  S.chrTile = ty * 16 + tx;
  saveFqUi();
  say("chr bank " + S.chrBank + " tile " + S.chrTile);
  renderFqChr();
}
function fqChrTilePaint(ev) {
  const big = el("fqChrTile");
  if (!big || !S) return;
  const r = big.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const px = Math.floor((ev.clientX - r.left) / r.width * 8);
  const py = Math.floor((ev.clientY - r.top) / r.height * 8);
  if (px < 0 || py < 0 || px > 7 || py > 7) return;
  fqChrStroke(S.chrBank, S.chrTile);
  const cur = fqChrTilePx(S.chrBank, S.chrTile).slice();
  cur[py * 8 + px] = S.chrInk;
  setFqChrPx(S.chrBank, S.chrTile, cur);
  renderFqChr();
}
export function buildFqDoc(stock, baseChr, groups, list, chr, name, pal, entities, songs, maps, stats) {
  if (!stock) throw new Error("no stock pack (pick a ROM first)");
  const ser = serializeWaves({ groups: groups });
  const listRuns = listPatches(stock.prg[FQW_LIST_BANK], list);
  const runs = wavesPatches(stock.prg[FQW_BANK], FQW_GROUP_BOUNDS[0].start, ser);
  for (const r of listRuns) runs.push(r);
  const patches = runs.map((r) => makePatch("prg", r.bank, r.off, r.bytes));
  for (const d of chrPatchDescs(stock.chr, baseChr, chr)) patches.push(makePatch("chr", d.bank, d.offset, d.bytes));
  if (pal) { for (const r of palPatches(stock.prg[7], pal)) patches.push(makePatch("prg", r.bank, r.off, r.bytes)); }
  if (entities) { for (const r of entityPatches(stock.prg[FQENT_BANK], entities)) patches.push(makePatch("prg", r.bank, r.off, r.bytes)); }
  if (songs && songs.ok) { for (const r of songsPatches(stock.prg[FQSONG_BANK], songs)) patches.push(makePatch("prg", r.bank, r.off, r.bytes)); }
  if (maps) { for (const r of mapsPatches(stock.prg, maps)) patches.push(makePatch("prg", r.bank, r.off, r.bytes)); }
  if (stats) { for (const r of fqStatsPatches(stock.prg, stats.sites)) patches.push(makePatch("prg", r.bank, r.off, r.bytes)); }
  const id = newCustomId();
  const statVals = fqStatsDocVals(stats ? stats.sites : null, stats ? stats.dmg : undefined);
  const doc = { customVersion: 1, id: id, name: name, baseCrc: stock.meta.crc32, patches: patches, editorVersion: "fqc8", builtAt: new Date().toISOString() };
  if (statVals.sites || statVals.dmg !== undefined) doc.stats = { fq: statVals };
  return doc;
}
async function saveAsPack() {
  const name = fqDocName("fq-waves-");
  try {
    const doc = buildFqDoc(S.stock, S.baseChr, S.groups, S.list, S.chr, name, S.pal, S.entities, S.songs, S.maps, S.stats);
    if (!doc.patches.length && !doc.stats) { say("no changes to save"); return; }
    await saveCustomPack(doc);
    try { await api.refreshPacks(); } catch (e) {}
    try { if (api.setPack) api.setPack(doc.id); } catch (e2) {}
    say("saved pack " + name + " [" + doc.id + "] (" + doc.patches.length + " patches, now active)");
  } catch (e) { say("save failed: " + String((e && e.message) || e).slice(0, 120)); }
}
// ---- BM-parity: tabs, export slash IPS, cross-game CHR import ----
const FQ_TABS = [
  { id: "waves", label: "waves" },
  { id: "list", label: "wave list" },
  { id: "entities", label: "entities" },
  { id: "maps", label: "maps" },
  { id: "stats", label: "stats" },
  { id: "sound", label: "sound" },
  { id: "chr", label: "CHR" },
  { id: "pal", label: "Palette" }
];
const FQ_TAB_KEY = "fq-editor-tab";
function setFqTab(id) {
  if (!FQ_TABS.some(function (t) { return t.id === id; })) id = "waves";
  try { localStorage.setItem(FQ_TAB_KEY, id); } catch (e) {}
  const secs = { waves: el("fqSecWaves"), list: el("fqSecList"), entities: el("fqSecEntities"), maps: el("fqSecMaps"), stats: el("fqSecStats"), chr: el("fqSecChr"), pal: el("fqSecPal"), sound: el("fqSecSound") };
  for (const t of FQ_TABS) { const s = secs[t.id]; if (s) s.hidden = (t.id !== id); }
  const bar = el("fqTabBar");
  if (bar) {
    for (const b of Array.from(bar.querySelectorAll("[data-fq-tab-btn]"))) {
      const on = b.dataset.fqTabBtn === id;
      b.style.fontWeight = on ? "bold" : "";
      b.style.background = on ? "#246" : "";
    }
  }
}
function buildFqTabs() {
  const ctn = el("fqEditorCtn");
  if (!ctn || el("fqTabBar")) return;
  const bar = document.createElement("div");
  bar.id = "fqTabBar";
  bar.style.cssText = "display:flex;flex-wrap:wrap;gap:4px;margin:6px 0;";
  const h3 = ctn.querySelector("h3");
  if (h3 && h3.nextSibling) ctn.insertBefore(bar, h3.nextSibling);
  else ctn.insertBefore(bar, ctn.firstChild);
  for (const t of FQ_TABS) {
    const b = document.createElement("button");
    b.textContent = t.label;
    b.dataset.fqTabBtn = t.id;
    b.addEventListener("click", function () { setFqTab(t.id); });
    bar.appendChild(b);
  }
}
function loadFqTab() {
  let v = null;
  try { v = localStorage.getItem(FQ_TAB_KEY); } catch (e) {}
  setFqTab(v || "waves");
}
function fqDocName(fallback) {
  const nameEl = el("fqPackName");
  return ((nameEl && nameEl.value) || "").trim().slice(0, 80) || (fallback + Date.now().toString(36));
}
async function exportFqJson() {
  try {
    if (!S || !S.stock) throw new Error("no stock pack (pick a ROM first)");
    const doc = buildFqDoc(S.stock, S.baseChr, S.groups, S.list, S.chr, fqDocName("fq-waves-"), S.pal, S.entities, S.songs, S.maps, S.stats);
    if (!doc.patches.length && !doc.stats) { say("no changes to export"); return; }
    await downloadPackJson(api, doc, "fq-pack");
    say("exported json " + doc.id);
  } catch (e) { say("export failed: " + String((e && e.message) || e).slice(0, 120)); }
}
async function exportFqIps() {
  try {
    if (!S || !S.stock) throw new Error("no stock pack (pick a ROM first)");
    const doc = buildFqDoc(S.stock, S.baseChr, S.groups, S.list, S.chr, fqDocName("fq-waves-"), S.pal, S.entities, S.songs, S.maps, S.stats);
    const r = await downloadPackIps(api, doc, "fq-pack");
    if (!r.ok) { say("ips export rejected: " + r.errors.join(" ")); return; }
    if (r.note) say("ips note: " + r.note);
    else say("ips exported (" + r.count + " patches, " + r.bytes.length + "B)");
  } catch (e) { say("ips export failed: " + String((e && e.message) || e).slice(0, 120)); }
}
async function fqImpSourceChr(game) {
  if (game === "fq") return S ? S.baseChr : null;
  try {
    if (!api || !api.loadStock) return null;
    const p = await api.loadStock(game);
    return (p && p.chr) ? p.chr : null;
  } catch (e) { return null; }
}
async function renderFqImpPrev() {
  const pv = el("fqChrImpPrev"), info = el("fqChrImpInfo");
  const gs = el("fqImpGame"), bs = el("fqImpBank");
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
  try { srcBytes = await fqImpSourceChr(g); } catch (e) { srcBytes = null; }
  const ctx = pv.getContext("2d");
  if (!srcBytes) {
    if (info) info.textContent = g === "fq" ? "no active pack" : ("no " + g.toUpperCase() + " ROM: pick it on the play page first");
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
async function doFqChrImport() {
  const gs = el("fqImpGame"), bs = el("fqImpBank");
  const info = el("fqChrImpInfo");
  const g = gs ? (gs.value || "bm") : "bm";
  const sb = bs ? (bs.value | 0) : 0;
  const dest = S ? (S.chrBank | 0) : 0;
  let srcBytes = null;
  try { srcBytes = await fqImpSourceChr(g); } catch (e) { srcBytes = null; }
  if (!srcBytes) {
    if (info) info.textContent = "import failed: no source (" + g + ")";
    return;
  }
  const bytes = chrBankBytes(srcBytes, sb);
  if (!bytes) {
    if (info) info.textContent = "import failed: no bank bytes";
    return;
  }
  pushFqHist("chr import " + g + " " + sb + "->" + dest);
  S.chr[dest] = fqChrEditsFromBank(bytes);
  render();
  renderFqImpPrev();
  if (info) info.textContent = "imported " + g.toUpperCase() + " bank " + sb + " -> bank " + dest;
}
export async function openFQEditor(a, opts) {
  api = a;
  const game = (opts && opts.game) || "fq";
  const stock = await api.loadStock(game);
  if (!stock) { say("Pick a ROM on the play page first - the editor needs the stock pack."); return false; }
  const b6 = stock.prg[FQW_BANK];
  const parsed = parseWaves(b6);
  const parsedList = parseWaveList(stock.prg[FQW_LIST_BANK]);
  if (!parsedList.ok) { say("wave-list parse failed"); return false; }
  if (!parsed.ok) { say("parse failed: " + parsed.errors.join(" ")); return false; }
  let baseChr = stock.chr;
  try {
    if (api.ensurePack) {
      const act = await api.ensurePack();
      if (act && act.meta && act.meta.crc32 === stock.meta.crc32 && act.chr) baseChr = act.chr;
    }
  } catch (e) {}
  try { const cc = document.getElementById("fqEditorCtn"); if (cc) cc.hidden = false; } catch (e) {}
  const parsedSongs = parseSongs(stock.prg[FQSONG_BANK]);
  if (!parsedSongs.ok) { say("song parse failed"); return false; }
  const parsedEnt = parseEntities(stock.prg[FQENT_BANK]);
  if (!parsedEnt.ok) { say("entity parse failed: " + parsedEnt.errors.join(" ")); return false; }
  S = { stock, baseChr, groups: parsed.groups, list: parsedList.entries.slice(), chr: {}, chrBank: 0, chrTile: 0, chrInk: 3, pal: null, entities: parsedEnt.areas, songs: parsedSongs, songId: 0, maps: [stock.prg[0].slice(), stock.prg[1].slice(), stock.prg[2].slice()], mapBank: 0, mapOff: 0x2000, stats: { sites: {}, dmg: 1 } };
  try { var palParsed = parsePalettes(stock.prg[7]); if (palParsed.ok) S.pal = palParsed.tables; } catch (e) {}
  S.undo = []; S.redo = []; S.chrStroke = null;
  loadFqUi();
  render();
  const sv = el("fqSaveBtn");
  if (sv) sv.onclick = saveAsPack;
  const fx = el("fqExportBtn");
  if (fx) fx.onclick = () => { exportFqJson(); };
  const fi = el("fqIpsBtn");
  if (fi) fi.onclick = () => { exportFqIps(); };
  buildFqTabs();
  loadFqTab();
  const ig = el("fqImpGame");
  if (ig) ig.onchange = () => { renderFqImpPrev(); };
  const ib = el("fqImpBank");
  if (ib) ib.onchange = () => { renderFqImpPrev(); };
  const ic = el("fqChrImpBtn");
  if (ic) ic.onclick = () => { doFqChrImport(); };
  renderFqImpPrev();
  const fu = el("fqUndoBtn");
  if (fu) fu.onclick = () => { if (undoFq()) say("undo"); else say("nothing to undo"); };
  const fr = el("fqRedoBtn");
  if (fr) fr.onclick = () => { if (redoFq()) say("redo"); else say("nothing to redo"); };
  const rs = el("fqResetBtn");
  if (rs) rs.onclick = () => {
    const q = parseWaves(stock.prg[FQW_BANK]);
    const ql = parseWaveList(stock.prg[FQW_LIST_BANK]);
    const qs = parseSongs(stock.prg[FQSONG_BANK]);
    const qe = parseEntities(stock.prg[FQENT_BANK]);
    if (q.ok && ql.ok && qe.ok && qs.ok) { S.groups = q.groups; S.list = ql.entries.slice(); S.chr = {}; S.entities = qe.areas; S.songs = qs; S.maps = [stock.prg[0].slice(), stock.prg[1].slice(), stock.prg[2].slice()]; S.mapBank = 0; S.mapOff = 0x2000; S.stats = { sites: {}, dmg: 1 }; S.pal = null; try { var qp2 = parsePalettes(stock.prg[7]); if (qp2.ok) S.pal = qp2.tables; } catch (e) {} S.undo = []; S.redo = []; S.chrStroke = null; render(); say("reset to stock"); }
  };
  const cbs = el("fqChrBank");
  if (cbs) cbs.onchange = () => { S.chrBank = cbs.value | 0; S.chrTile = 0; saveFqUi(); renderFqChr(); };
  const grid = el("fqChrGrid");
  if (grid) { grid.onpointerdown = fqChrGridPick; grid.style.touchAction = "none"; }
  const mbs = el("fqMapBank");
  if (mbs) mbs.onchange = () => { S.mapBank = mbs.value | 0; if (!(S.mapBank >= 0 && S.mapBank <= 2)) S.mapBank = 0; S.mapOff = 0; renderFqMaps(); };
  const mc = el("fqMapCanvas");
  if (mc) { mc.onpointerdown = fqMapPick; mc.style.touchAction = "none"; }
  const msb = el("fqMapSetBtn");
  if (msb) msb.onclick = () => { fqMapSetFromInputs(); };
  const mov = el("fqMapOff");
  if (mov) mov.onchange = () => { fqMapSetFromInputs(); };
  const mvv = el("fqMapVal");
  if (mvv) mvv.onchange = () => { fqMapSetFromInputs(); };
  const big = el("fqChrTile");
  if (big) {
    big.onpointerdown = (ev) => { if (ev.cancelable) ev.preventDefault(); fqChrTilePaint(ev); };
    big.onpointerup = () => { if (S) S.chrStroke = null; };
    big.onpointercancel = () => { if (S) S.chrStroke = null; };
    big.onpointerleave = () => { if (S) S.chrStroke = null; };
    big.style.touchAction = "none";
  }
  say("loaded " + parsed.groups.length + " wave groups");
  return true;
}
export function closeFQEditor() { try { const cc = document.getElementById("fqEditorCtn"); if (cc) cc.hidden = true; } catch (e) {} S = null; api = null; }
export function fqPalRowDescs(pal) {
  var rows = [];
  var ids = ['area1', 'pre0', 'pre1', 'pre2'];
  for (var ti = 0; ti < ids.length; ti++) {
    var id = ids[ti];
    var arr = pal[id];
    for (var i = 0; i < 32; i++) rows.push({ table: id, slot: i, v: arr[i] });
  }
  return rows;
}
export function palPatches(stockBank7, pal) {
  var out = [];
  var ids = ['area1', 'pre0', 'pre1', 'pre2'];
  var offs = { area1: 0x0488, pre0: 0x04A8, pre1: 0x0528, pre2: 0x0848 };
  for (var ti = 0; ti < ids.length; ti++) {
    var id = ids[ti];
    var cur = pal[id];
    var ref = stockBank7.slice(offs[id], offs[id] + 32);
    var start = -1;
    for (var i = 0; i <= 32; i++) {
      var same = i < 32 && cur[i] === ref[i];
      if (i < 32) { if (same !== true && start < 0) start = i; }
      if ((same === true || i === 32) && start >= 0) {
        out.push({ bank: 7, off: offs[id] + start, bytes: cur.slice(start, i) });
        start = -1;
      }
    }
  }
  return out;
}
function renderFqPal() {
  var tbl = el('fqPalTbl');
  if (!tbl || !S || !S.pal) return;
  while (tbl.firstChild) tbl.removeChild(tbl.firstChild);
  var head = document.createElement('tr');
  var hs = ['table', 'slot', 'value', 'stock'];
  for (var hi = 0; hi < hs.length; hi++) { var th = document.createElement('th'); th.textContent = hs[hi]; head.appendChild(th); }
  tbl.appendChild(head);
  var rows = fqPalRowDescs(S.pal);
  var offs = { area1: 0x0488, pre0: 0x04A8, pre1: 0x0528, pre2: 0x0848 };
  for (var ri = 0; ri < rows.length; ri++) {
    (function (r) {
      var tr = document.createElement('tr');
      var c0 = document.createElement('td'); c0.textContent = r.table; tr.appendChild(c0);
      var c1 = document.createElement('td'); c1.textContent = String(r.slot); tr.appendChild(c1);
      var td = document.createElement('td');
      var inp = document.createElement('input');
      inp.type = 'text'; inp.size = 4; inp.value = hex2(r.v); inp.style.width = '56px';
      inp.onchange = function () {
        var v = parseInt(inp.value, 16);
        if (!(v >= 0 && v <= 63)) { inp.value = hex2(r.v); say('range 00-3f'); return; }
        pushFqHist('pal');
        S.pal[r.table][r.slot] = v;
        renderFqPal();
      };
      td.appendChild(inp); tr.appendChild(td);
      var c3 = document.createElement('td'); c3.textContent = hex2(S.stock.prg[7][offs[r.table] + r.slot]); tr.appendChild(c3);
      tbl.appendChild(tr);
    })(rows[ri]);
  }
  var info = el('fqPalInfo');
  if (info) info.textContent = '128 palette bytes (4 tables x 32: area1 gameplay + 3 pre-game; bank-7 verbatim; values 00-3f; save writes bank-7 patches)';
}
export function entityRowDescs(areas) {
  var rows = [];
  for (var ai = 0; ai < areas.length; ai++) {
    var a = areas[ai];
    var shared = areas.some(function (b, bi) { return bi !== ai && b.target === a.target; });
    for (var ri = 0; ri < a.rows.length; ri++) {
      var r = a.rows[ri];
      rows.push({ ai: ai, ri: ri, x: r.x, id: r.id, target: a.target, shared: shared });
    }
  }
  return rows;
}
export function entityPatches(stockBank5, editedAreas) {
  var out = [];
  var seen = {};
  for (var i = 0; i < editedAreas.length; i++) {
    var a = editedAreas[i];
    if (seen[a.target]) continue;
    seen[a.target] = true;
    var ref = stockBank5.slice(a.fo, a.fo + 48);
    var cur = layoutBytes(a);
    for (var run of diffRuns(ref, cur)) out.push({ bank: FQENT_BANK, off: a.fo + run.off, bytes: run.bytes });
  }
  return out;
}
function renderFqEntities() {
  var tbl = el('fqEntitiesTbl');
  if (!tbl || !S || !S.entities) return;
  while (tbl.firstChild) tbl.removeChild(tbl.firstChild);
  var head = document.createElement('tr');
  var hs = ['area', 'slot', 'x', 'id', 'stock', 'share'];
  for (var hi = 0; hi < hs.length; hi++) { var th = document.createElement('th'); th.textContent = hs[hi]; head.appendChild(th); }
  tbl.appendChild(head);
  var rows = entityRowDescs(S.entities);
  for (var ri = 0; ri < rows.length; ri++) {
    (function (r) {
      var tr = document.createElement('tr');
      var c0 = document.createElement('td'); c0.textContent = 'a' + r.ai; tr.appendChild(c0);
      var c1 = document.createElement('td'); c1.textContent = 's' + r.ri; tr.appendChild(c1);
      var c2 = document.createElement('td'); c2.textContent = String(r.x); tr.appendChild(c2);
      var td = document.createElement('td');
      var inp = document.createElement('input');
      inp.type = 'text'; inp.size = 4; inp.value = hex2(r.id); inp.style.width = '56px';
      inp.onchange = function () {
        var v = parseInt(inp.value, 16);
        if (!(v >= 0 && v <= 255)) { inp.value = hex2(r.id); say('range 00-ff'); return; }
        pushFqHist('entity');
        setEntityId(S.entities, r.ai, r.ri, v);
        renderFqEntities();
      };
      td.appendChild(inp); tr.appendChild(td);
      var area = S.entities[r.ai];
      var stockId = S.stock.prg[FQENT_BANK][area.fo + 16 + r.ri * 4 + 1];
      var c4 = document.createElement('td'); c4.textContent = hex2(stockId); tr.appendChild(c4);
      var c5 = document.createElement('td'); c5.textContent = r.shared ? 'shared' : ''; tr.appendChild(c5);
      tbl.appendChild(tr);
    })(rows[ri]);
  }
  var info = el('fqEntitiesInfo');
  if (info) info.textContent = '56 entity slots (7 areas x 8: x fixed 8..64; id 00-ff; areas 4-6 share one layout; save writes bank-5 patches)';
}

function fqMapGray(v) {
  return "rgb(" + v + "," + v + "," + v + ")";
}
function hexRgb2(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
function renderFqMapDec() {
  var cv = el("fqMapDec");
  var info = el("fqMapsDecInfo");
  if (!cv || !S || !S.maps || !S.stock || !S.stock.prg || !S.stock.prg[7] || !S.baseChr) { if (info) info.textContent = "decoded view needs stock ROM + CHR"; return; }
  var bank = (S.mapBank | 0);
  if (!(bank >= 0 && bank <= 2)) bank = 0;
  var data = S.maps[bank];
  if (!data || data.length !== 16384) { if (info) info.textContent = "decoded view: no bank"; return; }
  var bc00 = S.stock.prg[7].subarray(0x3C00, 0x3D00);
  var chr4k = null;
  try { chr4k = chrBankBytes(S.baseChr, FQMAP_BG_CHR4K); } catch (e) { chr4k = null; }
  if (!chr4k) { if (info) info.textContent = "decoded view: CHR bank 29 unavailable"; return; }
  var pal = (S.pal && S.pal.area1) ? S.pal.area1.slice(0, 16) : [15, 7, 23, 55, 15, 0, 28, 32, 15, 9, 24, 23, 15, 0, 16, 32];
  var nes = NES_PALETTE.map(hexRgb2);
  var off = (S.mapOff | 0) & 16383;
  var cx = off % 128, cy = Math.floor(off / 128);
  var x0 = Math.max(0, Math.min(112, cx - 8)), y0 = Math.max(0, Math.min(112, cy - 8));
  cv.width = 256; cv.height = 256;
  var ctx = cv.getContext("2d");
  var img = ctx.createImageData(256, 256);
  for (var by = 0; by < 16; by++) for (var bx = 0; bx < 16; bx++) {
    var bo = (y0 + by) * 128 + (x0 + bx);
    var dec = fqMapDecodeByte(data, bc00, data[bo]);
    for (var ty = 0; ty < 2; ty++) for (var tx = 0; tx < 2; tx++) {
      var tp = decodeTile(chr4k, dec.tiles[ty * 2 + tx] * 16);
      for (var py = 0; py < 8; py++) for (var px = 0; px < 8; px++) {
        var pv = tp[py * 8 + px];
        var ci = pal[(dec.quad * 4 + pv) & 15] & 63;
        var c = nes[ci];
        var o = (((by * 2 + ty) * 8 + py) * 256 + ((bx * 2 + tx) * 8 + px)) * 4;
        img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  ctx.strokeStyle = "rgba(255,255,255,0.25)"; ctx.lineWidth = 1;
  for (var g = 0; g <= 256; g += 16) { ctx.beginPath(); ctx.moveTo(g + 0.5, 0); ctx.lineTo(g + 0.5, 256); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, g + 0.5); ctx.lineTo(256, g + 0.5); ctx.stroke(); }
  var mx = cx - x0, my = cy - y0;
  ctx.strokeStyle = "#ff0"; ctx.lineWidth = 2;
  ctx.strokeRect(mx * 16 - 1, my * 16 - 1, 18, 18);
  if (info) info.textContent = "decoded 16x16 bytes b" + bank + " +0x" + ((y0 * 128 + x0).toString(16)) + ": 2x2 metatiles (top=T0T1), CHR29 + area1 pal, quad=tint sub-palette; yellow = selected byte";
}
function renderFqMaps() {
  var bank = (S && S.mapBank) | 0;
  if (!(bank >= 0 && bank <= 2)) bank = 0;
  if (S) S.mapBank = bank;
  var sel = el("fqMapBank");
  if (sel && sel.options && sel.options.length === 0) {
    for (var b = 0; b < 3; b++) {
      var o = document.createElement("option");
      o.value = String(b);
      o.textContent = "bank " + b + (b === 0 ? " (b0 live 2000)" : (b === 2 ? " (b2 fill)" : ""));
      sel.appendChild(o);
    }
  }
  if (sel) sel.value = String(bank);
  var cv = el("fqMapCanvas");
  if (cv && S && S.maps && S.maps[bank]) {
    try {
      cv.width = 128; cv.height = 128;
      var ctx = cv.getContext("2d");
      var data = S.maps[bank];
      ctx.fillStyle = "#000"; ctx.fillRect(0, 0, 128, 128);
      for (var off = 0; off < 16384; off++) {
        var v = data[off] & 255;
        ctx.fillStyle = fqMapGray(v);
        ctx.fillRect(off % 128, Math.floor(off / 128), 1, 1);
      }
      var mo = (S.mapOff | 0) & 16383;
      var mx = mo % 128, my = Math.floor(mo / 128);
      ctx.strokeStyle = "#ff0"; ctx.lineWidth = 2;
      ctx.strokeRect(mx - 1.5, my - 1.5, 4, 4);
      ctx.strokeStyle = "#f00"; ctx.lineWidth = 1;
      ctx.strokeRect(mx - 0.5, my - 0.5, 2, 2);
    } catch (e) {}
  }
  try { renderFqMapDec(); } catch (e) { var di = el("fqMapsDecInfo"); if (di) di.textContent = "decoded view error: " + (e && e.message); }
  var offInp = el("fqMapOff");
  if (offInp && document.activeElement !== offInp) offInp.value = "0x" + ((S ? S.mapOff : 0) | 0).toString(16);
  var valInp = el("fqMapVal");
  if (valInp && S && S.maps && S.maps[bank] && document.activeElement !== valInp) valInp.value = hex2(S.maps[bank][(S.mapOff | 0) & 16383]);
  var si = el("fqMapSelInfo");
  if (si && S && S.maps && S.maps[bank]) {
    var oo = (S.mapOff | 0) & 16383;
    si.textContent = "b" + bank + " off 0x" + oo.toString(16) + " = 0x" + hex2(S.maps[bank][oo]);
  }
  var tbl = el("fqMapsTbl");
  if (!tbl || !S || !S.maps) return;
  while (tbl.firstChild) tbl.removeChild(tbl.firstChild);
  var head = document.createElement("tr");
  for (var hi = 0; hi < 4; hi++) { var th = document.createElement("th"); th.textContent = ["bank", "off", "val", "note"][hi]; head.appendChild(th); }
  tbl.appendChild(head);
  var rows = fqMapRowDescs(S.maps);
  for (var ri = 0; ri < rows.length; ri++) {
    (function (r) {
      var tr = document.createElement("tr");
      var c0 = document.createElement("td"); c0.textContent = "b" + r.bank; tr.appendChild(c0);
      var c1 = document.createElement("td"); c1.textContent = "0x" + r.off.toString(16); tr.appendChild(c1);
      var td = document.createElement("td");
      var inp = document.createElement("input");
      inp.type = "text"; inp.size = 4; inp.value = hex2(r.val); inp.style.width = "56px";
      inp.onchange = function () {
        var v = parseInt(inp.value, 16);
        if (!(v >= 0 && v <= 255)) { inp.value = hex2(r.val); say("range 00-ff"); return; }
        pushFqHist("maps");
        setMapByte(S.maps[r.bank], r.off, v);
        renderFqMaps();
      };
      td.appendChild(inp); tr.appendChild(td);
      var c3 = document.createElement("td"); c3.textContent = r.note; tr.appendChild(c3);
      tbl.appendChild(tr);
    })(rows[ri]);
  }
  var info = el("fqMapsInfo");
  if (info) info.textContent = "maze banks 0-2 raw byte view (128x128 grayscale = byte value): b0 0x2000 live (diff 6), b2 fill inert; any byte 00-ff data-safe; click canvas to select, set byte to edit; save writes prg patches. Decoded 2x2-metatile viewport below (R2: pair table + BC00 quads, CHR29 + area1 pal).";
}
function fqMapPick(ev) {
  if (!S || !S.maps) return;
  var cv = el("fqMapCanvas");
  if (!cv) return;
  var r;
  try { r = cv.getBoundingClientRect(); } catch (e) { return; }
  if (!r || !r.width || !r.height) return;
  var x = Math.floor((ev.clientX - r.left) / r.width * 128);
  var y = Math.floor((ev.clientY - r.top) / r.height * 128);
  if (x < 0 || y < 0 || x > 127 || y > 127) return;
  S.mapOff = y * 128 + x;
  say("map b" + S.mapBank + " off 0x" + S.mapOff.toString(16));
  renderFqMaps();
}
function fqMapSetFromInputs() {
  if (!S || !S.maps) return;
  var bank = (S.mapBank | 0);
  if (!(bank >= 0 && bank <= 2)) return;
  var offEl = el("fqMapOff");
  var valEl = el("fqMapVal");
  var off = offEl ? parseInt(String(offEl.value).trim(), 16) : NaN;
  var v = valEl ? parseInt(String(valEl.value).trim(), 16) : NaN;
  if (!(off >= 0 && off < 16384)) { say("map off range 0000-3fff"); renderFqMaps(); return; }
  if (!(v >= 0 && v <= 255)) { say("map val range 00-ff"); renderFqMaps(); return; }
  if (S.maps[bank][off] === v) { S.mapOff = off; renderFqMaps(); return; }
  pushFqHist("maps-byte");
  setMapByte(S.maps[bank], off, v);
  S.mapOff = off;
  renderFqMaps();
  say("map b" + bank + " 0x" + off.toString(16) + " = 0x" + hex2(v));
}
function renderFqStats() {
  var tbl = el("fqStatsTbl");
  if (!tbl || !S || !S.stock) return;
  if (!S.stats) S.stats = { sites: {}, dmg: 1 };
  while (tbl.firstChild) tbl.removeChild(tbl.firstChild);
  var head = document.createElement("tr");
  var hh = ["bank", "off", "cls", "val", "fx", "note"];
  for (var hi = 0; hi < hh.length; hi++) { var th = document.createElement("th"); th.textContent = hh[hi]; head.appendChild(th); }
  tbl.appendChild(head);
  (function () {
    var tr = document.createElement("tr");
    var c0 = document.createElement("td"); c0.textContent = "-"; tr.appendChild(c0);
    var c1 = document.createElement("td"); c1.textContent = "-"; tr.appendChild(c1);
    var c2 = document.createElement("td"); c2.textContent = "dmg"; tr.appendChild(c2);
    var c3 = document.createElement("td");
    var inp = document.createElement("input");
    inp.type = "text"; inp.size = 4; inp.value = String(S.stats.dmg); inp.style.width = "56px";
    inp.onchange = function () {
      var v = parseInt(inp.value, 10);
      if (!(v >= 0 && v <= 16)) { inp.value = String(S.stats.dmg); say("range 0-16"); return; }
      pushFqHist("stats-dmg"); S.stats.dmg = v; renderFqStatsInfo();
    };
    c3.appendChild(inp); tr.appendChild(c3);
    var c4 = document.createElement("td"); c4.textContent = "live"; tr.appendChild(c4);
    var c5 = document.createElement("td"); c5.textContent = "enemy damage per hit, 6x DEC $030D,X (stock 1; kill-timing OPEN)"; tr.appendChild(c5);
    tbl.appendChild(tr);
  })();
  var rows = fqStatRowDescs();
  for (var ri = 0; ri < rows.length; ri++) {
    (function (r) {
      var tr = document.createElement("tr");
      var c0 = document.createElement("td"); c0.textContent = "b" + r.bank; tr.appendChild(c0);
      var c1 = document.createElement("td"); c1.textContent = "0x" + r.rel.toString(16); tr.appendChild(c1);
      var c2 = document.createElement("td"); c2.textContent = r.cls; tr.appendChild(c2);
      var c3 = document.createElement("td");
      if (r.key) {
        var cur = (S.stats.sites[r.key] !== undefined) ? S.stats.sites[r.key] : r.val;
        var inp = document.createElement("input");
        inp.type = "text"; inp.size = 4; inp.value = String(cur); inp.style.width = "56px";
        if (S.stats.sites[r.key] !== undefined) inp.style.background = "#243";
        inp.onchange = function () {
          var v = parseInt(inp.value, 10);
          if (!(v >= 0 && v <= 255)) { inp.value = String((S.stats.sites[r.key] !== undefined) ? S.stats.sites[r.key] : r.val); say("range 0-255"); return; }
          pushFqHist("stats");
          if (v === r.val) { delete S.stats.sites[r.key]; inp.style.background = ""; }
          else { S.stats.sites[r.key] = v; inp.style.background = "#243"; }
          renderFqStatsInfo();
        };
        c3.appendChild(inp);
      } else {
        c3.textContent = (r.val === null || r.val === undefined) ? "-" : String(r.val);
      }
      tr.appendChild(c3);
      var c4 = document.createElement("td"); c4.textContent = r.effect || "-"; tr.appendChild(c4);
      var c5 = document.createElement("td"); c5.textContent = r.note; tr.appendChild(c5);
      tbl.appendChild(tr);
    })(rows[ri]);
  }
  renderFqStatsInfo();
}
function renderFqStatsInfo() {
  var info = el("fqStatsInfo");
  if (!info || !S || !S.stock) return;
  var q = null;
  try { q = parseFqStats(S.stock.prg); } catch (e) { q = { ok: false, errors: [String((e && e.message) || e)] }; }
  var n = (S.stats && S.stats.sites) ? Object.keys(S.stats.sites).length : 0;
  info.textContent = "dmg=" + (S.stats ? S.stats.dmg : 1) + " " + n + " site(s) edited (" + (q && q.ok ? "verified vs loaded ROM" : "MISMATCH " + ((q && q.errors.join(" ")) || "?")) + "; live = wasm override now, rom-only = ROM bytes for Mesen/HW/future lifts; starts from stock)";
}
export function songRowDescs(P) {
  var rows = [];
  var ref = referencedSongIds();
  for (var i = 0; i < FQSONG_COUNT; i++) { var sn = P.songs[i]; rows.push({ id: i, ptr: sn.ptr, len: sn.len, ops: sn.ops, ref: !!ref[i] }); }
  return rows;
}
function renderFqSongs() {
  var sel = el("fqSongSel");
  if (!sel || !S || !S.songs || !S.songs.ok) return;
  while (sel.firstChild) sel.removeChild(sel.firstChild);
  var rows = songRowDescs(S.songs);
  for (var i = 0; i < rows.length; i++) { var o = document.createElement("option"); o.value = String(rows[i].id); o.textContent = rows[i].id + ":$" + rows[i].ptr.toString(16) + " " + rows[i].len + "B" + (rows[i].ref ? " *" : ""); sel.appendChild(o); }
  if (!(S.songId >= 0 && S.songId < FQSONG_COUNT)) S.songId = 0;
  sel.value = String(S.songId);
  sel.onchange = () => { S.songId = sel.value | 0; renderFqSongs(); };
  var sn = S.songs.songs[S.songId];
  var info = el("fqSongInfo");
  if (info) info.textContent = "song " + sn.id + " ptr $" + sn.ptr.toString(16) + " len " + sn.len + "B ops " + sn.ops + (rows[sn.id].ref ? " referenced *" : " unreferenced") + " (same-size byte edits; save writes bank-3 patches)";
  var tbl = el("fqSongTbl");
  if (tbl) {
    while (tbl.firstChild) tbl.removeChild(tbl.firstChild);
    var bytes = songBytes(S.songs, sn.id);
    for (var r = 0; r * 16 < bytes.length; r++) {
      var tr = document.createElement("tr");
      var th = document.createElement("td"); th.textContent = "$" + (sn.ptr + r * 16).toString(16); tr.appendChild(th);
      for (var c = 0; c < 16 && r * 16 + c < bytes.length; c++) {
        (function (off) {
          var td = document.createElement("td");
          var inp = document.createElement("input");
          inp.type = "text"; inp.size = 2; inp.value = hex2(bytes[off]); inp.style.width = "34px";
          inp.onchange = () => {
            var v = parseInt(inp.value, 16);
            if (!(v >= 0 && v <= 255)) { inp.value = hex2(songBytes(S.songs, sn.id)[off]); say("range 00-ff"); return; }
            pushFqHist("song");
            var res = setSongByte(S.songs, sn.id, off, v);
            if (res !== true) { S.undo.pop(); say("edit breaks song structure - refused"); renderFqSongs(); return; }
            renderFqSongs();
          };
          td.appendChild(inp); tr.appendChild(td);
        })(r * 16 + c);
      }
      tbl.appendChild(tr);
    }
  }
  var dt = el("fqDmcTbl");
  if (dt) {
    while (dt.firstChild) dt.removeChild(dt.firstChild);
    var dh = document.createElement("tr");
    for (const h of ["idx", "ptr", "$4010-13"]) { var thc = document.createElement("th"); thc.textContent = h; dh.appendChild(thc); }
    dt.appendChild(dh);
    for (var di = 0; di < FQDMC_COUNT; di++) {
      var dr = document.createElement("tr");
      var dc0 = document.createElement("td"); dc0.textContent = String(di); dr.appendChild(dc0);
      var p = dmcPtr(S.stock.prg[3], di);
      var dc1 = document.createElement("td"); dc1.textContent = p < 0 ? "????" : "$" + p.toString(16); dr.appendChild(dc1);
      var rec = dmcRecord(S.stock.prg[3], di);
      var dc2 = document.createElement("td"); dc2.textContent = rec ? Array.from(rec).map(hex2).join(" ") : "????"; dr.appendChild(dc2);
      dt.appendChild(dr);
    }
  }
  var st = el("fqSiteTbl");
  if (st) {
    while (st.firstChild) st.removeChild(st.firstChild);
    var sh = document.createElement("tr");
    for (const h of ["bank", "cpu", "kind", "id", "note"]) { var ths = document.createElement("th"); ths.textContent = h; sh.appendChild(ths); }
    st.appendChild(sh);
    for (const s of FQSONG_SITES) {
      var sr = document.createElement("tr");
      var c0 = document.createElement("td"); c0.textContent = String(s.bank); sr.appendChild(c0);
      var c1 = document.createElement("td"); c1.textContent = "$" + s.cpu.toString(16); sr.appendChild(c1);
      var c2 = document.createElement("td"); c2.textContent = s.kind; sr.appendChild(c2);
      var c3 = document.createElement("td"); c3.textContent = (s.id === null || s.id === undefined) ? "dyn" : ("$" + s.id.toString(16)); sr.appendChild(c3);
      var c4 = document.createElement("td"); c4.textContent = s.note || ""; sr.appendChild(c4);
      st.appendChild(sr);
    }
  }
}
