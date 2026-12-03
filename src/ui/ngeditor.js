// NG enemy damage editor (table UI over src/pack/ngstats.js D1).
// Kind-indexed damage bytes (bank 0 +0x3560, 50 kinds); Save-as-pack writes
// one prg overlay patch, active immediately via the pack selector.
// DOM: static ngEditorCtn block in index.html, rows rendered dynamically.
import { parseDamage, serializeDamage, isSafeDamageValue, ngKindLabel, NGDMG_COUNT, NGDMG_BANK, NGDMG_OFF } from "../pack/ngstats.js";
import { makePatch, newCustomId } from "../pack/overlay.js";
import { saveCustomPack } from "../pack/store.js";
let api = null;
let S = null;
function el(id) { return document.getElementById(id); }
function say(m) {
  const s = el("ngEdStatus");
  if (s) s.textContent = String(m);
  try { if (api) api.log("ngeditor: " + m); } catch (e) {}
}
function snapState() { return { values: S.values.slice() }; }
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
    S.values = h.snap.values.slice();
  } catch (e) { return false; }
  updateHistBtns(); render(); return true;
}
export function redoNg() {
  if (!S || !S.redo.length) return false;
  try {
    S.undo.push(snapState());
    const h = S.redo.pop();
    S.values = h.snap.values.slice();
  } catch (e) { return false; }
  updateHistBtns(); render(); return true;
}
function render() {
  const t = el("ngDmgTbl");
  if (!t || !S) return;
  while (t.firstChild) t.removeChild(t.firstChild);
  const head = document.createElement("tr");
  for (const h of ["kind", "enemy", "dmg", "stock"]) {
    const th = document.createElement("th");
    th.textContent = h;
    th.style.cssText = "padding:2px 8px";
    head.appendChild(th);
  }
  t.appendChild(head);
  let pendSnap = null;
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
    const tdV = document.createElement("td");
    const inp = document.createElement("input");
    inp.type = "number"; inp.min = "0"; inp.max = "255";
    inp.value = String(S.values[i]);
    inp.style.cssText = "width:64px";
    inp.dataset.kind = String(i);
    inp.addEventListener("focus", () => { pendSnap = snapState(); });
    inp.addEventListener("change", () => {
      const k = parseInt(inp.dataset.kind, 10);
      let v = Math.round(Number(inp.value));
      if (!Number.isFinite(v)) v = S.base[k];
      v = Math.max(0, Math.min(255, v | 0));
      if (!isSafeDamageValue(v)) v = S.base[k];
      if (pendSnap) { S.undo.push({ label: "kind " + k, snap: pendSnap }); if (S.undo.length > 60) S.undo.shift(); S.redo.length = 0; pendSnap = null; }
      S.values[k] = v;
      inp.value = String(v);
      updateHistBtns();
      const inf = el("ngDmgInfo");
      if (inf) inf.textContent = S.values.some((x, j) => x !== S.base[j]) ? "modified (unsaved)" : "stock damage table (50 kinds)";
    });
    tdV.appendChild(inp);
    tr.appendChild(tdV);
    const tdS = document.createElement("td");
    tdS.textContent = String(S.base[i]);
    tdS.style.cssText = "padding:2px 8px;color:#9c9";
    tr.appendChild(tdS);
  }
  const inf = el("ngDmgInfo");
  if (inf) inf.textContent = S.values.some((x, j) => x !== S.base[j]) ? "modified (unsaved)" : "stock damage table (50 kinds)";
}
async function saveAsPack() {
  const nameEl = el("ngPackName");
  const name = ((nameEl && nameEl.value) || "").trim().slice(0, 80) || ("ng-damage-" + Date.now().toString(36));
  try {
    if (!S || !S.stock) throw new Error("no stock pack (pick a ROM first)");
    const bytes = serializeDamage(S.values);
    const base = S.stock.prg[NGDMG_BANK].slice(NGDMG_OFF, NGDMG_OFF + NGDMG_COUNT);
    let same = bytes.length === base.length;
    if (same) for (let i = 0; i < bytes.length; i++) if (bytes[i] !== base[i]) { same = false; break; }
    if (same) { say("no changes to save"); return; }
    const patches = [makePatch("prg", NGDMG_BANK, NGDMG_OFF, bytes)];
    const id = newCustomId();
    const doc = { customVersion: 1, id, name, baseCrc: S.stock.meta.crc32, patches, editorVersion: "nge1", builtAt: new Date().toISOString() };
    await saveCustomPack(doc);
    try { await api.refreshPacks(); } catch (e) {}
    try { if (api.setPack) api.setPack(id); } catch (e2) {}
    say("saved pack " + name + " [" + id + "] (now active)");
  } catch (e) { say("save failed: " + String((e && e.message) || e).slice(0, 120)); }
}
function resetToStock() {
  if (!S) return;
  pushHist("reset");
  S.values = S.base.slice();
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
  try { const cc = document.getElementById("ngEditorCtn"); if (cc) cc.hidden = false; } catch (e) {}
  S = { stock, base: parsed.values.slice(), values: parsed.values.slice(), undo: [], redo: [] };
  render();
  updateHistBtns();
  try {
    const sv = el("ngSaveBtn"); if (sv) sv.onclick = () => { saveAsPack().catch((e) => say("save err " + String((e && e.message) || e).slice(0, 80))); };
    const rs = el("ngResetBtn"); if (rs) rs.onclick = () => { try { resetToStock(); } catch (e) {} };
    const un = el("ngUndoBtn"); if (un) un.onclick = () => { undoNg(); };
    const rd = el("ngRedoBtn"); if (rd) rd.onclick = () => { redoNg(); };
  } catch (e) {}
  say("damage table loaded (kinds 00-43 deal 1-3; 44-49 unused FF)");
  return true;
}
export function closeNGEditor() {
  try { const cc = document.getElementById("ngEditorCtn"); if (cc) cc.hidden = true; } catch (e) {}
  S = null; api = null;
}
