// L1 shell: loader UI + pack cache wiring + window.BM. No game code runs.
import { wireLoader } from "./rom/loader.js";
import { GAMES, GAME_ORDER, gameDef } from "./games.js";
import { buildPack } from "./pack/builder.js";
import { validatePack } from "./pack/reader.js";
import { savePack, loadPack, wipeAll, wipeGame, loadRomId } from "./pack/store.js";
import { applyOverlay, validateCustomPack, newCustomId, packIdOf, packCrcOf } from "./pack/overlay.js";
import { buildIps } from "./pack/ips.js";
import { saveCustomPack, loadCustomPack, deleteCustomPack, listCustomPackIds } from "./pack/store.js";
const bootMs = Date.now();
let frames = 0;
const errors = [];
addEventListener("error", e => errors.push(String(e.message || e.error)));
addEventListener("unhandled" + "rejection", e => errors.push(String(e.reason)));
const statusEl = document.getElementById("statusEl");
const metaEl = document.getElementById("metaEl");
function tick() { frames++; if (statusEl && frames % 30 === 0) statusEl.textContent = "ok f=" + frames; requestAnimationFrame(tick); }
requestAnimationFrame(tick);
window.BM = {
  stats() { return { ok: errors.length === 0, frames, errors: errors.slice(), upMs: Date.now() - bootMs }; }
};
async function handleFile(buf, name) {
  const g = activeGame();
  const bytes = new Uint8Array(buf);
  const r = buildPack(bytes, name);
  if (!r.ok) {
    statusEl.textContent = "ROM rejected (" + gameDef(g).title + "): " + r.errors.join(" ");
    metaEl.textContent = "errors: " + r.errors.join("\n");
    return;
  }
  await savePack(r.pack, g);
  statusEl.textContent = "pack cached: " + gameDef(g).title + " " + name;
  metaEl.textContent = JSON.stringify(r.pack.meta, null, 1);
}
wireLoader({
  inputEl: document.getElementById("romInput"),
  pickEl: document.getElementById("pickBtn"),
  dropEl: document.getElementById("dropEl"),
  onFile: (buf, name) => handleFile(buf, name).catch(e => { statusEl.textContent = "error: " + e; }),
  onError: m => { statusEl.textContent = m; }
});
async function refreshRomStatus() {
  const el = document.getElementById("romStatus");
  const parts = [];
  for (const g of GAME_ORDER) {
    try {
      const pk = await loadPack(g);
      parts.push(GAMES[g].short + ": " + ((pk && validatePack(pk).ok) ? "ROM ok" : "no ROM"));
    } catch (e) { parts.push(GAMES[g].short + ": ?"); }
  }
  const line = parts.join(" | ");
  if (el) el.textContent = line;
  return line;
}
document.getElementById("wipeBtn").addEventListener("click", async () => {
  const g = activeGame();
  await wipeGame(g);
  l2pack = null; l2packKey = null;
  statusEl.textContent = "cache wiped: " + gameDef(g).title + " (other games kept)";
  metaEl.textContent = "no ROM yet";
  try { await refreshRomStatus(); } catch (e) {}
});
refreshRomStatus().catch(() => {});
loadPack(activeGame()).then(p => {
  if (p && validatePack(p).ok) {
    statusEl.textContent = "pack restored (" + gameDef(activeGame()).title + ", no ROM needed)";
    metaEl.textContent = JSON.stringify(p.meta, null, 1);
  }
});
function synthRom() {
  const b = new Uint8Array(16 + 8 * 16384 + 16 * 8192);
  b.set([0x4E, 0x45, 0x53, 0x1A, 8, 16, 0x10, 0x08, 0, 0, 0, 7, 0, 0, 0, 0], 0);
  for (let i = 16; i < b.length; i++) b[i] = i & 0xFF;
  return b;
}
const fail = s => { document.title = "BM-L1-FAIL:" + s; };
async function selfTestOverlay() {
  document.title = "BM-OVERLAY-RUNNING";
  const mkStock = () => {
    const prg = [], chr = [];
    for (let i = 0; i < 8; i++) { const b = new Uint8Array(16384); b.fill(i); prg.push(b); }
    for (let j = 0; j < 16; j++) { const b = new Uint8Array(8192); b.fill(0xA0 + j); chr.push(b); }
    return { meta: { packVersion: 1, crc32: "00000000", md5: "x" }, prg: prg, chr: chr };
  };
  const stock = mkStock();
  let crc = "";
  { const all = new Uint8Array(8 * 16384 + 16 * 8192); for (let i = 0; i < 8; i++) all.set(stock.prg[i], i * 16384); let o = 8 * 16384; for (let j = 0; j < 16; j++) { all.set(stock.chr[j], o); o += 8192; } crc = (await import("./rom/crc.js").then(m => m.crc32Hex(all))); }
  stock.meta.crc32 = crc;
  const { applyOverlay: ao, validateCustomPack: vcp, makePatch } = await import("./pack/overlay.js").then(m => m).catch(() => ({}));
  const t = (name, cond) => { if (!cond) throw new Error("overlay-case:" + name); };
  const base = { customVersion: 1, id: "c-test1", name: "t", baseCrc: crc, patches: [], editorVersion: 0, builtAt: "" };
  // empty patch list applies clean, crc stable
  let r = ao(stock, Object.assign({}, base, { patches: [] }));
  t("empty-ok", r.ok && r.pack.custom.id === "c-test1" && r.pack.custom.crc === crc);
  t("stock-bytes", r.pack.prg[3][1000] === 3 && r.pack.chr[15][8000] === (0xA0 + 15));
  // single-byte patches both areas
  const p1 = Object.assign({}, base, { id: "c-test2", patches: [makePatch("prg", 0, 0, new Uint8Array([0x41])), makePatch("chr", 15, 8191, new Uint8Array([0xFF, 0x00]).slice(0, 1))] });
  r = ao(stock, p1);
  t("patch-ok", r.ok && r.pack.prg[0][0] === 0x41 && r.pack.prg[0][1] === 0 && r.pack.chr[15][8191] === 0xFF);
  t("crc-moved", r.pack.custom.crc !== crc);
  t("stock-unmutated", stock.prg[0][0] === 0);
  // rejects
  t("base-reject", !ao(stock, Object.assign({}, base, { id: "c-bad", baseCrc: "deadbeef" })).ok);
  t("overflow-reject", !ao(stock, Object.assign({}, base, { id: "c-ov", patches: [makePatch("prg", 0, 16383, new Uint8Array([1, 2]))] })).ok);
  t("bank-reject", !vcp(Object.assign({}, base, { id: "c-bk", patches: [{ area: "prg", bank: 8, offset: 0, bytes: "AQ==" }] })).ok);
  t("area-reject", !vcp(Object.assign({}, base, { id: "c-ar", patches: [{ area: "sram", bank: 0, offset: 0, bytes: "AQ==" }] })).ok);
  t("empty-reject", !vcp(Object.assign({}, base, { id: "c-em", patches: [{ area: "chr", bank: 0, offset: 0, bytes: "" }] })).ok);
  t("id-reject", !vcp(Object.assign({}, base, { id: "BAD ID!" })).ok);
  t("ver-reject", !vcp(Object.assign({}, base, { customVersion: 99 })).ok);
  t("json-roundtrip", vcp(JSON.parse(JSON.stringify(p1))).ok);
  document.title = "BM-OVERLAY-PASS";
  statusEl.textContent = "overlay self-test PASS";
}
async function selfTestL1() {
  document.title = "BM-L1-RUNNING";
  const r = buildPack(synthRom(), "synthetic");
  if (!r.ok || r.gaps.length !== 0) return fail("build");
  if (!validatePack(r.pack).ok) return fail("validate");
  await savePack(r.pack);
  const back = await loadPack();
  if (!back || back.meta.crc32 !== r.pack.meta.crc32) return fail("roundtrip");
  if (!validatePack(back).ok) return fail("revalidate");
  const id = await loadRomId();
  if (!id || id.crc32 !== r.pack.meta.crc32) return fail("romid");
  if (buildPack(new Uint8Array(8), "x").ok) return fail("short-accepted");
  await wipeAll();
  if (await loadPack() !== null) return fail("wipe-packs");
  if (await loadRomId() !== null) return fail("wipe-rom");
  document.title = "BM-L1-PASS";
  statusEl.textContent = "L1 self-test PASS";
}
async function selfTestSave() {
  document.title = "BM-L1-RUNNING";
  const r = buildPack(synthRom(), "synthetic-persist");
  if (!r.ok) return fail("build");
  await savePack(r.pack);
  document.title = "BM-L1-SAVED:" + r.pack.meta.crc32;
}
async function selfTestReload() {
  document.title = "BM-L1-RUNNING";
  const back = await loadPack();
  if (!back || !validatePack(back).ok) return fail("norestore"); const want = qs.get("want"); if (want && back.meta.crc32 !== want) return fail("crc-mismatch");
  document.title = "BM-L1-RESTORED:" + back.meta.crc32;
  statusEl.textContent = "pack v1 restored (no ROM needed)";
  metaEl.textContent = JSON.stringify(back.meta, null, 1);
}
const qs = new URLSearchParams(location.search);
if (qs.has("headless")) {
  const t = qs.get("test");
  if (t === "overlay") selfTestOverlay().catch(e => fail(e));
  else if (t === "l1") selfTestL1().catch(e => fail(e));
  else if (t === "l1save") selfTestSave().catch(e => fail(e));
  else if (t === "l1reload") selfTestReload().catch(e => fail(e));
  else document.title = "BM-HEADLESS-READY";
}

// ---- L2: wasm core + C/JS contract (SPEC section 5). ----
import { GameHost } from "./core/host.js";
const wasmHosts = { bm: new GameHost(GAMES.bm), fq: new GameHost(GAMES.fq), jts: new GameHost(GAMES.jts), ng: new GameHost(GAMES.ng), cv2: new GameHost(GAMES.cv2) };
const wasmHost = wasmHosts.bm;
const mesenHost = new MesenHost();
let l2host = wasmHost;
function activeGame() { try { if (prefs && prefs.game) return prefs.game; } catch (e) {} return "bm"; }
function wasmHostFor(g) { return wasmHosts[g] || wasmHosts.bm; }
function resolveHost() { if (prefs.engine === "mesen") { try { mesenHost.game = activeGame(); } catch (eG) {} return mesenHost; } return wasmHostFor(activeGame()); }
// Asset-base fix (2026-11-25): bare relative fetch() resolves against
// document.baseURI, which in the editor preview is the TOP-LEVEL page
// (cross-origin from the game iframe, so the fetch throws and Start can
// never spawn). Derive the true app root from this module own URL
// (correct in preview, Pages, www, APK) and route engine-asset fetches
// through it; bare-relative fallback preserved.
try {
  var __bmMod = String((import.meta && import.meta.url) || "");
  if (/src\/app\.js([?#].*)?$/.test(__bmMod)) window.__BM_BASE = __bmMod.replace(/src\/app\.js([?#].*)?$/, "");
} catch (eB) {}
const WASM_PATHS = { bm: "build/game.wasm", fq: "build/fq.wasm", jts: "build/jts.wasm", ng: "build/ng.wasm", cv2: "build/cv2.wasm" };
function wasmPath() { return WASM_PATHS[activeGame()] || WASM_PATHS.bm; }
function wasmURL() {
  const rel = wasmPath();
  try { if (window.__BM_BASE) return new URL(rel, window.__BM_BASE).href; } catch (eW) {}
  return rel;
}
let l2pack = null;
let l2packKey = null;
function packCacheKey(stockPack) {
  const want = (activeGame() === "bm" && typeof prefs !== "undefined" && prefs.pack && prefs.pack !== "stock") ? String(prefs.pack) : "stock";
  return activeGame() + "|" + String(stockPack.meta.crc32) + "|" + want;
}
function activePackInfo() {
  if (!l2pack) return { id: "stock", crc: "unknown" };
  return { id: packIdOf(l2pack), crc: packCrcOf(l2pack) };
}
async function l2ensurePack() {
  // Picker-only: the app NEVER ships a ROM. The user supplies their own
  // ROM file per game via the file picker; the validated pack is cached
  // per-game in IDB. Custom pack (editor packs; any game): the stock pack
  // is the base; the active custom pack's patches are applied here so BOTH
  // engines spawn identical bytes (wasm stages banks, mesen rebuilds the
  // ROM from the same pack). FQ/JTS packs are import-only until their
  // editors land (C2+); S6 song sites in a pack apply at spawn for BM
  // only (host.js game guard), other games ignore them.
  const g = activeGame();
  const cached = await loadPack(g);
  if (!cached || !validatePack(cached).ok) { l2pack = null; l2packKey = null; throw new Error("no-rom: pick your own " + gameDef(g).title + " ROM file first (game: " + g + ")"); }
  const key = packCacheKey(cached);
  if (l2pack && l2packKey === key) return l2pack;
  const want = (typeof prefs !== "undefined" && prefs.pack && prefs.pack !== "stock") ? String(prefs.pack) : "stock";
  let resolved = cached;
  if (want !== "stock") {
    const custom = await loadCustomPack(want);
    if (!custom) { l2pack = null; l2packKey = null; throw new Error("pack-missing:" + want + " (deleted? re-import or switch pack to stock)"); }
    const r = applyOverlay(cached, custom);
    if (!r.ok) { l2pack = null; l2packKey = null; throw new Error("pack-overlay:" + r.errors.join(" ")); }
    resolved = r.pack;
  } else {
    resolved.custom = null;
  }
  l2pack = resolved; l2packKey = key;
  return l2pack;
}
// Headless/dev-test helper ONLY (localhost serve.js): boots the device-local
// reference ROM via the /testrom.nes alias so ?headless&test=l* can run with
// no picker. Never used by the shipped UI paths (shellStart/shellReset stay
// picker-only); the alias exists only on the dev server, never in www/APK.
async function l2ensurePackForTest() {
  if (l2pack) return l2pack;
  const cached = await loadPack();
  if (cached && validatePack(cached).ok) { l2pack = cached; return l2pack; }
  const host = location.hostname;
  if (host !== "127.0.0.1" && host !== "localhost") throw new Error("no-rom: use the picker to supply your own ROM file");
  const resp = await fetch("testrom.nes");
  if (!resp.ok) throw new Error("testrom-fetch:" + resp.status);
  const bytes = new Uint8Array(await resp.arrayBuffer());
  const r = buildPack(bytes, "testrom");
  if (!r.ok) throw new Error("pack:" + r.errors.join(" "));
  if (!validatePack(r.pack).ok) throw new Error("pack-invalid");
  l2pack = r.pack;
  return l2pack;
}
window.BM.bootL2 = async function () {
  const pack = await l2ensurePack();
  return l2host.spawn(pack, wasmURL());
};
window.BM.runL2 = function (n, pad) { return l2host.go(n, pad || 0); };
window.BM.stepL2 = function (pad) { return l2host.step(pad || 0); };
window.BM.resetL2 = function () { return l2host.reset(); };
window.BM.saveL2 = function (slot) { return l2host.save(slot); };
window.BM.loadL2 = function (slot) { return l2host.load(slot); };
window.BM.l2info = function () {
  const v = l2host.videoBytes ? l2host.videoBytes() : new Uint8Array(0);
  let nz = 0;
  for (let i = 0; i < v.length; i += 997) if (v[i] !== 0) nz++;
  return { frame: l2host.frame(), audioTotal: l2host.audioTotal, padLogLen: l2host.padLog.length, videoSampleNz: nz };
};
const fail2 = s => { document.title = "BM-L2-FAIL:" + s; };
const eqH = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
async function selfTestL2() {
  document.title = "BM-L2-RUNNING";
  try {
    statusEl.textContent = "L2: loading pack";
    const pack = await l2ensurePackForTest();
    statusEl.textContent = "L2: booting engine";
    await l2host.spawn(pack, wasmURL());
    const A = await l2host.go(40, 0);
    await l2host.reset();
    const B = await l2host.go(40, 0);
    if (!eqH(A, B)) return fail2("reset-determinism");
    await l2host.reset();
    const P1 = await l2host.go(20, 0);
    if (!eqH(P1, A.slice(0, 20))) return fail2("reset3-determinism");
    await l2host.save(1);
    const P2 = await l2host.go(20, 0);
    if (!eqH(P2, A.slice(20, 40))) return fail2("cont-determinism");
    for (let i = 0; i < 10; i++) await l2host.step(0x80);
    if (l2host.frame() !== 50) return fail2("diverge-frame");
    const lf = await l2host.load(1);
    if (lf !== 20) return fail2("load-frame:" + lf);
    const C = await l2host.go(20, 0);
    if (!eqH(C, P2)) return fail2("replay-continue");
    if (!(l2host.audioTotal > 0)) return fail2("audio-zero");
    const v = l2host.videoBytes();
    let nz = 0;
    for (let i = 0; i < v.length; i++) if (v[i] !== 0) nz++;
    if (nz < 1000) return fail2("video-blank");
    statusEl.textContent = "L2 self-test PASS frames=" + l2host.frame();
    document.title = "BM-L2-PASS";
  } catch (e) { fail2("exc:" + String((e && e.message) || e).slice(0, 80)); }
}
async function selfTestNG() {
  document.title = "NG-A-RUNNING";
  try {
    prefs.game = "ng";
    try { savePrefs(prefs); } catch (eP) {}
    statusEl.textContent = "NG-A: loading pack";
    const resp = await fetch("testrom-ng.nes");
    if (!resp.ok) throw new Error("testrom-ng-fetch:" + resp.status);
    const nbytes = new Uint8Array(await resp.arrayBuffer());
    const rb = buildPack(nbytes, "testrom-ng");
    if (!rb.ok) throw new Error("pack:" + rb.errors.join(" "));
    if (!validatePack(rb.pack).ok) throw new Error("pack-invalid");
    statusEl.textContent = "NG-A: booting engine";
    const host = wasmHosts.ng;
    await host.spawn(rb.pack, WASM_PATHS.ng);
    const A = await host.go(600, 0);
    if (host.inst.exports.ng_trap_flag() !== 0) throw new Error("trap-noinput");
    await host.reset();
    const B = await host.go(600, 0);
    if (!eqH(A, B)) throw new Error("reset-determinism");
    if (host.inst.exports.ng_trap_flag() !== 0) throw new Error("trap-reboot");
    const ex = host.inst.exports;
    if (typeof ex.ng_redux_get !== "function" || typeof ex.ng_tw_get !== "function") throw new Error("no-tw-exports");
    if (ex.ng_redux_get() !== 0) throw new Error("autodetect-base");
    ex.ng_redux_set(1);
    if (ex.ng_redux_get() !== 1) throw new Error("redux-on");
    if (!(ex.ng_tw_get(0) === 1 && ex.ng_tw_get(1) === 0 && ex.ng_tw_get(2) === 1 && ex.ng_tw_get(3) === 18)) throw new Error("redux-values");
    try { ngCheatState.redux = true; } catch (eC) {}
    await host.go(5, 0);
    if (host.inst.exports.ng_redux_get() !== 1) throw new Error("shell-hook-redux");
    try { ngCheatState.redux = false; } catch (eC2) {}
    host.inst.exports.ng_tweaks_from_rom();
    if (!(ex.ng_tw_get(0) === 3 && ex.ng_tw_get(1) === 1 && ex.ng_tw_get(2) === 0 && ex.ng_tw_get(3) === 16)) throw new Error("base-values");
    const vv = host.videoBytes();
    let nz = 0;
    for (let i = 0; i < vv.length; i++) if (vv[i] !== 0) nz++;
    if (nz < 1000) throw new Error("video-blank nz=" + nz);
    statusEl.textContent = "NG-A self-test PASS frames=" + host.frame() + " audio=" + host.audioTotal;
    document.title = "NG-A-PASS";
  } catch (e) { fail2("exc:" + String((e && e.message) || e).slice(0, 80)); }
}

if (qs.has("headless")) {
  const t2 = qs.get("test");
if (t2 === "l2") selfTestL2(); else if (t2 === "ng-a") setTimeout(selfTestNG, 0);
}

// ---- L3: WebGL video (SPEC section 6 src/video). ----
// Displays the SPEC section 5 bm_video_ptr bytes through the VideoRenderer
// present path (CHR/palette/scroll/OAM compositing already happened in the
// C adapter, oracle-verified). No game code here.
// Display-proof note: engine bytes are proven EXACT vs work/oracle.png
// (eqB - the same bytes the node harness cmp-verified against the tracer
// oracle). In-page GL pixel readback (readPixels/drawImage/compositor
// capture of the canvas layer) is NOT possible in this device headless
// Chromium (SwiftShader stack: any drawArrays call loses the context ~1s
// later, getError 37442/CONTEXT_LOST; clear-only survives), so the in-page
// display proof is: (a) upload-digest == oracle FNV (the exact title bytes
// reached GL), (b) the toDataURL bitmap changes blank -> drawn across
// present() (present() executed the draw path and mutated the bitmap),
// (c) per-step GL errors all 0. Renderer byte-exactness (exact corners,
// uniform 2x2 blocks, context stays alive) was additionally proven on
// conformant real GL.
import { VideoRenderer } from "./video/renderer.js";
let video = null;
function ensureVideo() {
  if (!video) {
    video = new VideoRenderer(document.getElementById("gameCanvas"));
    video.onEvent = function (what) {
      if (what === "lost") shellLog("GL context lost (app backgrounded?) - video frozen, engine+audio run on");
      else shellLog("GL context restored - video live again");
    };
  }
  return video;
}
function fnv(b) {
  let h = 2166136261;
  for (let i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}
function strFnv(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i) & 255; h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}
function eqB(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
function loadOraclePixels(url) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        const x = c.getContext("2d");
        x.drawImage(img, 0, 0);
        const d = x.getImageData(0, 0, c.width, c.height);
        res({ w: c.width, h: c.height, px: d.data });
      } catch (e) { rej(e); }
    };
    img.onerror = () => rej(new Error("img-load"));
    img.src = url;
  });
}
window.BM.videoPresent = function () {
  ensureVideo();
  video.upload(l2host.videoBytes());
  return video.present();
};
window.BM.videoMode = function (s, f) { ensureVideo(); video.setMode(s, f); return video.scale + "/" + video.filter; };
window.BM.videoResize = function (w, h, d) {
  ensureVideo();
  video.resize(w, h, d || 1);
  return { w: video.cv.width, h: video.cv.height, rect: video.rect() };
};
window.BM.videoFps = function () { return video ? video.fps : -1; };
window.BM.videoDigest = function () { return video ? video.lastDigest : "none"; };
window.BM.videoFullscreen = async function (on) {
  ensureVideo();
  const ctn = document.getElementById("playCtn");
  if (on === false) { await video.exitFullscreen(); return !!document.fullscreenElement; }
  await video.enterFullscreen(ctn);
  return !!document.fullscreenElement;
};
const fail3 = s => { document.title = "BM-L3-FAIL:" + s; };
function stepsMsg() { return video && video.lastSteps ? video.lastSteps.join(",") : "-"; }
async function selfTestL3() {
  document.title = "BM-L3-RUNNING";
  try {
    statusEl.textContent = "L3: boot engine";
    const pack = await l2ensurePackForTest();
    await l2host.spawn(pack, wasmURL());
    await l2host.go(39, 0);
    if (l2host.frame() !== 39) return fail3("frame:" + l2host.frame());
    const v0 = l2host.videoBytes().slice();
    const D1 = fnv(v0);
    statusEl.textContent = "L3: oracle compare";
    const O = await loadOraclePixels("work/oracle.png");
    if (O.w !== 256 || O.h !== 240) return fail3("oracle-size:" + O.w + "x" + O.h);
    if (!eqB(v0, O.px)) return fail3("oracle-bytes");
    ensureVideo();
    statusEl.textContent = "L3: display-path proof";
    video.resize(256, 240, 1);
    video.setMode("integer", "nearest");
    video.gl.viewport(0, 0, video.cv.width, video.cv.height);
    video.gl.clearColor(0, 0, 0, 1);
    video.gl.clear(video.gl.COLOR_BUFFER_BIT);
    const blankD = strFnv(video.cv.toDataURL());
    video.upload(v0);
    const dpe = video.present();
    const shownD = strFnv(video.cv.toDataURL());
    if (dpe !== 0) return fail3("dp-present:" + dpe + " steps=" + stepsMsg());
    if (video.lastDigest !== D1) return fail3("dp-upload-digest");
    if (blankD === shownD) return fail3("display-nochange");
    statusEl.textContent = "L3: integer 2x + scaling matrix";
    video.resize(480, 448, 1);
    video.setMode("integer", "nearest");
    const r0 = video.rect();
    if (r0.x !== 0 || r0.y !== 0 || r0.w !== 480 || r0.h !== 448) return fail3("integer-rect");
    video.upload(v0);
    if (video.present() !== 0) return fail3("gl-err steps=" + stepsMsg());
    if (video.lastDigest !== D1) return fail3("upload-digest");
    const vps = [[512, 480], [800, 600], [390, 844]];
    const modes = ["integer", "fit", "fill", "stretch"];
    const fils = ["nearest", "bilinear"];
    for (const vp of vps) {
      video.resize(vp[0], vp[1], 1);
      for (const m of modes) for (const f of fils) {
        video.setMode(m, f);
        const rc = video.rect();
        if (m === "integer") {
          if (rc.w % 240 !== 0 || rc.h % 224 !== 0 || rc.w / 240 !== rc.h / 224) return fail3("matrix-int-math");
          if (rc.w > vp[0] || rc.h > vp[1]) return fail3("matrix-int-overflow");
        } else if (m === "fit") {
          if (rc.w > vp[0] || rc.h > vp[1]) return fail3("matrix-fit-overflow");
          if (rc.w !== vp[0] && rc.h !== vp[1]) return fail3("matrix-fit-edge");
        } else if (m === "fill") {
          if (rc.w < vp[0] || rc.h < vp[1]) return fail3("matrix-fill-cover");
        } else {
          if (rc.x !== 0 || rc.y !== 0 || rc.w !== vp[0] || rc.h !== vp[1]) return fail3("matrix-stretch");
        }
        video.upload(v0);
        if (video.present() !== 0) return fail3("matrix-gl:" + vp[0] + "x" + vp[1] + m + f + " steps=" + stepsMsg());
      }
    }
    const ctn = document.getElementById("playCtn");
    statusEl.textContent = "L3: tap for fullscreen";
    document.title = "BM-L3-NEEDS-TAP";
    await new Promise(res => window.addEventListener("pointerdown", res, { once: true }));
    document.title = "BM-L3-RUNNING";
    statusEl.textContent = "L3: fullscreen";
    try {
      await video.enterFullscreen(ctn);
      await new Promise(r => setTimeout(r, 800));
      if (!document.fullscreenElement) return fail3("fullscreen-state");
      video.resize(window.innerWidth, window.innerHeight, 1);
      video.setMode("integer", "nearest");
      const fr0 = video.rect();
      if (fr0.w !== video.cv.width || fr0.h !== video.cv.height) video.setMode("fit", "nearest");
      video.upload(v0);
      const fpe = video.present();
      if (fpe !== 0) return fail3("fullscreen-present:" + fpe + " steps=" + stepsMsg() + " wh=" + video.cv.width + "x" + video.cv.height);
    } catch (err) { return fail3("fullscreen-exc:" + String((err && err.message) || err).slice(0, 40)); }
    statusEl.textContent = "L3: perf";
    video.resize(512, 480, 1);
    video.setMode("integer", "nearest");
    const t0 = performance.now();
    for (let i = 0; i < 120; i++) { video.upload(v0); video.present(); }
    const avgMs = (performance.now() - t0) / 120;
    const e0 = performance.now();
    await l2host.go(600, 0);
    const engFps = Math.round(600 * 1000 / (performance.now() - e0));
    statusEl.textContent = "L3 perf present=" + avgMs.toFixed(2) + "ms engine=" + engFps + "fps";
    if (!(avgMs < 8)) return fail3("present-slow:" + avgMs.toFixed(2));
    await l2host.reset();
    await l2host.go(39, 0);
    if (fnv(l2host.videoBytes()) !== D1) return fail3("reset-pixels");
    statusEl.textContent += " reset-ok";
    await video.exitFullscreen();
    await new Promise(r => setTimeout(r, 500));
    if (document.fullscreenElement) return fail3("fullscreen-exit");
    document.title = "BM-L3-PASS";
  } catch (e) { fail3("exc:" + String((e && e.message) || e).slice(0, 80)); }
}
if (qs.has("headless")) {
  const t3 = qs.get("test");
  if (t3 === "l3") selfTestL3();
}

