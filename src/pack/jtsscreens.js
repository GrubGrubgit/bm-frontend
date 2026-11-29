// JTS C2: stage screen setup records (PRG banks 7, 2, 3). Pure model.
//
// RE ground truth (device probes, all trap-free + determinism x2):
// - Screen setup = b7 LD20E (CPU D20E), X-indexed, X = 2 * ZP 0x170
//   (+10 when ZP 0x153 nonzero). Five bank7 tables feed ZP regs:
//   D2BD+X -> 0x40/0x41, D291+X -> 0x3A/0x3B, D2A7+X -> 0x3E/0x3F,
//   D27B+X -> 0xD9/0xDA, D2D3+X -> 0x42/0x43. Entry 0 observed live
//   (f393: base 0x8570, d9da 0x8010, a3a3b 0x8000, a3e3f 0x8390,
//   c42 0x87C8) matching ROM bytes exactly.
// - 0x40/0x41 = level-stream base: D38F decoder builds ZP 0x02/0x03
//   from decoded bits + 0x40/0x41; D3AD bulk loop copies stream bytes
//   to the 0x0101 staging window (bank0 stream, swbank 0 measured).
// - Switched-window tables (LC6ED bank switches around the reads):
//   bank2 [0x8000+X] -> 0x54/0x55, bank3 [0x8000+X] -> 0x44/0x45,
//   bank2 [0x90FE+X] -> 0x46/0x47. Entry 0: 0x800A / 0x8016 / 0x9108.
// - Proven dynamics (stock tape Start at 240/900, Right at 940, f1560):
//   base lo 0x70->0x78: staging 21/52B diff, full-snap 864B from off 64;
//   p4647 lo 0x08->0x0C: full-snap 1562B; c42 lo 0xC8->0xD0: 128B;
//   b2[0]/b3[0] lo +2: 1B (self byte only, inert this segment).
// - OPEN (not in v1): entries 1-10 dynamics (stage 1 runs entry 0);
//   0x54/0x55 + 0x44/0x45 semantics (loaded live, inert here);
//   X and +10 and 0x170/0x153 advance logic; bank2 offset 10+ region.
export const JTSS_B7 = 7;
export const JTSS_B2 = 2;
export const JTSS_B3 = 3;
export const JTSS_COUNT = 11;
export const JTSS_B7_TABLES = [
  { key: "d9da", off: 0x127B },
  { key: "a3a3b", off: 0x1291 },
  { key: "a3e3f", off: 0x12A7 },
  { key: "base", off: 0x12BD },
  { key: "c42", off: 0x12D3 },
];
export const JTSS_B7_END = 0x12E9;
export const JTSS_B2_OFF = 0;
export const JTSS_B2_COUNT = 5;
export const JTSS_B2F_OFF = 0x10FE;
export const JTSS_B2F_COUNT = 5;
export const JTSS_B3_OFF = 0;
export const JTSS_B3_COUNT = 11;
export const JTSS_KEYS = ["d9da", "a3a3b", "a3e3f", "base", "c42", "p54", "p44", "p46"];
function u16(n) { return Number.isInteger(n) && n >= 0 && n <= 65535; }
function rd16(bank, off) { return bank[off] | (bank[off + 1] << 8); }
export function parseScreens(b2, b3, b7) {
  const errors = [];
  for (const [name, bank] of [["b2", b2], ["b3", b3], ["b7", b7]]) {
    if (!(bank instanceof Uint8Array) || bank.length !== 16384) errors.push(name + ":bad-bank");
  }
  if (errors.length) return { ok: false, errors };
  const entries = [];
  for (let i = 0; i < JTSS_COUNT; i++) {
    const e = { index: i };
    for (const t of JTSS_B7_TABLES) e[t.key] = rd16(b7, t.off + i * 2);
    e.p54 = i < JTSS_B2_COUNT ? rd16(b2, JTSS_B2_OFF + i * 2) : null;
    e.p44 = rd16(b3, JTSS_B3_OFF + i * 2);
    e.p46 = i < JTSS_B2F_COUNT ? rd16(b2, JTSS_B2F_OFF + i * 2) : null;
    entries.push(e);
  }
  return { ok: true, errors: [], entries };
}
export function serializeScreens(model) {
  const b7 = new Uint8Array(JTSS_B7_END - JTSS_B7_TABLES[0].off);
  for (let i = 0; i < JTSS_COUNT; i++) {
    const e = model.entries[i];
    for (const t of JTSS_B7_TABLES) {
      b7[t.off - JTSS_B7_TABLES[0].off + i * 2] = e[t.key] & 255;
      b7[t.off - JTSS_B7_TABLES[0].off + i * 2 + 1] = (e[t.key] >> 8) & 255;
    }
  }
  const b2 = new Uint8Array(JTSS_B2_COUNT * 2);
  const b2f = new Uint8Array(JTSS_B2F_COUNT * 2);
  const b3 = new Uint8Array(JTSS_B3_COUNT * 2);
  for (let i = 0; i < JTSS_COUNT; i++) {
    const e = model.entries[i];
    if (i < JTSS_B2_COUNT && e.p54 !== null) { b2[i * 2] = e.p54 & 255; b2[i * 2 + 1] = (e.p54 >> 8) & 255; }
    if (i < JTSS_B2F_COUNT && e.p46 !== null) { b2f[i * 2] = e.p46 & 255; b2f[i * 2 + 1] = (e.p46 >> 8) & 255; }
    b3[i * 2] = e.p44 & 255; b3[i * 2 + 1] = (e.p44 >> 8) & 255;
  }
  return { b7, b2, b2f, b3 };
}
export function screensRegionBytes(b2, b3, b7) {
  return {
    b7: b7.slice(JTSS_B7_TABLES[0].off, JTSS_B7_END),
    b2: b2.slice(JTSS_B2_OFF, JTSS_B2_OFF + JTSS_B2_COUNT * 2),
    b2f: b2.slice(JTSS_B2F_OFF, JTSS_B2F_OFF + JTSS_B2F_COUNT * 2),
    b3: b3.slice(JTSS_B3_OFF, JTSS_B3_OFF + JTSS_B3_COUNT * 2),
  };
}
export function setScreenField(entries, i, key, val) {
  if (!u16(val)) return false;
  const e = entries[i];
  if (!e || JTSS_KEYS.indexOf(key) < 0) return false;
  if ((key === "p54" || key === "p46") && e[key] === null) return false;
  e[key] = val;
  return true;
}
