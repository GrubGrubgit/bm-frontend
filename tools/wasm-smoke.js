// tools/wasm-smoke.js: wasm magic + required-export smoke (no ROM needed).
// Called by .github/workflows/release.yml; pages.yml carries an inline twin.
var fs = require("node:fs");
var specs = [["build/game.wasm", "bm", 1], ["build/fq.wasm", "fq", 1], ["build/jts.wasm", "jts", 1], ["build/ng.wasm", "ng", 1], ["build/cv2.wasm", "cv2", 1]];
specs.forEach(function (sp) {
  var b = fs.readFileSync(sp[0]);
  if (b[0] !== 0 || b[1] !== 97 || b[2] !== 115 || b[3] !== 109) { console.error("bad magic: " + sp[0]); process.exit(1); }
  var mod = new WebAssembly.Module(b);
  var names = WebAssembly.Module.exports(mod).map(function (e) { return e.name; });
  var need = ["memory", sp[1] + "_boot", sp[1] + "_stage_ptr", sp[1] + "_video_ptr", sp[1] + "_hash", sp[1] + "_load_prg", sp[1] + "_load_chr"];
  if (sp[2]) need.push(sp[1] + "_audio_read");
  var missing = need.filter(function (n) { return names.indexOf(n) < 0; });
  if (missing.length) { console.error("missing exports in " + sp[0] + ": " + missing.join(",")); process.exit(1); }
  var imps = WebAssembly.Module.imports(mod);
  if (imps.length !== 1 || imps[0].module !== "env" || imps[0].name !== "host_frame") { console.error("unexpected imports in " + sp[0] + ": " + JSON.stringify(imps)); process.exit(1); }
  console.log("wasm-smoke-ok " + sp[0] + " exports=" + names.length + " bytes=" + b.length);
});
