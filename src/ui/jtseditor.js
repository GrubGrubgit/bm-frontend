// JTS screen-record editor (table UI over src/pack/jtsscreens.js).
// DOM only inside open/close; pure helpers exported for headless tests.
import { parseScreens, serializeScreens, setScreenField, JTSS_B7, JTSS_B2, JTSS_B3, JTSS_B7_TABLES, JTSS_B7_END, JTSS_B2_OFF, JTSS_B2_COUNT, JTSS_B2F_OFF, JTSS_B2F_COUNT, JTSS_B3_OFF, JTSS_B3_COUNT, JTSS_KEYS } from "../pack/jtsscreens.js";
import { makePatch, newCustomId, diffRuns } from "../pack/overlay.js";
import { saveCustomPack } from "../pack/store.js";
let api = null;
let S = null;
function el(id) { return document.getElementById(id); }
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
function hex4(v) { v = v & 65535; let s = v.toString(16); while (s.length < 4) s = "0" + s; return s; }
function render() {
  const tbl = el("jtsScreenTbl");
  if (!tbl) return;
  while (tbl.firstChild) tbl.removeChild(tbl.firstChild);
  const head = document.createElement("tr");
  for (const h of ["entry"].concat(JTSS_KEYS)) { const th = document.createElement("th"); th.textContent = h; head.appendChild(th); }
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
          if (!setScreenField(S.entries, e.index, k, v)) { inp.value = hex4(e[k]); say("refused"); }
        };
        td.appendChild(inp);
      }
      tr.appendChild(td);
    }
    tbl.appendChild(tr);
  }
  const info = el("jtsScreenInfo");
  if (info) info.textContent = S.entries.length + " entries (bank7 setup words + bank2/3 pointers; save writes prg patches)";
}
async function saveAsPack() {
  const nameEl = el("jtsPackName");
  const name = ((nameEl && nameEl.value) || "").trim().slice(0, 80) || ("jts-screens-" + Date.now().toString(36));
  try {
    if (!S.stock) throw new Error("no stock pack (pick a ROM first)");
    const ser = serializeScreens({ entries: S.entries });
    const stock = { b7: S.stock.prg[JTSS_B7], b2: S.stock.prg[JTSS_B2], b3: S.stock.prg[JTSS_B3] };
    const runs = screensPatches(stock, ser);
    if (!runs.length) { say("no changes to save"); return; }
    const patches = runs.map((r) => makePatch("prg", r.bank, r.off, r.bytes));
    const id = newCustomId();
    const doc = { customVersion: 1, id, name, baseCrc: S.stock.meta.crc32, patches, editorVersion: "jtsc2", builtAt: new Date().toISOString() };
    await saveCustomPack(doc);
    try { await api.refreshPacks(); } catch (e) {}
    try { if (api.setPack) api.setPack(id); } catch (e2) {}
    say("saved pack " + name + " [" + id + "] (" + patches.length + " patches, now active)");
  } catch (e) { say("save failed: " + String((e && e.message) || e).slice(0, 120)); }
}
export async function openJTSEditor(a, opts) {
  api = a;
  const game = (opts && opts.game) || "jts";
  const stock = await api.loadStock(game);
  if (!stock) { say("Pick a ROM on the play page first - the editor needs the stock pack."); return false; }
  const parsed = parseScreens(stock.prg[JTSS_B2], stock.prg[JTSS_B3], stock.prg[JTSS_B7]);
  if (!parsed.ok) { say("parse failed: " + parsed.errors.join(" ")); return false; }
  try { const cc = document.getElementById("jtsEditorCtn"); if (cc) cc.hidden = false; } catch (e) {}
  S = { stock, entries: parsed.entries };
  render();
  const sv = el("jtsSaveBtn");
  if (sv) sv.onclick = saveAsPack;
  const rs = el("jtsResetBtn");
  if (rs) rs.onclick = () => { const q = parseScreens(stock.prg[JTSS_B2], stock.prg[JTSS_B3], stock.prg[JTSS_B7]); if (q.ok) { S.entries = q.entries; render(); say("reset to stock"); } };
  say("loaded " + parsed.entries.length + " screen entries");
  return true;
}
export function closeJTSEditor() { try { const cc = document.getElementById("jtsEditorCtn"); if (cc) cc.hidden = true; } catch (e) {} S = null; api = null; }
