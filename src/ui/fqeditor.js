// FQ wave-group editor (table UI over src/pack/fqwaves.js).
// DOM only inside open/close; pure helpers exported for headless tests.
import { parseWaves, serializeWaves, setGroupType, setGroupAge, FQW_BANK, FQW_GROUP_BOUNDS } from "../pack/fqwaves.js";
import { makePatch, newCustomId, diffRuns } from "../pack/overlay.js";
import { saveCustomPack } from "../pack/store.js";
let api = null;
let S = null;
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
export function wavesPatches(stockBank, baseOff, editedRegion) {
  const out = [];
  const ref = stockBank.slice(baseOff, baseOff + editedRegion.length);
  for (const run of diffRuns(ref, editedRegion)) out.push({ bank: FQW_BANK, off: baseOff + run.off, bytes: run.bytes });
  return out;
}
function hex2(v) { v = v & 255; return (v < 16 ? "0" : "") + v.toString(16); }
function render() {
  const tbl = el("fqWaveTbl");
  if (!tbl) return;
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
    ps.onchange = () => { S.groups[r.gi].records[r.ri].prefix = ps.value | 0; };
    c2.appendChild(ps); tr.appendChild(c2);
    for (const k of ["type", "age"]) {
      const td = document.createElement("td");
      const inp = document.createElement("input");
      inp.type = "text"; inp.size = 4; inp.value = hex2(r[k]); inp.style.width = "56px";
      inp.onchange = () => {
        const v = parseInt(inp.value, 16);
        if (!(v >= 0 && v <= 255)) { inp.value = hex2(r[k]); say("range 00-ff"); return; }
        if (k === "type") setGroupType(S.groups, r.gi, r.ri, v); else setGroupAge(S.groups, r.gi, r.ri, v);
      };
      td.appendChild(inp); tr.appendChild(td);
    }
    tbl.appendChild(tr);
  }
  const info = el("fqWaveInfo");
  if (info) info.textContent = rows.length + " records (prefix/type/age per wave lane; save writes bank-6 patches)";
}
async function saveAsPack() {
  const nameEl = el("fqPackName");
  const name = ((nameEl && nameEl.value) || "").trim().slice(0, 80) || ("fq-waves-" + Date.now().toString(36));
  try {
    if (!S.stock) throw new Error("no stock pack (pick a ROM first)");
    const ser = serializeWaves({ groups: S.groups });
const runs = wavesPatches(S.stock.prg[FQW_BANK], FQW_GROUP_BOUNDS[0].start, ser);
    if (!runs.length) { say("no changes to save"); return; }
    const patches = runs.map((r) => makePatch("prg", r.bank, r.off, r.bytes));
    const id = newCustomId();
    const doc = { customVersion: 1, id, name, baseCrc: S.stock.meta.crc32, patches, editorVersion: "fqc2", builtAt: new Date().toISOString() };
    await saveCustomPack(doc);
    try { await api.refreshPacks(); } catch (e) {}
    try { if (api.setPack) api.setPack(id); } catch (e2) {}
    say("saved pack " + name + " [" + id + "] (" + patches.length + " patches, now active)");
  } catch (e) { say("save failed: " + String((e && e.message) || e).slice(0, 120)); }
}
export async function openFQEditor(a, opts) {
  api = a;
  const game = (opts && opts.game) || "fq";
  const stock = await api.loadStock(game);
  if (!stock) { say("Pick a ROM on the play page first - the editor needs the stock pack."); return false; }
  const b6 = stock.prg[FQW_BANK];
  const parsed = parseWaves(b6);
  if (!parsed.ok) { say("parse failed: " + parsed.errors.join(" ")); return false; }
  try { const cc = document.getElementById("fqEditorCtn"); if (cc) cc.hidden = false; } catch (e) {}
  S = { stock, groups: parsed.groups };
  render();
  const sv = el("fqSaveBtn");
  if (sv) sv.onclick = saveAsPack;
  const rs = el("fqResetBtn");
  if (rs) rs.onclick = () => { const q = parseWaves(stock.prg[FQW_BANK]); if (q.ok) { S.groups = q.groups; render(); say("reset to stock"); } };
  say("loaded " + parsed.groups.length + " wave groups");
  return true;
}
export function closeFQEditor() { try { const cc = document.getElementById("fqEditorCtn"); if (cc) cc.hidden = true; } catch (e) {} S = null; api = null; }
