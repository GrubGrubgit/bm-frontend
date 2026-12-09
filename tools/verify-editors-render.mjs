// verify-editors-render.mjs: headless DOM-stub smoke test for the FQ/JTS
// editor stats tabs (and every other tab rendered by open*Editor).
// The renderers only run in a browser normally; a typo inside one would
// otherwise ship silently (node --check cannot catch undefined refs).
// This opens both editors against stock ROMs with a permissive DOM stub,
// asserts the stats tables populate, and fires every stats input handler
// (valid + out-of-range) to prove the edit paths run without throwing.
import { readFileSync } from "fs";
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? " " + extra : "")); if (!ok) fail = 1; };

// ---- permissive DOM stub ----
const allElements = [];
function ctxStub() {
  return new Proxy({}, {
    get(t, k) { if (k === Symbol.toPrimitive) return () => 0; return (...a) => ctxStub(); },
    set() { return true; },
  });
}
function stubEl(tag) {
  const el = {
    tag, children: [], style: {}, dataset: {}, value: "", textContent: "",
    innerHTML: "", disabled: false, width: 0, height: 0, hidden: false,
    options: [], selectedIndex: 0, checked: false, files: [],
    appendChild(c) { el.children.push(c); return c; },
    removeChild(c) { const i = el.children.indexOf(c); if (i >= 0) el.children.splice(i, 1); return c; },
    insertBefore(c) { el.children.push(c); return c; },
    querySelector() { return stubEl("q"); },
    querySelectorAll() { return []; },
    addEventListener() {},
    getContext() { return ctxStub(); },
    getBoundingClientRect() { return { width: 0, height: 0, left: 0, top: 0 }; },
    setPointerCapture() {},
  };
  allElements.push(el);
  return el;
}
const byId = {};
globalThis.document = {
  getElementById(id) { if (!byId[id]) byId[id] = stubEl("#" + id); return byId[id]; },
  createElement(tag) { return stubEl(tag); },
};
globalThis.window = globalThis;
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

function inputsUnder(root) {
  const out = [];
  (function walk(e) {
    if (!e || !e.children) return;
    if (e.tag === "input") out.push(e);
    for (const c of e.children) walk(c);
  })(root);
  return out;
}

import { buildPack } from "../src/pack/builder.js";
function stockPack(nesPath, name) {
  const b = buildPack(new Uint8Array(readFileSync(nesPath)), name);
  if (!b.ok) throw new Error("buildPack failed " + name);
  return b.pack;
}
function stubApi(pack) {
  return {
    loadStock: async () => pack,
    ensurePack: async () => null,
    refreshPacks: async () => {},
    setPack: () => {},
    log: () => {},
  };
}

// ---- FQ ----
const fqPack = stockPack("build/fq-rom.nes", "fq-rom.nes");
const fqEd = await import("../src/ui/fqeditor.js");
const fqOk = await fqEd.openFQEditor(stubApi(fqPack), { game: "fq" });
ck(fqOk === true, "fq-open");
const fqTbl = byId["fqStatsTbl"];
ck(fqTbl && fqTbl.children.length === 1 + 1 + 168, "fq-stats-rows", fqTbl && fqTbl.children.length);
const fqInputs = inputsUnder(fqTbl);
ck(fqInputs.length === 1 + 156, "fq-stats-inputs", fqInputs.length);
let fqFired = 0;
for (const inp of fqInputs) {
  if (typeof inp.onchange !== "function") continue;
  inp.value = "6";
  inp.onchange();
  fqFired++;
  inp.value = "9999";
  inp.onchange();
  fqFired++;
}
ck(fqFired === fqInputs.length * 2, "fq-inputs-fire", fqFired);
const fqMapsTbl = byId["fqMapsTbl"];
ck(fqMapsTbl && fqMapsTbl.children.length === 1 + 4, "fq-maps-rows", fqMapsTbl && fqMapsTbl.children.length);
const fqMapsInputs = inputsUnder(fqMapsTbl);
let fqMapsFired = 0;
for (const inp of fqMapsInputs) {
  if (typeof inp.onchange !== "function") continue;
  inp.value = "c6";
  inp.onchange();
  fqMapsFired++;
  inp.value = "zz";
  inp.onchange();
  fqMapsFired++;
}
ck(fqMapsFired === fqMapsInputs.length * 2, "fq-maps-inputs-fire", fqMapsFired);
const fqMapOff = byId["fqMapOff"], fqMapVal = byId["fqMapVal"], fqMapSet = byId["fqMapSetBtn"];
ck(!!(fqMapOff && fqMapVal && fqMapSet && byId["fqMapCanvas"] && byId["fqMapBank"]), "fq-maps-canvasEls");
if (fqMapOff && fqMapVal) {
  fqMapOff.value = "0x2000"; fqMapVal.value = "c6";
  if (typeof fqMapOff.onchange === "function") { fqMapOff.onchange(); ck(true, "fq-maps-canvas-edit"); }
  else if (fqMapSet && typeof fqMapSet.onclick === "function") { fqMapSet.onclick(); ck(true, "fq-maps-canvas-edit"); }
  else ck(false, "fq-maps-canvas-edit");
  fqMapOff.value = "zz";
  if (typeof fqMapOff.onchange === "function") { fqMapOff.onchange(); ck(true, "fq-maps-canvas-reject"); }
}
fqEd.closeFQEditor();

