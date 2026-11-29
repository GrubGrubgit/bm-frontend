// FQ C2: wave spawn bytecode (PRG bank 6, mapped $8000-$BFFF). Pure model.
//
// RE ground truth (device probes, all trap-free + determinism-gated):
// - Spawner = $CA0F subroutine (bank7): bytecode interpreter. Per slot it
//   stores [b0,b1,b2,b3] = [type, 0x02, age-derived, tag]; ($18) points at
//   the wave bytecode, selected via pointer table below.
// - Pointer table @ bank6 file 0x1DB3 (CPU $9DB3): 4 LE pointers
//   [$9DBB, $9DC4, $9DD5, $9DE6] = 4 wave-group entry points.
// - Groups: records of 4B [prefix, type, 0x02, age], group ends with $FF.
//   group0 (entry0 $9DBB, 2 recs): types 79/89 = wave-0 odd/even lanes.
//   groups1-3 (entries $9DC4/$9DD5/$9DE6, 4 recs each): types 7a..8f.
// - Proven dynamics (stock tape: title presses + Right@420, gameplay entry):
//   odd-type byte -> ALL odd-lane T1 b0 (79->7D: rec1,3,5,7 follow, evens
//   untouched); even-type byte -> ALL even-lane T1 b0 (89->8D); even age
//   07->FF shifts every even-lane b2 by EXACTLY -8 at f700 (signed age+8
//   init: 07+8=0F claim, FF+8=07 claim); odd age FF -> assign b2 FF.
//   Odd/even spawns do NOT read staging $04F3 live (forced 0x60/0x6D through
//   claims: no effect); $04F3 = $04FB-$DA recomputed by LCD38, always 0x79.
// - Prefix 00->F8 on group0 rec0: T1 unchanged, T2 b3 78->70 (mechanism
//   open; prefix kept editable with warning).
// - OPEN (not in v1): wave-list (bank7 $D31x, 12 lists) patch-proofs all
//   no-effect this segment (lists not read here); entries 1-3 dynamics
//   (later waves unobserved to f2200); T1/T2 split + tag semantics;
//   row tables (bank6 $32xx R1 etc: R1 patch no-effect, eliminated).
export const FQW_BANK = 6;
export const FQW_TABLE_OFF = 0x1DB3;
export const FQW_TABLE_COUNT = 4;
export const FQW_END = 0xFF;
export const FQW_PREFIXES = [0x00, 0xF8];
export const FQW_REC = 4;
export const FQW_GROUP_BOUNDS = [
  { start: 0x1DBB, end: 0x1DC3 },
  { start: 0x1DC4, end: 0x1DD4 },
  { start: 0x1DD5, end: 0x1DE5 },
  { start: 0x1DE6, end: 0x1DF6 },
];
function u8(n) { return Number.isInteger(n) && n >= 0 && n <= 255; }
export function parseWaves(bank) {
  const errors = [];
  if (!(bank instanceof Uint8Array) || bank.length !== 16384) return { ok: false, errors: ['bad-bank'] };
  const ptrs = [];
  for (let i = 0; i < FQW_TABLE_COUNT; i++) {
    const lo = bank[FQW_TABLE_OFF + i * 2], hi = bank[FQW_TABLE_OFF + i * 2 + 1];
    ptrs.push((hi << 8) | lo);
  }
  for (let i = 0; i < ptrs.length; i++) {
    const off = ptrs[i] - 0x8000;
    if (off !== FQW_GROUP_BOUNDS[i].start) errors.push('ptr' + i + ':off');
  }
  if (errors.length) return { ok: false, errors };
  const groups = [];
  for (let gi = 0; gi < FQW_TABLE_COUNT; gi++) {
    const { start, end } = FQW_GROUP_BOUNDS[gi];
    const records = [];
    let o = start;
    while (o + FQW_REC <= end + 1) {
      const prefix = bank[o], type = bank[o + 1], c2 = bank[o + 2], age = bank[o + 3];
      if (prefix === FQW_END) break;
      if (!FQW_PREFIXES.includes(prefix)) { errors.push('g' + gi + ':prefix@' + o.toString(16)); break; }
      if (c2 !== 0x02) { errors.push('g' + gi + ':c2@' + o.toString(16)); break; }
      records.push({ prefix, type, age, off: o });
      o += FQW_REC;
    }
    if (bank[o] !== FQW_END) errors.push('g' + gi + ':no-end');
    else if (o !== end) errors.push('g' + gi + ':end-off');
    groups.push({ start, end, records });
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], ptrs, groups };
}
export function serializeWaves(model) {
  const out = [];
  for (const g of model.groups) {
    for (const r of g.records) out.push(r.prefix, r.type, 0x02, r.age);
    out.push(FQW_END);
  }
  return Uint8Array.from(out);
}
export function wavesRegionBytes(bank) {
  return bank.slice(FQW_TABLE_OFF, FQW_GROUP_BOUNDS[3].end + 1);
}
export function setGroupType(groups, gi, ri, type) {
  if (!u8(type)) return false;
  const g = groups[gi];
  if (!g || !g.records[ri]) return false;
  g.records[ri].type = type;
  return true;
}
export function setGroupAge(groups, gi, ri, age) {
  if (!u8(age)) return false;
  const g = groups[gi];
  if (!g || !g.records[ri]) return false;
  g.records[ri].age = age;
  return true;
}
