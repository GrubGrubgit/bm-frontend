// verify-editors-stats.mjs: FQ/JTS stats tab wiring pins (read-only research).
// UI modules keep DOM inside render/open only, so node imports pure helpers;
// tab wiring is pinned via source-text checks + unchanged save-doc versions.
// Usage (cwd = frontend/): node tools/verify-editors-stats.mjs
import { readFileSync } from "fs";
import { jtsStatRowDescs } from "../src/pack/jtsstats.js";
import { fqStatRowDescs } from "../src/pack/fqstats.js";
const FE = process.cwd();
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? " " + extra : "")); if (!ok) fail = 1; };
const fqEd = readFileSync(FE + "/src/ui/fqeditor.js", "utf8");
const jtsEd = readFileSync(FE + "/src/ui/jtseditor.js", "utf8");
const html = readFileSync(FE + "/index.html", "utf8");
ck(fqEd.includes('../pack/fqstats.js'), "fq-imports-fqstats");
ck(jtsEd.includes('../pack/jtsstats.js'), "jts-imports-jtsstats");
ck(fqEd.includes('fqSecStats') && fqEd.includes('renderFqStats'), "fq-stats-wiring");
ck(jtsEd.includes('jtsSecStats') && jtsEd.includes('renderJtsStats'), "jts-stats-wiring");
ck(fqEd.includes('{ id: "stats"'), "fq-tab-stats");
ck(jtsEd.includes('{ id: "stats"'), "jts-tab-stats");
ck(html.includes('id="fqSecStats"') && html.includes('id="fqStatsTbl"'), "html-fq-stats");
ck(html.includes('id="jtsSecStats"') && html.includes('id="jtsStatsTbl"'), "html-jts-stats");
const fr = fqStatRowDescs();
const jr = jtsStatRowDescs();
ck(fr.length === 168, "fq-168-rows", "got=" + fr.length);
ck(jr.length === 23, "jts-23-rows", "got=" + jr.length);
ck(fr.every(r => r.lock === "code") && jr.every(r => r.lock === "code"), "all-rows-code-locked");
// Save docs UNCHANGED (stats are read-only: no new version, no stat patches).
const { buildPack } = await import("../src/pack/builder.js");
const fqBuilt = buildPack(new Uint8Array(readFileSync(FE + "/build/fq-rom.nes")), "fq-rom.nes");
ck(fqBuilt.ok, "fq-buildPack-ok");
import { buildFqDoc } from "../src/ui/fqeditor.js";
const fqMaps = [fqBuilt.pack.prg[0].slice(), fqBuilt.pack.prg[1].slice(), fqBuilt.pack.prg[2].slice()];
const fqDoc = buildFqDoc(fqBuilt.pack, fqBuilt.pack.chr, [], [], {}, "t", null, [], null, fqMaps);
ck(fqDoc.editorVersion === "fqc7", "fq-doc-stays-fqc7", fqDoc.editorVersion);
ck(!fqDoc.patches.some(p => p.area === "stats"), "fq-doc-no-stats-patches");
const { buildJtsDoc } = await import("../src/ui/jtseditor.js");
import { parseScreens } from "../src/pack/jtsscreens.js";
import { parseMapTable } from "../src/pack/jtsmaps.js";
const jtsRom = new Uint8Array(readFileSync(FE + "/build/jts-rom.nes"));
const jtsPrg = jtsRom.slice(16, 16 + 131072);
const jtsBuilt = buildPack(jtsRom, "jts-rom.nes");
const scr = parseScreens(jtsPrg.slice(2 * 16384, 3 * 16384), jtsPrg.slice(3 * 16384, 4 * 16384), jtsPrg.slice(7 * 16384, 8 * 16384));
const jt = parseMapTable(jtsPrg.slice(4 * 16384, 5 * 16384));
const jdoc = buildJtsDoc(jtsBuilt.pack, scr.entries, {}, jtsBuilt.pack.chr, "t", null, null, jt.entries);
ck(jdoc.editorVersion === "jtsc5", "jts-doc-stays-jtsc5", jdoc.editorVersion);
ck(!jdoc.patches.some(p => p.area === "stats"), "jts-doc-no-stats-patches");
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail);
