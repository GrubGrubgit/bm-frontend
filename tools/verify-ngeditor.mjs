// verify-ngeditor.mjs: NG damage+HP editor headless smoke (fake DOM, real ROMs).
import { readFileSync } from "fs";
function fakeEl() {
  return { children: [], textContent: "", value: "", disabled: false, hidden: true,
    style: {}, dataset: {}, listeners: {},
    appendChild(c) { this.children.push(c); return c; },
    removeChild(c) { this.children = this.children.filter(x => x !== c); },
    addEventListener(t, fn) { this.listeners[t] = fn; } };
}
const ids = ["ngDmgTbl", "ngDmgInfo", "ngEdStatus", "ngPackName", "ngSaveBtn", "ngExportBtn", "ngIpsBtn", "ngResetBtn", "ngUndoBtn", "ngRedoBtn", "ngEditorCtn", "ngTabStats", "ngTabRooms", "ngTabSpawns", "ngTabTimelines", "ngTabSongs", "ngTabChr", "ngSecStats", "ngSecRooms", "ngSecSpawns", "ngSecTimelines", "ngSecSongs", "ngSecChr", "ngRoomInfo", "ngRoomTbl", "ngRoom1Info", "ngRoom1Tbl", "ngSpawnInfo", "ngSpawnTbl", "ngTimelineId", "ngTimelineInfo", "ngTimelineTbl", "ngSongInfo", "ngSongTbl", "ngPulseInfo", "ngPulseTbl", "ngTriInfo", "ngTriTbl", "ngChrBank", "ngChrInfo", "ngChrGrid", "ngChrTile", "ngChrInk", "ngImpGame", "ngImpBank", "ngChrImpBtn", "ngChrImpInfo", "ngChrImpPrev"];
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
  loadStock: async () => ({ prg, meta: { crc32: "00000001" } }),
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
ck("room rows sum-tags", byId.ngRoomTbl.children.length > 81, "got=" + byId.ngRoomTbl.children.length);
ck("room1 16+1 rows", byId.ngRoom1Tbl.children.length === 17, "got=" + byId.ngRoom1Tbl.children.length);
ck("spawn 27+1 rows", byId.ngSpawnTbl.children.length === 28, "got=" + byId.ngSpawnTbl.children.length);
ck("timeline id1A 5+1 rows", byId.ngTimelineTbl.children.length === 6, "got=" + byId.ngTimelineTbl.children.length);
ck("song 32+1 rows", byId.ngSongTbl.children.length === 33, "got=" + byId.ngSongTbl.children.length);
ck("pulse 109+1 rows", byId.ngPulseTbl.children.length === 110, "got=" + byId.ngPulseTbl.children.length);
ck("tri 23+1 rows", byId.ngTriTbl.children.length === 24, "got=" + byId.ngTriTbl.children.length);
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
ck("saved status ok", byId.ngEdStatus.textContent.indexOf("saved pack") === 0, byId.ngEdStatus.textContent.slice(0, 40));
ck("saved 2 patches", saved && saved.patches.length === 2, "got=" + (saved && saved.patches.length));
ck("patch areas", saved.patches[0].area === "prg" && saved.patches[1].area === "prg");
ck("dmg patch off", saved.patches[0].bank === 0 && saved.patches[0].offset === 0x3560);
ck("hp patch off", saved.patches[1].bank === 0 && saved.patches[1].offset === 0x3530);
// spawn kind edit (bound pre-undo, same S.b2) then second save covers bank2
const spRow = byId.ngSpawnTbl.children[1].children;
spRow[3].children[0].listeners.focus();
spRow[3].children[0].value = "5";
spRow[3].children[0].listeners.change();
byId.ngSaveBtn.onclick();
await new Promise(r => setTimeout(r, 50));
ck("saved 3 patches (dmg+hp+bank2)", saved && saved.patches.length === 3, "got=" + (saved && saved.patches.length));
ck("bank2 patch present", saved.patches.some(p => p.bank === 2 && p.area === "prg"), JSON.stringify(saved.patches.map(p => [p.area, p.bank, p.offset])));
ck("undo spawn", ed.undoNg() === true);
ck("undo", ed.undoNg() === true);
ck("clean after undox3", ed.undoNg() === true && byId.ngDmgInfo.textContent.startsWith("stock tables"));
import { packIpsResult } from "../src/pack/exportdl.js";
import { parseDamage, parseHp, parseDefense } from "../src/pack/ngstats.js";
const ngStock = { prg: [], meta: { crc32: "00000003" } };
for (let b = 0; b < 8; b++) ngStock.prg.push(rom.slice(16 + b * 16384, 16 + (b + 1) * 16384));
const ngD = parseDamage(ngStock.prg[0]).values;
const ngH = parseHp(ngStock.prg[0]).values;
const ngF = parseDefense(ngStock.prg[0]).values;
ngD[11] = 1;
const ngDoc = ed.buildNgDoc(ngStock, ngD, ngH, ngF, "t");
ck("ng doc one patch", ngDoc.patches.length === 1 && ngDoc.patches[0].offset === 0x3560);
const ngIps = packIpsResult(ngDoc);
ck("ng ips PATCH", ngIps.ok && ngIps.bytes[4] === 0x48 && ngIps.count === 1);
ck("ng ips dmg record", ngIps.bytes[5] === 0 && ngIps.bytes[6] === 0x35 && ngIps.bytes[7] === 0x70 && ngIps.bytes[8] === 0 && ngIps.bytes[9] === 50 && ngIps.bytes[21] === 1);
const ngDoc0 = ed.buildNgDoc(ngStock, parseDamage(ngStock.prg[0]).values, parseHp(ngStock.prg[0]).values, parseDefense(ngStock.prg[0]).values, "t");
ck("ng doc empty", ngDoc0.patches.length === 0 && !packIpsResult(ngDoc0).ok);
import { ngChrRole as ngRolePin, ngChrBankLabel as ngLabelPin } from "../src/pack/ngchr.js";
ck("ngchr boot", ngLabelPin(0).indexOf("boot") >= 0);
ck("ngchr title16", ngLabelPin(16).indexOf("stage 1-1") >= 0);
ck("ngchr game27", ngRolePin(27).indexOf("chr0") >= 0);
ck("ngchr open5", ngRolePin(5).indexOf("OPEN") >= 0);
ed.closeNGEditor();
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail ? 1 : 0);
