// L2 host: spawns the game, suspension stepping, pad log, replay save/load.
// Owns the ONLY access to compiled game code (SPEC section 6): app.js and
// the headless self-test drive the engine exclusively through GameHost.
// No worker, no SharedArrayBuffer, no isolation needed, no unwind tricks:
// the engine runs on the main thread and each vblank edge calls the
// host_frame suspending import, which latches video/audio/hash and SUSPENDS
// the wasm continuation (exact C stack preserved, resumed by go()).
// Frame accounting is consumption-based: every latched edge is eventually
// consumed exactly once, in order, so go(n) returns exactly n hashes.
// The pad is sampled at latch time (like the classic worker) and recorded
// per latch. The visible state (video/hash/audio accessors) is the last
// CONSUMED edge, not the last latched one: after go() resolves the final
// edge, the engine runs on and latches the next edge in-flight, which must
// stay invisible until consumed. Save() stores the pads of the consumed
// edges only. Save/load is replay by determinism: save = pad log + frame
// count into the IDB saves store; load = fresh instance + fast-forward.
// No stack capture.
// Phase B: one GameHost class serves all games. The constructor takes the
// game def from src/games.js ({id, prefix, prgBanks, chrBanks}); engine
// exports are dispatched by prefix (bm_/fq_/jts_/ng_). Exports that only some
// engines have are optional with silent fallbacks: siteovr_* (BM-only),
// audio_read (per-game; silent when the engine lacks the export),
 // pad_wall (BM-only warp driver), trap_code
