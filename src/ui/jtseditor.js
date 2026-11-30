// JTS screen-record + CHR editor (table UI over src/pack/jtsscreens.js + CHR banks).
// DOM only inside open/close; pure helpers exported for headless tests.
import { parseScreens, serializeScreens, setScreenField, JTSS_B7, JTSS_B2, JTSS_B3, JTSS_B7_TABLES, JTSS_B2_OFF, JTSS_B2_COUNT, JTSS_B2F_OFF, JTSS_B2F_COUNT, JTSS_B3_OFF, JTSS_B3_COUNT, JTSS_KEYS } from "../pack/jtsscreens.js";
import { jtsChrRole, jtsChrBankLabel } from "../pack/jtschr.js";
import { decodeTile, encodeTile, chrPatchDescs, TILES_PER_BANK4K } from "../pack/chr.js";
import { chrBankBytes } from "../pack/tiles.js";
import { makePatch, newCustomId, diffRuns } from "../pack/overlay.js";
import { saveCustomPack } from "../pack/store.js";
let api = null;
let S = null;
function el(id) { return document.getElementById(id); }
export const JTS_P46_READONLY = true;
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
    for (const h of ["entry"].concat(JTSS_KEYS)) { const th = document.createElement("th"); th.textContent = h; head.appendChild(th); }
    tbl.appendChild(head);
    for (const e of S.entries) {
      const tr = document.createElement("tr");
      const c0 = document.createElement("td"); c0.textContent = String(e.index); tr.appendChild(c0);
      for (const k of JTSS_KEYS) {
        if (k === "p46") { const td = document.createElement("td"); td.textContent = hex4(e[k]) + " (lift)"; td.title = "p46 needs VEC lift - read-only (p46-only transplant traps)"; tr.appendChild(td); continue; }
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
    if (info) info.textContent = S.entries.length + " entries (bank7/2/3; p46 read-only needs lift; bank2 off-10+ untouched)";
  }
  renderJtsChr();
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
      b.addEventListener("click", () => { S.chrInk = v; renderJtsChr(); });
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
  say("chr bank " + S.chrBank + " tile " + S.chrTile);
  renderJtsChr();
}
function jtsChrTilePaint(ev) {
  const big = el("jtsChrTile");
  if (!big || !S) return;
  const r = big.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const px = Math.floor((ev.clientX - r.left) / r.width * 8);
  const py = Math.floor((ev.clientY - r.top) / r.height * 8);
  if (px < 0 || py < 0 || px > 7 || py > 7) return;
  const cur = jtsChrTilePx(S.chrBank, S.chrTile).slice();
  cur[py * 8 + px] = S.chrInk;
  setJtsChrPx(S.chrBank, S.chrTile, cur);
  renderJtsChr();
}
async function saveAsPack() {
  const nameEl = el("jtsPackName");
  const name = ((nameEl && nameEl.value) || "").trim().slice(0, 80) || ("jts-screens-" + Date.now().toString(36));
  try {
    if (!S.stock) throw new Error("no stock pack (pick a ROM first)");
    const ser = serializeScreens({ entries: S.entries });
    const stock = { b7: S.stock.prg[JTSS_B7], b2: S.stock.prg[JTSS_B2], b3: S.stock.prg[JTSS_B3] };
    const runs = screensPatches(stock, ser);
    const patches = runs.map((r) => makePatch("prg", r.bank, r.off, r.bytes));
    for (const d of chrPatchDescs(S.stock.chr, S.baseChr, S.chr)) patches.push(makePatch("chr", d.bank, d.offset, d.bytes));
    if (!patches.length) { say("no changes to save"); return; }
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
  let baseChr = stock.chr;
  try {
    if (api.ensurePack) {
      const act = await api.ensurePack();
      if (act && act.meta && act.meta.crc32 === stock.meta.crc32 && act.chr) baseChr = act.chr;
    }
  } catch (e) {}
  try { const cc = document.getElementById("jtsEditorCtn"); if (cc) cc.hidden = false; } catch (e) {}
  S = { stock, baseChr, entries: parsed.entries, chr: {}, chrBank: 0, chrTile: 0, chrInk: 3 };
  render();
  const sv = el("jtsSaveBtn");
  if (sv) sv.onclick = saveAsPack;
  const rs = el("jtsResetBtn");
  if (rs) rs.onclick = () => {
    const q = parseScreens(stock.prg[JTSS_B2], stock.prg[JTSS_B3], stock.prg[JTSS_B7]);
    if (q.ok) { S.entries = q.entries; S.chr = {}; render(); say("reset to stock"); }
  };
  const cbs = el("jtsChrBank");
  if (cbs) cbs.onchange = () => { S.chrBank = cbs.value | 0; S.chrTile = 0; renderJtsChr(); };
  const grid = el("jtsChrGrid");
  if (grid) { grid.onpointerdown = jtsChrGridPick; grid.style.touchAction = "none"; }
  const big = el("jtsChrTile");
  if (big) {
    big.onpointerdown = (ev) => { if (ev.cancelable) ev.preventDefault(); jtsChrTilePaint(ev); };
    big.style.touchAction = "none";
  }
  say("loaded " + parsed.entries.length + " screen entries");
  return true;
}
export function closeJTSEditor() { try { const cc = document.getElementById("jtsEditorCtn"); if (cc) cc.hidden = true; } catch (e) {} S = null; api = null; }
