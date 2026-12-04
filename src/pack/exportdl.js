// src/pack/exportdl.js -- pack JSON export + IPS download for the non-BM
// editors (FQ/JTS/NG). packIpsResult is pure (validate + build IPS +
// song-site note) and headless-tested; downloads use api.saveJson/saveBlob
// (exposed on the editor api by app.js) with a plain anchor fallback.
import { validateCustomPack } from "./overlay.js";
import { buildIps } from "./ips.js";
export function packIpsResult(doc) {
  const v = validateCustomPack(doc);
  if (!v.ok) return { ok: false, errors: v.errors, bytes: null, note: "", count: 0 };
  if (!v.clean || !v.clean.length) return { ok: false, errors: ["empty"], bytes: null, note: "", count: 0 };
  const r = buildIps(v.clean);
  if (!r.ok) return { ok: false, errors: r.errors, bytes: null, note: "", count: 0 };
  let note = "";
  try {
    const n = (doc.sites && typeof doc.sites === "object") ? Object.keys(doc.sites).length : 0;
    if (n > 0) note = n + " song-override site(s) left out (wasm-only, not ROM bytes)";
  } catch (e) {}
  return { ok: true, errors: [], bytes: r.bytes, note: note, count: v.clean.length };
}
export function packJsonText(doc) {
  return JSON.stringify(doc);
}
function anchorSave(blob, name) {
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { try { document.body.removeChild(a); } catch (e) {} try { URL.revokeObjectURL(url); } catch (e2) {} }, 4000);
  } catch (e) {
    try { URL.revokeObjectURL(url); } catch (e2) {}
    throw e;
  }
  return { via: "download:" + name, name: name };
}
export async function downloadPackJson(api, doc, base) {
  const name = base + "-" + doc.id + ".json";
  if (api && typeof api.saveJson === "function") return api.saveJson(doc, name);
  return anchorSave(new Blob([packJsonText(doc)], { type: "application/json" }), name);
}
export async function downloadPackIps(api, doc, base) {
  const r = packIpsResult(doc);
  if (!r.ok) return r;
  const name = base + "-" + doc.id + ".ips";
  const blob = new Blob([r.bytes], { type: "application/octet-stream" });
  let durl = null;
  try {
    durl = await new Promise(function (res) {
      try {
        const fr = new FileReader();
        fr.onload = function () { let x = null; try { x = String(fr.result || ""); } catch (ee) {} res(x); };
        fr.onerror = function () { res(null); };
        try { fr.readAsDataURL(blob); } catch (ee2) { res(null); }
      } catch (e) { res(null); }
    });
  } catch (e) { durl = null; }
  if (api && typeof api.saveBlob === "function") {
    const dl = await api.saveBlob(blob, durl, name, "application/octet-stream");
    return { ok: true, errors: [], bytes: r.bytes, note: r.note, count: r.count, dl: dl };
  }
  const dl = anchorSave(blob, name);
  return { ok: true, errors: [], bytes: r.bytes, note: r.note, count: r.count, dl: dl };
}
