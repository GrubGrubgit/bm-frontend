// src/pack/cv2stats.js -- CV2 enemy HP/damage model (RE, live-pinned).
//
// RE ground truth (probe2 combined_390.c TU + native runs, Dec 2026):
// - Spawn HP (b1_L810D/813A/8145): HP byte = 2nd spawn-record byte -> $93
//   -> $4C2+X, DOUBLED (ASL) unless type in {21,22,25,28,2D,30,34} or
//   $30==1. Live: T17 rec 01 -> HP 02 ($82=01 $30=00, doubled).
//   Per-type HP across areas still needs spawn-table crawl (area/room/sub).
// - Whip damage (b1_L898E/89AA, bank1 ROM): $8BE2 = 8B indexed by $434
//   whip level (8C72 level-up unobserved live). Whip (type 3) uses full;
//   types {2,5,6} use it halved (LSR). Types {2,3,5,6} divert to this table,
//   others use $8BE7[type] (DMG1 path). Live flame T09 -> dmg 1.
// - Hit resolution (b1_L8A0E-8A68): position overlap -> type dispatch:
//   $42/$44 -> 8972 (become $49), $47 -> 8AA6 ($4D), $07 -> 92CD (boss,
//   unobserved), else $4C2[Y] -= $0B: borrow/zero -> 8945 KILL (type $36
//   spark), nonzero -> 8A91 SURV (flash $4F8=$20). Live flame kill:
//   17907 HP02->01 SURV + 17939 HP01->00 KILL (T17 slot 06, dmg 01).
// - Contact damage (b1_L8817-D356): type>>1 -> $8BB7 nibble (odd/even by
//   type bit0), indirect via $8BF1[$8B]-pointer + nibble -> $08;
//   D356: $80 = max($80-$08, 0). Live T17: $08=08, Simon 0x38->0x30->0x28.
//   $197 nonzero skips; $4F8 nonzero skips (whip active = no touch).
// - EXP (b7 D4F7/D504/LD518, pickup-driven, NOT kill-driven): D504 orb
//   value A from [($D5A9+($30<<1))+($50>>1)], E373 gate; D518 CMP A,$8B:
//   award only if A>$8B; award $46/$47 += $93 (16-bit via DEDE); D53A if
//   $8B>=6 -> $46=$47=0. Caller b1_L8776 (hearts $49 + 8860 cap + D4F7).
//   Live orb 8C -> hearts 4 + exp 3 (PICKUP A=04 Y=03 T=37 -> D4F7 Y=03
//   $93=03 -> D518 A=01 s8B=00 exp0000 -> EXP-LOW $46 00->03; NMI exp
//   0000->0003 hearts 0000->0004 at 17975, 36 walls after 17939 kill).
// - Whip (b3 892B/DB55/TFF): B-edge -> 892B -> 8938 ($3D8=4) -> DB55
//   (init, wl=$434) -> TFF entity slot 01 at Simon (e.g. 17896 X9089 vs
//   Simon 8089). Lasts 20 walls ($3D8=4, WDC86 clears $390->$3D8=0 at +20)
//   or 9 walls if hurt cancels (17905 contact: TFF gone, Simon knockback
//   89->86, hp 28->20). Hit tests every 32 walls (17907/17939, H8A0E X=03
//   flame vs Y=06); whip whiffs (Y up 70 vs enemy down A0, or timing +3).
//   $390==9 (894B/8957) is Up-whip, not normal whip; $390==2/5 (89BC/89CA)
//   never fires ($390=00/01). DMG2 (whip table) kill still OPEN.
// Tables below are bank1 ROM bytes (PRG bank 1, 16KB, CPU $8000-$BFFF).
// Pure model; any byte value is data-safe (subtracted/copied, never exec).
export const CV2WHIP_BANK = 1;
export const CV2WHIP_OFF = 0x0BE2;
export const CV2WHIP_COUNT = 8;
export const CV2WHIP_STOCK = [0x01, 0x02, 0x04, 0x08, 0x0f, 0x01, 0x02, 0x04];
export const CV2SUB_BANK = 1;
export const CV2SUB_OFF = 0x0BE7;
export const CV2SUB_COUNT = 10;
export const CV2SUB_STOCK = [0x01, 0x02, 0x04, 0x08, 0x01, 0x04, 0x04, 0x01, 0x01, 0x01];
export const CV2TOUCH_BANK = 1;
export const CV2TOUCH_OFF = 0x0BB7;
export const CV2TOUCH_COUNT = 32;
export const CV2TOUCH_STOCK = [0x00, 0x11, 0x12, 0x21, 0x00, 0x10, 0x11, 0x13, 0x11, 0x11, 0x43, 0x31, 0x11, 0x12, 0x12, 0x11, 0x31, 0x11, 0x14, 0x10, 0x21, 0x11, 0x11, 0x11, 0x11, 0x21, 0x11, 0x11, 0x13, 0x44, 0x11, 0x34];
export const CV2TPTR_BANK = 1;
export const CV2TPTR_OFF = 0x0BF1;
export const CV2TPTR_COUNT = 32;
export const CV2TYPEPTR_BANK = 1;
export const CV2TYPEPTR_OFF = 0x0AC0;
export const CV2TYPEPTR_COUNT = 64;
export const CV2HBX_BANK = 1;
export const CV2HBX_OFF = 0x0B7E;
export const CV2HBX_COUNT = 16;
export const CV2HBY_BANK = 1;
export const CV2HBY_OFF = 0x0B80;
export const CV2HBY_COUNT = 16;
// Spawn-HP doubling exceptions (no ASL) + $30==1 (area/stage) skips doubling.
export const CV2_NODBL_TYPES = [0x21, 0x22, 0x25, 0x28, 0x2D, 0x30, 0x34];
export function cv2Doubles(type, s30) {
  if ((s30 | 0) === 1) return false;
  return !CV2_NODBL_TYPES.includes(type | 0);
}
function parseBank(bank1, off, count) {
  const errors = [];
  if (!(bank1 instanceof Uint8Array) || bank1.length !== 16384) {
    errors.push('bank1:need-16K');
    return { ok: false, values: null, errors };
  }
  const values = Array.from(bank1.slice(off, off + count));
  if (values.length !== count) {
    errors.push('table:short');
    return { ok: false, values: null, errors };
  }
  return { ok: true, values, errors };
}
function serializeVals(values, count, tag) {
  if (!Array.isArray(values) || values.length !== count) throw new Error(tag + ':count');
  const o = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const v = values[i] | 0;
    if (v < 0 || v > 255) throw new Error(tag + ':range:' + i);
    o[i] = v;
  }
  return o;
}
export function parseWhip(bank1) { return parseBank(bank1, CV2WHIP_OFF, CV2WHIP_COUNT); }
export function serializeWhip(v) { return serializeVals(v, CV2WHIP_COUNT, 'whip'); }
export function parseSub(bank1) { return parseBank(bank1, CV2SUB_OFF, CV2SUB_COUNT); }
export function serializeSub(v) { return serializeVals(v, CV2SUB_COUNT, 'sub'); }
export function parseTouch(bank1) { return parseBank(bank1, CV2TOUCH_OFF, CV2TOUCH_COUNT); }
export function serializeTouch(v) { return serializeVals(v, CV2TOUCH_COUNT, 'touch'); }
export function isSafeByte(v) { return Number.isInteger(v) && v >= 0 && v <= 255; }
// Live-override doc shape (wasm-only sticky overrides, like ngstats v2;
// vendor hooks wired (cv2_vendor.py H-HP/H-33/H-WHIP/H-SUB/H-T88/H-NIB/H-DMG).
// Pack shape (overlay.js checkStats when wired):
//   { cv2: { whip: [8B], sub: [10B], touch: [32B] } }
// Omit a table for stock. Values data-safe (subtracted/copied).
// ---- CV2 editor support: ROM table patches + live kinds map ----
// Sweep Dec-13, 47 spawns over 15 tapes: T03 x11 (s30 02, r93 01, HP 02),
// T13 x14 (s30 02, r93 02, HP 04), T17 x22 (s30 00, r93 01, HP 02).
// Every HP equals 2x r93: doubling holds, no exception type seen live,
// no s30 01 seen. doorw1 tape died on VECUNK C5FF (open vec gap, not model).
// Tables travel as ROM patches (both engines stage patched banks).
// Live kinds (spawn HP + contact damage per type) have no ROM bytes:
// wasm-only sticky overrides via cv2_kind_set and cv2_touch_set.
// Pack shape (overlay.js checkStats cv2): { kinds: { "23": { hp, touch } } }.
export const CV2KIND_N = 64;
export function cv2KindKeyOk(k) {
  if (typeof k !== "string") return false;
  if (k.length === 0 || k.length > 2) return false;
  var n = 0;
  for (var i = 0; i < k.length; i++) {
    var c = k.charCodeAt(i);
    if (c < 48 || c > 57) return false;
    n = n * 10 + (c - 48);
  }
  if (n < 0 || n >= 64) return false;
  return true;
}
export function cv2StatsDocVals(kinds) {
  const o = {};
  const ko = {};
  const src = kinds || {};
  const keys = Object.keys(src);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    if (!cv2KindKeyOk(k)) continue;
    var kv = src[k] || {};
    var entry = {};
    if (kv.hp !== undefined && Number.isInteger(kv.hp) && kv.hp >= 0 && kv.hp <= 255) entry.hp = kv.hp | 0;
    if (kv.touch !== undefined && Number.isInteger(kv.touch) && kv.touch >= 0 && kv.touch <= 255) entry.touch = kv.touch | 0;
    if (Object.keys(entry).length) ko[k] = entry;
  }
  if (Object.keys(ko).length) o.kinds = ko;
  return o;
}
export function cv2StatKnobs() {
  return [
    { key: "whip", label: "whip damage by level, 8 bytes", def: "stock", min: 0, max: 255, effect: "rom", note: "bank1 0BE2 indexed by level 434, patch only, both engines read patched ROM" },
    { key: "sub", label: "subweapon damage by type, 10 bytes", def: "stock", min: 0, max: 255, effect: "rom", note: "bank1 0BE7 indexed by weapon type, patch only" },
    { key: "touch", label: "touch damage nibble bytes, 32 bytes", def: "stock", min: 0, max: 255, effect: "rom", note: "bank1 0BB7, patch only" },
    { key: "hp", label: "spawn HP per type, live", def: "stock", min: 0, max: 255, effect: "live", note: "wasm cv2_kind_set, final HP byte after doubling, no ROM bytes, wasm only" },
    { key: "touchlive", label: "contact damage per type, live", def: "stock", min: 0, max: 255, effect: "live", note: "wasm cv2_touch_set, final damage byte after table lookup, no ROM bytes, wasm only" },
  ];
}
export function cv2StatRowDescs() {
  const rows = [];
  var i = 0;
  for (i = 0; i < CV2WHIP_COUNT; i++) rows.push({ tab: "whip", idx: i, stock: CV2WHIP_STOCK[i], note: "whip level " + i });
  for (i = 0; i < CV2SUB_COUNT; i++) rows.push({ tab: "sub", idx: i, stock: CV2SUB_STOCK[i], note: "sub type " + i });
  for (i = 0; i < CV2TOUCH_COUNT; i++) rows.push({ tab: "touch", idx: i, stock: CV2TOUCH_STOCK[i], note: "touch byte " + i });
  return rows;
}
export function cv2StatsPatches(stockBank1, edited) {
  const out = [];
  if (!(stockBank1 instanceof Uint8Array) || stockBank1.length !== 16384) return out;
  const e = edited || {};
  pushTable(e.whip, CV2WHIP_COUNT, CV2WHIP_OFF, CV2WHIP_STOCK);
  pushTable(e.sub, CV2SUB_COUNT, CV2SUB_OFF, CV2SUB_STOCK);
  pushTable(e.touch, CV2TOUCH_COUNT, CV2TOUCH_OFF, CV2TOUCH_STOCK);
  return out;
  function pushTable(arr, count, off, stock) {
    if (!Array.isArray(arr) || arr.length !== count) return;
    for (var i = 0; i < count; i++) {
      var v = arr[i] | 0;
      if (v < 0 || v > 255 || v === stock[i]) continue;
      if (stockBank1[off + i] !== stock[i]) continue;
      out.push({ bank: 1, off: off + i, bytes: Uint8Array.from([v & 255]) });
    }
  }
}
