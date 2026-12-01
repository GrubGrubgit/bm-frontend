// tools/verify-library.mjs -- pure scaffold tests, no ROM, no engine.
import * as LIB from "../src/pack/library.js";
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) { pass++; console.log("PASS " + n); } else { fail++; console.log("FAIL " + n); } };
ok("ids", LIB.validId("hero-01") && !LIB.validId("X") && !LIB.validId("A b"));
const px = Uint8Array.from({length: 64}, (_, i) => i % 4);
ok("tile-valid", LIB.validTile(px) && !LIB.validTile(new Uint8Array(63)));
const enc = LIB.tileToBytes(px);
const dec = LIB.bytesToTile(enc);
let same = dec.length === 64;
for (let i = 0; i < 64 && same; i++) if (dec[i] !== px[i]) same = false;
ok("tile-roundtrip", same);
let threw = 0;
try { LIB.tileToBytes(new Uint8Array(63)); } catch (e) { threw++; }
try { LIB.bytesToTile(new Uint8Array(15)); } catch (e) { threw++; }
ok("tile-rejects", threw === 2);
const pal = Uint8Array.from({length: 16}, (_, i) => i * 2);
ok("palette", LIB.validPalette(pal) && !LIB.validPalette(new Uint8Array(15)));
const m = { cols: 32, rows: 30, cells: new Uint8Array(960) };
ok("map", LIB.validMap(m) && !LIB.validMap({ cols: 32, rows: 30, cells: new Uint8Array(5) }));
const s = { notes: [{ t: 0, p: 60, d: 120 }, { t: 120, p: 64, d: 60 }] };
ok("song", LIB.validSong(s) && !LIB.validSong({ notes: [{ t: 0, p: 200, d: 0 }] }));
const t = { key: "intro", body: "HELLO", encoding: "raw" };
ok("text", LIB.validText(t) && !LIB.validText({ key: "x", body: "y", encoding: "zzz" }));
ok("entry", LIB.makeEntry("tile", "bm", {}).v === 1);
ok("importers", LIB.importStatus("bm", "tile") === "codec" && LIB.importStatus("fq", "map") === "open");
console.log("done pass=" + pass + " fail=" + fail);
if (fail > 0) process.exit(1);