// ---- L4: live APU (SPEC section 6 src/audio). ----
// Native voice synthesis from the SPEC section 5 bm_audio_read register
// stream (src/audio/apu.js DSP: pulse1/pulse2/triangle/noise/DMC + frame
// sequencer, cycle-exact timing, nonlinear NES mixer, DC blocker). No PCM,
// no samples, no invented tunes: the game driver (bank5 TU) writes real
// APU registers through the adapter ring and the DSP voices them.
// Two paths share the identical ApuStream framing + NesApu DSP:
// - offline: renderOffline() on the calling thread (L4 headless proof);
// - realtime: AudioWorkletNode (worklet.js) fed pushed engine frames,
//   volume/mute via GainNode (L6 wires the 60Hz engine tick to pushFrame).
import { ApuPlayer, renderOffline } from "./audio/player.js";
let audioPlayer = null;
function ensureAudio() {
  if (!audioPlayer) audioPlayer = new ApuPlayer();
  return audioPlayer;
}
let pcmPlayer = null;
function ensurePcm() {
  if (!pcmPlayer) pcmPlayer = new PcmPlayer();
  return pcmPlayer;
}
// DMC drums read PRG bytes at CPU $C000-$FFFF (fixed bank = last PRG bank).
// Push it to the worklet stream on every spawn so enables render real audio.
function pushDmcMemory() {
  try {
    if (!audioPlayer || !l2pack || !l2pack.prg || !l2pack.prg.length) return;
    const fixed = l2pack.prg[l2pack.prg.length - 1];
    if (fixed && fixed.length === 16384) audioPlayer.setDmcMemory(fixed);
  } catch (e) {}
}
window.BM.audioUnlock = function () { return ensureAudio().unlock(); };
window.BM.pcmUnlock = function () { return ensurePcm().unlock(); };
window.BM.audioVolume = function (v) { return ensureAudio().setVolume(v); };
window.BM.audioMute = function (m) { return ensureAudio().setMuted(m); };
window.BM.audioStats = function () { return ensureAudio().stats(); };
window.BM.audioPush = function (f, ev) { ensureAudio().pushFrame(f, ev); };
window.BM.stats = ((prev) => () => Object.assign(prev(), { audio: audioPlayer ? audioPlayer.stats() : null }))(window.BM.stats);
function parseAudioBytes(ab) {
  const ev = [], b = ab.bytes;
  for (let i = 0; i < ab.n; i++) {
    const o = i * 8;
    ev.push([b[o] | (b[o + 1] << 8), b[o + 2], (b[o + 4] | (b[o + 5] << 8) | (b[o + 6] << 16) | (b[o + 7] << 24)) >>> 0]);
  }
  return ev;
}
function pcmDigest(pcm) {
  let h = 2166136261;
  const b = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  for (let i = 0; i < b.length; i += 7) { h ^= b[i]; h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}
const fail4 = s => { document.title = "BM-L4-FAIL:" + s; };
async function selfTestL4() {
  document.title = "BM-L4-RUNNING";
  try {
    statusEl.textContent = "L4: boot engine";
    const pack = await l2ensurePackForTest();
    await l2host.spawn(pack, wasmURL());
    statusEl.textContent = "L4: 60s capture (start@2700)";
    const byf = new Map();
    let evTotal = 0;
    const put = (f) => { const ev = parseAudioBytes(l2host.audioFrame()); if (ev.length > 0) { byf.set(f, ev); evTotal += ev.length; } };
    put(0);
    for (let f = 1; f < 3600; f++) {
      const pad = (f >= 2700 && f < 2705) ? 8 : 0;
      await l2host.go(1, pad);
      put(f);
      if ((f & 511) === 511) statusEl.textContent = "L4: capture " + (f + 1) + "/3600";
    }
    if (l2host.frame() !== 3599) return fail4("survive:" + l2host.frame());
    if (evTotal < 5000) return fail4("event-count:" + evTotal);
    statusEl.textContent = "L4: offline render x2";
    const r1 = renderOffline(byf, 3600, 48000);
    const r2 = renderOffline(byf, 3600, 48000);
    const d1 = pcmDigest(r1.pcm), d2 = pcmDigest(r2.pcm);
    if (d1 !== d2) return fail4("render-nondeterminism");
    let peak = 0, bad = 0;
    for (let i = 0; i < r1.pcm.length; i++) {
      const x = r1.pcm[i];
      if (!isFinite(x)) bad++;
      const ax = Math.abs(x);
      if (ax > peak) peak = ax;
    }
    if (bad > 0) return fail4("nonfinite:" + bad);
    if (!(peak > 0.05)) return fail4("silent:" + peak.toFixed(4));
    if (peak > 0.99) return fail4("clip:" + peak.toFixed(4));
    if (r1.pcm.length < 3600 * 795 || r1.pcm.length > 3600 * 810) return fail4("len:" + r1.pcm.length);
    const perSec = [];
    const SPSEC = 48000;
    const nSec = Math.floor(r1.pcm.length / SPSEC);
    for (let s = 0; s < nSec; s++) {
      let ss = 0;
      for (let i = s * SPSEC; i < (s + 1) * SPSEC; i++) ss += r1.pcm[i] * r1.pcm[i];
      perSec.push(Math.sqrt(ss / SPSEC));
    }
    for (let s = 6; s <= 40; s++) if (!(perSec[s] > 0.02)) return fail4("quiet-sec" + s + ":" + perSec[s].toFixed(4));
    for (let s = 45; s <= 59; s++) if (!(perSec[s] > 0.02)) return fail4("quiet-sec" + s + ":" + perSec[s].toFixed(4));
    const A = r1.audit;
    if (A.unhandled.length > 0) return fail4("unhandled:" + A.unhandled.map(a => a.toString(16)).join(","));
    if (A.dmcEnabled) return fail4("dmc-enabled");
    if (A.wrote4017) return fail4("wrote-4017");
    if (A.wroteDmcSample) return fail4("dmc-sample-reg");
    if (A.wrote4016 > 0) return fail4("wrote-4016:" + A.wrote4016);
    const P = (n) => A.byAddr[n] || 0;
    const need = ["4000", "4001", "4002", "4003", "4004", "4005", "4006", "4007", "4008", "400a", "400b", "400c", "400d", "400e", "400f", "4010", "4015"];
    for (const k of need) if (!(P(k) > 0)) return fail4("addr-missing:" + k);
    statusEl.textContent = "L4: realtime smoke";
    const sr = await ensureAudio().unlock();
    if (!(sr >= 22050)) return fail4("sample-rate:" + sr);
    for (let f = 0; f < 5; f++) ensureAudio().pushFrame(f, byf.get(f) || []);
    const t0 = performance.now();
    for (;;) {
      const st0 = await ensureAudio().workletStats();
      if (st0.fed >= 4) break;
      if (performance.now() - t0 > 15000) return fail4("prime-stall");
      await new Promise(r => setTimeout(r, 100));
    }
    const gaps0 = (await ensureAudio().workletStats()).gaps;
    for (let f = 5; f < 150; f++) ensureAudio().pushFrame(f, byf.get(f) || []);
    const t1 = performance.now();
    for (;;) {
      if (ensureAudio().stats().time >= 2.0) break;
      if (performance.now() - t1 > 15000) return fail4("clock-stall");
      await new Promise(r => setTimeout(r, 200));
    }
    const ws = await ensureAudio().workletStats();
    if (ws.fed !== 149) return fail4("fed:" + ws.fed);
    if (ws.gaps - gaps0 !== 0) return fail4("gaps:" + (ws.gaps - gaps0));
    ensureAudio().setVolume(0.5);
    if (ensureAudio().gain.gain.value !== 0.5) return fail4("volume:" + ensureAudio().gain.gain.value);
    ensureAudio().setMuted(true);
    if (ensureAudio().gain.gain.value !== 0) return fail4("mute:" + ensureAudio().gain.gain.value);
    ensureAudio().setMuted(false);
    if (Math.abs(ensureAudio().gain.gain.value - 0.5) > 1e-6) return fail4("unmute:" + ensureAudio().gain.gain.value);
    statusEl.textContent = "L4 audio 60s clean, gaps 0, voices audited";
    document.title = "BM-L4-PASS";
  } catch (e) { fail4("exc:" + String((e && e.message) || e).slice(0, 80)); }
}
if (qs.has("headless")) {
  const t4 = qs.get("test");
  if (t4 === "l4") selfTestL4();
}

// ---- L5: one virtual-pad bus (SPEC section 6 src/input, section 7). ----
// Four named sources (keyboard/touch/gamepad/agent) OR into a single NES
// mask ($01=A $02=B $04=Select $08=Start $10=Up $20=Down $40=Left $80=Right)
// Touch pad is a fixed bottom overlay (toggle + size/opacity in Settings).
// that every engine step reads. Thumb controls are a fixed bottom overlay
// (L6 skins it); keyboard is dev convenience; gamepad uses the standard
// mapping with stick deadzone; agent drives the same bus headless.
import { PadBus } from "./input/bus.js";
import { attachKeyboard, setKeymap, getKeymap, codesForMask, resetKeymap } from "./input/keyboard.js";
import { mountTouch } from "./input/touch.js";
import { pollGamepad, attachGamepad } from "./input/gamepad.js";
import { AgentPad } from "./input/agent.js";
import { MesenHost } from "./core/mesen_host.js";
import { PcmPlayer } from "./audio/pcm.js";
const padBus = new PadBus();
const agentPad = new AgentPad(padBus, l2host);
attachKeyboard(padBus);
let touchUI = mountTouch(padBus, document.getElementById("touchCtn") || undefined);
const padFlags = { nav: navigator, swapAB: false, swapXY: false };
attachGamepad(padBus, padFlags);
window.BM.setPad = function (m) { return agentPad.setPad(m); };
window.BM.press = function (frames, mask) { return agentPad.press(frames, mask); };
window.BM.frame = function () { return l2host.frame(); };
window.BM.busMask = function () { return padBus.getMask(); };
const fail5 = s => { document.title = "BM-L5-FAIL:" + s; };
function kd(code) { window.dispatchEvent(new KeyboardEvent("keydown", { code: code })); }
function ku(code) { window.dispatchEvent(new KeyboardEvent("keyup", { code: code })); }
function pdown(el, id) { el.dispatchEvent(new PointerEvent("pointerdown", { pointerId: id, bubbles: true, cancelable: true })); }
function pup(el, id) { el.dispatchEvent(new PointerEvent("pointerup", { pointerId: id, bubbles: true, cancelable: true })); }
function pdownAt(el, id, x, y) { el.dispatchEvent(new PointerEvent("pointerdown", { pointerId: id, clientX: x, clientY: y, bubbles: true, cancelable: true })); }
function pmoveAt(el, id, x, y) { el.dispatchEvent(new PointerEvent("pointermove", { pointerId: id, clientX: x, clientY: y, bubbles: true, cancelable: true })); }
function fakeNav(btns, axes) {
  const b = [];
  for (let i = 0; i < 16; i++) b.push({ pressed: !!btns[i] });
  return { getGamepads: () => [{ connected: true, buttons: b, axes: axes || [0, 0] }] };
}
async function selfTestL5() {
    if (!touchUI) { try { touchUI = mountTouch(padBus, document.getElementById("touchCtn") || undefined); } catch (e) {} }
  document.title = "BM-L5-RUNNING";
  try {
    statusEl.textContent = "L5: source mapping proofs";
    kd("ArrowRight"); kd("KeyX");
    if (padBus.getMask() !== 0x81) return fail5("kbd:" + padBus.getMask().toString(16));
    ku("ArrowRight"); ku("KeyX");
    if (padBus.getMask() !== 0) return fail5("kbd-clear:" + padBus.getMask().toString(16));
    try { touchUI.root.scrollIntoView({ block: "end" }); } catch (e) {}
    await new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); });
    const lr = touchUI.dirs.left.getBoundingClientRect();
    pdownAt(touchUI.dirs.left, 11, (lr.left + lr.right) / 2, (lr.top + lr.bottom) / 2);
    if (padBus.getMask() !== 0x40) return fail5("dpad-left:" + padBus.getMask().toString(16));
    const ur = touchUI.dirs.up.getBoundingClientRect();
    pmoveAt(touchUI.dirs.left, 11, (ur.left + ur.right) / 2, (ur.top + ur.bottom) / 2);
    if (padBus.getMask() !== 0x10) return fail5("dpad-roll-up:" + padBus.getMask().toString(16));
    pdown(touchUI.buttons.a, 12);
    if (padBus.getMask() !== 0x11) return fail5("dpad-multitouch:" + padBus.getMask().toString(16));
    pup(touchUI.dirs.up, 11); pup(touchUI.buttons.a, 12);
    if (padBus.getMask() !== 0) return fail5("touch-clear:" + padBus.getMask().toString(16));
    if (pollGamepad(fakeNav({ 0: true, 14: true })) !== 0x41) return fail5("pad-map");
    if (pollGamepad(fakeNav({}, [0.9, -0.9])) !== 0x90) return fail5("pad-stick");
    if (pollGamepad(fakeNav({ 0: true })) !== 0x01) return fail5("pad-a");
    if (pollGamepad(fakeNav({ 0: true }), { swapAB: true }) !== 0x02) return fail5("pad-swapAB");
    if (pollGamepad(fakeNav({ 2: true })) !== 0x01) return fail5("pad-x");
    if (pollGamepad(fakeNav({ 2: true }), { swapXY: true }) !== 0x02) return fail5("pad-swapXY");
    if (pollGamepad({ getGamepads: () => [null] }) !== 0) return fail5("pad-null");
    if (pollGamepad(null) !== 0) return fail5("pad-nonull");
    kd("ArrowRight");
    agentPad.setPad(0x01);
    if (padBus.getMask() !== 0x81) return fail5("combine:" + padBus.getMask().toString(16));
    ku("ArrowRight");
    agentPad.setPad(0);
    if (padBus.getMask() !== 0) return fail5("combine-clear:" + padBus.getMask().toString(16));
    statusEl.textContent = "L5: agent 60s run (start@2700, hold L+A)";
    const pack = await l2ensurePackForTest();
    await l2host.spawn(pack, wasmURL());
    for (let f = 1; f < 2700; f++) {
      agentPad.setPad(0);
      await l2host.go(1, padBus.getMask());
      if ((f & 1023) === 0) statusEl.textContent = "L5: capture " + f + "/3600";
    }
    await agentPad.press(5, 8);
    if (l2host.frame() !== 2704) return fail5("press-frame:" + l2host.frame());
    for (let f = 2705; f < 3600; f++) {
      agentPad.setPad(f >= 2800 ? 0x41 : 0);
      await l2host.go(1, padBus.getMask());
      if ((f & 1023) === 0) statusEl.textContent = "L5: capture " + f + "/3600";
    }
    if (l2host.frame() !== 3599) return fail5("survive:" + l2host.frame());
    if (l2host.hash() !== 0xe46b2b8f) return fail5("hash:" + l2host.hash().toString(16));
    const v = l2host.videoBytes();
    let nz = 0;
    for (let i = 0; i < v.length; i++) if (v[i] !== 0) nz++;
    if (nz < 1000) return fail5("video-blank");
    const O = await loadOraclePixels("work/oracle.png");
    if (eqB(v, O.px)) return fail5("still-on-title");
    statusEl.textContent = "L5 bus proven: mappings + 60s agent run exact";
    document.title = "BM-L5-PASS";
  } catch (e) { fail5("exc:" + String((e && e.message) || e).slice(0, 80)); }
}
if (qs.has("headless")) {
  const t5 = qs.get("test");
  if (t5 === "l5") selfTestL5();
}

