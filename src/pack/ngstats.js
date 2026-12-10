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
// NG enemy HP table (RE.md D2, DONE): PRG bank 0 file offset 0x3530,
// 48 bytes, kind-indexed (kinds 00-47). Spawn code copies table[kind] into
// the slot HP byte ($0490+X) at all 16 bank7 spawn sites (LDA $B530,Y; ROM-scan: 16x B9 30 B5, all bank7 file 0x1CAAB-0x1E288; an earlier census said 17, corrected 2026-12-09);
// sword hits decrement it by 1 (b7_LDEB3 + b7_LDF1F SBC #$01 chains) and death fires on
// borrow (b7_entry_DF3A); b7_entry_D492 tiers behavior/score on HP
// thresholds 10/5. Hits-to-kill = HP+1 (HP 0 = 1-hit kill: birds,
// boxers; barbarian kind 0x17 = 16; kinds 0x21/0x22 = 128 boss-tier).
// Kinds 44-47 read 0xFF (unused, never spawn); kinds 48-49 have no entry
// (their bytes are D1's first two damage bytes, never read as HP).
// Live-confirmed: stage-1-1 spawns kinds 03/09/04/13 all with HP 0.
export const NGHP_BANK = 0;
export const NGHP_OFF = 0x3530;
export const NGHP_COUNT = 48;
export function parseHp(bank0) {
  const errors = [];
  if (!(bank0 instanceof Uint8Array) || bank0.length !== 16384) {
    errors.push("bank0:need-16K");
    return { ok: false, values: null, errors };
  }
  const values = Array.from(bank0.slice(NGHP_OFF, NGHP_OFF + NGHP_COUNT));
  if (values.length !== NGHP_COUNT) {
    errors.push("table:short");
    return { ok: false, values: null, errors };
  }
  return { ok: true, values, errors };
}
export function serializeHp(values) {
  if (!Array.isArray(values) || values.length !== NGHP_COUNT) throw new Error("hp:count");
  const o = new Uint8Array(NGHP_COUNT);
  for (let i = 0; i < NGHP_COUNT; i++) {
    const v = values[i] | 0;
    if (v < 0 || v > 255) throw new Error("hp:range:" + i);
    o[i] = v;
  }
  return o;
}
// Stock uses 0/2/16/32/128/255; any byte is data-safe (copied to slot RAM,
// decremented, never executed).
export function isSafeHpValue(v) {
  return Number.isInteger(v) && v >= 0 && v <= 255;
}

// NG enemy defense/threshold table (RE.md D5, WIRED): PRG bank 0 file
// offset 0x3400, 48 bytes, kind-indexed (kinds 00-47). Hit resolution
// (b7_LDE9E) reads table[kind] alongside $8A in its SBC chain; stock values
// are $04-$28 (e.g. kind0=$18, kind3=$10, kind7=$28). Same 48 bytes double
// as 24 LE RAM pointers via b7_LF0F3 (Y=A<<1 -> $B400+Y/Y+1 into $2B/$2C:
// actor structs, e.g. $1818/$1018) - that runtime-struct view is NOT
// editor data (only the defense bytes are). Base == Redux (no tune there).
// Any byte value is data-safe (compared, never executed).
export const NGDEF_BANK = 0;
export const NGDEF_OFF = 0x3400;
export const NGDEF_COUNT = 48;
export function parseDefense(bank0) {
  const errors = [];
  if (!(bank0 instanceof Uint8Array) || bank0.length !== 16384) {
    errors.push("bank0:need-16K");
    return { ok: false, values: null, errors };
  }
  const values = Array.from(bank0.slice(NGDEF_OFF, NGDEF_OFF + NGDEF_COUNT));
  if (values.length !== NGDEF_COUNT) {
    errors.push("table:short");
    return { ok: false, values: null, errors };
  }
  return { ok: true, values, errors };
}
export function serializeDefense(values) {
  if (!Array.isArray(values) || values.length !== NGDEF_COUNT) throw new Error("def:count");
  const o = new Uint8Array(NGDEF_COUNT);
  for (let i = 0; i < NGDEF_COUNT; i++) {
    const v = values[i] | 0;
    if (v < 0 || v > 255) throw new Error("def:range:" + i);
    o[i] = v;
  }
  return o;
}
export function isSafeDefenseValue(v) {
  return Number.isInteger(v) && v >= 0 && v <= 255;
}

// ---- NG live stats map (v2: engine hooks, NOT ROM patches) ----
// The D1/D2/D5 editors above patch bank-0 ROM bytes (both engines honor
// them: mesen rebuilds the ROM, wasm stages the patched banks). The live
// map below drives the wasm-only sticky overrides instead (tools/ng_vendor.py
// hooks + src/core/ng_api.c globals, applied at spawn by host.js from
// pack.custom.stats.ng): per-kind HP/damage overrides + a sword-damage
// knob. Stock defaults (empty map) read the tables => bit-identical boots
// on EITHER base ROM (stock or Redux: overrides replace whatever the
// table holds). Pack shape (overlay.js checkStats):
//   { ng: { sword: 1..16, kinds: { "K": { hp: 0..255, dmg: 0..255 } } } }
// Kind keys are decimal strings "0"-"49". Omit a field (or the whole kind)
// for stock. Values are data-safe (subtracted/copied, never executed).
export const NGKIND_N = 50;
export const NGSWORD_MIN = 1;
export const NGSWORD_MAX = 16;
export function ngKindKeyOk(k) {
  return typeof k === "string" && /^\d+$/.test(k) && +k >= 0 && +k < NGKIND_N;
}
export function ngStatsDocVals(kinds, sword) {
  const o = {};
  const ko = {};
  for (const k of Object.keys(kinds || {})) {
    if (!ngKindKeyOk(k)) continue;
    const kv = kinds[k] || {};
    const entry = {};
    if (kv.hp !== undefined && Number.isInteger(kv.hp) && kv.hp >= 0 && kv.hp <= 255) entry.hp = kv.hp | 0;
    if (kv.dmg !== undefined && Number.isInteger(kv.dmg) && kv.dmg >= 0 && kv.dmg <= 255) entry.dmg = kv.dmg | 0;
    if (Object.keys(entry).length) ko[k] = entry;
  }
  if (Object.keys(ko).length) o.kinds = ko;
  if (sword !== undefined && Number.isInteger(sword) && sword >= NGSWORD_MIN && sword <= NGSWORD_MAX && sword !== NGSWORD_MIN) o.sword = sword | 0;
  return o;
}
