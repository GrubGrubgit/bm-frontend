// verify-pack-jtstables.mjs: JTS engine data tables ROM-only pins.
// Usage (cwd = frontend/): node tools/verify-pack-jtstables.mjs
import { readFileSync } from "fs";
import { parseJtsTables, jtsTableRowDescs, JTSB2TBL, JTSB5TBL, JTSB0REFS } from "../src/pack/jtstables.js";
let fail = 0;
const ck = (ok, name, extra) => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? " " + extra : "")); if (!ok) fail = 1; };
const rom = new Uint8Array(readFileSync("build/jts-rom.nes"));
const prg = rom.slice(16, 16 + 131072);
const banks = [];
for (let b = 0; b < 8; b++) banks.push(prg.slice(b * 16384, (b + 1) * 16384));
// ---- stock model pins ----
const p0 = parseJtsTables(banks);
ck(p0.ok, "parse-ok-stock", p0.errors.join(" "));
ck(JTSB2TBL.bank === 2 && JTSB2TBL.rel === 0x13D8, "b2-zone");
ck(JTSB5TBL.bank === 5 && JTSB5TBL.rel === 0x15E0, "b5-zone");
ck(JTSB0REFS.length === 3, "b0-refs-3");
const u16 = (b, o) => banks[b][o] | (banks[b][o + 1] << 8);
ck(u16(2, 0x13D8) === 0x957E, "golden-b2-first-ptr-957E", u16(2, 0x13D8).toString(16));
ck(u16(2, 0x13FC) === 0x9414 && u16(2, 0x1400) === 0x9414, "golden-b2-pad-9414");
ck(u16(5, 0x15E0 + 13) === 0x95DF && u16(5, 0x15F0 + 13) === 0x95DF, "golden-b5-rec13-95DF");
ck(JTSB0REFS.every(s => u16(0, s.rel) === 0x9500), "golden-b0-9500-x3");
// ---- rows: all rom-only ----
const rows = jtsTableRowDescs();
ck(rows.length === 5, "rows-5", "got=" + rows.length);
ck(rows.every(r => r.effect === "rom-only"), "rows-all-rom-only");
// ---- TU census: no lifted code or reader in the table zones ----
const tu = readFileSync("build/vendor_jts/combined_jts.c", "utf8");
function allDefs() {
  const out = [];
  const re = /static void (?:__attribute__\(\(used\)\) )?(b[0-9]_[A-Za-z0-9_]+)\(void\) \{/g;
  let m;
  while ((m = re.exec(tu))) out.push(m[1]);
  return out;
}
const ALLDEFS = allDefs();
function defAddrs(bank) {
  const out = [];
  for (const fn of ALLDEFS) {
    if (!fn.startsWith(bank + "_")) continue;
    const a = fn.slice(bank.length + 1).match(/^(?:L|entry_)?([0-9A-F]{4})$/);
    if (a) out.push({ fn, addr: parseInt(a[1], 16) });
  }
  return out;
}
const b0d = defAddrs("b0");
const b3d = defAddrs("b3");
ck(b0d.length === 0, "tu-b0-zero-defs", b0d.length);
ck(b3d.length === 0, "tu-b3-zero-defs", b3d.length);
const b2d = defAddrs("b2");
ck(b2d.length === 20, "tu-b2-20-defs", b2d.length);
ck(b2d.every(d => d.addr < 0x93D8), "tu-b2-all-below-93D8", Math.max(...b2d.map(d => d.addr)).toString(16));
const b5d = defAddrs("b5");
ck(b5d.length === 205, "tu-b5-205-addr-defs", b5d.length); // +1 non-addr: b5_vec_00E3
ck(b5d.every(d => d.addr < 0x95E0 || d.addr >= 0x9800), "tu-b5-gap-95E0-9800", b5d.filter(d => d.addr >= 0x95E0 && d.addr < 0x9800).length);
ck(!tu.includes("0x93D8") && !tu.includes("0x95E0"), "tu-no-table-head-refs");
// Same-bank lifted RD/WR literal operands must avoid the table zones
// (b5_vec_00E3 switch labels are code addresses, not data reads).
function zoneReads(bank, lo, hi) {
  const hits = [];
  const re = /static void (?:__attribute__\(\(used\)\) )?(b[0-9]_[A-Za-z0-9_]+)\(void\) \{/g;
  const spans = [];
  let m;
  while ((m = re.exec(tu))) {
    if (!m[1].startsWith(bank + "_")) continue;
    spans.push({ fn: m[1], start: m.index });
  }
  for (let i = 0; i < spans.length; i++) {
    const end = (i + 1 < spans.length) ? spans[i + 1].start : tu.length;
    const body = tu.slice(spans[i].start, end).split("\nstatic void ")[0];
    if (spans[i].fn === "b5_vec_00E3") continue;
    const re2 = /(?:RD|WR)\((?:\(uint16_t\))?\(?(0x[0-9A-F]{4})/g;
    let m2;
    while ((m2 = re2.exec(body))) {
      const v = parseInt(m2[1], 16);
      if (v >= lo && v < hi) hits.push(spans[i].fn + ":" + m2[1]);
    }
  }
  return hits;
}
const z2 = zoneReads("b2", 0x93D8, 0xC000);
const z5 = zoneReads("b5", 0x95E0, 0x9800);
ck(z2.length === 0, "tu-b2-no-table-zone-reads", JSON.stringify(z2));
ck(z5.length === 0, "tu-b5-no-table-zone-reads", JSON.stringify(z5));
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail);
