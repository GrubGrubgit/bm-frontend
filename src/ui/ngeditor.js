// NG enemy damage+HP editor (table UI over src/pack/ngstats.js D1/D2).
// Kind-indexed damage bytes (bank 0 +0x3560, 50 kinds) and HP bytes
// (bank 0 +0x3530, 48 kinds 00-47); Save-as-pack writes one prg overlay
// patch per changed table, active immediately via the pack selector.
// DOM: static ngEditorCtn block in index.html, rows rendered dynamically.
import { parseDamage, serializeDamage, isSafeDamageValue, ngKindLabel, NGDMG_COUNT, NGDMG_BANK, NGDMG_OFF, parseHp, serializeHp, isSafeHpValue, NGHP_COUNT, NGHP_BANK, NGHP_OFF, parseDefense, serializeDefense, isSafeDefenseValue, NGDEF_COUNT, NGDEF_BANK, NGDEF_OFF } from "../pack/ngstats.js";
import { makePatch, newCustomId } from "../pack/overlay.js";
import { saveCustomPack } from "../pack/store.js";
import { packIpsResult, downloadPackJson, downloadPackIps } from "../pack/exportdl.js";
let api = null;
let S = null;
function el(id) { return document.getElementById(id); }
function say(m) {
  const s = el("ngEdStatus");
  if (s) s.textContent = String(m);
  try { if (api) api.log("ngeditor: " + m); } catch (e) {}
}
function snapState() { return { dmg: S.dmg.slice(), hp: S.hp.slice(), def: S.def.slice() }; }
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
    const u = el("ngUndoBtn"); if (u) u.disabled = !(S && S.undo && S.undo.length);
    const r = el("ngRedoBtn"); if (r) r.disabled = !(S && S.redo && S.redo.length);
  } catch (e) {}
}
export function undoNg() {
  if (!S || !S.undo.length) return false;
  try {
    S.redo.push(snapState());
    const h = S.undo.pop();
    S.dmg = h.snap.dmg.slice(); S.hp = h.snap.hp.slice(); S.def = h.snap.def.slice();
  } catch (e) { return false; }
  updateHistBtns(); render(); return true;
}
export function redoNg() {
  if (!S || !S.undo.length) return false;
  try {
    S.undo.push(snapState());
    const h = S.redo.pop();
    S.dmg = h.snap.dmg.slice(); S.hp = h.snap.hp.slice(); S.def = h.snap.def.slice();
  } catch (e) { return false; }
  updateHistBtns(); render(); return true;
}
function dirty() {
  return S.dmg.some((x, j) => x !== S.dmgBase[j]) || S.hp.some((x, j) => x !== S.hpBase[j]) || S.def.some((x, j) => x !== S.defBase[j]);
}
function numInput(row, kind, arr, base, safe, tag) {
  const inp = document.createElement("input");
  inp.type = "number"; inp.min = "0"; inp.max = "255";
  inp.value = String(arr[kind]);
  inp.style.cssText = "width:56px";
  inp.dataset.kind = String(kind);
  let pendSnap = null;
  inp.addEventListener("focus", () => { pendSnap = snapState(); });
  inp.addEventListener("change", () => {
    const k = parseInt(inp.dataset.kind, 10);
    let v = Math.round(Number(inp.value));
    if (!Number.isFinite(v)) v = base[k];
    v = Math.max(0, Math.min(255, v | 0));
    if (!safe(v)) v = base[k];
    if (pendSnap) { S.undo.push({ label: tag + k, snap: pendSnap }); if (S.undo.length > 60) S.undo.shift(); S.redo.length = 0; pendSnap = null; }
    arr[k] = v;
    inp.value = String(v);
    updateHistBtns();
    const inf = el("ngDmgInfo");
    if (inf) inf.textContent = dirty() ? "modified (unsaved)" : "stock tables (dmg 50 + hp 48 + def 48 kinds)";
  });
  return inp;
}
function render() {
  const t = el("ngDmgTbl");
  if (!t || !S) return;
  while (t.firstChild) t.removeChild(t.firstChild);
  const head = document.createElement("tr");
  for (const h of ["kind", "enemy", "dmg", "hp", "def", "stock"]) {
    const th = document.createElement("th");
    th.textContent = h;
    th.style.cssText = "padding:2px 8px";
    head.appendChild(th);
  }
  t.appendChild(head);
  for (let i = 0; i < NGDMG_COUNT; i++) {
    const tr = document.createElement("tr");
    const tdK = document.createElement("td");
    tdK.textContent = ("0" + i.toString(16)).slice(-2);
    tdK.style.cssText = "padding:2px 8px;color:#8cf";
    tr.appendChild(tdK);
    const tdN = document.createElement("td");
    tdN.textContent = ngKindLabel(i);
    tdN.style.cssText = "padding:2px 8px;text-align:left";
    tr.appendChild(tdN);
    const tdD = document.createElement("td");
    tdD.appendChild(numInput(tr, i, S.dmg, S.dmgBase, isSafeDamageValue, "dmg "));
    tr.appendChild(tdD);
    const tdH = document.createElement("td");
    if (i < NGHP_COUNT) tdH.appendChild(numInput(tr, i, S.hp, S.hpBase, isSafeHpValue, "hp "));
    else tdH.textContent = "-";
    tr.appendChild(tdH);
    const tdF = document.createElement("td");
    if (i < NGDEF_COUNT) tdF.appendChild(numInput(tr, i, S.def, S.defBase, isSafeDefenseValue, "def "));
    else tdF.textContent = "-";
    tr.appendChild(tdF);
    const tdS = document.createElement("td");
    tdS.textContent = String(S.dmgBase[i]) + (i < NGHP_COUNT ? "/" + S.hpBase[i] : "") + (i < NGDEF_COUNT ? "/" + S.defBase[i] : "");
    tdS.style.cssText = "padding:2px 8px;color:#9c9";
    tr.appendChild(tdS);
    t.appendChild(tr);
  }
  const inf = el("ngDmgInfo");
  if (inf) inf.textContent = dirty() ? "modified (unsaved)" : "stock tables (dmg 50 + hp 48 + def 48 kinds)";
}
export function buildNgDoc(stock, dmg, hp, def, name) {
  if (!stock) throw new Error("no stock pack (pick a ROM first)");
  const patches = [];
  const dBytes = serializeDamage(dmg);
  const dBase = stock.prg[NGDMG_BANK].slice(NGDMG_OFF, NGDMG_OFF + NGDMG_COUNT);
  let dSame = true;
  for (let i = 0; i < dBytes.length; i++) if (dBytes[i] !== dBase[i]) { dSame = false; break; }
  if (!dSame) patches.push(makePatch("prg", NGDMG_BANK, NGDMG_OFF, dBytes));
  const hBytes = serializeHp(hp);
  const hBase = stock.prg[NGHP_BANK].slice(NGHP_OFF, NGHP_OFF + NGHP_COUNT);
  let hSame = true;
  for (let i = 0; i < hBytes.length; i++) if (hBytes[i] !== hBase[i]) { hSame = false; break; }
  if (!hSame) patches.push(makePatch("prg", NGHP_BANK, NGHP_OFF, hBytes));
  const fBytes = serializeDefense(def);
  const fBase = stock.prg[NGDEF_BANK].slice(NGDEF_OFF, NGDEF_OFF + NGDEF_COUNT);
  let fSame = true;
  for (let i = 0; i < fBytes.length; i++) if (fBytes[i] !== fBase[i]) { fSame = false; break; }
  if (!fSame) patches.push(makePatch("prg", NGDEF_BANK, NGDEF_OFF, fBytes));
  const id = newCustomId();
  return { customVersion: 1, id: id, name: name, baseCrc: stock.meta.crc32, patches: patches, editorVersion: "nge2", builtAt: new Date().toISOString() };
}
function ngDocName() {
  const nameEl = el("ngPackName");
  return ((nameEl && nameEl.value) || "").trim().slice(0, 80) || ("ng-stats-" + Date.now().toString(36));
}
async function exportNgJson() {
  try {
    if (!S || !S.stock) throw new Error("no stock pack (pick a ROM first)");
    const doc = buildNgDoc(S.stock, S.dmg, S.hp, S.def, ngDocName());
    if (!doc.patches.length) { say("no changes to export"); return; }
    await downloadPackJson(api, doc, "ng-pack");
    say("exported json " + doc.id);
  } catch (e) { say("export failed: " + String((e && e.message) || e).slice(0, 120)); }
}
async function exportNgIps() {
  try {
    if (!S || !S.stock) throw new Error("no stock pack (pick a ROM first)");
    const doc = buildNgDoc(S.stock, S.dmg, S.hp, S.def, ngDocName());
    const r = await downloadPackIps(api, doc, "ng-pack");
    if (!r.ok) { say("ips export rejected: " + r.errors.join(" ")); return; }
    if (r.note) say("ips note: " + r.note);
    else say("ips exported (" + r.count + " patches, " + r.bytes.length + "B)");
  } catch (e) { say("ips export failed: " + String((e && e.message) || e).slice(0, 120)); }
}
async function saveAsPack() {
  const name = ngDocName();
  try {
    const doc = buildNgDoc(S.stock, S.dmg, S.hp, S.def, name);
    if (!doc.patches.length) { say("no changes to save"); return; }
    if (api.saveCustomPack) await api.saveCustomPack(doc);
    else await saveCustomPack(doc);
    try { await api.refreshPacks(); } catch (e) {}
    try { if (api.setPack) api.setPack(doc.id); } catch (e2) {}
    say("saved pack " + name + " [" + doc.id + "] (now active)");
  } catch (e) { say("save failed: " + String((e && e.message) || e).slice(0, 120)); }
}
function resetToStock() {
  if (!S) return;
  pushHist("reset");
  S.dmg = S.dmgBase.slice(); S.hp = S.hpBase.slice(); S.def = S.defBase.slice();
  render();
  say("reset to stock");
}
export async function openNGEditor(a, opts) {
  api = a;
  const game = (opts && opts.game) || "ng";
  const stock = await api.loadStock(game);
  if (!stock) { say("Pick a ROM on the play page first - the editor needs the stock pack."); return false; }
  const parsed = parseDamage(stock.prg[NGDMG_BANK]);
  if (!parsed.ok) { say("damage parse failed: " + parsed.errors.join(" ")); return false; }
  const parsedH = parseHp(stock.prg[NGHP_BANK]);
  if (!parsedH.ok) { say("hp parse failed: " + parsedH.errors.join(" ")); return false; }
  const parsedF = parseDefense(stock.prg[NGDEF_BANK]);
  if (!parsedF.ok) { say("def parse failed: " + parsedF.errors.join(" ")); return false; }
  try { const cc = document.getElementById("ngEditorCtn"); if (cc) cc.hidden = false; } catch (e) {}
  S = { stock, dmgBase: parsed.values.slice(), dmg: parsed.values.slice(), hpBase: parsedH.values.slice(), hp: parsedH.values.slice(), defBase: parsedF.values.slice(), def: parsedF.values.slice(), undo: [], redo: [] };
  render();
  updateHistBtns();
  try {
    const sv = el("ngSaveBtn"); if (sv) sv.onclick = () => { saveAsPack().catch((e) => say("save err " + String((e && e.message) || e).slice(0, 80))); };
    const nx = el("ngExportBtn"); if (nx) nx.onclick = () => { exportNgJson(); };
    const ni = el("ngIpsBtn"); if (ni) ni.onclick = () => { exportNgIps(); };
    const rs = el("ngResetBtn"); if (rs) rs.onclick = () => { try { resetToStock(); } catch (e) {} };
    const un = el("ngUndoBtn"); if (un) un.onclick = () => { undoNg(); };
    const rd = el("ngRedoBtn"); if (rd) rd.onclick = () => { redoNg(); };
  } catch (e) {}
  say("stats loaded (dmg kinds 00-43 deal 1-3; hp 0 = 1-hit kill, barbarian 16; def per-kind threshold)");
  return true;
}
export function closeNGEditor() {
  try { const cc = document.getElementById("ngEditorCtn"); if (cc) cc.hidden = true; } catch (e) {}
  S = null; api = null;
}