// ---- JTS ----
const jtsPack = stockPack("build/jts-rom.nes", "jts-rom.nes");
const jtsEd = await import("../src/ui/jtseditor.js");
const jtsOk = await jtsEd.openJTSEditor(stubApi(jtsPack), { game: "jts" });
ck(jtsOk === true, "jts-open");
const jtsTbl = byId["jtsStatsTbl"];
ck(jtsTbl && jtsTbl.children.length === 1 + 5 + 25, "jts-stats-rows", jtsTbl && jtsTbl.children.length);
const jtsInputs = inputsUnder(jtsTbl);
ck(jtsInputs.length === 5, "jts-stats-inputs", jtsInputs.length);
let jtsFired = 0;
for (const inp of jtsInputs) {
  if (typeof inp.onchange !== "function") continue;
  inp.value = "7";
  inp.onchange();
  jtsFired++;
  inp.value = "9999";
  inp.onchange();
  jtsFired++;
}
ck(jtsFired === jtsInputs.length * 2, "jts-inputs-fire", jtsFired);
const jtsMapsTbl = byId["jtsMapsTbl"];
ck(jtsMapsTbl && jtsMapsTbl.children.length === 1 + 9, "jts-maps-rows", jtsMapsTbl && jtsMapsTbl.children.length);
const jtsMapOff = byId["jtsMapOff"], jtsMapVal = byId["jtsMapVal"], jtsMapSet = byId["jtsMapSetBtn"];
ck(!!(jtsMapOff && jtsMapVal && jtsMapSet && byId["jtsMapDec"] && byId["jtsMapsDecInfo"]), "jts-maps-canvasEls");
if (jtsMapOff && jtsMapVal && typeof jtsMapSet.onclick === "function") {
  jtsMapOff.value = "0x61a"; jtsMapVal.value = "81";
  jtsMapSet.onclick();
  ck(byId["jtsMapSelInfo"].textContent.indexOf("61a") >= 0, "jts-maps-canvas-edit");
  jtsMapOff.value = "zz";
  jtsMapSet.onclick();
  ck(true, "jts-maps-canvas-reject");
} else ck(false, "jts-maps-canvas-edit");
const jtsSel = byId["jtsScreenSel"];
ck(!!jtsSel, "jts-screen-sel-present");
if (jtsSel && typeof jtsSel.onchange === "function") { jtsSel.value = "2"; jtsSel.onchange(); ck(byId["jtsMapsDecInfo"].textContent.indexOf("screen 2") >= 0, "jts-screen-sel-switch"); jtsSel.value = "9"; jtsSel.onchange(); ck(byId["jtsMapsDecInfo"].textContent.indexOf("screen 0") >= 0, "jts-screen-sel-clamp"); } else ck(false, "jts-screen-sel-switch");
const jtsDec = byId["jtsMapDec"];
if (jtsDec && typeof jtsDec.onpointerdown === "function") { jtsDec.onpointerdown({ clientX: 0, clientY: 0 }); ck(true, "jts-maps-canvas-pick"); }
else ck(false, "jts-maps-canvas-pick");
jtsEd.closeJTSEditor();

console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail);