// (BM-only; others report 0).
import { saveSlot, loadSlot, saveWram, loadWram, wramDirty } from "../pack/store.js";
var VW = 256, VH = 240;
var VBYTES = VW * VH * 4;
export function GameHost(def) {
  this.def = def || { id: 'bm', prefix: 'bm', prgBanks: 8, chrBanks: 16 };
  this.game = this.def.id || 'bm';
  this.pack = null;
  this.wasmUrl = null;
  this.inst = null;
  this.consumed = 0;
  this.f0 = 0;
  this.pad = 0;
  this.padLog = [];
  this.hashLog = [];
  this.audioTotal = 0;
  this.curVideo = new Uint8Array(0);
  this.curAudio = new Uint8Array(0);
  this.curAudioN = 0;
  this.curHash = 0;
  this._pending = [];
  this._fatal = null;
  this._wramCache = null;
}
GameHost.prototype.fn = function (n) { return this.def.prefix + '_' + n; };
GameHost.prototype.frame = function () { return this.consumed - this.f0; };
GameHost.prototype.padWall = function () { try { var ex = this.inst && this.inst.exports; var f = ex && ex[this.fn('pad_wall')]; if (typeof f !== 'function') return null; return f() >>> 0; } catch (e) {} return null; };
GameHost.prototype.videoBytes = function () { return this.curVideo; };
GameHost.prototype.hash = function () { return this.curHash >>> 0; };
GameHost.prototype.audioFrame = function () {
  return { n: this.curAudioN, bytes: this.curAudio.slice() };
};
// Cheat hook (set by app.js from ui/tweaks.js): runs while the engine is
// suspended inside host_frame, so RAM writes land cleanly between edges.
// Entrance hook (set by app.js from ui/enhance.js): same suspension point.
// cheatsApply is assigned per game host (BM/FQ/JTS/NG panels); entranceApply
// is set by the games with an enhancements panel (BM + FQ).
GameHost.prototype.cheatsApply = null;
GameHost.prototype.entranceApply = null;
GameHost.prototype.onFrame = function (f) {
  var self = this;
  var ex = this.inst.exports;
  try { if (this.cheatsApply) this.cheatsApply(ex); } catch (eCheat) {}
  try { if (this.entranceApply) this.entranceApply(ex); } catch (eEnt) {}
  var mem = new Uint8Array(ex.memory.buffer);
  var vp = ex[this.fn('video_ptr')]();
  var vd = mem.slice(vp, vp + VBYTES);
  var n = 0;
  var ab = new Uint8Array(0);
  try {
    var ar = ex[this.fn('audio_read')];
    if (typeof ar === 'function') {
      n = ar(ex[this.fn('stage_ptr')](), 256);
      var sp = ex[this.fn('stage_ptr')]();
      ab = mem.slice(sp, sp + n * 8);
    }
  } catch (eAu) { n = 0; ab = new Uint8Array(0); }
  var h = ex[this.fn('hash')]() >>> 0;
  this.hashLog.push(h);
  this.audioTotal += n;
  return new Promise(function (res) { self._pending.push({ f: f, res: res, vd: vd, ab: ab, n: n, h: h }); });
};
GameHost.prototype.nextEdge = async function () {
  if (this._fatal) throw this._fatal;
  while (this._pending.length === 0) {
    if (this._fatal) throw this._fatal;
    await new Promise(function (r) { setTimeout(r, 0); });
  }
  return this._pending.shift();
};
GameHost.prototype.spawn = async function (pack, wasmUrl) {
  if (this.inst) {
    try { await this.nextEdge(); } catch (e) {}
    this._pending = [];
  }
  this.pack = pack;
  this.wasmUrl = wasmUrl;
  this.inst = null;
  this.consumed = 0;
  this.f0 = 0;
  this.pad = 0;
  this.padLog = [];
  this.hashLog = [];
  this.audioTotal = 0;
  this.curVideo = new Uint8Array(0);
  this.curAudio = new Uint8Array(0);
  this.curAudioN = 0;
  this.curHash = 0;
  this._pending = [];
  this._fatal = null;
  this._wramCache = null;
  var self = this;
  var resp = await fetch(wasmUrl);
  if (!resp.ok) throw new Error("wasm-fetch:" + resp.status);
  var wasm = await resp.arrayBuffer();
  var PB = this.def.prgBanks, PS = 16384, CB = this.def.chrBanks, CS = 8192;
  var prg = new Uint8Array(PB * PS), chr = new Uint8Array(CB * CS);
  for (var i = 0; i < PB; i++) prg.set(pack.prg[i], i * PS);
  for (var j = 0; j < CB; j++) chr.set(pack.chr[j], j * CS);
  var suspFrame = new WebAssembly.Suspending(function (f) { return self.onFrame(f); });
  var r = await WebAssembly.instantiate(wasm, { env: { host_frame: suspFrame } });
  this.inst = r.instance;
  var ex = this.inst.exports;
  var mem = new Uint8Array(ex.memory.buffer);
  mem.set(new Uint8Array(prg), ex[this.fn('stage_ptr')]());
  ex[this.fn('load_prg')]();
  try {
    if (this.game === 'bm' && typeof ex.bm_siteovr_reset === 'function') {
      ex.bm_siteovr_reset();
      var s6sm = (pack && pack.custom && pack.custom.sites) || null;
      if (s6sm) for (var s6sk in s6sm) {
        var s6sp = String(s6sk).split(':');
        ex.bm_siteovr_set(+s6sp[0], parseInt(s6sp[1], 16), s6sm[s6sk] | 0);
      }
    }
  } catch (eSite) {}
  try {
    var stm = (pack && pack.custom && pack.custom.stats) || null;
    if (stm) {
      if (this.game === "jts" && typeof ex.jts_stats_reset === "function") {
        ex.jts_stats_reset();
        var js = stm.jts || {};
        ex.jts_stats_set(js.hp | 0, js.lives | 0, ("dmg" in js) ? (js.dmg | 0) : -1);
        if (("heal" in js) && typeof ex.jts_stats_set_heal === "function") ex.jts_stats_set_heal(js.heal | 0);
      }
      if (this.game === "fq" && typeof ex.fq_stats_reset === "function") {
        ex.fq_stats_reset();
        var fs = stm.fq || {};
        if (fs.sites) for (var fsk in fs.sites) {
          var fsp = String(fsk).split(":");
          ex.fq_site_set(+fsp[0], parseInt(fsp[1], 16), fs.sites[fsk] | 0);
        }
        if (("dmg" in fs) && typeof ex.fq_stats_set_dmg === "function") ex.fq_stats_set_dmg(fs.dmg | 0);
      }
      if (this.game === "ng" && typeof ex.ng_stats_reset === "function") {
        ex.ng_stats_reset();
        var ns = stm.ng || {};
        if (ns.kinds) for (var nsk in ns.kinds) {
          var nk = ns.kinds[nsk], nkKind = +nsk;
          ex.ng_kind_set(nkKind, (nk && ("hp" in nk)) ? nk.hp | 0 : -1, (nk && ("dmg" in nk)) ? nk.dmg | 0 : -1);
        }
        if (("sword" in ns) && typeof ex.ng_stats_set_sword === "function") ex.ng_stats_set_sword(ns.sword | 0);
      }
      if (this.game === "cv2" && typeof ex.cv2_stats_reset === "function") {
        ex.cv2_stats_reset();
        var cs = stm.cv2 || {};
        if (cs.kinds) for (var csk in cs.kinds) {
          var ck = cs.kinds[csk], ckKind = +csk;
          if (ck && ("hp" in ck) && typeof ex.cv2_kind_set === "function") ex.cv2_kind_set(ckKind, ck.hp | 0);
          if (ck && ("touch" in ck) && typeof ex.cv2_touch_set === "function") ex.cv2_touch_set(ckKind, ck.touch | 0);
        }
      }
    }
  } catch (eStats) {}

  mem.set(new Uint8Array(chr), ex[this.fn('stage_ptr')]());
  ex[this.fn('load_chr')]();
  try { await self.batteryRestore(); } catch (eBat) {}
  var boot = ex[this.fn('boot')];
  var bootP = WebAssembly.promising(boot)();
  bootP.then(function () { self._fatal = new Error("boot-returned"); },
    function (e) { self._fatal = e; });
  // Edge 0 latched during boot: boot edges are not counted and boot pads
  // are not replayed, but the boot frame is the visible post-spawn state
  // and boot audio proves the drain is live. Resume exactly; edge 1 is
  // consumed by the first go().
  var e0 = await this.nextEdge();
  this.consumed = 0;
  this.f0 = 0;
  this.padLog = [];
  this.hashLog = [];
  this.curVideo = e0.vd;
  this.curAudio = e0.ab;
  this.curAudioN = e0.n;
  this.curHash = e0.h;
  e0.res(0);
  return this.frame();
};
GameHost.prototype.go = async function (n, pad) {
  this.pad = pad & 0xFF;
  var hashes = [];
  for (var i = 0; i < n; i++) {
    var e = await this.nextEdge();
    this.inst.exports[this.fn('set_pad')](this.pad & 0xFF);
    this.padLog.push(this.pad & 0xFF);
    this.curVideo = e.vd;
    this.curAudio = e.ab;
    this.curAudioN = e.n;
    this.curHash = e.h;
    hashes.push(e.h >>> 0);
    this.consumed++;
    if (this.consumed % 600 === 0) { try { var bp = this.batteryFlush(false); if (bp && bp.catch) bp.catch(function () {}); } catch (eBp) {} }
    e.res(0);
  }
  return hashes;
};
GameHost.prototype.step = async function (pad) {
  await this.go(1, pad);
  return { frame: this.frame(), hash: this.hash() };
};
GameHost.prototype.reset = async function () {
  return this.spawn(this.pack, this.wasmUrl);
};
// Savestates are replay-anchored: pads + frame + rom are ALL the state the
// deterministic engine needs (a suspended JSPI continuation cannot be
// serialized, so restore = fresh spawn + fast-forward). v2 adds the engine
// tag and the post-restore hash: load replays, then compares against the
// saved hash and throws LOAD-MISMATCH instead of silently desyncing.
// Phase B: saves carry the game id; loads refuse cross-game blobs loudly
// (legacy BM saves have no game field and still load under bm only).
GameHost.prototype.gameOf = function () { return this.game || "bm"; };
GameHost.prototype.packTag = function () {
  var g = this.gameOf();
  var c = this.pack && this.pack.custom;
  if (c && c.id) return { game: g, pack: String(c.id), packCrc: String(c.crc || "unknown") };
  var crc = (this.pack && this.pack.meta && this.pack.meta.crc32) || "unknown";
  return { game: g, pack: "stock", packCrc: String(crc) };
};
GameHost.prototype.packGate = function (data) {
  var g = this.gameOf();
  if (data.game && data.game !== g) throw new Error("game-mismatch save=" + data.game + " active=" + g);
  if (!data.game && g !== "bm") throw new Error("game-mismatch save=legacy active=" + g);
  if (!data || data.pack == null || data.pack === "unknown") return;
  var tag = this.packTag();
  if (String(data.pack) !== tag.pack || (data.packCrc && data.packCrc !== "unknown" && String(data.packCrc) !== tag.packCrc))
    throw new Error("pack-mismatch save=" + data.pack + " active=" + tag.pack + " (load the matching custom pack?)");
};
GameHost.prototype.save = async function (slot) {
  var tag = this.packTag();
  var data = { v: 2, engine: "wasm", game: tag.game, frame: this.frame(), hash: (this.hash() >>> 0).toString(16), audioTotal: this.audioTotal, pads: this.padLog.slice(0, this.frame()), pack: tag.pack, packCrc: tag.packCrc };
  await saveSlot(slot, data);
  return data;
};
GameHost.prototype.load = async function (slot, onProgress) {
  var data = await loadSlot(slot, this.packTag().pack, this.game);
  if (!data || (data.v !== 1 && data.v !== 2)) throw new Error("no-save:" + slot);
  if (data.v === 2 && data.engine && data.engine !== "wasm") throw new Error("save-engine:" + data.engine + " (current wasm)");
  this.packGate(data);
  await this.spawn(this.pack, this.wasmUrl);
  var n = data.pads.length, i = 0, last = -1;
  while (i < n) {
    var q = data.pads[i], j = i;
    while (j < n && data.pads[j] === q) j++;
    await this.go(j - i, q);
    i = j;
    if (onProgress) {
      var pc = Math.floor(i * 10 / n);
      if (pc !== last) { last = pc; try { onProgress(i, n); } catch (e) {} }
    }
  }
  if (data.v === 2 && data.hash != null) {
    var got = (this.hash() >>> 0).toString(16);
    if (got !== String(data.hash)) throw new Error("load-mismatch expect=" + data.hash + " got=" + got);
  }
  return this.frame();
};
// S2 SRAM-cart battery: per game+ROM 8KB WRAM image in the IDB saves store.
// Restore runs at spawn (after load_chr, before boot) so in-game saves just
// work; flush runs every ~600 consumed frames when dirty plus explicit
// flush points (shellStop, game switch, pagehide, battery export/import).
// All entry points are total (never throw): a missing/older engine without
// wram_ptr, an unknown ROM crc, or an IDB failure is a silent no-op false.
GameHost.prototype.batteryCrc = function () {
  var c = (this.pack && this.pack.meta && this.pack.meta.crc32) || null;
  if (!c && this.packTag) { try { c = this.packTag().packCrc; } catch (e) {} }
  c = String(c == null ? '' : c);
  if (!/^[A-Za-z0-9-]+$/.test(c)) return null;
  return c;
};
GameHost.prototype.batteryRestore = async function () {
  try {
    var ex = this.inst && this.inst.exports;
    if (!ex) return false;
    if (typeof ex[this.fn('wram_ptr')] !== 'function') return false;
    var crc = this.batteryCrc();
    if (!crc) return false;
    var d = null;
    try { d = await loadWram(this.gameOf(), crc); } catch (eL) { return false; }
    if (!d || !d.bytes) { this._wramCache = new Uint8Array(8192); return false; }
    var arr = (d.bytes instanceof Uint8Array) ? d.bytes : Uint8Array.from(d.bytes);
    if (arr.length !== 8192) return false;
    var mem = new Uint8Array(ex.memory.buffer);
    try { mem.set(arr, ex[this.fn('wram_ptr')]()); } catch (eS) { return false; }
    this._wramCache = arr.slice();
    return true;
  } catch (e) { return false; }
};
GameHost.prototype.batteryFlush = async function (force) {
  try {
    var ex = this.inst && this.inst.exports;
    if (!ex) return false;
    if (typeof ex[this.fn('wram_ptr')] !== 'function') return false;
    var crc = this.batteryCrc();
    if (!crc) return false;
    var mem = new Uint8Array(ex.memory.buffer);
    var ptr = ex[this.fn('wram_ptr')]();
    var cur = mem.slice(ptr, ptr + 8192);
    if (cur.length !== 8192) return false;
    if (!force && this._wramCache && !wramDirty(this._wramCache, cur)) return false;
    await saveWram(this.gameOf(), crc, cur);
    this._wramCache = cur.slice();
    return true;
  } catch (e) { return false; }
};
GameHost.prototype.terminate = function () {
  this.inst = null;
  this._pending = [];
};
GameHost.prototype.trapInfo = function () {
  try {
    var ex = this.inst && this.inst.exports;
    if (!ex || typeof ex[this.fn('trap_flag')] !== 'function' || !ex[this.fn('trap_flag')]()) return null;
    var s = "";
    var npf = ex[this.fn('trap_namep')];
    if (typeof npf === 'function') {
      var mem = new Uint8Array(ex.memory.buffer);
      var np = npf();
      for (var i = 0; i < 24 && mem[np + i]; i++) s += String.fromCharCode(mem[np + i]);
    }
    var v = 0;
    var cf = ex[this.fn('trap_code')];
    if (typeof cf === 'function') { try { v = cf(); } catch (eC) {} }
    return { name: s, val: v };
  } catch (e) { return null; }
};
