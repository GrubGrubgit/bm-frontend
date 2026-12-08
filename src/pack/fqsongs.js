// FQ S6: bank-3 song structure (tracker bytecode), same-size editor model.
// RE (fq-recomp/gen/bank3.c + bank7.c; statics + dynamics 2026-12-09):
// - Song table: split lo/hi at CPU $BDAB/$BDAC, stride-2 = plain 2B-LE ptr
//   table at $BDAB, 73 entries ($BDAB-$BEA6). The DMC sample table starts
//   EXACTLY at $BE3D, so 73 is both the clean-table extent and the hard max.
// - Song select b3_L80F3 (CPU $80F3): A<<1->X, lo/hi->ZP $81/$82. Arbiter
//   b7_C3C5 (CPU $C3C5): 3 request slots ($91/$92/$93), $FF = free.
//   Dynamic proof (stock tape, title): inject $90=2 + $91=id -> next frame
//   ($81/$82) == table[id] exactly (song1: $9452), and the 5 header bytes
//   land at $0700/$0709/$0712/$071B/$0724 exactly (song1: 00 ff 88 6f 94).
//   All runs trap-free. Voice-cache pacing nuance past the header is OPEN.
// - Stream opcodes (fixed lengths, from b3_L8158 dispatch + tails):
//   <$80 voice-select +5B (6B span); $80-$F9 params +2B (3B span);
//   $FA +3B (4B span, DMC-ish dest $07EC/D/E); $FF end-of-stream
//   (enables $4015, sequencer returns). Walker reaches $FF for ALL 73
//   songs within bank bounds. Y-wrap rebase downstream of entry_8785 is OPEN
//   (walker is position-based = the logical stream; driver detail only).
// - DMC table $BE3D stride-2 LE, 53 entries (PROVISIONAL bound: walk stops at
//   first ptr outside [$8000,$C000); records are 4B -> $4010/$4011/$4012/$4013
//   per b3_L8891/L88A6/L88BD). Browser is read-only.
// - Request sites: 21 bank7 (18 immediate + LCB4F dynamic-Y + LCE72 table
//   $CE99 indexed by $04E8, semantics OPEN) + 39 bank6 (their call target
//   b6_LC3C5 is an unlifted trap stub, so bank6 sites are read-only too).
// ARCHITECTURE (S5a precedent): code immediates are baked into the wasm, so
//   request-site ids are READ-ONLY (a pack patch there would be placebo).
//   Song bytes flow through ($81),Y data reads, so staged-prg patches DO
//   take effect (S2 precedent). Edits are same-size byte swaps only.
// No engine change.
export const FQSONG_BANK = 3;
export const FQSONG_TABLE_OFF = 0x3DAB;
export const FQSONG_COUNT = 73;
export const FQSONG_LO = 0x8000;
export const FQSONG_HI = 0xC000;
export const FQSONG_BANK_LEN = 16384;
export const FQSONG_MAXSTEPS = 100000;
export const FQDMC_TABLE_OFF = 0x3E3D;
export const FQDMC_COUNT = 53;
export const FQDMC_PROVISIONAL = true;
// Request sites: {bank, cpu, kind, id}. kind: 'imm' (LDA #id, baked ->
// read-only), 'dyn' (id computed at runtime), 'tbl' (table-indexed, OPEN).
// bank6 sites call an unlifted stub -> read-only regardless.
export const FQSONG_SITES = [
  { bank: 7, cpu: 0xC26E, kind: 'imm', id: 0x02, note: 'early init' },
  { bank: 7, cpu: 0xC319, kind: 'imm', id: 0x11, note: '' },
  { bank: 7, cpu: 0xC3BF, kind: 'imm', id: 0x00, note: '' },
  { bank: 7, cpu: 0xCB4F, kind: 'dyn', id: null, note: 'id = Y from caller' },
  { bank: 7, cpu: 0xCBB8, kind: 'imm', id: 0x02, note: '' },
  { bank: 7, cpu: 0xCC63, kind: 'imm', id: 0x19, note: '' },
  { bank: 7, cpu: 0xCDCD, kind: 'imm', id: 0x01, note: '' },
  { bank: 7, cpu: 0xCE72, kind: 'tbl', id: null, note: 'A=ROM[$CE99+Y] Y=[$04E8] OPEN' },
  { bank: 7, cpu: 0xCF82, kind: 'imm', id: 0x34, note: '' },
  { bank: 7, cpu: 0xCFCC, kind: 'imm', id: 0x38, note: '' },
  { bank: 7, cpu: 0xCFD4, kind: 'imm', id: 0x38, note: '' },
  { bank: 7, cpu: 0xD023, kind: 'imm', id: 0x38, note: '' },
  { bank: 7, cpu: 0xD0D6, kind: 'imm', id: 0x34, note: '' },
  { bank: 7, cpu: 0xD0EB, kind: 'imm', id: 0x34, note: '' },
  { bank: 7, cpu: 0xD107, kind: 'imm', id: 0x34, note: '' },
  { bank: 7, cpu: 0xD139, kind: 'imm', id: 0x34, note: '' },
  { bank: 7, cpu: 0xE251, kind: 'imm', id: 0x12, note: '' },
  { bank: 7, cpu: 0xE2FA, kind: 'imm', id: 0x12, note: '' },
  { bank: 7, cpu: 0xE871, kind: 'imm', id: 0x21, note: '' },
  { bank: 7, cpu: 0xE97B, kind: 'imm', id: 0x2B, note: '' },
  { bank: 7, cpu: 0xEB4B, kind: 'imm', id: 0x1B, note: '' },
  { bank: 6, cpu: 0x8520, kind: 'imm', id: 0x16, note: 'target unlifted' },
  { bank: 6, cpu: 0x85A1, kind: 'imm', id: 0x16, note: 'target unlifted' },
  { bank: 6, cpu: 0x8638, kind: 'imm', id: 0x16, note: 'target unlifted' },
  { bank: 6, cpu: 0x8658, kind: 'imm', id: 0x28, note: 'target unlifted' },
  { bank: 6, cpu: 0x86DC, kind: 'imm', id: 0x16, note: 'target unlifted' },
  { bank: 6, cpu: 0x87B9, kind: 'imm', id: 0x16, note: 'target unlifted' },
  { bank: 6, cpu: 0x88E9, kind: 'imm', id: 0x16, note: 'target unlifted' },
  { bank: 6, cpu: 0x8909, kind: 'imm', id: 0x2D, note: 'target unlifted' },
  { bank: 6, cpu: 0x8992, kind: 'imm', id: 0x16, note: 'target unlifted' },
  { bank: 6, cpu: 0x89B2, kind: 'imm', id: 0x2D, note: 'target unlifted' },
  { bank: 6, cpu: 0x8A3F, kind: 'imm', id: 0x16, note: 'target unlifted' },
  { bank: 6, cpu: 0x8A5F, kind: 'imm', id: 0x2D, note: 'target unlifted' },
  { bank: 6, cpu: 0x8AEC, kind: 'imm', id: 0x16, note: 'target unlifted' },
  { bank: 6, cpu: 0x8B0C, kind: 'imm', id: 0x2D, note: 'target unlifted' },
  { bank: 6, cpu: 0x8C1C, kind: 'imm', id: 0x16, note: 'target unlifted' },
  { bank: 6, cpu: 0x8D19, kind: 'imm', id: 0x16, note: 'target unlifted' },
  { bank: 6, cpu: 0x8D4F, kind: 'imm', id: 0x2A, note: 'target unlifted' },
  { bank: 6, cpu: 0x8DCB, kind: 'imm', id: 0x16, note: 'target unlifted' },
  { bank: 6, cpu: 0x8E4F, kind: 'imm', id: 0x16, note: 'target unlifted' },
  { bank: 6, cpu: 0x8EFF, kind: 'imm', id: 0x16, note: 'target unlifted' },
  { bank: 6, cpu: 0x8FA5, kind: 'imm', id: 0x16, note: 'target unlifted' },
  { bank: 6, cpu: 0x90F0, kind: 'imm', id: 0x16, note: 'target unlifted' },
  { bank: 6, cpu: 0x9194, kind: 'imm', id: 0x16, note: 'target unlifted' },
  { bank: 6, cpu: 0x9220, kind: 'imm', id: 0x16, note: 'target unlifted' },
  { bank: 6, cpu: 0x92AC, kind: 'imm', id: 0x16, note: 'target unlifted' },
  { bank: 6, cpu: 0x933D, kind: 'imm', id: 0x16, note: 'target unlifted' },
  { bank: 6, cpu: 0x94E8, kind: 'imm', id: 0x1C, note: 'target unlifted' },
  { bank: 6, cpu: 0x9557, kind: 'imm', id: 0x1C, note: 'target unlifted' },
  { bank: 6, cpu: 0x95CF, kind: 'imm', id: 0x1C, note: 'target unlifted' },
  { bank: 6, cpu: 0x980D, kind: 'imm', id: 0x23, note: 'target unlifted' },
  { bank: 6, cpu: 0x9829, kind: 'imm', id: 0x23, note: 'target unlifted' },
  { bank: 6, cpu: 0x9844, kind: 'imm', id: 0x23, note: 'target unlifted' },
  { bank: 6, cpu: 0x985F, kind: 'imm', id: 0x33, note: 'target unlifted' },
  { bank: 6, cpu: 0x987E, kind: 'imm', id: 0x33, note: '$04E8 progression loop; target unlifted' },
  { bank: 6, cpu: 0x98A2, kind: 'imm', id: 0x2E, note: 'target unlifted' },
  { bank: 6, cpu: 0x98BF, kind: 'imm', id: 0x2E, note: 'target unlifted' },
  { bank: 6, cpu: 0x9B3C, kind: 'imm', id: 0x1A, note: 'target unlifted' },
  { bank: 6, cpu: 0x9C60, kind: 'imm', id: 0x17, note: 'target unlifted' },
  { bank: 6, cpu: 0xB65A, kind: 'imm', id: 0x00, note: 'target unlifted' },
];
export function songPtr(bank3, id) {
  if (!(bank3 instanceof Uint8Array) || bank3.length !== FQSONG_BANK_LEN) return -1;
  if (!(id >= 0 && id < FQSONG_COUNT && (id | 0) === id)) return -1;
  const o = FQSONG_TABLE_OFF + id * 2;
  const p = bank3[o] | (bank3[o + 1] << 8);
  if (p < FQSONG_LO || p >= FQSONG_HI) return -1;
  return p;
}
export function songWalk(bank3, id) {
  const rep = { ok: false, ops: 0, end: false, endCpu: -1, nBytes: 0 };
  const ptr = songPtr(bank3, id);
  if (ptr < 0) return rep;
  const rd = (a) => (a >= FQSONG_LO && a < FQSONG_HI) ? bank3[a - FQSONG_LO] : -1;
  let pc = ptr;
  let steps = 0;
  while (true) {
    if (++steps > FQSONG_MAXSTEPS) return rep;
    if (pc < FQSONG_LO || pc >= FQSONG_HI) return rep;
    const op = rd(pc);
    if (op < 0x80) { pc += 6; }
    else if (op === 0xFA) { pc += 4; }
    else if (op === 0xFF) { rep.end = true; pc += 1; break; }
    else { pc += 3; }
    rep.ops++;
  }
  rep.ok = true;
  rep.endCpu = pc - 1;
  rep.nBytes = pc - ptr;
  return rep;
}
export function parseSongs(bank3) {
  if (!(bank3 instanceof Uint8Array) || bank3.length !== FQSONG_BANK_LEN) return { ok: false };
  const songs = [];
  for (let id = 0; id < FQSONG_COUNT; id++) {
    const w = songWalk(bank3, id);
    if (!w.ok) return { ok: false, at: id };
    songs.push({ id: id, ptr: songPtr(bank3, id), len: w.nBytes, ops: w.ops });
  }
  return { ok: true, bank: bank3.slice(), songs: songs };
}
export function songBytes(P, id) {
  if (!P || !P.ok || !(id >= 0 && id < FQSONG_COUNT)) return null;
  const s = P.songs[id];
  return P.bank.slice(s.ptr - FQSONG_LO, s.ptr - FQSONG_LO + s.len);
}
export function setSongByte(P, id, off, val) {
  if (!P || !P.ok) return false;
  if (!(id >= 0 && id < FQSONG_COUNT && (id | 0) === id)) return false;
  if (!(val >= 0 && val <= 255 && (val | 0) === val)) return false;
  const s = P.songs[id];
  if (!(off >= 0 && off < s.len && (off | 0) === off)) return false;
  const fo = s.ptr - FQSONG_LO + off;
  const was = P.bank[fo];
  P.bank[fo] = val;
  const w = songWalk(P.bank, id);
  if (!w.ok || w.nBytes !== s.len) { P.bank[fo] = was; return 'struct'; }
  return true;
}
export function songsPatches(stockBank3, P) {
  const out = [];
  if (!P || !P.ok) return out;
  for (let id = 0; id < FQSONG_COUNT; id++) {
    const s = P.songs[id];
    const ref = stockBank3.slice(s.ptr - FQSONG_LO, s.ptr - FQSONG_LO + s.len);
    const cur = P.bank.slice(s.ptr - FQSONG_LO, s.ptr - FQSONG_LO + s.len);
    let start = -1;
    for (let i = 0; i <= s.len; i++) {
      const same = i < s.len && cur[i] === ref[i];
      if (i < s.len && !same && start < 0) start = i;
      if ((same || i === s.len) && start >= 0) {
        out.push({ bank: FQSONG_BANK, off: (s.ptr - FQSONG_LO) + start, bytes: cur.slice(start, i) });
        start = -1;
      }
    }
  }
  return out;
}
export function dmcPtr(bank3, i) {
  if (!(bank3 instanceof Uint8Array) || bank3.length !== FQSONG_BANK_LEN) return -1;
  if (!(i >= 0 && i < FQDMC_COUNT && (i | 0) === i)) return -1;
  const o = FQDMC_TABLE_OFF + i * 2;
  const p = bank3[o] | (bank3[o + 1] << 8);
  if (p < FQSONG_LO || p >= FQSONG_HI) return -1;
  return p;
}
export function dmcRecord(bank3, i) {
  const p = dmcPtr(bank3, i);
  if (p < 0 || p + 4 > FQSONG_HI) return null;
  return bank3.slice(p - FQSONG_LO, p - FQSONG_LO + 4);
}
export function referencedSongIds() {
  const out = {};
  for (const s of FQSONG_SITES) if (s.id !== null && s.id !== undefined) out[s.id] = true;
  return out;
}
