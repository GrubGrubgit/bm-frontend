// src/pack/jtspal.js -- JTS palette tables (static RE model, read-only + save path).
//
// R6 CLOSED 2026-12-09 (device probes on stock ROM, trap-free + determinism x2):
// - title: bank1+0x331D 4B bg1 (0f10000f) + 2x9 colors at +0x3321/+0x332D,
//   extras 20c0c7/0f0f0f preserved. Live: title screen f200-361 (logo + text
//   + bottom block, ASCII-pinned). Row0 vs row1 trigger open (colors equal).
// - story1: bank7 rec0 at +0x0DCA (file 0x1D8DA), 32B verbatim. Live:
//   RAM 0180 matches rec0 exactly f800-1103 (loop tape). rec1-10 byte-valid,
//   triggers open.
// - story2: bank1 32B at +0x2056 (file 0x6066). Live: RAM 01A0 exact f1114,
//   RAM 0180 exact f1123, blink animation f1127+ (game rewrites RAM 0180
//   colors every few frames, PPU follows with 1f lag).
// - boot-A art screen: L8AD9 index-2 stream at 925B, sparse section at
//   bank4+0x125D, 17B: marker 81 + 38 16 27, marker 85 + 2c 30 3c,
//   marker 89 + 2c 1a 37, marker 8d + 30 10 00, end FF. Live: staged to
//   RAM 01A0 at f400, PPU-converged f431 (ASCII f450: horizon + structures).
// - boot-B text screen: L8AD9 index-3 stream at 9361, section at +0x1363.
//   Live staged f584, converged f616 (ASCII f650: text page + rule).
// - area-1 gameplay: L8AD9 index-4 stream at 8B4B, section at +0x0B4D:
//   01,00,30 / 26,06,03 / 26,06,16 / 26,0c,03. Live: staged f805, PPU
//   fade-in f810-1406 (slot-3 flicker f1301-1332, ramp f1394-1406,
//   gameplay palette f1406+ and f1599).
// - OPEN (byte-valid, never staged on boot-to-area1 path, area 2+ candidates):
//   L8AD9 index-5/6/7 sections at +0x0C40 (23B, extra sprite 9D triplet
//   24,2a,26), +0x0D96, +0x0F03.
// - EXCLUDED by live proof: b4 L988D 21B records (never stage on the
//   observed boot-to-area1 path; see jts-recomp RE 11c).
// Selector proof: b4 L8417 loads ZP A0 from L8AD9+X (f399: X=4 gives 925B,
// RAM 0609 runs 0-1-2-0, RAM 060B toggles); 87BF crossfades RAM 0180 to 01A0.
// PPU mirror slots (3F10/14/18/1C) read 00 in wasm (hardware mirrors 3F00):
// display quirk, cosmetically irrelevant.
// Pure model, no DOM, no engine change.
export const JTPAL_B1 = 1;
export const JTPAL_B4 = 4;
export const JTPAL_B7 = 7;
export const JTPAL_B7_OFF = 0x18CA;
export const JTPAL_B7_COUNT = 11;
export const JTPAL_B7_LEN = 32;
export const JTPAL_STORY2_OFF = 0x2056;
export const JTPAL_STORY2_LEN = 32;
export const JTPAL_TITLE_BG1_OFF = 0x331D;
export const JTPAL_TITLE_BG1_LEN = 4;
export const JTPAL_TITLE_ROW0_OFF = 0x3321;
export const JTPAL_TITLE_ROW1_OFF = 0x332D;
export const JTPAL_TITLE_COLORS = 9;
export const JTPAL_TITLE_EXTRA_LEN = 3;
export const JTPAL_SPARSE = [
  { id: "area1", off: 0x0B4D, len: 17, markers: [0x81, 0x85, 0x89, 0x8D], note: "area-1 gameplay (proven live f805+/f1406+)" },
  { id: "bootA", off: 0x125D, len: 17, markers: [0x81, 0x85, 0x89, 0x8D], note: "boot-A art screen (proven live f400/f431)" },
  { id: "bootB", off: 0x1363, len: 17, markers: [0x81, 0x85, 0x89, 0x8D], note: "boot-B text screen (proven live f584/f616)" },
  { id: "area2c", off: 0x0C40, len: 21, markers: [0x81, 0x85, 0x89, 0x8D, 0x9D], note: "OPEN: byte-valid, trigger unknown (not staged boot-to-area1)" },
  { id: "area3c", off: 0x0D96, len: 17, markers: [0x81, 0x85, 0x89, 0x8D], note: "OPEN: byte-valid, trigger unknown (not staged boot-to-area1)" },
  { id: "area4c", off: 0x0F03, len: 17, markers: [0x81, 0x85, 0x89, 0x8D], note: "OPEN: byte-valid, trigger unknown (not staged boot-to-area1)" }
];
export const JTPAL_ORDER = ["rec0", "rec1", "rec2", "rec3", "rec4", "rec5", "rec6", "rec7", "rec8", "rec9", "rec10", "story2", "titleBg1", "titleRow0", "titleRow1", "area1", "bootA", "bootB", "area2c", "area3c", "area4c"];
function needBank(b) {
  return b instanceof Uint8Array && b.length === 16384;
}
export function isSafeJtPalVal(v) {
  v |= 0;
  return v >= 0 && v <= 63;
}
export function jtPalSlotCount(section) {
  if (typeof section !== "string") return 0;
  if (section === "story2") return 32;
  if (section === "titleBg1") return 4;
  if (section === "titleRow0" || section === "titleRow1") return 9;
  if (section === "area2c") return 15;
  if (section === "area1" || section === "bootA" || section === "bootB" || section === "area3c" || section === "area4c") return 12;
  if (section.slice(0, 3) === "rec") {
    const n = parseInt(section.slice(3), 10);
    if (n >= 0 && n < JTPAL_B7_COUNT) return 32;
  }
  return 0;
}
export function jtPalRole(section) {
  if (section === "rec0") return "story screen 1 (proven live: RAM 0180 exact f800-1103 loop tape)";
  if (typeof section === "string" && section.slice(0, 3) === "rec") return "OPEN: bank7 verbatim row (byte-valid, trigger unknown)";
  if (section === "story2") return "story screen 2 (proven live: RAM 01A0 exact f1114, blink anim f1127+)";
  if (section === "titleBg1") return "title bg subpalette 0 (proven live title f200-361)";
  if (section === "titleRow0" || section === "titleRow1") return "title 9 colors (proven live; row0 vs row1 trigger open)";
  if (section === "area1") return "area-1 gameplay (proven live f805+/f1406+/f1599)";
  if (section === "bootA") return "boot-A art screen (proven live f400/f431, ASCII f450)";
  if (section === "bootB") return "boot-B text screen (proven live f584/f616, ASCII f650)";
  return "OPEN: byte-valid sparse section (not staged boot-to-area1; area 2+ candidate)";
}
export function jtPalGet(tables, section, slot) {
  slot |= 0;
  if (typeof section === "string" && section.slice(0, 3) === "rec") {
    const n = parseInt(section.slice(3), 10);
    if (n >= 0 && n < JTPAL_B7_COUNT && slot >= 0 && slot < JTPAL_B7_LEN) return tables.recs[n][slot];
    return -1;
  }
  if (section === "story2") {
    if (slot >= 0 && slot < JTPAL_STORY2_LEN) return tables.story2[slot];
    return -1;
  }
  if (section === "titleBg1" || section === "titleRow0" || section === "titleRow1") {
    const key = section === "titleBg1" ? "bg1" : (section === "titleRow0" ? "row0" : "row1");
    if (slot >= 0 && slot < tables.title[key].length) return tables.title[key][slot];
    return -1;
  }
  if (tables.sparse[section] && slot >= 0 && slot < tables.sparse[section].colors.length) return tables.sparse[section].colors[slot];
  return -1;
}
export function parseJtPal(b1, b4, b7) {
  const errors = [];
  if (!needBank(b1)) errors.push("b1:need-16K");
  if (!needBank(b4)) errors.push("b4:need-16K");
  if (!needBank(b7)) errors.push("b7:need-16K");
  if (errors.length) return { ok: false, tables: null, errors };
  const check = (arr, what) => {
    for (let i = 0; i < arr.length; i++) if (!isSafeJtPalVal(arr[i])) errors.push(what + ":" + i);
  };
  const recs = [];
  for (let i = 0; i < JTPAL_B7_COUNT; i++) {
    const r = Array.from(b7.slice(JTPAL_B7_OFF + i * JTPAL_B7_LEN, JTPAL_B7_OFF + (i + 1) * JTPAL_B7_LEN));
    check(r, "rec" + i);
    recs.push(r);
  }
  const story2 = Array.from(b1.slice(JTPAL_STORY2_OFF, JTPAL_STORY2_OFF + JTPAL_STORY2_LEN));
  check(story2, "story2");
  const bg1 = Array.from(b1.slice(JTPAL_TITLE_BG1_OFF, JTPAL_TITLE_BG1_OFF + JTPAL_TITLE_BG1_LEN));
  check(bg1, "titleBg1");
  const row0 = Array.from(b1.slice(JTPAL_TITLE_ROW0_OFF, JTPAL_TITLE_ROW0_OFF + JTPAL_TITLE_COLORS));
  check(row0, "titleRow0");
  const ex0 = Array.from(b1.slice(JTPAL_TITLE_ROW0_OFF + JTPAL_TITLE_COLORS, JTPAL_TITLE_ROW0_OFF + JTPAL_TITLE_COLORS + JTPAL_TITLE_EXTRA_LEN));
  const row1 = Array.from(b1.slice(JTPAL_TITLE_ROW1_OFF, JTPAL_TITLE_ROW1_OFF + JTPAL_TITLE_COLORS));
  check(row1, "titleRow1");
  const ex1 = Array.from(b1.slice(JTPAL_TITLE_ROW1_OFF + JTPAL_TITLE_COLORS, JTPAL_TITLE_ROW1_OFF + JTPAL_TITLE_COLORS + JTPAL_TITLE_EXTRA_LEN));
  const sparse = {};
  for (const s of JTPAL_SPARSE) {
    const raw = b4.slice(s.off, s.off + s.len);
    const markers = [];
    const colors = [];
    let pos = 0;
    let bad = null;
    for (let mi = 0; mi < s.markers.length; mi++) {
      if (raw[pos] !== s.markers[mi]) { bad = "marker" + mi; break; }
      markers.push(raw[pos]);
      for (let k = 1; k <= 3; k++) {
        const c = raw[pos + k];
        if (!isSafeJtPalVal(c)) { bad = "color" + mi + "." + k; break; }
        colors.push(c);
      }
      if (bad) break;
      pos += 4;
    }
    if (!bad && raw[pos] !== 0xFF) bad = "end";
    if (!bad && pos + 1 !== s.len) bad = "len";
    if (bad) errors.push(s.id + ":" + bad);
    else sparse[s.id] = { markers, colors };
  }
  if (errors.length) return { ok: false, tables: null, errors };
  return { ok: true, tables: { recs, story2, title: { bg1, row0, row1, ex0, ex1 }, sparse }, errors };
}
export function serializeJtPal(t) {
  if (!t || !Array.isArray(t.recs) || t.recs.length !== JTPAL_B7_COUNT) throw new Error("jtpal:recs");
  const recBytes = new Uint8Array(JTPAL_B7_COUNT * JTPAL_B7_LEN);
  for (let i = 0; i < JTPAL_B7_COUNT; i++) {
    const r = t.recs[i];
    if (!Array.isArray(r) || r.length !== JTPAL_B7_LEN) throw new Error("jtpal:rec:" + i);
    for (let k = 0; k < JTPAL_B7_LEN; k++) {
      const v = r[k] | 0;
      if (!isSafeJtPalVal(v)) throw new Error("jtpal:range:rec" + i + ":" + k);
      recBytes[i * JTPAL_B7_LEN + k] = v;
    }
  }
  const put = (arr, len, what) => {
    if (!Array.isArray(arr) || arr.length !== len) throw new Error("jtpal:len:" + what);
    const o = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      const v = arr[i] | 0;
      if (!isSafeJtPalVal(v)) throw new Error("jtpal:range:" + what + ":" + i);
      o[i] = v;
    }
    return o;
  };
  const story2 = put(t.story2, JTPAL_STORY2_LEN, "story2");
  const titleBg1 = put(t.title.bg1, JTPAL_TITLE_BG1_LEN, "titleBg1");
  const row0 = put(t.title.row0, JTPAL_TITLE_COLORS, "titleRow0");
  const row1 = put(t.title.row1, JTPAL_TITLE_COLORS, "titleRow1");
  const titleRow0Full = new Uint8Array(JTPAL_TITLE_COLORS + JTPAL_TITLE_EXTRA_LEN);
  titleRow0Full.set(row0, 0);
  const ex0 = t.title.ex0;
  if (!Array.isArray(ex0) || ex0.length !== JTPAL_TITLE_EXTRA_LEN) throw new Error("jtpal:len:ex0");
  for (let i = 0; i < ex0.length; i++) titleRow0Full[JTPAL_TITLE_COLORS + i] = (ex0[i] | 0) & 255;
  const titleRow1Full = new Uint8Array(JTPAL_TITLE_COLORS + JTPAL_TITLE_EXTRA_LEN);
  titleRow1Full.set(row1, 0);
  const ex1 = t.title.ex1;
  if (!Array.isArray(ex1) || ex1.length !== JTPAL_TITLE_EXTRA_LEN) throw new Error("jtpal:len:ex1");
  for (let i = 0; i < ex1.length; i++) titleRow1Full[JTPAL_TITLE_COLORS + i] = (ex1[i] | 0) & 255;
  const sparseRaw = {};
  for (const s of JTPAL_SPARSE) {
    const c = t.sparse[s.id];
    if (!c || !Array.isArray(c.colors) || c.colors.length !== s.markers.length * 3) throw new Error("jtpal:len:" + s.id);
    const raw = new Uint8Array(s.len);
    let pos = 0;
    for (let mi = 0; mi < s.markers.length; mi++) {
      raw[pos] = s.markers[mi];
      for (let k = 1; k <= 3; k++) {
        const v = c.colors[mi * 3 + k - 1] | 0;
        if (!isSafeJtPalVal(v)) throw new Error("jtpal:range:" + s.id + ":" + (mi * 3 + k - 1));
        raw[pos + k] = v;
      }
      pos += 4;
    }
    raw[pos] = 0xFF;
    sparseRaw[s.id] = raw;
  }
  return { recBytes, story2, titleBg1, titleRow0Full, titleRow1Full, sparseRaw };
}
export function setJtPalColor(t, section, idx, v) {
  v |= 0;
  if (!isSafeJtPalVal(v)) return false;
  if (typeof section !== "string") return false;
  idx |= 0;
  if (section.slice(0, 3) === "rec") {
    const n = parseInt(section.slice(3), 10);
    if (!(n >= 0 && n < JTPAL_B7_COUNT)) return false;
    if (!(idx >= 0 && idx < JTPAL_B7_LEN)) return false;
    t.recs[n][idx] = v;
    return true;
  }
  if (section === "story2") {
    if (!(idx >= 0 && idx < JTPAL_STORY2_LEN)) return false;
    t.story2[idx] = v;
    return true;
  }
  if (section === "titleBg1" || section === "titleRow0" || section === "titleRow1") {
    const key = section === "titleBg1" ? "bg1" : (section === "titleRow0" ? "row0" : "row1");
    if (!(idx >= 0 && idx < t.title[key].length)) return false;
    t.title[key][idx] = v;
    return true;
  }
  if (t.sparse[section]) {
    const c = t.sparse[section].colors;
    if (!(idx >= 0 && idx < c.length)) return false;
    c[idx] = v;
    return true;
  }
  return false;
}
export function jtPalStockByte(stockBanks, section, slot) {
  slot |= 0;
  if (typeof section === "string" && section.slice(0, 3) === "rec") {
    const n = parseInt(section.slice(3), 10);
    return stockBanks.b7[JTPAL_B7_OFF + n * JTPAL_B7_LEN + slot];
  }
  if (section === "story2") return stockBanks.b1[JTPAL_STORY2_OFF + slot];
  if (section === "titleBg1") return stockBanks.b1[JTPAL_TITLE_BG1_OFF + slot];
  if (section === "titleRow0") return stockBanks.b1[JTPAL_TITLE_ROW0_OFF + slot];
  if (section === "titleRow1") return stockBanks.b1[JTPAL_TITLE_ROW1_OFF + slot];
  for (const s of JTPAL_SPARSE) {
    if (s.id === section) return stockBanks.b4[s.off + slot + Math.floor(slot / 3) + 1];
  }
  return 0;
}