// ---- L6: shell (SPEC section 6 src/ui + section 7). Thin composition only:
// loader/pack/start/stop/reset/pause, IDB state slots, volume, scale +
// filter + fullscreen (persisted, touch-accessible), status line, log view.
// 60fps pacing lives here (rAF loop stepping the L2 host with the live bus
// mask, video present + audio push per frame). Determinism + replay save/
// load are L2 properties this layer reuses, never reimplements.
import { autoTrapReport, autoFaultReport, manualBugReport, buildBugReport, formatTrapBanner } from "./ui/report.js";
import { makeMovie, makeMovieV2, parseMovie, downloadMovie, downloadPng, replayMovie, downloadJson, sameEngineForAnchor, romGateVerdict } from "./input/movie.js";
import { loadPrefs, savePrefs, pushPrefsToEngine, pullEngineToPrefs, NES_BUTTONS, DEFAULT_KEYMAP, DEFAULT_PADMAP } from "./ui/prefs.js";
import { wireInstall } from "./ui/pwa.js";
import { makeLog, fmtStatus, toast, wirePadToasts } from "./ui/shell.js";
import { buildTweaksPanel, applyTweaks, buildFQTweaksPanel, applyFQTweaks, buildJTSTweaksPanel, applyJTSTweaks, buildNGTweaksPanel, applyNGTweaks, ngCheatState } from "./ui/tweaks.js";
import { buildEnhancePanel, buildFQEnhancePanel } from "./ui/enhance.js";
const prefs = loadPrefs();
const shellStatusEl = document.getElementById("shellStatus");
const logEl = document.getElementById("logEl");
const padToastEl = document.getElementById("padToast");
const shellLogBase = makeLog(logEl);
const logTail = [];
function shellLog(m) { logTail.push(m); if (logTail.length > 200) logTail.shift(); return shellLogBase(m); }
wirePadToasts(padToastEl, shellLog);
wireInstall(document.getElementById("installBtn"), shellLog);
const startBtn = document.getElementById("startBtn");
const stopBtn = document.getElementById("stopBtn");
const resetBtn = document.getElementById("resetBtn");
const pauseBtn = document.getElementById("pauseBtn");
const slotSel = document.getElementById("slotSel");
const saveBtn = document.getElementById("saveBtn");
const loadBtn = document.getElementById("loadBtn");
const shotBtn = document.getElementById("shotBtn");
const scaleSel = document.getElementById("scaleSel");
const filterSel = document.getElementById("filterSel");
const factorSel = document.getElementById("scaleFactorSel");
const fsBtn = document.getElementById("fsBtn");
// APK/Cordova WebView is already fullscreen (immersive) and exposes no
// Fullscreen API, so the button would be a dead click: hide it in-app.
if (typeof window !== 'undefined' && window.__INAPP && fsBtn) fsBtn.hidden = true;
const volumeInput = document.getElementById("volumeInput");
const muteBtn = document.getElementById("muteBtn");
const playCtn = document.getElementById("playCtn");
slotSel.value = String(prefs.slot);
scaleSel.value = prefs.scale;
filterSel.value = prefs.filter;
if (factorSel) factorSel.value = prefs.scaleFactor || "auto";
volumeInput.value = String(Math.round(prefs.volume * 100));
muteBtn.textContent = prefs.muted ? "Unmute" : "Mute";
pauseBtn.textContent = "Pause";
function fitCanvas() {
  if (prefs.scale === "integer" && prefs.scaleFactor && prefs.scaleFactor !== "auto") {
    const f = parseInt(prefs.scaleFactor, 10) || 0;
    if (f >= 1 && f <= 4) {
      ensureVideo();
      video.resize(240 * f, 224 * f, Math.min(2, window.devicePixelRatio || 1));
      return;
    }
  }
  const w = (playCtn && playCtn.clientWidth) || 512;
  const h = Math.round(w * 224 / 240);
  ensureVideo();
  video.resize(w, h, Math.min(2, window.devicePixelRatio || 1));
}
function applyVideoPrefs() {
  ensureVideo();
  video.setMode(prefs.scale, prefs.filter);
  fitCanvas();
}
function syncAudioToPrefs() {
  try { if (pcmPlayer) { pcmPlayer.setVolume(prefs.volume); pcmPlayer.setMuted(prefs.muted); } } catch (e) {}
  if (!audioPlayer) return;
  try {
    audioPlayer.setVolume(prefs.volume);
    audioPlayer.setMuted(prefs.muted);
  } catch (e) {}
  muteBtn.textContent = prefs.muted ? "Unmute" : "Mute";
}
// ---- E4 settings sync (shell <-> engine core store) ----
// Canonical store lives in the engine (bm_setting_get/set in bm_api.c E2/E4-core:
// 0 volume 0-10, 1 mute 0/1, 2 scale 0-3 INTEGER/FIT/FILL/STRETCH, 3 filter 0-1).
// Shell controls ALWAYS work (never gated on enhanced mode); the in-game menu
// requires enhancements on (engine gate in pad_fn/menu_tick). Engine-only prefs
// (slot/engine/pad-swap/pack/touch) stay frontend-owned and never touch the core.
let __settingsInst = null;
function engineExports() {
  try { if (l2host && l2host.inst && l2host.inst.exports) return l2host.inst.exports; } catch (e) {}
  return null;
}
function pushSettingsToEngine() {
  try {
    if (l2host !== wasmHost) return false;
    const ex = engineExports();
    if (!ex) return false;
    return pushPrefsToEngine(ex, prefs);
  } catch (e) { return false; }
}
function pullSettingsFromEngine() {
  try {
    if (l2host !== wasmHost) return false;
    const ex = engineExports();
    if (!ex) return false;
    if (pullEngineToPrefs(ex, prefs)) {
      savePrefs(prefs);
      try {
        scaleSel.value = prefs.scale;
        filterSel.value = prefs.filter;
        volumeInput.value = String(Math.round(prefs.volume * 100));
      } catch (eD) {}
      applyVideoPrefs();
      syncAudioToPrefs();
      return true;
    }
  } catch (e) {}
  return false;
}
// Per-frame sync: first frame after any (re)spawn pushes shell prefs into the
// fresh engine (covers shellStart/shellReset/replay spawns with one hook);
// later frames pull in-game menu edits into the shell. Mesen has no
// bm_setting_* exports: push/pull no-op and shell controls stay local.
function syncSettingsTick() {
  try {
    if (l2host !== wasmHost) { __settingsInst = null; return; }
    const ex = engineExports();
    if (!ex || typeof ex.bm_setting_get !== "function") return;
    if (l2host.inst !== __settingsInst) { __settingsInst = l2host.inst; pushSettingsToEngine(); return; }
    pullSettingsFromEngine();
  } catch (e) {}
}

applyVideoPrefs();
window.addEventListener("resize", () => { try { fitCanvas(); } catch (e) {} });
document.addEventListener("fullscreenchange", () => {
  try {
    if (document.fullscreenElement) {
      ensureVideo();
      video.resize(window.innerWidth, window.innerHeight, Math.min(2, window.devicePixelRatio || 1));
    } else fitCanvas();
  } catch (e) {}
});
let shellRunning = false, shellPaused = false, shellStepping = false, shellRaf = 0;
let shellFpsCount = 0, shellFpsT0 = 0, shellFps = 0;
let shellLastT = 0;
async function shellStepOnce() {
  if (typeof replay !== "undefined" && replay.mode === "playing") return replayStepOnce();
  const mask = padBus.getMask();
  try {
    if ((mask & 8) && !(window.__bmPrevMask & 8)) {
      var sf = 0; try { sf = l2host.frame(); } catch (eSF) {}
      shellLog("start pressed f=" + sf);
      if (sf > 2500 && (sf - (window.__bmStartToastF || -10000)) > 300) {
        window.__bmStartToastF = sf;
        try { toast(padToastEl, "Start: weapon menu / pause - Start again resumes", 3500); } catch (eST) {}
      }
    }
  } catch (eSE) {}
  window.__bmPrevMask = mask;
  let h;
  try {
    h = await Promise.race([l2host.go(1, mask), new Promise((rr, jj) => setTimeout(() => jj(new Error('go-stall')), 2500))]);
  } catch (e) {
    if (String((e && e.message) || e).indexOf('go-stall') >= 0) shellLog('STALL go>2500ms f=' + l2host.frame());
    throw e;
  }
  await presentFrame();
  return h;
}
async function presentFrame() {
  try { syncSettingsTick(); } catch (eSS) {}
  try {
    if (l2host === mesenHost) {
      if (pcmPlayer && pcmPlayer.node) pcmPlayer.pushSamples(l2host.frame(), l2host.pcmDrain());
    } else if (audioPlayer && audioPlayer.node) {
      const ab = l2host.audioFrame();
      // Push EVERY consumed edge, including empty ones: the worklet clock is
      // frame-indexed (target = c0+(f+1)*FC), so skipping n=0 edges renders
      // ~9% fewer samples than real time (measured 560/6000 empty) and trips
      // the overrun rebase on every quiet stretch -> FIFO starvation crackle.
      audioPlayer.pushFrame(l2host.frame(), parseAudioBytes(ab));
    }
  } catch (e) {}
  try {
    ensureVideo();
    video.upload(l2host.videoBytes());
    const pe = video.present();
    if (pe !== 0) shellLog("video present err " + pe);
  } catch (e) {
    window.__bmVidErr = (window.__bmVidErr || 0) + 1;
    shellLog("video err n=" + window.__bmVidErr + " " + String((e && e.message) || e).slice(0, 90));
  }
  if ((l2host.frame() & 31) === 0) {
    try {
      var wd = fnv(l2host.videoBytes());
      if (wd === window.__bmLastD) window.__bmStaticN = (window.__bmStaticN || 0) + 32;
      else { window.__bmLastD = wd; window.__bmStaticN = 0; }
      if (window.__bmStaticN >= 320 && !window.__bmStaticHint) {
        window.__bmStaticHint = true;
        shellLog("picture unchanged 320f - still screens are normal (title cards, weapon menu, quiet rooms); Start opens/closes the weapon menu, Reset restarts");
        try { toast(padToastEl, "still picture - often normal (title/menu); Start toggles weapon menu", 5000); } catch (eSH) {}
      }
    } catch (e2) {}
  }
  shellFpsCount++;
  const now = performance.now();
  if (!shellFpsT0) shellFpsT0 = now;
  else if (now - shellFpsT0 >= 1000) {
    shellFps = shellFpsCount * 1000 / (now - shellFpsT0);
    shellFpsCount = 0; shellFpsT0 = now;
  }
  return;
}
function shellLoop() {
  if (!shellRunning) { shellRaf = 0; return; }
  shellRaf = requestAnimationFrame(() => {
    (async () => {
      var nowT = 0;
      try { nowT = performance.now(); } catch (e) { nowT = 0; }
      // Wall-clock pacing with catch-up: one emulation step per 1/60s of
      // wall time, so a slow rAF (throttled WebView, heavy frame) no longer
      // slows the GAME and starves Mesen audio into slow-motion. Capped at
      // 4 steps: under heavy load the game degrades to graceful slow-mo
      // instead of spiralling. Pause/resume carries no debt.
      if (shellPaused || shellStepping || replay.busy) { if (shellPaused && nowT !== 0) shellLastT = nowT; return; }
      var steps = 1;
      if (shellLastT === 0 || nowT === 0) { shellLastT = nowT; }
      else {
        var elapsed = nowT - shellLastT;
        steps = Math.floor(elapsed / 16.667);
        if (steps < 1) return;
        if (steps > 4) steps = 4;
        shellLastT += steps * 16.667;
        if (shellLastT < nowT - 100) shellLastT = nowT;
      }
      shellStepping = true;
      try { for (var i = 0; i < steps; i++) await shellStepOnce(); }
      catch (e) { shellOnStepErr(e); try { shellAutoTrapReport(); } catch (e3) {} }
      finally { shellStepping = false; }
    })().then(() => shellLoop(), () => shellLoop());
  });
}
// Every engine fault surfaces HERE with its identity: wasm traps carry
// {name, val} (named stub, or vec007A-unmapped + faulting vector address),
// replay guards throw loud anchor/load mismatches. A trap auto-pauses the
// shell so the state freezes for inspection instead of ticking into the
// fault every frame; Report still auto-saves the bmbug with movie+snap.
// The banner is sticky (status ticker preserves it) + a long toast popup so
// phone users see it. Non-trap faults (go-stall, wasm RuntimeError without
// trap_flag) now pause + save a fault bmbug too - previously they froze
// with only "step err ..." and no popup (the H-drop symptom).
function clearTrapBanner() {
  window.__bmTrapBanner = "";
  window.__bmTrapBannerKey = "";
}
function showTrapBanner(b) {
  window.__bmTrapBanner = b;
  try { shellStatusEl.textContent = b + " - paused; Report saves bmbug, Reset restarts"; } catch (e2) {}
  try { document.title = "BM-" + b.slice(0, 60); } catch (e3) {}
  try { toast(padToastEl, b + " - paused", 8000); } catch (e4) {}
}
function shellOnStepErr(e) {
  var ti = null;
  try { ti = (l2host.trapInfo && l2host.trapInfo()) || null; } catch (e4) {}
  var errMsg = String((e && e.message) || e);
  if (ti) {
    var key = l2host.frame() + ":" + (ti.name || "-") + ":" + ti.val;
    if (window.__bmTrapBannerKey !== key) {
      window.__bmTrapBannerKey = key;
      var b = formatTrapBanner(ti, l2host.frame(), prefs.engine);
      shellLog(b);
      showTrapBanner(b);
      shellLog("auto-paused on trap - state frozen for inspection");
    }
    if (replay.movie) replay.trapped = true;
    if (replay.movie && replay.mode === "playing") replay.mode = "paused";
    try { shellPause(true); } catch (e5) {}
  } else {
    shellLog("step err " + errMsg);
    var fb = "FAULT f=" + l2host.frame() + " err=" + errMsg.slice(0, 60);
    if (window.__bmTrapBanner !== fb) showTrapBanner(fb);
    try { shellAutoFaultReport(errMsg); } catch (e7) {}
    if (replay.movie) replay.trapped = true;
    if (replay.movie && replay.mode === "playing") replay.mode = "paused";
    try { shellPause(true); } catch (e6) {}
  }
}
async function shellStart() {
  if (shellRunning && !shellPaused) return l2host.frame();
  const pack = await l2ensurePack();
  try {
    if (!l2host.inst || l2host.frame() < 0) await l2host.spawn(pack, wasmURL());
  } catch (eSp) {
    var emSp = String((eSp && eSp.message) || eSp).slice(0, 120);
    try { shellLog('start spawn FAILED: ' + emSp); } catch (eL) {}
    try { toast(padToastEl, 'start failed: ' + emSp, 8000); } catch (eT) {}
    try { window.__bmTrapBanner = 'start failed: ' + emSp; } catch (eB) {}
    throw eSp;
  }
  try { clearTrapBanner(); } catch (e) {}
  window.__bmStaticHint = false; window.__bmStaticN = 0;
  try { if (audioPlayer) audioPlayer.reset(); } catch (e) {}
  try { pushDmcMemory(); } catch (eDmc) {}
  try { if (pcmPlayer) pcmPlayer.reset(); } catch (e2) {}
  try { await ((l2host === mesenHost) ? ensurePcm().unlock() : ensureAudio().unlock()); syncAudioToPrefs(); }
  catch (e) { shellLog("audio locked: " + String((e && e.message) || e).slice(0, 60)); }
  shellRunning = true; shellPaused = false;
  shellLastT = 0;
  pauseBtn.textContent = "Pause";
  if (!shellRaf) shellLoop();
  ensureVideo();
  video.upload(l2host.videoBytes());
  video.present();
  shellLog("start f=" + l2host.frame());
  return l2host.frame();
}
async function shellStop() {
  if (replay.recording) {
    try { toast(padToastEl, "finalizing take - opening save dialog...", 2500); } catch (e7) {}
    shellLog("stop: finalizing active take first - save dialog opening...");
    try { await replayToggleRecord(); } catch (e8) { var em8 = String((e8 && e8.message) || e8).slice(0, 100); shellLog("stop save err " + em8); try { toast(padToastEl, "save failed: " + em8, 8000); } catch (e8t) {} }
    try { recBtn.textContent = "Record"; } catch (e8e) {}
  }
  if (replay.movie) shellLog("replay cleared by stop");
  replay.movie = null; replay.mode = "idle"; replay.recording = null; replay.pauseSave = null; replay.trapped = false;
  anchorSave = null;
  shellRunning = false; shellPaused = false;
  if (shellRaf) { cancelAnimationFrame(shellRaf); shellRaf = 0; }
  try {
    var _hosts = [wasmHosts.bm, wasmHosts.fq, wasmHosts.jts, wasmHosts.ng];
    for (var _hi = 0; _hi < _hosts.length; _hi++) {
      try { if (_hosts[_hi] && _hosts[_hi].inst && typeof _hosts[_hi].batteryFlush === 'function') await _hosts[_hi].batteryFlush(true); } catch (_eF) {}
    }
  } catch (_eFall) {}
  try { l2host.terminate(); } catch (e) {}
  try { if (audioPlayer) audioPlayer.reset(); } catch (e) {}
  try { pushDmcMemory(); } catch (eDmc) {}
  try { if (pcmPlayer) pcmPlayer.reset(); } catch (e2) {}
  pauseBtn.textContent = "Pause";
  shellLog("stop");
  return -1;
}
// S2 SRAM-cart: best-effort battery flush on page hide (mobile tab switch,
// back button). Async IDB may not finish; periodic + shellStop are reliable.
try {
  window.addEventListener('pagehide', function () {
    try {
      var _hs = [wasmHosts.bm, wasmHosts.fq, wasmHosts.jts, wasmHosts.ng];
      for (var _i = 0; _i < _hs.length; _i++) {
        try { if (_hs[_i] && _hs[_i].inst && typeof _hs[_i].batteryFlush === 'function') _hs[_i].batteryFlush(true); } catch (_e) {}
      }
    } catch (_e2) {}
  });
} catch (_eL) {}
async function shellReset() {
  if (replay.recording) {
    try { toast(padToastEl, "finalizing take - opening save dialog...", 2500); } catch (e7b) {}
    shellLog("reset: finalizing active take first - save dialog opening...");
    try { await replayToggleRecord(); } catch (e8b) { var em8b = String((e8b && e8b.message) || e8b).slice(0, 100); shellLog("reset save err " + em8b); try { toast(padToastEl, "save failed: " + em8b, 8000); } catch (e8bt) {} }
    try { recBtn.textContent = "Record"; } catch (e8f) {}
  }
  if (replay.movie) shellLog("replay cleared by reset (Movie up-arrow to reload)");
  replay.movie = null; replay.mode = "idle"; replay.recording = null; replay.pauseSave = null; replay.trapped = false;
  anchorSave = null;
  const pack = await l2ensurePack();
  try {
    await l2host.spawn(pack, wasmURL());
  } catch (eSp) {
    var emSp = String((eSp && eSp.message) || eSp).slice(0, 120);
    try { shellLog('reset spawn FAILED: ' + emSp); } catch (eL) {}
    try { toast(padToastEl, 'reset failed: ' + emSp, 8000); } catch (eT) {}
    try { window.__bmTrapBanner = 'reset failed: ' + emSp; } catch (eB) {}
    throw eSp;
  }
  try { clearTrapBanner(); } catch (e) {}
  window.__bmStaticHint = false; window.__bmStaticN = 0;
  try { if (audioPlayer) audioPlayer.reset(); } catch (e) {}
  try { pushDmcMemory(); } catch (eDmc) {}
  try { if (pcmPlayer) pcmPlayer.reset(); } catch (e2) {}
  ensureVideo();
  video.upload(l2host.videoBytes());
  video.present();
  shellLog("reset f=" + l2host.frame());
  return l2host.frame();
}
function shellPause(on) {
  if (on === undefined) on = !shellPaused;
  shellPaused = !!on;
  pauseBtn.textContent = shellPaused ? "Resume" : "Pause";
  shellLog(shellPaused ? "paused" : "resumed");
  return shellPaused;
}
async function shellSave(slot) {
  const s = slot || prefs.slot;
  const d = await l2host.save(s);
  anchorSave = { slot: s, frame: d.frame, hash: d.hash || null };
  shellLog("saved slot " + s + " f=" + d.frame + (d.hash ? " hash=" + d.hash : ""));
  return d;
}
async function shellLoad(slot) {
  replay.busy = true;
  try {
  const s = slot || prefs.slot;
  await replayEnsureSpawned();
  replayProgress.last = -1;
  const f = await l2host.load(s, replayProgress);
  try { if (audioPlayer) audioPlayer.reset(); } catch (e) {}
  try { pushDmcMemory(); } catch (eDmc) {}
  try { if (pcmPlayer) pcmPlayer.reset(); } catch (e2) {}
  ensureVideo();
  video.upload(l2host.videoBytes());
  video.present();
  anchorSave = { slot: s, frame: f, hash: hash16() };
  if (replay.movie) { replay.mode = "idle"; shellLog("replay unloaded by manual load (anchor now save " + s + " f=" + f + ")"); }
  shellLog("loaded slot " + s + " f=" + f + " hash=" + anchorSave.hash);
  updateReplayStatus();
  return f;
  } finally { replay.busy = false; }
}
function dlFailed(via) { return /^(apk:FAILED|FAILED|apk-error|apk:timeout|timeout|apk:bad|bad-data|no-picker|apk:anchor-in-app)/.test(String(via || "")); }

