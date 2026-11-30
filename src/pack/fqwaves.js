// FQ C2: wave spawn bytecode (PRG bank 6, mapped $8000-$BFFF) + wave-list
// entries (PRG bank 7, CPU $D41B). Pure model.
//
// RE ground truth (device probes, all trap-free + determinism-gated):
// - Spawner = $CA0F subroutine (bank7): bytecode interpreter. Per slot it
//   stores [b0,b1,b2,b3] = [type, 0x02, xpos, tag]; ($18) points at the
//   wave bytecode, selected via pointer table below.
// - Pointer table @ bank6 file 0x1DB3 (CPU $9DB3): 4 LE pointers
//   [$9DBB, $9DC4, $9DD5, $9DE6] = 4 wave-group entry points.
// - Groups: records of 4B [prefix, type, 0x02, age], group ends with $FF.
//   group0 (entry $9DBB, 2 recs): types 79/89 = wave-0 odd/even lanes.
//   groups1-3 (entries $9DC4/$9DD5/$9DE6, 4 recs each): types 7a..8f.
// - Proven dynamics (stock tape: title presses at 60/200/400, Right held
//   from 420, gameplay entry ~f390-455, T1 claims from f527, read at
//   f700 (even frames: b3 blink phase f4)):
//   odd-type byte -> ALL odd-lane T1 b0 (79->7D, evens kept); even-type
//   byte -> ALL even-lane b0 (89->8D, odds kept); even age 07->FF shifts
//   every even-lane b2 by EXACTLY -8 at f700 (signed age+8 init:
//   07+8=0F claim, FF+8=07 claim); prefix 00->F8 on group0 rec0: T1
//   unchanged, T2 b3 78->70 on odd lanes (mechanism: frozen tag, below).
//   Odd/even spawns do NOT read staging $04F3 live (forced 0x60/0x6D
//   through claims: no effect); $04F3 = $04FB-$DA recomputed by LCD38,
//   always 0x79.
// - Wave-list entries: bank7 file 0x141B (CPU $D41B), 9 bytes, indexed by
//   ZP $04F7 (reads 0-7 observed f690-900; entry 8 never read live;
//   cycles via LCCE7: $04F7++, reset at 8). Per wave-tick:
//   $04F5 = ROM[$D41B+$04F7] + $1B ($1B = 0 in this segment, exact every
//   phase). Stock bytes [01,01,01,00,02,02,02,00,00]. Patch D41B[1..3] to
//   0x57 -> $04F5 = 0x57 exactly when $04F7 in {1,2,3}, stock-identical
//   otherwise (trap-free, determinism x2). Entries 1-3 proven live.
// - T1/T2 split = PARITY-PHASE PING-PONG (not two waves): even NMI frames
//   render T2 slots as the 9-10 OAM enemy sprites (x = slot b2, y = 0x78
//   row, tile = slot type 89/79, attr const); odd frames render T1 slots
//   (x exact both parities). b2 = X position (~-1/f flight with holds).
//   T1 fills forward f500-900, T2 reverse f480-720; both stable f900-1560;
//   slots recycle after f900 (T1 rec0/1 swap by f1200). NMI wall ~f1600+
//   (no marks past f1560; later waves unobserved).
// - b3 TAG (per occupied slot, every frame): 0xF4 when shown-phase,
//   0x78 when hidden-phase... precisely: b3 = 0xF4 iff (frame + b2) is
//   odd, else 0x78 (212/212 over 53 frames on T1 rec0-1 + T2 rec6-7;
//   35/36 full-table; 1 miss = T1 rec8 f701). T1 shows odd frames, T2
//   even frames. Coverage: T1 recs 0-7 + all T2 recs blink; T1 recs 8-10
//   frozen at F4 across f700-712 (occupied rec8 renders; stale tag).
//   A 12th slot lives at 713-716: [121, 2, b2, b3], rendered BOTH parities
//   (even OAM x = b2, odd OAM x = b2-1, tile = b0, y = 0x78 row) with its
//   own parity tag (b3 = 0x18 even frames, 0xF4 odd frames), NOT the blink
//   rule (mechanism open). Even OAM = 9 occupied T2 slots + slot11;
//   odd OAM = 9 occupied T1 slots + slot11-1.
//   Empty T1 slots read F4, empty T2 slots stale. Tag never reaches OAM
//   (sprite attr const 02); internal flicker-phase tag.
//   Prefix F8 on the odd-lane driver record kills odd-lane EMISSION on
//   BOTH parities (10 -> 5 even-lane-only OAM sprites; slot11 (odd type)
//   suppressed too, determinism x2) and stamps 0x70 on the RENDERING
//   table even lanes (T2 on even frames, T1 on odd frames). Non-rendering
//   table stock-identical, odd-lane tags stock-identical everywhere.
//   So 0x70 is a squelch mark, not a never-emit tag (even lanes emit
//   with 0x70 under F8). Rec8 stale-F4 exempt from the stamp.
//   Claim-writer INDIRECT (no STA to $239-$264/$2A5-$2D0 in lift or combined TU; likely ($xx),Y).
// - Group-select chain (static lift decode): LCCCA ($10)=$04F0,
//   ($16)=$D43F ($D613 iff $015B!=0; BEQ CCDD skips when $015B==0); CC83 ($10)=$04F0,
//   ($16)=ROM[$D2D9/$D2DD+$04F6]-pair; CE34 ($10)=$04F5;
//   CA0F: Y = 2*[($10)+5], ($18) = [($16)+Y] (bytecode ptr).
//   LCEAF gate: ROM[$CEEB+($04F0-$D0)] != 0 -> JSR CA0F. $04F0 = 0 here.
// - UPDATE 2026-11-30: wave-list entries 0/4-7 PROVEN live (0x57 rule exact, trap-free x2);
//   entry 8 never read live (patch vacuously safe); $04F7 cycles 0-7 with wrap
//   (f1200=7 -> f1600=2); $04F0/$04F6 const 0 (D423 INC never advances live);
//   $CEEB table bytes [01,00,01,00...] pinned; $D300 = BE list D339/D34A/...;
//   D423+80 bytes 40 00 09 2c... pinned (overwrite path mystery stands);
//   row tables eliminated (R1 no-effect).
//
// SAFE-VALUE RULES (device probes, all trap-free + determinism-gated unless noted):
// - type (group record byte1): ANY u8 safe (15 values probed 00/02/78/79/7A/7D/7F/
//   80/88/89/8D/8F/90/F4/FF). Lane is RECORD position, not value parity: g0r0
//   (odd-lane driver) fills ALL odd-lane T1 b0 with the patched value (even 0x80
//   lands in odd lanes); evens untouched. Slot b0 = type, rendered as OAM tile.
// - age (byte3): ANY u8 safe (00/01/07/08/F7/FE/FF probed). Spawn-X shift via
//   age+8 claim init (07+8=0F claim, FF+8=07 claim); per-lane flight holds apply.
// - prefix (byte0): parse+editor accept {00,F8} only. Boot-tolerated others with
//   squelch semantics (all trap-free): 00 normal (10/10 OAM); nonzero sampled
//   (01/08/80/F0/F8) squelches odd-lane emission on both parities (5 even-lane
//   sprites), T1 unchanged, even-lane T2 tags stamped (0x70 under F8, 0x80
//   under 08); FF kills ALL emission (0/0 OAM). So bit3 set squelches; FF is a
//   total kill. Non-{00,F8} values are NOT editor-supported (parse refuses).
// - wave-list entries: value-driven selection, SAFE SET PINNED. Selector model
//   (LCEAF live path): ($16)=$D613 pointer table, Y=2*v (8-bit), next bytecode
//   ($18)=LE16[$D613+2v] (bank7 file 0x1613+2v). 24 group-bytecode programs (stride 0x25):
//   v=00-17 -> D643..D97A. Programs 0-11 ALL safe (every value probed).
//   Programs 12-23: EVEN (12/14/16/18/20/22) HANG the game hard (no NMI edges,
//   no trap -- the worst failure mode); ODD (13/15/17/19/21/23) safe.
//   v>=0x18: wild pointers into bytecode/data. Probed: 1A->$2C08 HANG;
//   20/40/57($0000!)/80(=D643, Y-wraps to 0)/FF safe. Untested wild values are
//   REFUSED (fail-closed) except the 5 proven. Entry 8 never read live, so any
//   value there is vacuously safe, but the same rule applies (uniformity).
//   Hang is index-independent (0x10 hangs on entry 1 and entry 5).
// WAVE SELECTION (static lift decode + live census f700):
// - Advance: LCCE7 divider ($04FE counts to 6, $04F7++ 1..7, wraps 8->0;
//   $04F7==0 skips); $04F5 = list[$04F7] + 3*$04F6 (LCEAF recompute, $1B=$04F6*3).
// - Gate: ROM[$CEEB+($04F0-$D0)] != 0 -> JSR CA0F (index 0x30 live here).
// - Spawner CA0F/CA2A: ($10)-table byte5 -> Y=2*byte -> ($18)=[($16)+Y] ->
//   per-record 4B bytecode [b0=byte+$12, b1=byte, b2=byte^$1B, b3=byte+$14]
//   into $0200+X slots; $FF byte ends the group (matches group $FF ends).
// - ($16) tables: $D613 (LCEAF live path, 24 group-bytecode programs above); $D43F (LCCCA path,
//   12 entries D457..D5F2, [$015B]==0 selects); $D99F (CE34/LCE4E path).
//   ($10)=$04F0 (pointer at the $04F0 RAM table) in every setup.
// - Later waves: $04F0>=0x80 path (LCD0B) re-derives $04F5=D423[($04F0-$80)]+
//   $0C+$1B and auto-increments $04F0 per tick; $04F6 inits {0,1,2,3} select
//   the wave set ($1B=3*$04F6). Live here: $04F6=$04F0=0 (early waves).
// - R2 CONCLUDED 2026-11-30 (forced-D613 probe, combined.c-only, -O0,
//   trap-free to 800 walls both runs): ($16)=D613 forced at CCE7 + byte5
//   12/13 at CA0F (CC path only, 366 calls each). Interpreter mechanics
//   IDENTICAL: 10 CA2A (9 recs + FF) / 9 CA35 / 1 clean CA0E per call;
//   slot payloads differ only in the b3 column (idx12
//   FF,FF,00,00,06,06,08,08,F9 vs idx13 FD,FD,FF,00,04,04,07,08,F6;
//   slots are [b0+$12,b1,b2^$1B,b3+$14]). Verdict: spawner terminates
//   cleanly for both; the even hang is DOWNSTREAM and needs natural
//   late-game D613 context ($015B!=0, never live on current tapes;
//   CC-path forcing reaches wall 801 with no stall). Fail-closed rule
//   (even>=12 refused) stands. Blobs pack contiguously (D7E7 len 37,
//   next D80C immediately after). Method note: ROM CODE patches cannot
//   affect lifted execution (control flow is compiled C); DATA reads only.
// - ($16)-path provenance (800-wall stock census, 2187 CA0F calls):
//   CC CDBA to D43F 366x (byte5 in 0,1,2); D29F to D2F9 366x; EAC0 to
//   bank4 LA70D (p10=0156,p16=A838) 196x; bank6 8572-chain (p10=03XX,
//   p16=9DB3) 1259x. ($16) never D613 on stock. Sites: 24 bank4 +
//   9 bank5 + 11 bank6.
// - OPEN: ($16)=$9DB3 group-table + ($10)=$0340 in one live census
//   (post-spawn scratch vs D1C3 derivation, unresolved); $D300 reader;
//   claim-writer (indirect); which ($16)-path serves bank6 groups 1-3
//   (never selected live); natural-path even-hang loop site (needs tape).
// Editable units (editor fqc2): wave groups [prefix,type,age] + wave-list
// entries (bank7 table below). Tag bytes are NOT editable (spawner-driven).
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
export const FQW_LIST_BANK = 7;
export const FQW_LIST_OFF = 0x141B;
export const FQW_LIST_COUNT = 9;
// Wave-select routine table (bank7 file offsets, CPU $D613+Y): 24 group-bytecode programs.
export const FQW_ROUTINE_TABLE_OFF = 0x1613;
export const FQW_ROUTINE_COUNT = 24;
// Proven-hang list values (hard freeze, no trap). Value-driven, index-free.
export const FQW_UNSAFE_LIST = [0x0C, 0x0E, 0x10, 0x12, 0x14, 0x16];
// Probed-safe wild values (v>=0x18, outside the 24-routine table).
export const FQW_PROVEN_WILD = [0x20, 0x40, 0x57, 0x80, 0xFF];
// Routine pointer for a list value from bank7 bytes (Y=2v 8-bit wrap).
export function fqwRoutinePtr(bank7, v) {
  if (!(bank7 instanceof Uint8Array) || bank7.length !== 16384) return null;
  if (!Number.isInteger(v) || v < 0 || v > 255) return null;
  const o = FQW_ROUTINE_TABLE_OFF + ((2 * v) & 0xFF);
  return (bank7[o + 1] << 8) | bank7[o];
}
// Safe-value rule for wave-list entries: proven-safe only (fail-closed).
export function isSafeListValue(v) {
  if (!Number.isInteger(v) || v < 0 || v > 255) return false;
  if (FQW_UNSAFE_LIST.includes(v)) return false;
  if (v < FQW_ROUTINE_COUNT) return (v & 1) === 1 || v < 12;
  return FQW_PROVEN_WILD.includes(v);
}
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
export function parseWaveList(bank) {
  if (!(bank instanceof Uint8Array) || bank.length !== 16384) return { ok: false, errors: ["bad-bank"] };
  const entries = Array.from(bank.slice(FQW_LIST_OFF, FQW_LIST_OFF + FQW_LIST_COUNT));
  return { ok: true, errors: [], entries };
}
export function serializeWaveList(entries) {
  return Uint8Array.from(entries);
}
export function setListEntry(entries, i, val) {
  if (!u8(val)) return false;
  if (i < 0 || i >= FQW_LIST_COUNT) return false;
  if (!isSafeListValue(val)) return false;
  entries[i] = val;
  return true;
}
