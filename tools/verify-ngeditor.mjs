// verify-ngeditor.mjs: NG damage+HP editor headless smoke (fake DOM, real ROMs).
import { readFileSync } from "fs";
function fakeEl() {
  return { children: [], textContent: "", value: "", disabled: false, hidden: true,
    style: {}, dataset: {}, listeners: {},
    appendChild(c) { this.children.push(c); return c; },
    removeChild(c) { this.children = this.children.filter(x => x !== c); },
    addEventListener(t, fn) { this.listeners[t] = fn; } };
}
const ids = ["ngDmgTbl", "ngDmgInfo", "ngEdStatus", "ngPackName", "ngSaveBtn", "ngResetBtn", "ngUndoBtn", "ngRedoBtn", "ngEditorCtn"];
const byId = {};
for (const id of ids) byId[id] = fakeEl();
globalThis.document = {
  getElementById: (id) => byId[id] || null,
  createElement: () => fakeEl(),
};
let fail = 0;
const ck = (n, ok, extra) => { console.log((ok ? "PASS " : "FAIL ") + n + (extra ? " " + extra : "")); if (!ok) fail = 1; };
const R = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-new/ng-usa.nes";
const rom = new Uint8Array(readFileSync(R));
const prg = [];
for (let b = 0; b < 8; b++) prg.push(rom.slice(16 + b * 16384, 16 + (b + 1) * 16384));
let saved = null;
const api = {
  loadStock: async () => ({ prg, meta: { crc32: 1 } }),
  saveCustomPack: null,
  refreshPacks: async () => {},
  setPack: () => {},
  log: () => {},
};
api.saveCustomPack = async (doc) => { saved = doc; };
const ed = await import("../src/ui/ngeditor.js");
ck("open", await ed.openNGEditor(api, { game: "ng" }));
const tbl = byId.ngDmgTbl;
ck("51 rows (head+50)", tbl.children.length === 51, "got=" + tbl.children.length);
ck("head cols kind/enemy/dmg/hp/def/stock", tbl.children[0].children.length === 6);
const row11 = tbl.children[1 + 11].children;
ck("row11 dmg input", row11[2].children[0].value === "3");
ck("row11 hp input", row11[3].children[0].value === "0");
const row48 = tbl.children[1 + 48].children;
ck("row48 no hp (unused kind)", row48[3].children.length === 0 && row48[3].textContent === "-");
const row48dmg = row48[2].children[0];
ck("row48 dmg ff", row48dmg.value === "255");
// edit bird dmg 3->1 and bird hp 0->5 (focus-then-change, like the real UI)
row11[2].children[0].listeners.focus();
row11[2].children[0].value = "1";
row11[2].children[0].listeners.change();
row11[3].children[0].listeners.focus();
row11[3].children[0].value = "5";
row11[3].children[0].listeners.change();
ck("dirty info", byId.ngDmgInfo.textContent === "modified (unsaved)");
byId.ngSaveBtn.onclick();
await new Promise(r => setTimeout(r, 50));
ck("saved 2 patches", saved && saved.patches.length === 2, "got=" + (saved && saved.patches.length));
ck("patch areas", saved.patches[0].area === "prg" && saved.patches[1].area === "prg");
ck("dmg patch off", saved.patches[0].bank === 0 && saved.patches[0].offset === 0x3560);
ck("hp patch off", saved.patches[1].bank === 0 && saved.patches[1].offset === 0x3530);
ck("undo", ed.undoNg() === true);
ck("clean after undox2", ed.undoNg() === true && byId.ngDmgInfo.textContent.startsWith("stock tables"));
ed.closeNGEditor();
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail ? 1 : 0);