function dlOkLine(what, via, where) {
  if (dlFailed(via)) return what + " NOT SAVED (" + via + ") - tap again to retry";
  if (String(via).indexOf("shared:") === 0) return what + " shared (" + where + ")";
  return what + " saved (" + where + ")";
}

// Saves: folder-first on every surface. Where the app save bridge exposes a
// picked folder: one-time folder pick (remembered), then name dialog per save,
// file lands in that folder. Otherwise: direct save, media store, share sheet
// (user picks the location there), else a direct download. Single name prompt
// per attempt; every path either returns a file or shows its reason on screen.
function dlFailedToast(what, via) {
  if (!dlFailed(via)) return;
  try { toast(padToastEl, what + " NOT SAVED (" + via + ") - nothing lost, tap again to retry", 5000); } catch (e) {}
  shellLog("save failed (" + via + ") - nothing lost, tap again to retry");
}
// Save plumbing: every MANUAL save (Record-stop, Movie export, Shot,
// Report tap) runs the same single path: name dialog, then system share
// sheet when it takes files, else direct download. Auto-reports stay
// silent - a popup opening mid-crash would be hostile.
window.__bmSavePending = null;
window.__bmSaveResult = function (msg) {
  var cb = window.__bmSavePending; window.__bmSavePending = null;
  if (cb) { try { cb(String(msg)); } catch (e) {} }
}
window.__bmFolderPending = null;
window.__bmFolderResult = function (msg) {
  var cb2 = window.__bmFolderPending; window.__bmFolderPending = null;
  if (cb2) { try { cb2(String(msg)); } catch (e) {} }
}
function promptForName(defaultName) {
  return new Promise(function (res) {
    var ov = document.createElement("div");
    ov.style.cssText = "position:fixed;left:0;top:0;right:0;bottom:0;background:rgba(0,0,0,0.7);z-index:9999;display:flex;align-items:center;justify-content:center;";
    var box = document.createElement("div");
    box.style.cssText = "background:#111;color:#eee;border:2px solid #6c6;padding:16px;max-width:92vw;";
    var lab = document.createElement("div");
    lab.textContent = "Save file as:";
    lab.style.cssText = "margin-bottom:8px;font-size:16px;";
    var inp = document.createElement("input");
    inp.value = defaultName;
    inp.style.cssText = "width:min(70vw,320px);font-size:16px;padding:10px;background:#222;color:#eee;border:1px solid #666;";
    var row = document.createElement("div");
    row.style.cssText = "margin-top:12px;display:flex;gap:8px;justify-content:flex-end;";
    var ok = document.createElement("button");
    ok.textContent = "Save";
    ok.style.cssText = "padding:12px;font-size:16px;";
    var no = document.createElement("button");
    no.textContent = "Cancel";
    no.style.cssText = "padding:12px;font-size:16px;";
    ok.addEventListener("click", function () { var v = inp.value || defaultName; try { ov.remove(); } catch (e) {} res(v); });
    no.addEventListener("click", function () { try { ov.remove(); } catch (e) {} res(null); });
    row.appendChild(no); row.appendChild(ok);
    box.appendChild(lab); box.appendChild(inp); box.appendChild(row);
    ov.appendChild(box);
    document.body.appendChild(ov);
    try { inp.focus(); inp.select(); } catch (e) {}
  });
}
window.BM.promptName = promptForName;
window.BM.saveJsonTest = saveJsonWithDialog;
function anchorSaveUrl(dataUrl, name) {
  var a = document.createElement("a");
  a.href = dataUrl; a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(function () { try { a.remove(); } catch (e) {} }, 2000);
}
function anchorSaveBlob(blob, dataUrlOrNull, name) {
  var url = null;
  try { if (blob) url = URL.createObjectURL(blob); } catch (e) { url = null; }
  anchorSaveUrl(url || dataUrlOrNull, name);
  if (url) setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e2) {} }, 30000);
}
async function saveBlobWithDialog(blob, dataUrlOrNull, defaultName, mime) {
  // File System Access picker is desktop-only: inside the app WebView it can
  // exist yet never settle (no usable picker UI), freezing the stop path with
  // zero logging. In-app always uses the native folder/direct/share paths.
  if (typeof window.showSaveFilePicker === "function" && !window.BMApk) {
    try {
      var acc = {}; acc[mime] = [defaultName.slice(defaultName.lastIndexOf(".")) || ".bin"];
      var h = await window.showSaveFilePicker({ suggestedName: defaultName, types: [{ description: "BM file", accept: acc }] });
      var w = await h.createWritable();
      await w.write(blob);
      await w.close();
      return { via: "picker" };
    } catch (e) {
      if (e && e.name === "AbortError") return { via: "cancelled" };
      shellLog("save dialog failed, trying app save");
    }
  }
  if (dataUrlOrNull && window.BMApk && typeof window.BMApk.saveFileToFolder === "function") {
    var hasDir = false;
    try { hasDir = !!(window.BMApk.hasSaveFolder && window.BMApk.hasSaveFolder()); } catch (eH) {}
    if (!hasDir && typeof window.BMApk.pickSaveFolder === "function") {
      shellLog("no save folder yet - opening folder picker (one-time setup, remembered after)");
      try { toast(padToastEl, "pick a save folder (one-time setup)...", 2500); } catch (eT0) {}
      var fr0 = await shellPickFolder();
      if (String(fr0).indexOf("folder:") === 0) hasDir = true;
      else shellLog("folder pick skipped (" + String(fr0).slice(0, 50) + ") - trying other save paths");
    }
    if (hasDir) {
      var nmD = await promptForName(defaultName);
      if (nmD == null) return { via: "cancelled" };
      shellLog("name ok (" + nmD + ") - writing to save folder...");
      var wr;
      try { wr = window.BMApk.saveFileToFolder(nmD, mime, dataUrlOrNull); }
      catch (eW) { wr = "bridge-error:" + String((eW && eW.message) || eW).slice(0, 60); }
      if (String(wr).indexOf("FAILED") !== 0 && String(wr).indexOf("bridge-error") !== 0) {
        try { toast(padToastEl, "saved " + nmD, 2500); } catch (eT2) {}
        return { via: String(wr), name: nmD };
      }
      shellLog("folder save failed (" + String(wr).slice(0, 60) + ") - trying other save paths");
    }
  }
  if (dataUrlOrNull && window.BMApk && (typeof window.BMApk.saveDirect === "function" || typeof window.BMApk.saveFile === "function")) {
    var granted = true;
    try { granted = !!(window.BMApk.hasAllFiles && window.BMApk.hasAllFiles()); } catch (eG) { granted = true; }
    var nmB = await promptForName(defaultName);
    if (nmB == null) return { via: "cancelled" };
    if (granted && typeof window.BMApk.saveDirect === "function") {
      var dr;
      try { dr = window.BMApk.saveDirect(nmB, mime, dataUrlOrNull); }
      catch (eD) { dr = "bridge-error:" + String((eD && eD.message) || eD).slice(0, 60); }
      if (String(dr).indexOf("FAILED") !== 0 && String(dr).indexOf("bridge-error") !== 0) {
        try { toast(padToastEl, String(dr).slice(0, 80), 2500); } catch (eT2d) {}
        return { via: String(dr), name: nmB };
      }
      shellLog("direct save failed (" + String(dr).slice(0, 60) + ") - trying media store");
    }
    if (typeof window.BMApk.saveFile === "function") {
      var sf;
      try { sf = window.BMApk.saveFile(nmB, mime, dataUrlOrNull); }
      catch (eF) { sf = "bridge-error:" + String((eF && eF.message) || eF).slice(0, 60); }
      if (String(sf).indexOf("FAILED") !== 0 && String(sf).indexOf("bridge-error") !== 0) {
        try { toast(padToastEl, String(sf).slice(0, 80), 2500); } catch (eTF) {}
        return { via: String(sf), name: nmB };
      }
      shellLog("media store save failed (" + String(sf).slice(0, 60) + ") - trying share/download");
    }
  }  var nm = await promptForName(defaultName);
  if (nm == null) return { via: "cancelled" };
  try {
    if (typeof navigator !== "undefined" && navigator.canShare) {
      var shf = new File([blob], nm, { type: mime });
      try {
        if (navigator.canShare({ files: [shf] })) {
          await navigator.share({ files: [shf], title: nm });
          try { toast(padToastEl, "saved " + nm, 2500); } catch (eTs) {}
          return { via: "shared:" + nm, name: nm };
        }
      } catch (eS) {
        if (eS && eS.name === "AbortError") return { via: "cancelled" };
        shellLog("share failed (" + String((eS && eS.message) || eS).slice(0, 60) + ") - downloading instead");
      }
    }
  } catch (eS2) { shellLog("share check failed (" + String((eS2 && eS2.message) || eS2).slice(0, 40) + ")"); }
  anchorSaveBlob(blob, dataUrlOrNull, nm);
  return { via: "download:" + nm, name: nm };

}
async function saveJsonWithDialog(obj, defaultName) {
  var text = JSON.stringify(obj);
  var blob = new Blob([text], { type: "application/json" });
  var durl = null;
  try { durl = await new Promise(function(res2) { var fr = new FileReader(); fr.onload = function() { var v = null; try { v = String(fr.result || ""); } catch (ee) {} res2(v); }; fr.onerror = function() { res2(null); }; try { fr.readAsDataURL(blob); } catch (ee2) { res2(null); } }); } catch (e) { durl = null; }
  var dl = await saveBlobWithDialog(blob, durl, defaultName, "application/json");
  if (dl.via === "cancelled") return dl;
  return dl;
}
async function savePngWithDialog(dataUrl, defaultName) {
  var blob = null;
  try { blob = await (await fetch(dataUrl)).blob(); } catch (e) {}
  if (!blob) {
    var nm0 = await promptForName(defaultName);
    if (nm0 == null) return { via: "cancelled" };
    anchorSaveUrl(dataUrl, nm0);
    return { via: "download:" + nm0, name: nm0 };
  }
  var dl = await saveBlobWithDialog(blob, dataUrl, defaultName, "image/png");
  if (dl.via === "cancelled") return dl;
  return dl;
}
async function shellPickFolder() {
  if (!window.BMApk || typeof window.BMApk.pickSaveFolder !== "function") {
    shellLog("folder pick needs the app save bridge in this copy - other save paths still work");
    try { toast(padToastEl, "folder pick is not in this copy - use the name dialog instead", 3500); } catch (eF0) {}
    return "no-bridge";
  }
  try { toast(padToastEl, "pick your save folder (one-time setup)...", 2500); } catch (eF1) {}
  var fr = await new Promise(function(resF) {
    window.__bmFolderPending = resF;
    var rF;
    try { rF = window.BMApk.pickSaveFolder(); }
    catch (eF2) { window.__bmFolderPending = null; resF("bridge-error:" + String((eF2 && eF2.message) || eF2).slice(0, 60)); return; }
    if (String(rF) !== "folder:opened") { window.__bmFolderPending = null; resF(String(rF)); return; }
    setTimeout(function () { if (window.__bmFolderPending) { window.__bmFolderPending = null; resF("timeout-no-result"); } }, 180000);
  });
  var hd = false;
  try { hd = !!(window.BMApk.hasSaveFolder && window.BMApk.hasSaveFolder()); } catch (eF6) {}
  shellLog("save folder now: " + (hd ? "set" : "not set") + " (" + String(fr).slice(0, 60) + ")");
  if (String(fr).indexOf("folder:") === 0) { try { toast(padToastEl, "save folder set", 2500); } catch (eF3) {} }
  else if (fr === "cancelled" || String(fr).indexOf("cancelled") === 0) { try { toast(padToastEl, "folder pick cancelled", 2500); } catch (eF7) {} }
  else { try { toast(padToastEl, "folder pick failed: " + String(fr).slice(0, 50), 4000); } catch (eF4) {} }
  return fr;
}
async function shellFileAccess() {
  if (!window.BMApk || typeof window.BMApk.openAllFilesSettings !== "function") {
    try { toast(padToastEl, "no app bridge in this copy - saves use share/download", 3500); } catch (eFA) {}
    shellLog("no app bridge in this copy - saves use share/download, no permission needed");
    return "page";
  }
  var g = false;
  try { g = !!(window.BMApk.hasAllFiles && window.BMApk.hasAllFiles()); } catch (eFG) { g = false; }
  if (g) {
    try { toast(padToastEl, "All-files access is ON - saves go straight to Downloads", 3000); } catch (eFA2) {}
    shellLog("all-files access ON");
    return "on";
  }
  try { toast(padToastEl, "opening All-files access - turn ON BM-Web, then come back", 5000); } catch (eFA3) {}
  shellLog("opening All-files access settings - turn ON BM-Web");
  try { return String(window.BMApk.openAllFilesSettings()); }
  catch (eFO) { return "bridge-error:" + String((eFO && eFO.message) || eFO).slice(0, 60); }
}
async function shellExportMovie() {
  if (!l2host.inst) throw new Error("not-started");
  if (replay.recording) {
    shellLog("finalizing active take, then exporting...");
    await replayToggleRecord();
  }
  const pads = l2host.padLog.slice(0, l2host.frame());
  const crc = await currentRomCrc();
  const pi0 = activePackInfo();
  const m = makeMovieV2(pads, crc, { start: 0, anchorHash: null, engine: prefs.engine, game: activeGame(), pack: pi0.id, packCrc: pi0.crc });
  var mdl = await saveJsonWithDialog(m, "bmmovie-f" + m.frame + ".json");
  var shown = mdl.name || ("bmmovie-f" + m.frame + ".json");
  if (mdl.via === "cancelled") shellLog("movie export cancelled");
  else shellLog(dlOkLine("movie exported f=" + m.frame + " rom=" + crc, mdl.via, shown));
  if (dlFailed(mdl.via)) { window.__bmLastTake = null; dlFailedToast("movie", mdl.via); }
  else if (mdl.via !== "cancelled") toast(padToastEl, "movie saved f=" + m.frame, 2500);
  return m;
}
async function shellImportMovie(file) {
  return replayLoadFile(file);
}
function shellScreenshot() {
  if (!l2host.inst) throw new Error("not-started");
  ensureVideo();
  video.upload(l2host.videoBytes());
  video.present();
  return document.getElementById("gameCanvas").toDataURL("image/png");
}
async function shellFrame() {
  if (!l2host.inst) throw new Error("not-started");
  if (shellRunning && !shellPaused) throw new Error("pause-first");
  const r = await l2host.step(padBus.getMask());
  ensureVideo();
  video.upload(l2host.videoBytes());
  video.present();
  return { frame: r.frame, hash: (r.hash >>> 0) };
}
// ---- Replay controller + take recorder (L6 movie UX) ----
// A replay = parsed movie + anchor + mode. Anchor = where pads[0] executes:
// boot (fresh spawn, frame 0) or a loaded savestate slot (frame M).
// v2 movies are self-contained: pads = FULL history boot->end, start = take
// offset, anchorHash = engine-LOCAL hash at take start, engine = recorder.
// Cross-engine loads skip the hash (wasm/mesen hash different state) and
// verify the ROM crc instead. Replay always runs from
// boot through all pads; reaching start with a different hash throws
// anchor-mismatch instead of silently desyncing. v1 movies (old shares,
// retroarch imports) have no prefix: with a save anchor their pads apply
// FROM that save (unverifiable, logged as such), else from boot.
// Pause (R Pause) auto-saves the exact paused state and hands control to the
// live pad: manual play continues from there, optionally under Record (new
// take anchored at the pause point). Play resumes instantly when the state
// still matches the pause save, else restores it first. Stop halts
// advancement and keeps a safety savestate; Play after stop/initial load
// resets to the anchor and replays from the top.
const REPLAY_PAUSE_SLOT = "replay-pause";
let replay = { movie: null, anchor: { kind: "boot" }, mode: "idle", trapped: false, recording: null, pauseSave: null, busy: false };
let anchorSave = null;
function hash16() { return (l2host.hash() >>> 0).toString(16); }
async function currentRomCrc() {
  try {
    var idP = null;
    try { idP = loadRomId(activeGame()); } catch (eL) { return "unknown"; }
    var id = await Promise.race([idP, new Promise(function (res) { setTimeout(function () { res(null); }, 3000); })]);
    if (id && id.crc32) return String(id.crc32);
  } catch (e) {}
  return "unknown";
}
function replayProgress(i, n) {
  const pc = Math.floor(i * 100 / n);
  if (pc !== replayProgress.last) { replayProgress.last = pc; shellLog("replay " + pc + "%"); }
}
replayProgress.last = -1;
function replayAnchorText() {
  if (replay.anchor.kind === "save") return "save " + replay.anchor.slot + " f=" + replay.anchor.frame;
  return "boot";
}
function updateReplayStatus() {
  try {
    if (!replay.movie) return;
    const total = replay.movie.pads.length;
    const idx = replayIndex();
    const rec = replay.recording ? (" rec take@" + replay.recording.start) : "";
    shellStatusEl.textContent = "replay " + replay.mode + " " + idx + "/" + total + " anchor:" + replayAnchorText() + rec;
  } catch (e) {}
}
function replayIndex() {
  if (!replay.movie) return 0;
  const base = replay.movie.version === 2 ? 0 : (replay.anchor.kind === "save" ? replay.anchor.frame : 0);
  return Math.max(0, l2host.frame() - base);
}
async function replayEnsureSpawned() {
  const pack = await l2ensurePack();
  if (!l2host.inst) await l2host.spawn(pack, wasmURL());
  return pack;
}
// Advance the live engine from its current frame to targetFrame (pads from
// the movie), with progress + optional anchor-hash verification at arrival.
async function replayAdvanceTo(targetFrame, anchorHash) {
  const m = replay.movie;
  const base = m.version === 2 ? 0 : (replay.anchor.kind === "save" ? replay.anchor.frame : 0);
  const useLiveWAdv = (typeof l2host.padWall === "function" && m.engine !== "wasm");
  replayProgress.last = -1;
  while (l2host.frame() < targetFrame) {
    const idx = l2host.frame() - base;
    if (idx < 0 || idx >= m.pads.length) throw new Error("replay-range idx=" + idx + " f=" + l2host.frame());
    let q = m.pads[idx];
    let advIdx = idx;
    if (useLiveWAdv) { const W = l2host.padWall(); if (W !== null && W !== undefined) { advIdx = Math.max(0, Math.min(W + 1, m.pads.length - 1)); q = m.pads[advIdx]; } }
    let j = advIdx + 1;
    const want = targetFrame - l2host.frame();
    while (j < m.pads.length && m.pads[j] === q && (j - advIdx) < want && (j - advIdx) < 600) j++;
    await l2host.go(j - advIdx, q);
    replayProgress(l2host.frame() - base, m.pads.length);
  }
  if (anchorHash != null) {
    const got = hash16();
    if (got !== String(anchorHash)) throw new Error("anchor-mismatch expect=" + anchorHash + " got=" + got + " (wrong ROM/save?)");
    shellLog("replay anchor ok f=" + l2host.frame() + " hash=" + got);
  }
  ensureVideo();
  video.upload(l2host.videoBytes());
  video.present();
}
// Position engine + index for PLAY-from-top (anchor start, pads from 0).
async function replayPositionForPlay() {
  const m = replay.movie;
  if (m.version === 1 && replay.anchor.kind === "save") {
    replayProgress.last = -1;
    await l2host.load(replay.anchor.slot, replayProgress);
    return;
  }
  const pack = await l2ensurePack();
  await l2host.spawn(pack, wasmURL());
}
async function replayLoadParsed(m) {
  replay.busy = true;
  try {
  await replayEnsureSpawned();
  const haveRom = await currentRomCrc();
  const rv = m.version === 2 ? romGateVerdict(m.rom, haveRom) : "unverifiable";
  if (rv === "mismatch") throw new Error("rom-mismatch movie=" + m.rom + " loaded=" + haveRom + " (wrong ROM file?)");
  if (rv === "ok") shellLog("replay rom ok crc=" + haveRom);
  else shellLog("replay rom unverifiable (movie=" + m.rom + " loaded=" + haveRom + ") - continuing");
  const ap = activePackInfo();
  const mg = (m && m.game) || "bm";
  if (mg !== activeGame()) throw new Error("movie-game movie=" + mg + " active=" + activeGame() + " (switch games to replay this movie)");
  if (m.pack && m.pack !== "unknown") {
    if (m.pack !== ap.id || (m.packCrc && m.packCrc !== "unknown" && m.packCrc !== ap.crc))
      throw new Error("pack-mismatch movie=" + m.pack + " active=" + ap.id + " (switch to the matching custom pack?)");
    shellLog("replay pack ok " + ap.id + " crc=" + ap.crc);
  } else shellLog("replay pack unverifiable (old movie) - continuing");
  const sameEngine = sameEngineForAnchor(m.engine, prefs.engine);
  const takeHash = sameEngine ? m.anchorHash : null;
  if (!sameEngine) shellLog("cross-engine replay (" + m.engine + "->" + prefs.engine + "): anchor hash is engine-local, ROM crc verified instead");
  if (anchorSave && anchorSave.slot != null) replay.anchor = { kind: "save", slot: anchorSave.slot, frame: anchorSave.frame, hash: anchorSave.hash };
  else replay.anchor = { kind: "boot" };
  replay.movie = m;
  replay.trapped = false;
  replay.pauseSave = null;
  try { clearTrapBanner(); } catch (e) {}
  shellLog("replay loaded " + m.pads.length + "f v" + m.version + " anchor:" + replayAnchorText());
  if (m.version === 2 && replay.anchor.kind === "save" && replay.anchor.frame === m.start && replay.anchor.hash && m.anchorHash && replay.anchor.hash === m.anchorHash) {
    shellLog("replay anchor = loaded save (verified), fast restore");
    replayProgress.last = -1;
    await l2host.load(replay.anchor.slot, replayProgress);
  } else if (m.version === 2 && m.start > 0) {
    shellLog("replay self-contained prefix, advancing to take@" + m.start);
    const pack = await l2ensurePack();
    await l2host.spawn(pack, wasmURL());
    await replayAdvanceTo(m.start, takeHash);
  } else if (m.version === 2) {
    if (replay.anchor.kind === "save") shellLog("replay save anchor is not the take anchor - using self-contained prefix instead");
    const pack = await l2ensurePack();
    await l2host.spawn(pack, wasmURL());
    await replayAdvanceTo(m.start, takeHash);
  } else {
    if (replay.anchor.kind === "save") {
      shellLog("v1 replay: no anchor hash, starting from save (unverifiable)");
      replayProgress.last = -1; await l2host.load(replay.anchor.slot, replayProgress);
    } else { const pack = await l2ensurePack(); await l2host.spawn(pack, wasmURL()); }
  }
  replay.mode = "loaded";
  if (!shellRunning) { shellRunning = true; if (!shellRaf) shellLoop(); }
  shellPause(true);
  updateReplayStatus();
  ensureVideo();
  video.upload(l2host.videoBytes());
  video.present();
  return l2host.frame();
  } finally { replay.busy = false; }
}
async function replayLoadFile(file) {
  replay.busy = true;
  try {
  const text = await file.text();
  const m = parseMovie(JSON.parse(text));
  const crc = await currentRomCrc();
  if (String(m.rom) !== String(crc)) shellLog("movie rom " + m.rom + " vs current " + crc);
  try {
    return await replayLoadParsed(m);
  } catch (e) {
    replay.movie = null; replay.mode = "idle";
    shellLog("replay load err " + String((e && e.message) || e).slice(0, 80));
    updateReplayStatus();
    throw e;
  }
  } finally { replay.busy = false; }
}
async function replayPlay() {
  replay.busy = true;
  try {
  if (!replay.movie) { shellLog("replay: no movie loaded (Movie up-arrow first)"); return l2host.frame(); }
  if (replay.mode === "playing") return l2host.frame();
  if (replay.recording) { shellLog("replay: stop recording first (Record off)"); return l2host.frame(); }
  if (replay.mode === "paused" && !replay.trapped && replay.pauseSave) {
    const ps = replay.pauseSave;
    if (l2host.frame() === ps.frame && hash16() === ps.hash) {
      replay.mode = "playing";
      try { shellPaused = false; pauseBtn.textContent = "Pause"; } catch (e) {}
      if (!shellRunning) shellRunning = true;
      if (!shellRaf) shellLoop();
      shellLog("replay resume f=" + ps.frame);
      updateReplayStatus();
      return l2host.frame();
    }
    shellLog("replay diverged since pause - restoring pause state f=" + ps.frame);
    replayProgress.last = -1;
    await l2host.load(REPLAY_PAUSE_SLOT, replayProgress);
    replay.mode = "playing";
    try { shellPaused = false; pauseBtn.textContent = "Pause"; } catch (e) {}
    if (!shellRunning) shellRunning = true;
    if (!shellRaf) shellLoop();
    updateReplayStatus();
    return l2host.frame();
  }
  replayProgress.last = -1;
  await replayPositionForPlay();
  replay.trapped = false;
  try { clearTrapBanner(); } catch (e) {}
  replay.mode = "playing";
  try { shellPaused = false; pauseBtn.textContent = "Pause"; } catch (e) {}
  if (!shellRunning) shellRunning = true;
  if (!shellRaf) shellLoop();
  shellLog("replay play from " + replayAnchorText());
  updateReplayStatus();
  return l2host.frame();
  } finally { replay.busy = false; }
}
async function replayPause() {
  replay.busy = true;
  try {
  if (!replay.movie || replay.mode !== "playing") { shellLog("replay: nothing playing to pause"); return l2host.frame(); }
  const data = await l2host.save(REPLAY_PAUSE_SLOT);
  replay.pauseSave = { frame: data.frame, hash: data.hash, idx: replayIndex() };
  replay.mode = "paused";
  shellLog("replay paused f=" + data.frame + " hash=" + data.hash + " (savestate kept) - drive manually or Record, R Play resumes");
  updateReplayStatus();
  return data.frame;
  } finally { replay.busy = false; }
}
async function replayRestart() {
  replay.busy = true;
  try {
  if (!replay.movie) { shellLog("replay: no movie loaded"); return l2host.frame(); }
  replayProgress.last = -1;
  await replayPositionForPlay();
  replay.trapped = false;
  try { clearTrapBanner(); } catch (e) {}
  replay.mode = "playing";
  try { shellPaused = false; pauseBtn.textContent = "Pause"; } catch (e) {}
  if (!shellRunning) shellRunning = true;
  if (!shellRaf) shellLoop();
  shellLog("replay restart from " + replayAnchorText());
  updateReplayStatus();
  return l2host.frame();
  } finally { replay.busy = false; }
}
async function replayStop() {
  if (replay.recording) {
    try { toast(padToastEl, "finalizing take - opening save dialog...", 2500); } catch (e7c) {}
    shellLog("r-stop: finalizing active take first - save dialog opening...");
    try { await replayToggleRecord(); } catch (e8c) { var em8c = String((e8c && e8c.message) || e8c).slice(0, 100); shellLog("r-stop save err " + em8c); try { toast(padToastEl, "save failed: " + em8c, 8000); } catch (e8ct) {} }
    try { recBtn.textContent = "Record"; } catch (e8d) {}
  }
  replay.busy = true;
  try {
  if (!replay.movie || replay.mode === "idle") { shellLog("replay: nothing to stop"); return l2host.frame(); }
  const data = await l2host.save(REPLAY_PAUSE_SLOT);
  replay.pauseSave = { frame: data.frame, hash: data.hash, idx: replayIndex() };
  replay.mode = "stopped";
  shellLog("replay stopped f=" + data.frame + " (savestate kept) - R Play restarts from " + replayAnchorText());
  updateReplayStatus();
  return data.frame;
  } finally { replay.busy = false; }
}
async function replayToggleRecord() {
  if (replay.recording) {
    try { toast(padToastEl, "finalizing take - opening save dialog...", 2500); } catch (e4) {}
    var pads = [];
    try { pads = l2host.padLog.slice(0, l2host.frame()); }
    catch (eP) { pads = []; shellLog("padLog unreadable (" + String((eP && eP.message) || eP).slice(0, 60) + ") - saving empty take"); }
    shellLog("finalizing take - opening save dialog (pads=" + pads.length + ")...");
    var m = null;
    try { const piR = activePackInfo(); m = makeMovieV2(pads, await currentRomCrc(), { start: replay.recording.start, anchorHash: replay.recording.hash, engine: prefs.engine, game: activeGame(), pack: piR.id, packCrc: piR.crc }); }
    catch (eM) { m = { app: "bm-movie", v: 2, rom: "unknown", frame: 0, start: 0, anchorHash: null, engine: "unknown", pads: "", buildErr: String((eM && eM.message) || eM).slice(0, 80) }; shellLog("movie build failed - saving raw take instead"); }
    shellLog("take built f=" + m.frame + " (" + pads.length + " pads) - opening name dialog...");
    var tdl = await saveJsonWithDialog(m, "bmmovie-f" + m.frame + "-take" + m.start + ".json");
    var tshown = tdl.name || ("bmmovie-f" + m.frame + "-take" + m.start + ".json");
    window.__bmLastTake = m;
    if (tdl.via === "cancelled") shellLog("take save cancelled - take kept, tap Movie-down-arrow to save it");
    else shellLog(dlOkLine("take saved f=" + m.frame + " take@" + m.start + " anchor=" + m.anchorHash, tdl.via, tshown));
    if (dlFailed(tdl.via)) dlFailedToast("take", tdl.via);
    else if (tdl.via !== "cancelled") toast(padToastEl, "take saved f=" + m.frame, 2500);
    replay.recording = null;
    updateReplayStatus();
    return m.frame;
  }
  if (!l2host.inst) { shellLog("record: Start first"); return -1; }
  if (replay.mode === "playing") { shellLog("record: pause the replay first (R Pause)"); return -1; }
  replay.busy = true;
  try {
    if (anchorSave && anchorSave.slot != null) {
      shellLog("record: rewinding to save " + anchorSave.slot + " f=" + anchorSave.frame + " so the take stays synced");
      replayProgress.last = -1;
      var rlf = await l2host.load(anchorSave.slot, replayProgress);
      anchorSave = { slot: anchorSave.slot, frame: rlf, hash: hash16() };
    } else {
      shellLog("record: rebooting to boot so the take stays synced");
      var rpack = await l2ensurePack();
      await l2host.spawn(rpack, wasmURL());
    }
    try { clearTrapBanner(); } catch (e) {}
    window.__bmStaticHint = false; window.__bmStaticN = 0;
    try { if (audioPlayer) audioPlayer.reset(); } catch (e2) {}
    try { pushDmcMemory(); } catch (eDmc2) {}
    try { if (pcmPlayer) pcmPlayer.reset(); } catch (e3) {}
    ensureVideo();
    video.upload(l2host.videoBytes());
    video.present();
    replay.recording = { start: l2host.frame(), hash: hash16() };
    shellLog("recording take@" + replay.recording.start + " anchor=" + replay.recording.hash + " - drive, Record again to save");
    updateReplayStatus();
    return replay.recording.start;
  } catch (e) { shellLog("record reset err " + String((e && e.message) || e).slice(0, 80)); return -1; }
  finally { replay.busy = false; }
}
// One paced replay frame: movie pad for the current engine frame, anchor
// verification at the take start, clean end-of-movie stop.
async function replayStepOnce() {
  const m = replay.movie;
  const base = m.version === 2 ? 0 : (replay.anchor.kind === "save" ? replay.anchor.frame : 0);
  const idx = l2host.frame() - base;
  const useLiveW = (typeof l2host.padWall === "function" && m.engine !== "wasm");
  if (idx < 0) throw new Error("replay-behind-anchor f=" + l2host.frame());
  if (idx >= m.pads.length) {
    replay.mode = "ended";
    try { shellPause(true); } catch (e) {}
    shellLog("replay ended f=" + l2host.frame() + " hash=" + hash16());
    updateReplayStatus();
    await presentFrame();
    return 0;
  }
  if (m.version === 2 && m.anchorHash != null && sameEngineForAnchor(m.engine, prefs.engine) && idx === m.start && l2host.frame() !== 0) {
    const got = hash16();
    if (got !== String(m.anchorHash)) throw new Error("anchor-mismatch expect=" + m.anchorHash + " got=" + got + " (wrong ROM/save?)");
  }
  let feedPad = m.pads[idx];
  if (useLiveW) { const W = l2host.padWall(); if (W !== null && W !== undefined) { const fi = Math.min(W + 1, m.pads.length - 1); feedPad = m.pads[Math.max(0, fi)]; } }
  const h = await Promise.race([l2host.go(1, feedPad), new Promise((rr, jj) => setTimeout(() => jj(new Error("go-stall")), 2500))]);
  await presentFrame();
  if ((l2host.frame() & 31) === 0) updateReplayStatus();
  return h;
}
window.BM.start = shellStart;
window.BM.ensurePack = l2ensurePack;
window.BM.packInfo = activePackInfo;
window.BM.setPack = function (id) { prefs.pack = id; savePrefs(prefs); l2pack = null; l2packKey = null; try { if (typeof refreshPackSel === "function") refreshPackSel().catch(function () {}); } catch (e) {} return prefs.pack; };
window.BM.refreshPacks = function () { return refreshPackSel(); };
window.BM.stop = shellStop;
window.BM.reset = shellReset;
window.BM.pause = shellPause;
window.BM.save = shellSave;
window.BM.load = shellLoad;
window.BM.exportMovie = shellExportMovie;
window.BM.importMovieFile = shellImportMovie;
window.BM.replayPlay = replayPlay;
window.BM.replayPause = replayPause;
window.BM.replayRestart = replayRestart;
window.BM.replayStop = replayStop;
window.BM.toggleRecord = replayToggleRecord;
window.BM.replayStatus = function () { return { mode: replay.mode, idx: replayIndex(), total: replay.movie ? replay.movie.pads.length : 0, anchor: replayAnchorText(), recording: !!replay.recording, trapped: replay.trapped }; };
window.BM.replayMovieData = async function (m) {
  const parsed = parseMovie(m);
  shellPause(true);
  const f = await replayMovie(l2host, parsed.pads, null);
  ensureVideo();
  video.upload(l2host.videoBytes());
  video.present();
  return { frame: f, hash: l2host.hash() >>> 0 };
};
window.BM.screenshot = shellScreenshot;
window.BM.frame = shellFrame;
window.BM.log = shellLog;
window.BM.stats = ((prev) => () => Object.assign(prev(), {
  running: shellRunning, paused: shellPaused, engineFrame: l2host.frame(),
  fps: video ? video.fps : shellFps,
  pcm: (typeof pcmPlayer !== "undefined" && pcmPlayer) ? pcmPlayer.stats() : null,
  scale: prefs.scale, filter: prefs.filter,
  volume: prefs.volume, muted: prefs.muted, slot: prefs.slot, game: activeGame(),
  engine: prefs.engine, pack: activePackInfo().id
}))(window.BM.stats);
startBtn.addEventListener("click", () => {
  if (replay.movie && replay.mode !== "idle") { shellLog("replay loaded - R Play / R Stop control playback (manual Start paused)"); return; }
  shellStart().catch((e) => { shellLog("start err " + e.message); statusEl.textContent = "start err " + e.message; });
});
stopBtn.addEventListener("click", () => { try { toast(padToastEl, "stopping...", 1200); } catch (e6) {} shellStop().catch(replayErr("stop err")); });
resetBtn.addEventListener("click", () => {
  shellReset().catch((e) => { shellLog("reset err " + e.message); statusEl.textContent = "reset err " + e.message; });
});
pauseBtn.addEventListener("click", () => {
  if (replay.movie && replay.mode === "playing") { replayPause().catch((e) => { shellLog("replay pause err " + e.message); }); return; }
  if (replay.movie && replay.mode === "paused") { replayPlay().catch((e) => { shellLog("replay play err " + e.message); }); return; }
  shellPause();
});
saveBtn.addEventListener("click", () => {
  shellSave().catch((e) => { shellLog("save err " + e.message); });
});
loadBtn.addEventListener("click", () => {
  shellLoad().catch((e) => { shellLog("load err " + e.message); });
});
movieBtn.addEventListener("click", () => {
  shellExportMovie().catch((e) => { shellLog("movie export err " + e.message); });
});
movieLoadBtn.addEventListener("click", () => { movieInput.click(); });
const fileAccessBtn = document.getElementById("fileAccessBtn");
if (fileAccessBtn) fileAccessBtn.addEventListener("click", () => { shellFileAccess().catch(replayErr("files err")); });
const folderBtn = document.getElementById("folderBtn");
if (folderBtn) folderBtn.addEventListener("click", () => { shellPickFolder().catch(replayErr("folder err")); });
movieInput.addEventListener("change", () => {
  const f = movieInput.files && movieInput.files[0];
  movieInput.value = "";
  if (f) shellImportMovie(f).catch(() => {});
});
const rPlayBtn = document.getElementById("rPlayBtn");
const rPauseBtn = document.getElementById("rPauseBtn");
const rRestartBtn = document.getElementById("rRestartBtn");
const rStopBtn = document.getElementById("rStopBtn");
const recBtn = document.getElementById("recBtn");
function replayErr(tag) {
  return (e) => { var em = String((e && e.message) || e).slice(0, 80); shellLog(tag + " " + em); try { shellStatusEl.textContent = tag + " " + em.slice(0, 60); } catch (e2) {} try { toast(padToastEl, tag + " " + em.slice(0, 60), 4000); } catch (e3) {} };
}
if (rPlayBtn) rPlayBtn.addEventListener("click", () => { replayPlay().catch(replayErr("replay play err")); });
if (rPauseBtn) rPauseBtn.addEventListener("click", () => { replayPause().catch(replayErr("replay pause err")); });
if (rRestartBtn) rRestartBtn.addEventListener("click", () => { replayRestart().catch(replayErr("replay restart err")); });
if (rStopBtn) rStopBtn.addEventListener("click", () => { try { toast(padToastEl, replay.recording ? "finalizing take - opening save dialog..." : "stopping replay...", 2000); } catch (e5b) {} replayStop().catch(replayErr("replay stop err")); });
if (recBtn) recBtn.addEventListener("click", () => {
  try { toast(padToastEl, replay.recording ? "finalizing take - opening save dialog..." : "starting synced take...", 2000); } catch (e5) {}
  replayToggleRecord().then(() => {
    try { recBtn.textContent = replay.recording ? "Stop+Save" : "Record"; } catch (e) {}
  }).catch(replayErr("record err"));
});
shotBtn.addEventListener("click", async () => {
  try {
    const u = shellScreenshot();
    const f = l2host.inst ? l2host.frame() : 0;
    var sdl = await savePngWithDialog(u, "bmshot-f" + f + ".png");
    var sShown = sdl.name || ("bmshot-f" + f + ".png");
    if (sdl.via === "cancelled") shellLog("shot cancelled");
    else shellLog(dlOkLine("shot f=" + f + " " + u.length + "B", sdl.via, sShown));
    if (dlFailed(sdl.via)) dlFailedToast("shot", sdl.via);
    else if (sdl.via !== "cancelled") toast(padToastEl, "shot saved " + sShown, 1500);
  }
  catch (e) { shellLog("shot err " + e.message); }
});
slotSel.addEventListener("change", () => {
  prefs.slot = parseInt(slotSel.value, 10) || 1;
  savePrefs(prefs);
  shellLog("slot " + prefs.slot);
});
scaleSel.addEventListener("change", () => {
  prefs.scale = scaleSel.value; savePrefs(prefs); applyVideoPrefs(); pushSettingsToEngine();
  shellLog("scale " + prefs.scale);
});
if (factorSel) factorSel.addEventListener("change", () => {
  prefs.scaleFactor = factorSel.value; savePrefs(prefs); applyVideoPrefs();
  shellLog("scale size " + prefs.scaleFactor);
});
filterSel.addEventListener("change", () => {
  prefs.filter = filterSel.value; savePrefs(prefs); applyVideoPrefs(); pushSettingsToEngine();
  shellLog("filter " + prefs.filter);
});
fsBtn.addEventListener("click", async () => {
  try {
    ensureVideo();
    if (document.fullscreenElement) await video.exitFullscreen();
    else await video.enterFullscreen(playCtn);
    shellLog("fullscreen " + (!!document.fullscreenElement));
  } catch (e) { shellLog("fullscreen err " + String((e && e.message) || e).slice(0, 60)); }
});
volumeInput.addEventListener("input", () => {
  prefs.volume = Math.max(0, Math.min(1, Number(volumeInput.value) / 100));
  savePrefs(prefs);
  try { ensureAudio().setVolume(prefs.volume); } catch (e) {}
  pushSettingsToEngine();
});
muteBtn.addEventListener("click", () => {
  prefs.muted = !prefs.muted; savePrefs(prefs); syncAudioToPrefs(); pushSettingsToEngine();
  shellLog(prefs.muted ? "muted" : "unmuted");
});
const engineSel = document.getElementById("engineSel");
const swapABInput = document.getElementById("swapABInput");
const swapXYInput = document.getElementById("swapXYInput");
engineSel.value = prefs.engine;
swapABInput.checked = !!prefs.swapAB;
swapXYInput.checked = !!prefs.swapXY;
padFlags.swapAB = !!prefs.swapAB;
padFlags.swapXY = !!prefs.swapXY;
try { setKeymap(prefs.keymap); } catch (e) {}
padFlags.map = prefs.padmap;
try {
  if (prefs.touch === false) { if (touchUI) { try { touchUI.unmount(); } catch (eU) {} } touchUI = null; }
  else if (touchUI && (prefs.touchSize !== 1 || prefs.touchOpacity !== 1)) {
    try { touchUI.unmount(); } catch (eU2) {}
    touchUI = mountTouch(padBus, document.getElementById("touchCtn") || undefined, { size: prefs.touchSize, opacity: prefs.touchOpacity });
  }
  if (touchUI) { try { document.body.style.paddingBottom = Math.round(230 * (Number(prefs.touchSize) || 1)) + "px"; } catch (eP) {} }
} catch (eT) {}
if (!qs.has("headless")) { l2host = resolveHost(); agentPad.host = l2host; }
engineSel.addEventListener("change", () => {
  const want = engineSel.value === "mesen" ? "mesen" : "wasm";
  if (want === prefs.engine) return;
  try { shellStop(); } catch (e) {}
  prefs.engine = want; savePrefs(prefs);
  l2host = resolveHost();
  agentPad.host = l2host;
  try { ensureVideo(); video.upload(l2host.videoBytes()); video.present(); } catch (e2) {}
  shellLog("engine " + want + " (takes effect on Start)");
});
swapABInput.addEventListener("change", () => {
  prefs.swapAB = !!swapABInput.checked; padFlags.swapAB = prefs.swapAB; savePrefs(prefs);
  shellLog("swap A/B " + (prefs.swapAB ? "on" : "off"));
});
// ---- P1 editor on its own view (hash route #/editor) ----
// The play page was cluttered with the editor inline, so the editor now
// lives on its own view: #/editor hides the play UI (controls, ROM loader,
// video, logs, pack row) and shows only a slim header + the editor.
// Deep-linkable, Back returns to play, level persists, opens on the live
// game area when the engine is running.
let editorModPromise = null;
function getEditorMod() {
  if (!editorModPromise) editorModPromise = import("./ui/editor.js");
  return editorModPromise;
}
let fqEditorModPromise = null;
function getFQMod() {
  if (!fqEditorModPromise) fqEditorModPromise = import("./ui/fqeditor.js");
  return fqEditorModPromise;
}
let jtsEditorModPromise = null;
function getJTSMod() {
  if (!jtsEditorModPromise) jtsEditorModPromise = import("./ui/jtseditor.js");
  return jtsEditorModPromise;
}
let ngEditorModPromise = null;
function getNGMod() {
  if (!ngEditorModPromise) ngEditorModPromise = import("./ui/ngeditor.js");
  return ngEditorModPromise;
}
let cv2EditorModPromise = null;
function getCV2Mod() {
  if (!cv2EditorModPromise) cv2EditorModPromise = import("./ui/cv2editor.js");
  return cv2EditorModPromise;
}
function editorApiObj() {
  return {
    log: shellLog,
    refreshPacks: () => refreshPackSel(),
    setPack: (id) => window.BM.setPack(id),
    ensurePack: () => l2ensurePack(),
    game: activeGame(),
    loadStock: async (g) => { const p = await loadPack(g || activeGame()); return (p && validatePack(p).ok) ? p : null; },
    saveJson: (obj, name) => saveJsonWithDialog(obj, name),
    saveBlob: (blob, durl, name, mime) => saveBlobWithDialog(blob, durl, name, mime),
  };
}
function currentAreaLevel() {
  try {
    const ex = l2host && l2host.inst && l2host.inst.exports;
    if (ex && typeof ex.bm_ram_rd === "function") {
      const a = ex.bm_ram_rd(0x14) & 15;
      return a < 8 ? a + 9 : a - 7;
    }
  } catch (e) {}
  return null;
}
function ensureEditorHeader() {
  let h = document.getElementById("editorHeader");
  if (h) return h;
  h = document.createElement("div");
  h.id = "editorHeader";
  h.hidden = true;
  h.style.cssText = "display:flex;gap:8px;align-items:center;justify-content:flex-start;margin:6px 0;";
  const back = document.createElement("button");
  back.id = "editorBackBtn";
  back.textContent = "\u2190 Back";
  back.addEventListener("click", () => {
    try {
      if (location.hash === "#/editor") location.hash = "#/";
      else setEditorView(false);
    } catch (e) { setEditorView(false); }
  });
  const t = document.createElement("b");
  t.textContent = "Level editor";
  const s = document.createElement("span");
  s.id = "editorHeaderStatus";
  s.style.cssText = "font-size:12px;opacity:0.8";
  h.appendChild(back); h.appendChild(t); h.appendChild(s);
  const ctn = document.getElementById("editorCtn");
  if (ctn && ctn.parentNode) ctn.parentNode.insertBefore(h, ctn);
  else document.body.insertBefore(h, document.body.firstChild);
  return h;
}
function eachPlayEl(fn) {
  const ids = ["shellGrid", "playCtn", "touchCtn", "gameCanvas", "pickBtn", "romInput", "dropEl", "wipeBtn", "metaEl", "logEl", "shellStatus", "probeEl", "tweaksCtn", "fqTweaksCtn", "jtsTweaksCtn", "ngTweaksCtn", "enhanceCtn", "fqEnhanceCtn", "gameSel", "romStatus"];
  for (const id of ids) {
    const e = document.getElementById(id);
    if (e && !e.closest("#editorCtn") && !e.closest("#editorHeader")) fn(e);
  }
  document.querySelectorAll(".shellRow").forEach((e) => {
    if (!e.closest("#editorCtn") && !e.closest("#fqEditorCtn") && !e.closest("#jtsEditorCtn") && !e.closest("#ngEditorCtn") && !e.closest("#cv2EditorCtn")) fn(e);
  });
  document.querySelectorAll("h3").forEach((e) => {
    if (e.closest("#editorCtn")) return;
    if (/game|rom loader|video/i.test(e.textContent || "")) fn(e);
  });
  document.querySelectorAll("p").forEach((e) => {
    if (e.closest("#editorCtn")) return;
    if (/movie records automatically/i.test(e.textContent || "")) fn(e);
  });
  document.querySelectorAll("details").forEach((e) => {
    if (!e.closest("#editorCtn")) fn(e);
  });
  const wb = document.getElementById("wipeBtn");
  if (wb && wb.parentNode && !wb.parentNode.closest("#editorCtn")) fn(wb.parentNode);
}
function setEditorView(on) {
  const header = ensureEditorHeader();
  header.hidden = !on;
  window.__bmEditorView = !!on;
  try {
    const hs = document.getElementById("editorHeaderStatus");
    if (hs) hs.textContent = on ? ("level " + ((window.__bmEditorLevel || "") || "")) : "";
  } catch (e) {}
  if (on) {
    eachPlayEl((e) => {
      if (e.dataset.bmPrevHidden === undefined) e.dataset.bmPrevHidden = e.hidden ? "1" : "0";
      e.hidden = true;
    });
  } else {
    eachPlayEl((e) => {
      if (e.dataset.bmPrevHidden !== undefined) {
        e.hidden = e.dataset.bmPrevHidden === "1";
        delete e.dataset.bmPrevHidden;
      } else e.hidden = false;
    });
    try {
      const m = editorModPromise;
      if (m) getEditorMod().then((mod) => { try { mod.closeEditor(); } catch (e) {} }).catch(() => {});
    } catch (e) {}
    try {
      if (fqEditorModPromise) getFQMod().then((mod) => { try { mod.closeFQEditor(); } catch (e) {} }).catch(() => {});
      if (jtsEditorModPromise) getJTSMod().then((mod) => { try { mod.closeJTSEditor(); } catch (e) {} }).catch(() => {});
      if (ngEditorModPromise) getNGMod().then((mod) => { try { mod.closeNGEditor(); } catch (e) {} }).catch(() => {});
      if (cv2EditorModPromise) getCV2Mod().then((mod) => { try { mod.closeCV2Editor(); } catch (e) {} }).catch(() => {});
    } catch (e2) {}
    for (const cid of ["editorCtn", "fqEditorCtn", "jtsEditorCtn", "ngEditorCtn", "cv2EditorCtn"]) { try { const ctn = document.getElementById(cid); if (ctn) ctn.hidden = true; } catch (e3) {} }
  }
  try { window.scrollTo(0, 0); } catch (e) {}
}
async function openEditorView() {
  const g0 = activeGame();
  if (g0 === "cv2") {
    setEditorView(true);
    try {
      const mod = await getCV2Mod();
      const ok = await mod.openCV2Editor(editorApiObj(), { game: g0 });
      try { const hs = document.getElementById("editorHeaderStatus"); if (hs) hs.textContent = "cv2 stats"; } catch (e) {}
      if (!ok) shellLog("editor: pick a ROM on the play page first (Back returns)");
    } catch (e) { shellLog("editor err " + String((e && e.message) || e).slice(0, 120)); }
    return;
  }
  if (g0 === "fq" || g0 === "jts" || g0 === "ng") {
    setEditorView(true);
    try {
      const mod = g0 === "fq" ? await getFQMod() : (g0 === "jts" ? await getJTSMod() : await getNGMod());
      const ok = g0 === "fq" ? await mod.openFQEditor(editorApiObj(), { game: g0 }) : (g0 === "jts" ? await mod.openJTSEditor(editorApiObj(), { game: g0 }) : await mod.openNGEditor(editorApiObj(), { game: g0 }));
      try { const hs = document.getElementById("editorHeaderStatus"); if (hs) hs.textContent = g0 === "fq" ? "fq waves" : (g0 === "jts" ? "jts screens" : "ng damage"); } catch (e) {}
      if (!ok) shellLog("editor: pick a ROM on the play page first (Back returns)");
    } catch (e) { shellLog("editor err " + String((e && e.message) || e).slice(0, 120)); }
    return;
  }
  if (g0 !== "bm") {
    shellLog("no editor for game: " + g0);
    try { if (location.hash === "#/editor") location.hash = "#/"; } catch (e) {}
    setEditorView(false);
    return;
  }
  setEditorView(true);
  try {
    const mod = await getEditorMod();
    const lvl = currentAreaLevel();
    window.__bmEditorLevel = lvl || window.__bmEditorLevel || null;
    const ok = await mod.openEditor(editorApiObj(), lvl ? { initialLevel: lvl } : undefined);
    try {
      const hs = document.getElementById("editorHeaderStatus");
      if (hs) hs.textContent = "level " + mod.getEditorLevel() + (lvl ? " (from game area)" : "");
    } catch (e) {}
    if (!ok) shellLog("editor: pick a ROM on the play page first (Back returns)");
    try {
      const sel = document.getElementById("edLevelSel");
      if (sel) sel.addEventListener("change", () => {
        try { window.__bmEditorLevel = sel.value | 0; } catch (e) {}
      });
    } catch (e) {}
  } catch (e) { shellLog("editor err " + String((e && e.message) || e).slice(0, 120)); }
}
function editorRoute() {
  try {
    if (location.hash === "#/editor") { openEditorView(); return; }
  } catch (e) {}
  if (window.__bmEditorView) setEditorView(false);
}
const editorBtn = document.getElementById("editorBtn");
if (editorBtn) editorBtn.addEventListener("click", async () => {
  try {
    if (location.hash !== "#/editor") location.hash = "#/editor";
    else await openEditorView();
  } catch (e) { await openEditorView(); }
});
window.addEventListener("hashchange", editorRoute);
// ---- P0 custom packs: selector + import/export/delete ----
const packSel = document.getElementById("packSel");
const packInput = document.getElementById("packInput");
async function refreshPackSel() {
  if (!packSel) return;
  const ids = await listCustomPackIds().catch(() => []);
  // C1: custom packs are ROM-bound (baseCrc), not game-bound. List only
  // packs built on the ACTIVE game stock ROM; another game pack would
  // fail base-match at spawn, so hiding it is honest, not silent.
  let base = null;
  try {
    const stock = await loadPack(activeGame());
    if (stock && validatePack(stock).ok) base = String(stock.meta.crc32).toLowerCase();
  } catch (e) { base = null; }
  const opts = [{ id: "stock", name: "stock" }];
  for (const id of ids) {
    try {
      const c = await loadCustomPack(id);
      if (base && c && String(c.baseCrc || '').toLowerCase() !== base) continue;
      opts.push({ id: id, name: (c && c.name) || id });
    } catch (e) { opts.push({ id: id, name: id }); }
  }
  packSel.innerHTML = "";
  for (const o of opts) {
    const el = document.createElement("option");
    el.value = o.id;
    el.textContent = o.id === "stock" ? "stock" : (o.name + " [" + o.id + "]");
    packSel.appendChild(el);
  }
  const wantPk = prefs.pack || 'stock';
  const listed = opts.some(function (o) { return o.id === wantPk; });
  packSel.value = listed ? wantPk : 'stock';
  if (!listed && wantPk !== 'stock') { prefs.pack = 'stock'; savePrefs(prefs); }
}
if (packSel) {
  packSel.value = prefs.pack || "stock";
  packSel.addEventListener("change", async () => {
    const want = packSel.value || "stock";
    if (want !== "stock") {
      const c = await loadCustomPack(want).catch(() => null);
      if (!c) { shellLog("pack missing: " + want); packSel.value = prefs.pack || "stock"; return; }
    }
    try { if (shellRunning) await shellStop(); } catch (e) {}
    try { l2host.terminate(); } catch (e2) {}
    l2pack = null; l2packKey = null;
    prefs.pack = want; savePrefs(prefs);
    shellLog("pack active: " + want + " (press Start)");
  });
  const packImportBtn = document.getElementById("packImportBtn");
  const packExportBtn = document.getElementById("packExportBtn");
  const packDelBtn = document.getElementById("packDelBtn");
  if (packImportBtn && packInput) {
    packImportBtn.addEventListener("click", () => { packInput.value = ""; packInput.click(); });
    packInput.addEventListener("change", async () => {
      try {
        const f = packInput.files[0];
        if (!f) return;
        const doc = JSON.parse(await f.text());
        const v = validateCustomPack(doc);
        if (!v.ok) { shellLog("pack import rejected: " + v.errors.join(" ")); return; }
        const stock = await loadPack(activeGame());
        if (!stock || !validatePack(stock).ok) { shellLog("pack import needs a stock ROM first (pick ROM)"); return; }
        if (String(doc.baseCrc).toLowerCase() !== String(stock.meta.crc32).toLowerCase()) { shellLog("pack import: base " + doc.baseCrc + " != loaded ROM " + stock.meta.crc32); return; }
        await saveCustomPack(doc);
        prefs.pack = doc.id; savePrefs(prefs);
        l2pack = null; l2packKey = null;
        await refreshPackSel();
        shellLog("pack imported: " + doc.name + " [" + doc.id + "] (" + doc.patches.length + " patches)");
      } catch (e) { shellLog("pack import err " + String((e && e.message) || e).slice(0, 80)); }
    });
  }
  if (packExportBtn) packExportBtn.addEventListener("click", async () => {
    try {
      if (!prefs.pack || prefs.pack === "stock") { shellLog("pack export: stock is not exportable (import a custom pack first)"); return; }
      const doc = await loadCustomPack(prefs.pack);
      if (!doc) { shellLog("pack export: active pack missing"); return; }
      await saveJsonWithDialog(doc, "bm-pack-" + prefs.pack + ".json");
      shellLog("pack exported: " + prefs.pack);
    } catch (e) { shellLog("pack export err " + String((e && e.message) || e).slice(0, 80)); }
  });
  const packIpsBtn = document.getElementById("packIpsBtn");
  if (packIpsBtn) packIpsBtn.addEventListener("click", async () => {
    try {
      if (!prefs.pack || prefs.pack === "stock") { shellLog("ips export: stock has no changes (switch to a custom pack first)"); return; }
      const doc = await loadCustomPack(prefs.pack);
      if (!doc) { shellLog("ips export: active pack missing"); return; }
      const v = validateCustomPack(doc);
      if (!v.ok) { shellLog("ips export rejected: " + v.errors.join(" ")); return; }
      if (!v.clean || v.clean.length === 0) { shellLog("ips export: pack has no ROM patches"); return; }
      const r = buildIps(v.clean);
      if (!r.ok) { shellLog("ips export err " + r.errors.join(" ")); return; }
      const siteCount = (doc.sites && typeof doc.sites === "object") ? Object.keys(doc.sites).length : 0;
      if (siteCount > 0) shellLog("ips note: " + siteCount + " song-override site(s) left out (wasm-only, not ROM bytes)");
      const blob = new Blob([r.bytes], { type: "application/octet-stream" });
      let durl = null;
      try {
        durl = await new Promise(function (res2) {
          const fr = new FileReader();
          fr.onload = function () { let x = null; try { x = String(fr.result || ""); } catch (ee) {} res2(x); };
          fr.onerror = function () { res2(null); };
          try { fr.readAsDataURL(blob); } catch (ee2) { res2(null); }
        });
      } catch (e) { durl = null; }
      const dl = await saveBlobWithDialog(blob, durl, "bm-pack-" + prefs.pack + ".ips", "application/octet-stream");
      if (dl.via === "cancelled") shellLog("ips export cancelled");
      else shellLog("ips exported: " + prefs.pack + " (" + v.clean.length + " patches, " + r.bytes.length + "B)" + (dl.name ? " -> " + dl.name : ""));
    } catch (e) { shellLog("ips export err " + String((e && e.message) || e).slice(0, 80)); }
  });
  if (packDelBtn) packDelBtn.addEventListener("click", async () => {
    try {
      if (!prefs.pack || prefs.pack === "stock") { shellLog("pack delete: stock cannot be deleted"); return; }
      const id = prefs.pack;
      await deleteCustomPack(id);
      try { if (shellRunning) await shellStop(); } catch (e) {}
      try { l2host.terminate(); } catch (e2) {}
      l2pack = null; l2packKey = null;
      prefs.pack = "stock"; savePrefs(prefs);
      await refreshPackSel();
      shellLog("pack deleted: " + id + " (back to stock)");
    } catch (e) { shellLog("pack delete err " + String((e && e.message) || e).slice(0, 80)); }
  });
  refreshPackSel().catch(() => {});
}
function remountTouchPad() {
  try { if (touchUI) touchUI.unmount(); } catch (e) {}
  touchUI = null;
  try { document.body.style.paddingBottom = ""; } catch (e2) {}
  if (prefs.touch === false) return null;
  try {
    touchUI = mountTouch(padBus, document.getElementById("touchCtn") || undefined, { size: prefs.touchSize, opacity: prefs.touchOpacity });
    try { document.body.style.paddingBottom = Math.round(230 * (Number(prefs.touchSize) || 1)) + "px"; } catch (e3) {}
  } catch (e4) { shellLog("touch err " + String((e4 && e4.message) || e4).slice(0, 60)); }
  return touchUI;
}
const touchInput = document.getElementById("touchInput");
if (touchInput) {
  touchInput.checked = prefs.touch !== false;
  touchInput.addEventListener("change", () => {
    prefs.touch = !!touchInput.checked;
    savePrefs(prefs);
    remountTouchPad();
    shellLog(prefs.touch === false ? "touch pad off" : "touch pad on");
  });
}
swapXYInput.addEventListener("change", () => {
  prefs.swapXY = !!swapXYInput.checked; padFlags.swapXY = prefs.swapXY; savePrefs(prefs);
  shellLog("swap X/Y " + (prefs.swapXY ? "on" : "off"));
});
// ---- Phase B: multi-game picker ----
// One shell, four games. The user supplies each ROM via the picker; packs,
// saves and slots are namespaced per game in IDB (BM keeps legacy keys).
// Enhancements are per-game (BM entrance saves, FQ auto-saves/map);
// Mesen works for all games; tweaks exist per game (BM lives/ammo/gun/tank
// panel, FQ-JTS PAR-verified panels, NG Redux-tune).
function syncGameUI() {
  const g = activeGame();
  const isBM = (g === "bm");
  try { const gs = document.getElementById("gameSel"); if (gs) gs.value = g; } catch (e) {}
  try {
    const es = document.getElementById("engineSel");
    if (es) {
      const mo = es.querySelector('option[value="mesen"]');
      if (mo) { mo.disabled = (gameDef(g).engines || []).indexOf('mesen') < 0; }
      if (mo && mo.disabled && prefs.engine === 'mesen') { prefs.engine = 'wasm'; try { savePrefs(prefs); } catch (eP) {} }
      if (es.value !== prefs.engine) es.value = prefs.engine;
    }
  } catch (e) {}
  // Tweaks are per-game now (BM + FQ-JTS + NG panels): only the
  // active game's panel shows. Enhancements are per-game too
  // (BM entrance saves, FQ auto-saves/map); each panel shows for its game.
  try {
    const bm = document.getElementById("tweaksCtn"); if (bm) bm.hidden = !isBM;
    const fq = document.getElementById("fqTweaksCtn"); if (fq) fq.hidden = g !== "fq";
    const jt = document.getElementById("jtsTweaksCtn"); if (jt) jt.hidden = g !== "jts";
    const ng = document.getElementById("ngTweaksCtn"); if (ng) ng.hidden = g !== "ng";
    const ec = document.getElementById("enhanceCtn"); if (ec) ec.hidden = !isBM;
    const fec = document.getElementById("fqEnhanceCtn"); if (fec) fec.hidden = g !== "fq";
  } catch (e) {}
  try {
    if (!isBM) {
      const ec2 = document.getElementById("editorCtn"); if (ec2) ec2.hidden = true;
      const fq2 = document.getElementById("fqEditorCtn"); if (fq2) fq2.hidden = true;
      const jt2 = document.getElementById("jtsEditorCtn"); if (jt2) jt2.hidden = true;
      const ng2 = document.getElementById("ngEditorCtn"); if (ng2) ng2.hidden = true;
      const eh2 = document.getElementById("editorHeader"); if (eh2) eh2.hidden = true;
      window.__bmEditorView = false;
    }
  } catch (e2) {}
  try {
    const ps = document.getElementById("packSel");
    const packRow = ps ? ps.closest(".shellRow") : null;
    // C1: pack management (select/import/export/delete) is per-game for
    // all games (overlay + IPS are game-agnostic); per-game editors
    // (BM levels, FQ waves, JTS screens) all save through custom packs.
    if (packRow) packRow.hidden = false;
    const eb = document.getElementById("editorBtn");
    if (eb) eb.hidden = !gameDef(g).editor;
  } catch (e) {}
}
async function switchGame(g) {
  if (!GAMES[g]) g = "bm";
  if (g === activeGame()) { syncGameUI(); return g; }
  try { if (shellRunning) await shellStop(); } catch (e) {}
  try { l2host.terminate(); } catch (e2) {}
  l2pack = null; l2packKey = null;
  prefs.game = g; savePrefs(prefs);
  l2host = resolveHost(); agentPad.host = l2host;
  try { ensureVideo(); video.upload(l2host.videoBytes()); video.present(); } catch (e3) {}
  syncGameUI();
  try { await refreshRomStatus(); } catch (e4) {}
  try {
    const pk = await loadPack(g);
    if (pk && validatePack(pk).ok) {
      statusEl.textContent = "pack restored (" + gameDef(g).title + ", no ROM needed)";
      metaEl.textContent = JSON.stringify(pk.meta, null, 1);
    } else {
      statusEl.textContent = "no " + gameDef(g).title + " ROM yet - pick one";
      metaEl.textContent = "no ROM yet";
    }
  } catch (e5) {}
  try { await refreshPackSel(); } catch (e6) {}
  shellLog("game active: " + gameDef(g).title + " (Start runs it)");
  return g;
}
window.BM.switchGame = switchGame;
(function initGamePicker() {
  const gs = document.getElementById("gameSel");
  if (!gs) return;
  gs.value = activeGame();
  gs.addEventListener("change", () => {
    switchGame(gs.value).catch(e => shellLog("game switch err " + String((e && e.message) || e)));
  });
  syncGameUI();
})();
// ---- Settings: touch size/opacity + keyboard/gamepad remap UI ----
const touchSizeInput = document.getElementById("touchSizeInput");
const touchOpacityInput = document.getElementById("touchOpacityInput");
if (touchSizeInput) {
  try { touchSizeInput.value = String(prefs.touchSize || 1); } catch (e) {}
  touchSizeInput.addEventListener("input", () => {
    prefs.touchSize = Math.max(0.5, Math.min(2, Number(touchSizeInput.value) || 1));
    savePrefs(prefs); remountTouchPad();
  });
}
if (touchOpacityInput) {
  try { touchOpacityInput.value = String(prefs.touchOpacity == null ? 1 : prefs.touchOpacity); } catch (e) {}
  touchOpacityInput.addEventListener("input", () => {
    prefs.touchOpacity = Math.max(0.2, Math.min(1, Number(touchOpacityInput.value))); 
    if (!isFinite(prefs.touchOpacity)) prefs.touchOpacity = 1;
    savePrefs(prefs); remountTouchPad();
  });
}
function shortKeyName(code) {
  return String(code).replace(/^Key/, "").replace(/^Arrow/, "").replace(/^Digit/, "");
}
function buildKeyRemap() {
  const ctn = document.getElementById("keyRemapCtn");
  if (!ctn) return;
  ctn.textContent = "";
  const head = document.createElement("div");
  head.innerHTML = "<b>Keyboard</b> (click remap, then press a key)";
  ctn.appendChild(head);
  for (const b of NES_BUTTONS) {
    const row = document.createElement("div");
    row.className = "shellRow";
    row.style.justifyContent = "flex-start";
    const lab = document.createElement("span");
    lab.style.minWidth = "64px"; lab.textContent = b.label;
    const cur = document.createElement("span");
    cur.style.minWidth = "140px";
    try { cur.textContent = codesForMask(b.mask).map(shortKeyName).join(" + ") || "(unbound)"; } catch (e) { cur.textContent = "(unbound)"; }
    const btn = document.createElement("button"); btn.textContent = "remap";
    btn.addEventListener("click", () => {
      btn.textContent = "press key...";
      const h = (e) => {
        e.preventDefault();
        try {
          const km = getKeymap();
          for (const k of Object.keys(km)) if (k === e.code) delete km[k];
          km[e.code] = b.mask;
          setKeymap(km); prefs.keymap = getKeymap(); savePrefs(prefs);
          shellLog("key " + b.label + " = " + e.code);
        } catch (err) {}
        buildKeyRemap();
      };
      window.addEventListener("keydown", h, { once: true, capture: true });
    });
    row.appendChild(lab); row.appendChild(cur); row.appendChild(btn);
    ctn.appendChild(row);
  }
  const rst = document.createElement("button"); rst.textContent = "reset keys";
  rst.addEventListener("click", () => {
    try { resetKeymap(); prefs.keymap = getKeymap(); savePrefs(prefs); shellLog("keys reset"); } catch (e) {}
    buildKeyRemap();
  });
  ctn.appendChild(rst);
}
function scanPadButton(timeoutMs) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const iv = setInterval(() => {
      try {
        const gps = (navigator.getGamepads ? navigator.getGamepads() : []) || [];
        for (const g of gps) {
          if (!g || !g.buttons) continue;
          for (let i = 0; i < g.buttons.length && i < 16; i++) {
            if (g.buttons[i] && g.buttons[i].pressed) { clearInterval(iv); resolve(i); return; }
          }
        }
      } catch (e) {}
      if (Date.now() - t0 > (timeoutMs || 6000)) { clearInterval(iv); resolve(-1); }
    }, 100);
  });
}
function buildPadRemap() {
  const ctn = document.getElementById("padRemapCtn");
  if (!ctn) return;
  ctn.textContent = "";
  const head = document.createElement("div");
  head.innerHTML = "<b>Gamepad</b> (click remap, then press a pad button)";
  ctn.appendChild(head);
  const cur = (padFlags.map && typeof padFlags.map === "object") ? padFlags.map : DEFAULT_PADMAP;
  for (const b of NES_BUTTONS) {
    const row = document.createElement("div");
    row.className = "shellRow";
    row.style.justifyContent = "flex-start";
    const lab = document.createElement("span");
    lab.style.minWidth = "64px"; lab.textContent = b.label;
    const val = document.createElement("span");
    val.style.minWidth = "140px";
    const lst = cur[b.key];
    val.textContent = (lst && lst.length) ? lst.join("+") : "(unbound)";
    const btn = document.createElement("button"); btn.textContent = "remap";
    btn.addEventListener("click", () => {
      btn.textContent = "press button..."; btn.disabled = true;
      scanPadButton(8000).then((idx) => {
        btn.disabled = false;
        try {
          if (idx >= 0) {
            const nm = JSON.parse(JSON.stringify(padFlags.map || DEFAULT_PADMAP));
            nm[b.key] = [idx];
            padFlags.map = nm; prefs.padmap = JSON.parse(JSON.stringify(nm)); savePrefs(prefs);
            shellLog("pad " + b.label + " = button " + idx);
          } else shellLog("pad remap timed out (no button pressed)");
        } catch (e) {}
        buildPadRemap();
      });
    });
    row.appendChild(lab); row.appendChild(val); row.appendChild(btn);
    ctn.appendChild(row);
  }
  const rst = document.createElement("button"); rst.textContent = "reset pad";
  rst.addEventListener("click", () => {
    try {
      const d = JSON.parse(JSON.stringify(DEFAULT_PADMAP));
      padFlags.map = d; prefs.padmap = JSON.parse(JSON.stringify(d)); savePrefs(prefs);
      shellLog("pad map reset");
    } catch (e) {}
    buildPadRemap();
  });
  ctn.appendChild(rst);
}
buildKeyRemap();
buildPadRemap();
try {
  buildTweaksPanel({
    ram: () => (wasmHost.inst && wasmHost.inst.exports && wasmHost.inst.exports.bm_ram_wr) ? wasmHost.inst.exports : null,
    warp: (a) => wasmHost.inst.exports.bm_warp(a),
    engine: () => prefs.engine,
    log: shellLog,
  });
  wasmHost.cheatsApply = function (ex) { try { applyTweaks(ex); } catch (e) {} };
  buildFQTweaksPanel({
    ram: () => (wasmHosts.fq.inst && wasmHosts.fq.inst.exports && typeof wasmHosts.fq.inst.exports.fq_ram_rd === "function") ? wasmHosts.fq.inst.exports : null,
    engine: () => prefs.engine,
    log: shellLog,
  });
  wasmHosts.fq.cheatsApply = function (ex) { try { applyFQTweaks(ex); } catch (e) {} };
  buildJTSTweaksPanel({
    ram: () => (wasmHosts.jts.inst && wasmHosts.jts.inst.exports && typeof wasmHosts.jts.inst.exports.jts_ram_rd === "function") ? wasmHosts.jts.inst.exports : null,
    engine: () => prefs.engine,
    log: shellLog,
  });
  wasmHosts.jts.cheatsApply = function (ex) { try { applyJTSTweaks(ex); } catch (e) {} };
  buildNGTweaksPanel({
    ram: () => (wasmHosts.ng.inst && wasmHosts.ng.inst.exports && typeof wasmHosts.ng.inst.exports.ng_ram_rd === "function") ? wasmHosts.ng.inst.exports : null,
    engine: () => prefs.engine,
    log: shellLog,
  });
  wasmHosts.ng.cheatsApply = function (ex) { try { applyNGTweaks(ex); } catch (e) {} };
try {
  const enhanceApply = buildEnhancePanel({
    pad: () => padBus.getMask(),
    slot: () => Math.max(1, Math.min(8, parseInt(slotSel.value, 10) || 1)),
    engine: () => prefs.engine,
    pack: () => (l2host && l2host.pack) || null,
    packTag: () => l2host.packTag(),
    host: () => wasmHost,
    frame: () => l2host.frame(),
    log: shellLog,
  });
  wasmHost.entranceApply = function (ex) { try { enhanceApply(ex); } catch (e) {} };
} catch (e) { shellLog("enhance err " + String((e && e.message) || e).slice(0, 80)); }
try {
  const fqEnhanceApply = buildFQEnhancePanel({
    pad: () => padBus.getMask(),
    slot: () => Math.max(1, Math.min(8, parseInt(slotSel.value, 10) || 1)),
    engine: () => prefs.engine,
    pack: () => (l2host && l2host.pack) || null,
    packTag: () => l2host.packTag(),
    host: () => wasmHosts.fq,
    frame: () => l2host.frame(),
    log: shellLog,
  });
  wasmHosts.fq.entranceApply = function (ex) { try { fqEnhanceApply(ex); } catch (e) {} };
} catch (e) { shellLog("fq enhance err " + String((e && e.message) || e).slice(0, 80)); }

} catch (e) { shellLog("tweaks err " + String((e && e.message) || e).slice(0, 80)); }
// Phase B: panels build after the picker block; re-sync visibility for the persisted game.
try { syncGameUI(); } catch (e) {}
setInterval(() => {
  try {
    if (!shellStatusEl) return;
    var jb = "off";
    try { jb = (window.BMApk && typeof window.BMApk.saveDirect === "function") ? "on" : "off"; } catch (eJB) { jb = "off"; }
    if (window.__bmTrapBanner) shellStatusEl.textContent = window.__bmTrapBanner + " - paused; Report saves bmbug, Reset restarts | " + fmtStatus(window.BM.stats()) + " | " + (window.__bmWww || "") + " bridge:" + jb;
    else shellStatusEl.textContent = fmtStatus(window.BM.stats()) + " | " + (window.__bmWww || "") + " bridge:" + jb;
  } catch (e) {}
}, 500);
shellLog("shell ready: packs, editor, saves, movies, settings");
try {
    (async function () {
      var urls = ["PACKAGING.json"];
      try { if (window.__BM_BASE) urls.push(window.__BM_BASE + "PACKAGING.json"); } catch (eB) {}
      for (var ui = 0; ui < urls.length; ui++) {
        try {
          var rr = await fetch(urls[ui]);
          if (!rr.ok) continue;
          var qq = await rr.json();
          if (qq) { window.__bmWww = "www v" + qq.version; shellLog("www v" + qq.version + " git " + (qq.git || "?") + " built " + (qq.built || "?")); return; }
        } catch (eU) {}
      }
    })();
  } catch (e) {}
  try {
    if (window.BMApk && window.BMApk.hasAllFiles) {
      var bg = false;
      try { bg = !!window.BMApk.hasAllFiles(); } catch (eBG) { bg = true; }
      if (!bg) { try { toast(padToastEl, "tap Files button once to enable direct saves", 6000); } catch (eBT) {} shellLog("all-files access OFF - tap Files button for direct saves (share/download work regardless)"); }
      else shellLog("all-files access ON - saves go straight to Downloads");
    }
  } catch (eB2) {}

