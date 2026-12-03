// NG enemy damage table (RE.md D1, DONE): PRG bank 0 file offset 0x3560,
// 50 bytes, kind-indexed (kinds 00-49). Kinds 00-43 deal 01/02/03 damage;
// kinds 44-49 read 0xFF (unused: those LC195 entries ARE the boxer action
// routines, never table-looked-up). Redux changes kind 0x0B (bird) 03->01.
// Same 1-byte overlay mechanism as the Redux tune itself. Pure model;
// any byte value is data-safe (subtracted from HP, never executed).
export const NGDMG_BANK = 0;
export const NGDMG_OFF = 0x3560;
export const NGDMG_COUNT = 50;
// Kind names verified against the LC195 kindmap + RE census. Unlisted
// kinds render as "kind NN".
const NG_KIND_NAMES = {
  0: "boxer", 11: "bird", 17: "barbarian", 23: "barbarian", 43: "leave",
  44: "boxer", 45: "boxer", 46: "boxer", 47: "boxer", 48: "boxer", 49: "boxer",
};
export function ngKindLabel(k) {
  const n = NG_KIND_NAMES[k | 0];
  return n ? n : ("kind " + (k | 0));
}
export function parseDamage(bank0) {
  const errors = [];
  if (!(bank0 instanceof Uint8Array) || bank0.length !== 16384) {
    errors.push("bank0:need-16K");
    return { ok: false, values: null, errors };
  }
  const values = Array.from(bank0.slice(NGDMG_OFF, NGDMG_OFF + NGDMG_COUNT));
  if (values.length !== NGDMG_COUNT) {
    errors.push("table:short");
    return { ok: false, values: null, errors };
  }
  return { ok: true, values, errors };
}
export function serializeDamage(values) {
  if (!Array.isArray(values) || values.length !== NGDMG_COUNT) throw new Error("damage:count");
  const o = new Uint8Array(NGDMG_COUNT);
  for (let i = 0; i < NGDMG_COUNT; i++) {
    const v = values[i] | 0;
    if (v < 0 || v > 255) throw new Error("damage:range:" + i);
    o[i] = v;
  }
  return o;
}
// Stock ROM uses 1-3; any byte is data-safe (subtracted from HP, never code).
export function isSafeDamageValue(v) {
  return Number.isInteger(v) && v >= 0 && v <= 255;
}
