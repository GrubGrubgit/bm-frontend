// CV2 stats editor (bank-1 tables + live per-type overrides).
// DOM only inside open/close; pure helpers exported for headless tests.
import { parseWhip, parseSub, parseTouch, cv2StatRowDescs, cv2StatsPatches, cv2StatsDocVals, cv2KindKeyOk, CV2SPAWN, CV2WHIP_COUNT, CV2WHIP_STOCK, CV2SUB_COUNT, CV2SUB_STOCK, CV2TOUCH_COUNT, CV2TOUCH_STOCK } from "../pack/cv2stats.js";
import { makePatch, newCustomId } from "../pack/overlay.js";
import { saveCustomPack } from "../pack/store.js";
import { downloadPackJson, downloadPackIps } from "../pack/exportdl.js";
let api = null;
let S = null;
function el(id) { return document.getElementById(id); }
function say(m) { const st = el("cv2EdStatus"); if (st) st.textContent = m; try { api.log("cv2editor: " + m); } catch (e) {} }
function stockOf(tab, idx) {
  if (tab === "whip") return CV2WHIP_STOCK[idx];
  if (tab === "sub") return CV2SUB_STOCK[idx];
  return CV2TOUCH_STOCK[idx];
}
function editedArr(tab) {
  if (tab === "whip") return S.whip;
  if (tab === "sub") return S.sub;
  return S.touch;
}
function editedCount() {
  var n = 0;
  const tabs = ["whip", "sub", "touch"];
  for (var ti = 0; ti < 3; ti++) {
    var a = editedArr(tabs[ti]);
    for (var i = 0; i < a.length; i++) if ((a[i] | 0) !== stockOf(tabs[ti], i)) n++;
  }
  return n;
}
export function buildCv2Doc(stock, edited, kinds, name) {
  if (!stock) throw new Error("no stock pack (pick a ROM first)");
  const patches = [];
  const runs = cv2StatsPatches(stock.prg[1], edited);
  for (var i = 0; i < runs.length; i++) patches.push(makePatch("prg", runs[i].bank, runs[i].off, runs[i].bytes));
  const id = newCustomId();
  const statVals = cv2StatsDocVals(kinds);
  const doc = { customVersion: 1, id: id, name: name, baseCrc: stock.meta.crc32, patches: patches, editorVersion: "cv2c1", builtAt: new Date().toISOString() };
  if (statVals.kinds) doc.stats = { cv2: statVals };
  return doc;
}
function cv2DocName(fallback) {
  const nameEl = el("cv2PackName");
  return ((nameEl && nameEl.value) || "").trim().slice(0, 80) || (fallback + Date.now().toString(36));
}
async function exportCv2Json() {
  try {
    if (!S || !S.stock) throw new Error("no stock pack (pick a ROM first)");
    const doc = buildCv2Doc(S.stock, { whip: S.whip, sub: S.sub, touch: S.touch }, S.kinds, cv2DocName("cv2-stats-"));
    if (!doc.patches.length && !doc.stats) { say("no changes to export"); return; }
    await downloadPackJson(api, doc, "cv2-pack");
    say("exported json " + doc.id);
  } catch (e) { say("export failed: " + String((e && e.message) || e).slice(0, 120)); }
}
async function exportCv2Ips() {
  try {
    if (!S || !S.stock) throw new Error("no stock pack (pick a ROM first)");
    const doc = buildCv2Doc(S.stock, { whip: S.whip, sub: S.sub, touch: S.touch }, S.kinds, cv2DocName("cv2-stats-"));
    const rr = await downloadPackIps(api, doc, "cv2-pack");
    if (!rr.ok) { say("ips export rejected: " + rr.errors.join(" ")); return; }
    if (rr.note) say("ips note: " + rr.note);
    else say("ips exported (" + rr.count + " patches, " + rr.bytes.length + "B)");
  } catch (e) { say("ips export failed: " + String((e && e.message) || e).slice(0, 120)); }
}
async function saveAsPack() {
  const nameEl = el("cv2PackName");
  const name = ((nameEl && nameEl.value) || "").trim().slice(0, 80) || ("cv2-stats-" + Date.now().toString(36));
  try {
    const doc = buildCv2Doc(S.stock, { whip: S.whip, sub: S.sub, touch: S.touch }, S.kinds, name);
    if (!doc.patches.length && !doc.stats) { say("no changes to save"); return; }
    await saveCustomPack(doc);
    try { await api.refreshPacks(); } catch (e) {}
    try { if (api.setPack) api.setPack(doc.id); } catch (e2) {}
    say("saved pack " + name + " [" + doc.id + "] (" + doc.patches.length + " patches, now active)");
  } catch (e) { say("save failed: " + String((e && e.message) || e).slice(0, 120)); }
}
function renderStatsTbl() {
  const tbl = el("cv2StatsTbl");
  if (!tbl || !S) return;
  while (tbl.firstChild) tbl.removeChild(tbl.firstChild);
  const head = document.createElement("tr");
  const hh = ["tab", "idx", "stock", "value", "effect", "note"];
  for (var hi = 0; hi < hh.length; hi++) { const th = document.createElement("th"); th.textContent = hh[hi]; head.appendChild(th); }
  tbl.appendChild(head);
  const rows = cv2StatRowDescs();
  for (var ri = 0; ri < rows.length; ri++) {
    (function (rr) {
      const tr = document.createElement("tr");
      const c0 = document.createElement("td"); c0.textContent = rr.tab; tr.appendChild(c0);
      const c1 = document.createElement("td"); c1.textContent = "0x" + rr.idx.toString(16); tr.appendChild(c1);
      const c2 = document.createElement("td"); c2.textContent = "0x" + rr.stock.toString(16); tr.appendChild(c2);
      const c3 = document.createElement("td");
      const inp = document.createElement("input");
      inp.type = "text"; inp.size = 5; inp.value = String(editedArr(rr.tab)[rr.idx]); inp.style.width = "64px";
      if ((editedArr(rr.tab)[rr.idx] | 0) !== rr.stock) inp.style.background = "#243";
      inp.onchange = function () {
        const v = parseInt(inp.value, 10);
        if (!(v >= 0 && v <= 255)) { inp.value = String(editedArr(rr.tab)[rr.idx]); say("range 0..255"); return; }
        editedArr(rr.tab)[rr.idx] = v;
        inp.style.background = (v !== rr.stock) ? "#243" : "";
        renderStatsInfo();
      };
      c3.appendChild(inp); tr.appendChild(c3);
      const c4 = document.createElement("td"); c4.textContent = "rom"; tr.appendChild(c4);
      const c5 = document.createElement("td"); c5.textContent = rr.note; tr.appendChild(c5);
      tbl.appendChild(tr);
    })(rows[ri]);
  }
  renderStatsInfo();
}
function renderStatsInfo() {
  const info = el("cv2StatsInfo");
  if (!info || !S || !S.stock) return;
  var msg = "verified vs loaded ROM", ok = true;
  try {
    const b1 = S.stock.prg[1];
    const w = parseWhip(b1), s2 = parseSub(b1), t = parseTouch(b1);
    if (!w.ok || !s2.ok || !t.ok) { ok = false; msg = "MISMATCH " + w.errors.join(" ") + s2.errors.join(" ") + t.errors.join(" "); }
  } catch (e) { ok = false; msg = String((e && e.message) || e); }
  const kinds = Object.keys(S.kinds).length;
  info.textContent = "tables edited " + editedCount() + "/50, live kinds " + kinds + " (" + msg + "; tables = rom patches both engines, kinds = wasm-only sticky)";
}
function renderKindsTbl() {
  const tbl = el("cv2KindsTbl");
  if (!tbl || !S) return;
  while (tbl.firstChild) tbl.removeChild(tbl.firstChild);
  const head = document.createElement("tr");
  const hh = ["type", "hp", "touch", ""];
  for (var hi = 0; hi < hh.length; hi++) { const th = document.createElement("th"); th.textContent = hh[hi]; head.appendChild(th); }
  tbl.appendChild(head);
  const keys = Object.keys(S.kinds).sort(function (a, b) { return (+a) - (+b); });
  for (var ki = 0; ki < keys.length; ki++) {
    (function (k) {
      const tr = document.createElement("tr");
      const e2 = S.kinds[k] || {};
      const c0 = document.createElement("td"); c0.textContent = "0x" + (+k).toString(16) + " (" + k + ")"; tr.appendChild(c0);
      const c1 = document.createElement("td"); c1.textContent = (e2.hp === undefined) ? "-" : String(e2.hp); tr.appendChild(c1);
      const c2 = document.createElement("td"); c2.textContent = (e2.touch === undefined) ? "-" : String(e2.touch); tr.appendChild(c2);
      const c3 = document.createElement("td");
      const b = document.createElement("button"); b.textContent = "x";
      b.onclick = function () { delete S.kinds[k]; renderKindsTbl(); };
      c3.appendChild(b); tr.appendChild(c3);
      tbl.appendChild(tr);
    })(keys[ki]);
  }
  renderKindsInfo();
}
function renderSpawnTbl() {
  const tbl = el("cv2SpawnTbl");
  const sel = el("cv2SpawnArea");
  const info = el("cv2SpawnInfo");
  if (!tbl || !sel || !S) return;
  const areas = Object.keys(CV2SPAWN).sort(function (a, b) { return (+a) - (+b); });
  if (!sel.options.length) {
    for (var ai = 0; ai < areas.length; ai++) { const o = document.createElement("option"); o.value = areas[ai]; o.textContent = "area " + areas[ai]; sel.appendChild(o); }
    sel.onchange = renderSpawnTbl;
  }
  var area = sel.value || areas[0];
  if (!CV2SPAWN[area]) area = areas[0];
  sel.value = area;
  while (tbl.firstChild) tbl.removeChild(tbl.firstChild);
  const head = document.createElement("tr");
  const hh = ["type", "record hp", "final hp", "screens", ""];
  for (var hi = 0; hi < hh.length; hi++) { const th = document.createElement("th"); th.textContent = hh[hi]; head.appendChild(th); }
  tbl.appendChild(head);
  const rows = CV2SPAWN[area];
  const keys = Object.keys(rows).sort(function (a, b) { return (+a) - (+b); });
  for (var ki = 0; ki < keys.length; ki++) {
    (function (k) {
      const e = rows[k];
      const tr = document.createElement("tr");
      const c0 = document.createElement("td"); c0.textContent = "0x" + (+k).toString(16) + " (" + k + ")"; tr.appendChild(c0);
      const c1 = document.createElement("td"); c1.textContent = e.hp.map(function (v) { return "0x" + v.toString(16); }).join(" "); tr.appendChild(c1);
      const c2 = document.createElement("td"); c2.textContent = e.final.map(function (v) { return "0x" + v.toString(16); }).join(" "); tr.appendChild(c2);
      const c3 = document.createElement("td"); c3.textContent = String(e.n); tr.appendChild(c3);
      const c4 = document.createElement("td"); c4.textContent = e.note || ""; tr.appendChild(c4);
      tbl.appendChild(tr);
    })(keys[ki]);
  }
  if (info) info.textContent = "stock spawn HP, area " + area + " (" + keys.length + " types; record hp -> final via doubling rule; read-only reference for kinds overrides; areas 6/7 have no ROM data; kinds overrides cover types 0-63 only)";
}
function renderKindsInfo() {
  const info = el("cv2KindsInfo");
  if (!info || !S) return;
  info.textContent = "live per-type overrides " + Object.keys(S.kinds).length + " (hp = final spawn HP after doubling via cv2_kind_set, touch = final contact damage via cv2_touch_set; wasm only, no ROM bytes)";
}
function kindsFromInputs() {
  const tEl = el("cv2KindType"), hEl = el("cv2KindHp"), cEl = el("cv2KindTouch");
  const t = ((tEl && tEl.value) || "").trim();
  if (!cv2KindKeyOk(t)) { say("type 0..63"); return null; }
  const out = {};
  const h = ((hEl && hEl.value) || "").trim(), c = ((cEl && cEl.value) || "").trim();
  if (h !== "") { const hv = parseInt(h, 10); if (!(hv >= 0 && hv <= 255)) { say("hp range 0..255"); return null; } out.hp = hv; }
  if (c !== "") { const cv = parseInt(c, 10); if (!(cv >= 0 && cv <= 255)) { say("touch range 0..255"); return null; } out.touch = cv; }
  return { type: t, vals: out };
}
export async function openCV2Editor(a, opts) {
  api = a;
  const game = (opts && opts.game) || "cv2";
  const stock = await api.loadStock(game);
  if (!stock) { say("Pick a ROM on the play page first - the editor needs the stock pack."); return false; }
  const b1 = stock.prg[1];
  const w = parseWhip(b1), s2 = parseSub(b1), t = parseTouch(b1);
  if (!w.ok || !s2.ok || !t.ok) { say("parse failed: " + w.errors.join(" ") + s2.errors.join(" ") + t.errors.join(" ")); return false; }
  try { const cc = document.getElementById("cv2EditorCtn"); if (cc) cc.hidden = false; } catch (e) {}
  S = { stock: stock, whip: w.values.slice(), sub: s2.values.slice(), touch: t.values.slice(), kinds: {} };
  renderStatsTbl();
  renderKindsTbl();
  renderSpawnTbl();
  const sv = el("cv2SaveBtn");
  if (sv) sv.onclick = saveAsPack;
  const xj = el("cv2ExportBtn");
  if (xj) xj.onclick = function () { exportCv2Json(); };
  const xi = el("cv2IpsBtn");
  if (xi) xi.onclick = function () { exportCv2Ips(); };
  const r2 = el("cv2ResetBtn");
  if (r2) r2.onclick = function () {
    S.whip = w.values.slice(); S.sub = s2.values.slice(); S.touch = t.values.slice(); S.kinds = {};
    renderStatsTbl(); renderKindsTbl(); renderSpawnTbl(); say("reset to stock");
  };
  const ks = el("cv2KindSetBtn");
  if (ks) ks.onclick = function () {
    const q = kindsFromInputs();
    if (!q) return;
    if (!Object.keys(q.vals).length) { delete S.kinds[q.type]; }
    else S.kinds[q.type] = q.vals;
    renderKindsTbl(); say("kind " + q.type + " set");
  };
  const kc = el("cv2KindClrBtn");
  if (kc) kc.onclick = function () {
    const tEl = el("cv2KindType");
    const t2 = ((tEl && tEl.value) || "").trim();
    if (t2 !== "" && S.kinds[t2]) { delete S.kinds[t2]; renderKindsTbl(); say("kind " + t2 + " cleared"); }
    else say("type 0..63 in the box to clear");
  };
  say("loaded whip/sub/touch tables");
  return true;
}
export function closeCV2Editor() { try { const cc = document.getElementById("cv2EditorCtn"); if (cc) cc.hidden = true; } catch (e) {} S = null; api = null; }