const fail6 = (s) => { document.title = "BM-L6-FAIL:" + s; };

async function selfTestL6() {
  document.title = "BM-L6-RUNNING";
  try {
    const need = ["startBtn", "stopBtn", "resetBtn", "pauseBtn", "slotSel", "saveBtn", "loadBtn", "shotBtn", "scaleSel", "filterSel", "fsBtn", "volumeInput", "muteBtn", "shellStatus", "logEl", "playCtn", "gameCanvas"];
    for (const id of need) {
      const el = document.getElementById(id);
      if (!el) return fail6("missing:" + id);
      const r = el.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0)) return fail6("invisible:" + id);
    }
    for (const id of ["startBtn", "stopBtn", "resetBtn", "pauseBtn", "saveBtn", "loadBtn", "shotBtn", "fsBtn", "muteBtn"]) {
      const r = document.getElementById(id).getBoundingClientRect();
      if (!(r.height >= 40 && r.width >= 40)) return fail6("small:" + id);
    }
    for (const id of ["slotSel", "scaleSel", "filterSel"]) {
      const r = document.getElementById(id).getBoundingClientRect();
      if (!(r.height >= 40)) return fail6("small-sel:" + id);
    }
    const rb = document.getElementById("resetBtn");
    if (rb.textContent.toLowerCase().indexOf("reset") < 0) return fail6("reset-label");
    const keepScale = prefs.scale, keepFilter = prefs.filter;
    const keepVol = prefs.volume, keepMuted = prefs.muted, keepSlot = prefs.slot;
    prefs.scale = "fit"; prefs.filter = "bilinear"; prefs.volume = 0.5; prefs.muted = true; prefs.slot = 3;
    savePrefs(prefs);
    const back = loadPrefs();
    if (back.scale !== "fit" || back.filter !== "bilinear" || back.volume !== 0.5 || back.muted !== true || back.slot !== 3) return fail6("prefs-roundtrip");
    prefs.scale = keepScale; prefs.filter = keepFilter; prefs.volume = keepVol; prefs.muted = keepMuted; prefs.slot = keepSlot;
    savePrefs(prefs);
    slotSel.value = String(prefs.slot); scaleSel.value = prefs.scale; filterSel.value = prefs.filter;
    volumeInput.value = String(Math.round(prefs.volume * 100));
    syncAudioToPrefs(); applyVideoPrefs();
    statusEl.textContent = "L6: shell session via BM.start";
    const seedPack = await l2ensurePackForTest();
    await savePack(seedPack);
    await window.BM.start();
    await window.BM.pause(true);
    if (l2host.frame() !== 0) return fail6("start-frame:" + l2host.frame());
    await l2host.go(2700, 0);
    await window.BM.press(5, 8);
    if (l2host.frame() !== 2705) return fail6("press-frame:" + l2host.frame());
    agentPad.setPad(65);
    await l2host.go(295, padBus.getMask());
    agentPad.setPad(0);
    if (l2host.frame() !== 3000) return fail6("room-frame:" + l2host.frame());
    const v = l2host.videoBytes();
    let nz = 0;
    for (let i = 0; i < v.length; i++) if (v[i] !== 0) nz++;
    if (nz < 1000) return fail6("video-blank");
    const O = await loadOraclePixels("work/oracle.png");
    if (eqB(v, O.px)) return fail6("still-on-title");
    const shot = window.BM.screenshot();
    if (shot.indexOf("data:image/png") !== 0) return fail6("shot-type");
    if (shot.length < 4000) return fail6("shot-tiny:" + shot.length);
    const pc = document.createElement("canvas");
    const vr2 = new VideoRenderer(pc);
    vr2.resize(256, 240, 1);
    vr2.setMode("integer", "nearest");
    vr2.gl.viewport(0, 0, 256, 240);
    vr2.gl.clearColor(0, 0, 0, 1);
    vr2.gl.clear(vr2.gl.COLOR_BUFFER_BIT);
    const blankH = strFnv(pc.toDataURL());
    vr2.upload(l2host.videoBytes());
    if (vr2.present() !== 0) return fail6("shot-present");
    const shownH = strFnv(pc.toDataURL());
    if (blankH === shownH) return fail6("shot-nodraw");
    const f0 = l2host.frame(), h0 = l2host.hash();
    await window.BM.save(3);
    await window.BM.reset();
    if (l2host.frame() !== 0) return fail6("reset2-frame");
    if (l2host.hash() === h0) return fail6("reset2-hash-same");
    const lf = await window.BM.load(3);
    if (lf !== f0) return fail6("load-frame:" + lf);
    if (l2host.hash() !== h0) return fail6("load-hash");
    const st = window.BM.stats();
    if (!st.ok || st.errors.length !== 0) return fail6("stats-errors");
    if (st.engineFrame !== f0 || st.slot !== prefs.slot) return fail6("stats-fields");
    if (st.scale !== prefs.scale || st.volume !== prefs.volume) return fail6("stats-prefs");
    await window.BM.pause(false);
    await window.BM.stop();
    if (window.BM.stats().running) return fail6("stop-running");
    statusEl.textContent = "L6 shell PASS f=" + f0;
    shellLog("L6 self-test PASS f=" + f0 + " hash=" + h0.toString(16));
    document.title = "BM-L6-PASS";
  } catch (e) { fail6("exc:" + String((e && e.message) || e).slice(0, 80)); }
}
async function selfTestL6Save() {
  document.title = "BM-L6-RUNNING";
  try {
    const pack = await l2ensurePackForTest();
    await savePack(pack);
    await window.BM.start();
    await window.BM.pause(true);
    await window.BM.reset();
    await l2host.go(2700, 0);
    await window.BM.press(5, 8);
    agentPad.setPad(65);
    await l2host.go(295, padBus.getMask());
    agentPad.setPad(0);
    if (l2host.frame() !== 3000) return fail6("save-frame:" + l2host.frame());
    await window.BM.save(7);
    const h = l2host.hash().toString(16);
    document.title = "BM-L6-SAVED:" + l2host.frame() + ":" + h;
  } catch (e) { fail6("exc:" + String((e && e.message) || e).slice(0, 80)); }
}
async function selfTestL6Reload() {
  document.title = "BM-L6-RUNNING";
  try {
    const want = qs.get("want") || "";
    const parts = want.split(":");
    if (parts.length !== 2) return fail6("no-want");
    const pack = await loadPack();
    if (!pack || !validatePack(pack).ok) return fail6("pack-norestore");
    await window.BM.start();
    await window.BM.pause(true);
    const f = await window.BM.load(7);
    const h = l2host.hash().toString(16);
    if (String(f) !== parts[0] || h !== parts[1]) return fail6("slot-mismatch:" + f + ":" + h);
    const v = l2host.videoBytes();
    let nz = 0;
    for (let i = 0; i < v.length; i++) if (v[i] !== 0) nz++;
    if (nz < 1000) return fail6("video-blank");
    document.title = "BM-L6-RESTORED:" + f + ":" + h;
    statusEl.textContent = "pack + slot 7 restored, f=" + f;
  } catch (e) { fail6("exc:" + String((e && e.message) || e).slice(0, 80)); }
}
if (qs.has("headless")) {
  const t6 = qs.get("test");
  if (t6 === "l6") selfTestL6();
  else if (t6 === "l6save") selfTestL6Save();
  else if (t6 === "l6reload") selfTestL6Reload();
}
const failM = (s) => { document.title = "BM-MOVIE-FAIL:" + s; };
const failR = (s) => { document.title = "BM-REPLAY-FAIL:" + s; };
async function playToEnd(cap) {
  let n = 0;
  while (replay.mode === "playing") {
    if (++n > cap) return failR("cap");
    await replayStepOnce();
  }
  return null;
}
async function selfTestReplay() {
  document.title = "BM-REPLAY-RUNNING";
  try {
    statusEl.textContent = "replay: scripted 300f run";
    anchorSave = null;
    replay.movie = null; replay.mode = "idle";
    const pack = await l2ensurePackForTest();
    await l2host.spawn(pack, wasmURL());
    const script = (f) => (f >= 40 && f < 45) ? 8 : ((f % 120 < 5) ? 65 : 0);
    let f = 0;
    while (f < 300) { const q = script(f); let j = f + 1; while (j < 300 && script(j) === q) j++; await l2host.go(j - f, q); f = j; }
    if (l2host.frame() !== 300) return failR("run-frame:" + l2host.frame());
    const endHash = hash16();
    const hash150 = (l2host.hashLog[149] >>> 0).toString(16);
    const pads = l2host.padLog.slice(0, 300);
    const m = makeMovieV2(pads, await currentRomCrc(), { start: 150, anchorHash: hash150, engine: "wasm" });
    const parsed = parseMovie(JSON.parse(JSON.stringify(m)));
    if (parsed.version !== 2 || parsed.start !== 150 || parsed.anchorHash !== hash150) return failR("v2-rt");
    statusEl.textContent = "replay: load (advance to take@150)";
    await replayLoadParsed(parsed);
    shellPause(true);
    if (l2host.frame() !== 150) return failR("load-frame:" + l2host.frame());
    if (hash16() !== hash150) return failR("load-hash");
    if (replay.mode !== "loaded") return failR("load-mode:" + replay.mode);
    statusEl.textContent = "replay: full play from anchor";
    await replayPlay();
    shellPause(true);
    await playToEnd(2000);
    if (replay.mode !== "ended") return failR("end-mode:" + replay.mode);
    if (hash16() !== endHash) return failR("end-hash");
    statusEl.textContent = "replay: pause at 50, diverge, resume";
    await replayRestart();
    shellPause(true);
    while (l2host.frame() < 50) await replayStepOnce();
    await replayPause();
    shellPause(true);
    if (!replay.pauseSave || replay.pauseSave.frame !== 50) return failR("pause-frame");
    if (replay.pauseSave.hash !== hash16()) return failR("pause-hash");
    await l2host.go(10, 65);
    if (l2host.frame() !== 60) return failR("diverge-frame");
    await replayPlay();
    shellPause(true);
    if (l2host.frame() !== 50) return failR("resume-frame:" + l2host.frame());
    if (hash16() !== replay.pauseSave.hash) return failR("resume-hash");
    await playToEnd(2000);
    if (hash16() !== endHash) return failR("resume-end-hash");
    statusEl.textContent = "replay: stop then play from top";
    await replayRestart();
    shellPause(true);
    while (l2host.frame() < 30) await replayStepOnce();
    await replayStop();
    shellPause(true);
    if (replay.mode !== "stopped") return failR("stop-mode");
    await replayPlay();
    shellPause(true);
    await playToEnd(2000);
    if (hash16() !== endHash) return failR("stopplay-hash");
    statusEl.textContent = "replay: slot save/load verify";
    await shellSave(8);
    await shellLoad(8);
    if (l2host.frame() !== 300) return failR("slot-frame:" + l2host.frame());
    if (hash16() !== endHash) return failR("slot-hash");
    statusEl.textContent = "replay self-test PASS";
    document.title = "BM-REPLAY-PASS";
  } catch (e) { failR("exc:" + String((e && e.message) || e).slice(0, 80)); }
}
async function selfTestMovie() {
  document.title = "BM-MOVIE-RUNNING";
  try {
    const pack = await l2ensurePackForTest();
    await l2host.spawn(pack, wasmURL());
    for (let f = 1; f < 2700; f++) await l2host.go(1, 0);
    await l2host.go(5, 8);
    for (let f = 2705; f < 3000; f++) await l2host.go(1, 129);
    const pads = l2host.padLog.slice(0, l2host.frame());
    if (pads.length !== 2999) return failM("padlog:" + pads.length);
    const m = makeMovie(pads, "testcrc");
    const parsed = parseMovie(JSON.parse(JSON.stringify(m)));
    if (parsed.frame !== 2999 || parsed.pads[2702] !== 8 || parsed.pads[2998] !== 129) return failM("rt");
    const h0 = l2host.hash();
    const st = await replayMovie(l2host, parsed.pads, null);
    if (st !== 2999) return failM("frame:" + st);
    if (l2host.hash() !== h0) return failM("hash");
    statusEl.textContent = "movie self-test PASS f=2999";
    document.title = "BM-MOVIE-PASS";
  } catch (e) { failM("exc:" + String((e && e.message) || e).slice(0, 80)); }
}
if (qs.has("headless")) {
  const tm = qs.get("test");
  if (tm === "movie") selfTestMovie(); else if (tm === "replay") selfTestReplay();
}
const failMesen = (s) => { document.title = "BM-MESEN-FAIL:" + s; };
async function selfTestMesen() {
  document.title = "BM-MESEN-RUNNING";
  try {
    const pack = await l2ensurePackForTest();
    const h = new MesenHost();
    await h.spawn(pack);
    const A = await h.go(40, 0);
    await h.reset();
    const B = await h.go(40, 0);
    if (!eqH(A, B)) return failMesen("reset-determinism");
    if (h.frame() !== 40) return failMesen("frame:" + h.frame());
    if (h.padLog.length !== 40 || h.padLog[0] !== 0) return failMesen("padlog");
    const v = h.videoBytes();
    let nz = 0;
    for (let i = 0; i < v.length; i += 997) if (v[i] !== 0) nz++;
    if (nz < 10) return failMesen("video-blank");
    const pcm = h.pcmDrain();
    if (!(pcm.length > 0)) return failMesen("pcm-zero");
    if (!(h.audioTotal > 0)) return failMesen("audio-zero");
    const h0 = h.hash();
    const m = makeMovie(h.padLog.slice(0, h.frame()), "mesencrc");
    const parsed = parseMovie(JSON.parse(JSON.stringify(m)));
    const st = await replayMovie(h, parsed.pads, null);
    if (st !== 40) return failMesen("replay-frame:" + st);
    if (h.hash() !== h0) return failMesen("replay-hash");
    // true-snapshot savestate roundtrip (v2): save at 40, run on, restore
    await h.reset();
    await h.go(40, 0);
    const sh0 = (h.hash() >>> 0).toString(16);
    const sd = await h.save(9);
    if (sd.frame !== 40 || sd.hash !== sh0) return failMesen("snap-save");
    if (!sd.snap || sd.snap.length < 1000) return failMesen("snap-blob");
    await h.go(40, 0);
    if (h.frame() !== 80) return failMesen("snap-frame:" + h.frame());
    const lf = await h.load(9);
    if (lf !== 40) return failMesen("snap-load-frame:" + lf);
    if ((h.hash() >>> 0).toString(16) !== sh0) return failMesen("snap-load-hash");
    const cf = await h.go(5, 0);
    await h.reset();
    await h.go(40, 0);
    const df = await h.go(5, 0);
    for (let i = 0; i < 5; i++) if (cf[i] !== df[i]) return failMesen("snap-continue");
    // input-responsiveness probe: park on the title, tap START, video must move
    await h.reset();
    for (let f = 0; f < 600; f++) await h.go(1, 0);
    const preStart = h.hash();
    await h.go(12, 8);
    if (h.hash() === preStart) return failMesen("start-static");
    h.terminate();
    statusEl.textContent = "mesen self-test PASS f=40 hash=" + h0.toString(16);
    document.title = "BM-MESEN-PASS";
  } catch (e) { failMesen("exc:" + String((e && e.message) || e).slice(0, 80)); }
}
if (qs.has("headless")) {
  const tm2 = qs.get("test");
  if (tm2 === "mesen") selfTestMesen();
}
// ---- PWA packaging (manifest + SW + install UI). ----
const failPwa = (s) => { document.title = "BM-PWA-FAIL:" + s; };
async function selfTestPwa() {
  document.title = "BM-PWA-RUNNING";
  try {
    const link = document.querySelector("link[rel=manifest]");
    if (!link) return failPwa("no-manifest-link");
    const mr = await fetch(link.getAttribute("href"));
    if (!mr.ok) return failPwa("manifest-fetch:" + mr.status);
    const ct = (mr.headers.get("content-type") || "");
    if (ct.indexOf("manifest+json") < 0 && ct.indexOf("json") < 0) return failPwa("manifest-mime:" + ct);
    const man = await mr.json();
    if (man.display !== "standalone") return failPwa("display");
    if (!man.start_url || !man.icons || man.icons.length < 2) return failPwa("manifest-fields");
    for (const ic of man.icons) {
      const ir = await fetch(ic.src);
      if (!ir.ok) return failPwa("icon-fetch:" + ic.src);
    }
    if (!("serviceWorker" in navigator)) return failPwa("no-sw-api");
    let reg = null;
    const t0 = performance.now();
    for (;;) {
      try { reg = await navigator.serviceWorker.getRegistration(); } catch (e) { reg = null; }
      if (reg && reg.active) break;
      if (performance.now() - t0 > 20000) return failPwa("sw-timeout");
      await new Promise((r) => setTimeout(r, 500));
    }
    if (!reg.active.scriptURL.endsWith("sw.js")) return failPwa("sw-script");
    const pwa = window.BM.pwa();
    if (!pwa.sw) return failPwa("pwa-sw");
    const ib = document.getElementById("installBtn");
    if (!ib) return failPwa("no-install-btn");
    statusEl.textContent = "PWA checks PASS";
    shellLog("PWA self-test PASS");
    document.title = "BM-PWA-PASS";
  } catch (e) { failPwa("exc:" + String((e && e.message) || e).slice(0, 80)); }
}
if (qs.has("headless")) {
  const tp = qs.get("test");
  if (tp === "pwa") selfTestPwa();
}
async function shellAutoTrapReport() {
  try { await autoTrapReport(l2host, prefs.engine, () => loadRomId(activeGame()), logTail, shellLog, activePackInfo()); } catch (e) {}
  var last = logTail[logTail.length - 1] || "";
  if (/NOT SAVED|FAILED/.test(last)) dlFailedToast("bugreport", last);
}
async function shellAutoFaultReport(errMsg) {
  try { await autoFaultReport(l2host, prefs.engine, () => loadRomId(activeGame()), logTail, shellLog, errMsg, activePackInfo()); } catch (e) {}
  var last2 = logTail[logTail.length - 1] || "";
  if (/NOT SAVED|FAILED/.test(last2)) dlFailedToast("bugreport", last2);
}
async function shellManualReport() {
  var r = await buildBugReport(l2host, prefs.engine, () => loadRomId(activeGame()), logTail, "manual", activePackInfo());
  var mdl = await saveJsonWithDialog(r, "bmbug-f" + r.frame + "-manual.json");
  var mShown = mdl.name || ("bmbug-f" + r.frame + "-manual.json");
  if (mdl.via === "cancelled") shellLog("bugreport save cancelled");
  else shellLog("bugreport f=" + r.frame + " via " + mdl.via + " -> Downloads/" + mShown);
  if (dlFailed(mdl.via)) dlFailedToast("bugreport", mdl.via);
  return r;
}
window.BM.reportBug = shellManualReport;
reportBtn.addEventListener("click", () => { shellManualReport().catch((e) => { shellLog("report err " + e.message); }); });
// Deep-link boot (runs after all shell panels exist so the editor view hides everything).
try { if (location.hash === "#/editor") editorRoute(); } catch (e) {}
