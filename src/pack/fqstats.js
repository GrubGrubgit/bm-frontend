// src/pack/fqstats.js -- FQ enemy spawn-HP / slot-HP model (EDITABLE v2).
//
// RE ground truth (device, static census + native/FQ-TU reads + live probes):
// - Enemy spawn HP is staged through zp $11: 156x `LDA #imm / STA $11`
//   sites: b4 49x03 + 1x01, b5 8x03 + 1x01, b6 71x03 + 8xFF, b7 14x04 +
//   3x01 + 1x00. Values read as HP classes: 1 = weak, 3 = standard,
//   4 = tough (fixed-bank helper idiom, $10=$F0 staging), 255 = boss-tier,
//   0 = single inert site (b7 1EC0).
// - Chain: $11 is stored into enemy slots by 6x `STA $030D,Y` fill routines
//   (all bank6: 1428/147E/14C8/1521/1590/1608, each reading LDA $11 just
//   before), read back by 37x `LDA $030D,X`, and decremented by 6x
//   `DEC $030D,X` damage sites (bank6: 0674/0878/0F43/11B8/16E0/17CD):
//   every hit deals 1. Live FQ gameplay uses this chain.
// - The static recomp bakes spawn immediates into wasm, so ROM-overlay bytes
//   alone cannot change them. The vendor rewrite (tools/fq_vendor.py) turns
//   each LIFTED spawn LDA into A = fq_site_hp(BANK, LDAREL, STOCK) + each
//   damage DEC into an fq_enemy_dmg loop (stock defaults => bit-identical).
//   143/156 spawn sites are lifted (keyed by ROM LDA offset); 13 are
//   unlifted (ROMONLY below: real bytes for Mesen/HW/future lifts, but the
//   current TU never reads them).
// - WHY PER-SITE (not per-class): FQ reuses HP bytes as enemy state at some
//   sites. Class-wide changes crashed the spawn state machine at specific
//   values on the walk-run (std HP 7 @f584, 9 @f609, 64 @f542: runaway
//   CA2A/CA35 copy loop => wasm stack overflow), while 4/5/6/8/10/16 were
//   fine. Per-site edits with stock defaults are safe by construction; a
//   user editing one enemy only affects that spawn. Live-proven: site
//   (6,0x1B0F) 3->6 diverges the $11 trace exactly at that site's fire
//   frame, det x2, trap-free.
// - Damage knob (fq_enemy_dmg, default 1 = stock single DEC): stock parity
//   trap-free det x2 pinned on $11 + $030D (walk-tape R/U: enemy HP $030D
//   identical for dmg 1/3/6, so the 6x DEC hook never fires here). A-hold
//   (cf5c_a: Right+A 600-1500 then A, 1600f) and hunt-tape 6000f (varied
//   dirs + A combos: $030D frozen, $236 2->0 by f4000, $11 3->1) also give
//   dmg1/6-identical slots. Full-route TAS replay (BizHawk TAS pads,
//   TU-native, f0-70000, 1400 samples): stock vs dmg6 ZERO divergence
//   (zones/modes/$11/$4E5/$E1/$236/slots identical, trap-free) -- the 6
//   hooked DEC $030D,X NEVER fire even in heavy combat (forest corridor
//   zone 0x50+/0x70+, 5 player deaths). Enemy kills/despawns on this route
//   go through slot STA refills ($E1/$236 are wave/state, not bullet HP).
//   Hook is live-ready (statically pinned x6 in TU); a player-bullet-hit
//   encounter on a $030D-slotted enemy is still open (kill-timing).
// - Kill-timing deep-dive 2026-12-11 (why the DEC never fires): all 6 DECs
//   sit in spawn/transition-gated routines (bank-switch trampolines ->
//   862B/8855/9187/8F1E/96CA/97B7): multi-condition chains (transition regs
//   $ED/$1A/$F5 + slot flags $0300/$0308/$030F + alive HP). Live guard
//   census, corridor f600-1500 (180 samples x16 slots): only 9 guard-pass
//   samples (all X=1, f715-755, HP=0 -> BEQ skip); $0305+1 statically 08
//   across all 180 => 8658-family NEVER INVOKED here. 96CA-family invoked
//   (writes $0305+11/12: 65/46 distinct table values) but diverted
//   ($FF-gate/dead slots, HP static). TAS window f43000-48450: 360
//   alive+vulnerable G1 samples + 2642 $0300==1&alive 8F1E-shape samples,
//   yet zero dmg divergence; $10 never flickers to 0-15 => 8865 never runs.
//   RAM-poke force test (ramBase 149744 via content fingerprint + read-back
//   verify): single-slot force ($0300=D8/$0308=9C/$030F=01/$030D=03 @X=1,
//   60f) trap-free, stock-vs-dmg6 ZERO divergence => dispatch never routes
//   there. Blanket force (all X) traps into unlifted indirect dispatch (b6
//   84B3 slot-index -> b7 C072 PLA/STA vector -> unreachable): vulnerable
//   states outside natural flow exceed TU lift coverage. Knob verified
//   correct-by-construction (reset-then-set ordering, all 6 sites loop on
//   fq_enemy_dmg). FINAL kill-timing verdict 2026-12-11 (all headless,
//   trap-free): TU damage inventory (static grep of combined_fq.c) holds
//   EXACTLY 6 DEC-030D sites - all hooked; every other 030D WR is an INC
//   (+1: 12 sites) or plain init store. So no unhooked decrement path exists.
//   WAVE-VITALITY verdict 2026-12-09 (item-3 follow-up, CLOSED by recon):
//   re-grep confirms all 6 DEC-$030D sit in fq_enemy_dmg loops, zero SBC
//   touches $030D (9A70's own SBCs are on position bytes $0309-$030C),
//   19x DEC-$0300+X are slot-state timers. Wave kills are 9A70-gated 9ADD
//   16B slot wipes: clear-driven, NO vitality countdown exists in ROM, so
//   the DEC-less dispatch targets (8510/86CF/88DC/87AC/8982/8A32/8ADF/9802,
//   all lifted, all JSR 9A70 then flag/state updates) have no valid HP hook
//   point - the knob is correctly force-only by ROM construction. Pinned
//   (inv-dec030d-all-hooked, inv-no-sbc-030D). HW-FIDELITY CLOSED
//   2026-12-12 (Mesen full-TAS K=2000 differential, tas vs tas+B-taps:
//   f611 16-slot mass wipe byte-identical both runs; sole fire extra is
//   slot5 @f776, prev 01 / hp ff / state 79, wiped 01->00 in ONE frame
//   with no $030D decrement chain - a timing twin, not a second hit;
//   f606+ perturbation is spawn/state timing only). HW confirms 1-hit
//   wipes: no multi-hit vitality exists on hardware either.
//   9A70 gate (static, lifted b6_entry_9A70): per-16-bit-pair signed window
//   [-256,+255] (byte0-1 pair, then byte2-3 pair), NOT exact match; far miss
//   runs 9ADD clear + tailchain-8507 skip (staged far slot reads back 0).
//   Force-delivery PROVEN (staged gate hit, see below + verifier pins).
//   USA, TAS-replay K=2000: tas vs tas+B-taps-f500+): first divergence f600 -
//   tasB takes first blood EARLIER (hp 2->1 at f600 vs f700 tas-only); slots
//   $030D diverge f600+ (f1000 tas 000001a287ff7900 vs tasB 010601018fff7a00),
//   wave $31-38 identical; both die f900, both reset f1900 (e1=3/11=0/slots 02).
//   TU tas-vs-tasB (same K=2000, statpay fq030eB probe) ALSO diverges f575 in
//   the contiguous 030D slots (wave identical): the TU routes B-fire into slots
//   too, but stock-vs-dmg6 stays identical everywhere, so the slot churn is
//   spawn and state timing, not DEC damage. RESOLVED 2026-12-11 via an
//   instrumented probe build (statpay fq-probe.wasm: probe_log tag2 at the
//   84B3 dispatch read (X + state) + tag1 at all 6 DEC loops (X + post-HP);
//   statpay/pfq source additionally instruments all 17 WR-X + 6 WR-Y sites
//   (tags 3/4, not in the .wasm)) with in-TU force-delivery: the DEC chain
//   is FULLY lifted and correct. TAS-70k state census (fqWatchLong, 1417
//   samples): live gameplay states are {0:3823, 5:768, 6:1201, 7:317, 8:60,
//   9:51, 32:44}; states 2/19 appear ONLY in boot menu + zone transits
//   (all-8-slots-e2 at f20-40/f1900/f14300). Per-state staged force (walk
//   route f400+, alive 1, guards 0308=0/030F=128, HP=3, pos=bullet point):
//   ONLY state 2 burns (3->2 dmg1 / 3->253 dmg6 EVERY visit from f436,
//   trap-free, det-x2; probe tag2 confirms dispatch visits every staged slot
//   but tag1 fires for state-2 only). States 5-8 read 4,3-alternating
//   (state-driven spawner overwrite, identical on pos-match and 1px-mismatch
//   controls - NOT bullet-driven, never DEC-burns); state 32 zeroes/timer
//   (never burns); states 0/9 untouched. Gate-mapping (state-2, dmg1):
//   pair-lo offsets +192/+79 burn, byte0-only +1 burns (borrow-tolerant),
//   exact-match control burns - so alignment is a loose proximity gate and
//   was NEVER the blocker: sweep2 shows bullets routinely inside the window
//   of live enemies (y off by 6-12px), and the 8-dir B-tap sweep + TAS+B +
//   30k alignment scan (fqAlign: best d5, states never 2) all score zero
//   because gameplay states route to DEC-less targets (idx0/5-9/32:
//   8510/8B95/8C0F/8D0C/8DB7/8E42/9802). VERDICT: knob correct-by-
//   construction + force-proven; no gameplay route can burn HP in this
//   build (state routing, not aim). NATURAL ENCOUNTER FOUND 2026-12-12
//   (shipped wasm, TAS-head + B-taps f600-1200, det-x2): firing clears /
//   suppresses the forest-corridor wave - base dies f850, firing run
//   survives f850 (dies f880), $E1 pinned 1 vs 3 - but ONLY through the
//   unhooked path (kill-window states: {0,6,32}, never 2/19; slots emptied
//   f840: slots nonzero f835, ALL ZERO f840 single-frame, $030D timers
//   keep counting (no DEC chain) - clear-driven on TU exactly as on HW.
//   So natural waves bypass the knob entirely; the knob stays force-only
//   BY DESIGN (wave kills are 1-hit wipes on HW and TU; no vitality byte
//   exists: $E1 is a ROL shift register, $31-38 wave/state, slot bytes are
//   timers). Verifier pins the encounter (base-death + survives + det-x2
//   + single-wipe-slots-zero-f840). No wave-vitality hook is valid: the
//   DEC-less targets have no HP to count down (CLOSED, HW+TU proven).
//   NOTE for future state-2/19 areas (none in 70k TAS road/forest/maze
//   coverage): L868D clobbers 030F to 1 post-hit, hence the per-frame
//   re-stage in the force recipe. 84AF table (ROM bank6 84C5..8506,
//   33 words) stays
//   pinned: idx0-21 are 8510 8594 862B 86CF 87AC 88DC 8982 8A32 8ADF 8B95 8C0F
//   8D0C 8DB7 8E42 8EF2 8F98 907C 90E3 8B95 9187 9213 929F 9330; idx23-31 all
//   8510 dead-slot skip; idx32 is 9802; C072 vector Y = state times 2 plus 1.
//   Old force tests failed only because they never set 030E (dispatch never
//   routed) and staged guard-defeating values (0300=D8 skips L8658, 030F=01
//   diverts). Verifier pins live-force-dmg1-burn-3to2, live-force-dmg6-
//   burn-3to253, live-force-det-x2, live-force-trap-free via the shipped
//   fq_ram_wr export. Probes: statpay fqAlign, fqWatch, fqWatchLong,//   fqSweep, fqSweep2, fqForceStates, fqForceCad, fqForceMismatch, fqForceGate,//   fqProbeTags, fq030e, fq030eB, fqDmgB, fqForce2,
//   fqForce3, fqSnap, fqProbe, fqProbe2, fqProbe3, fqProbe4, fqHit, pfq.
// - Player HP: $4E5 (mirror $4E9), 2 = full (TAS-replay proven 2026-12-10).
//   Arc: 2->1 f600 zone 0x50 (first blood, forest corridor) -> 1->0 f850
//   zone 0x30 (death) -> zone 7/mode 0 transit -> inventory 0x56/01 with
//   hp restored 2 f1950 -> warp 0xE0/mode 4 -> mansion-gate respawn zone
//   0/mode 3 hp 2 f2150 (5 deaths over the 70k route, same cycle each).
//   Pinned det-x2 + dmg6-parity by the verifier TAS-head replay.
//   ($58 REJECTED as player HP: map-loader $50+X tile&3 data, bank7
//   E004/E05C; 0->3 f600, 3->2 f1000, stable after; not a damage counter.
//   $E1/$236 are wave/state: Up kills to 0, Right wounds to 1, no DEC.)
//   Per-area composition IS editable via fqentities ids / fqwaves (shipped).
// - Wallet $162 + gun $4E7 + zone-112 window (proven live 2026-12-11):
//   $162 = WALLET money, not a kill counter. TAS-head + DOWN-hold/B-spray
//   f0-1500: 0 (boot f0-15) ->1 (f20) ->2 at f240 zone 0x20 ->3 at f380
//   zone 0x30, then FLAT 3 through f600-1500 B-spray combat (blood f580
//   zone 0x50 hp 2->1, death f825 zone 0x60 hp 1->0, no respawn here).
//   TAS full-route window f43000-48450: money FLAT 1 throughout (6x zone-112
//   entries, blood f46100 zone 0x50 hp 2->1, death f47950 zone 0x50).
//   Combat kills on these routes award zero money; early increments are
//   zone/pickup awards. Gun level $4E7: 1->2 at f430 zone 0x30 on corridor
//   route (TAS route stays 1 through f43k-48k: route-dependent progression).
//   Whip $4E8 = 0 throughout both. Zone 112 (0x70 forest corridor, mustard
//   path, screenshots fq112-44600/46100/46200): entered 6x f44600-46450
//   bouncing 80<->112<->96<->80; hp stays 2 on every entry, blood + death
//   both happen in zone 0x50 maze, never inside 112. Slots active
//   throughout (non-zero changing); trap-free both runs.
//
// v2: per-site spawn setters (ROM bytes for all 156 + live table for the
// 143 lifted) + damage knob (live-only). Save path bumps to fqc8.

export const FQSPAWN03_B4 = [0x0140, 0x014B, 0x01E5, 0x01F0, 0x027F, 0x028A, 0x032F, 0x033A, 0x03D2, 0x03DD, 0x040E, 0x04FE, 0x0530, 0x05B3, 0x0621, 0x066F, 0x06E8, 0x06F3, 0x0724, 0x0840, 0x087C, 0x08FF, 0x096D, 0x09AA, 0x0AEA, 0x0B1C, 0x0BBB, 0x0C36, 0x0C43, 0x0C85, 0x0D8E, 0x0DC0, 0x0E4B, 0x0EC4, 0x0ED1, 0x0F0D, 0x0FFD, 0x102F, 0x108E, 0x10FF, 0x110C, 0x1166, 0x11B5, 0x11C0, 0x1461, 0x2A09, 0x2A36, 0x2AB7, 0x2ADE];
export const FQSPAWN03_B5 = [0x2898, 0x28C5, 0x28EC, 0x2933, 0x2978, 0x2990, 0x29A7, 0x29BF];
export const FQSPAWN03_B6 = [0x0053, 0x0066, 0x056B, 0x0579, 0x0607, 0x0615, 0x068F, 0x069D, 0x078C, 0x079A, 0x0867, 0x08A5, 0x08CF, 0x0967, 0x0970, 0x0A17, 0x0A20, 0x0AC4, 0x0ACD, 0x0B7A, 0x0B83, 0x0BC6, 0x0BEB, 0x0BF9, 0x0C76, 0x0CF1, 0x0CFA, 0x0D61, 0x0D9C, 0x0DA5, 0x0E27, 0x0E30, 0x0ECB, 0x0ED4, 0x0F7D, 0x0F86, 0x102E, 0x1061, 0x106A, 0x10AA, 0x10C8, 0x10D1, 0x116C, 0x1175, 0x11F3, 0x1201, 0x1284, 0x128D, 0x1315, 0x131E, 0x13C1, 0x13CA, 0x166C, 0x167A, 0x16A6, 0x16B4, 0x16F1, 0x16FF, 0x1753, 0x1761, 0x1793, 0x17A1, 0x17DE, 0x17EC, 0x18E2, 0x18F0, 0x19B7, 0x19F7, 0x1B0F, 0x1BE2, 0x1C45];
export const FQSPAWN_FF_B6 = [0x0530, 0x064B, 0x06EF, 0x07CC, 0x08FC, 0x09A2, 0x0A52, 0x0AFF];
export const FQSPAWN_04_B7 = [0x0B2D, 0x0C8B, 0x0CA5, 0x0CCE, 0x0E55, 0x0EB3, 0x0FAC, 0x112D, 0x12A3, 0x2877, 0x293A, 0x29DA, 0x2AE8, 0x2BEC];
export const FQSPAWN_01 = [{ bank: 4, rel: 0x2717 }, { bank: 5, rel: 0x03B2 }, { bank: 7, rel: 0x22A1 }, { bank: 7, rel: 0x22D0 }, { bank: 7, rel: 0x2A61 }];
export const FQSPAWN_00 = [{ bank: 7, rel: 0x1EC0, note: "inert single site" }];
// Liferom-only (unlifted: ROM bytes only). Derived by diffing the 156-site
// census against the 143 vendor-hooked sites (pinned by verify-pack-fqstats).
export const FQSPAWN_ROMONLY = [
  { bank: 4, rel: 0x040E }, { bank: 4, rel: 0x066F }, { bank: 4, rel: 0x0724 },
  { bank: 4, rel: 0x09AA }, { bank: 4, rel: 0x0C85 }, { bank: 4, rel: 0x0F0D },
  { bank: 6, rel: 0x0053 }, { bank: 6, rel: 0x0066 }, { bank: 6, rel: 0x056B },
  { bank: 6, rel: 0x0579 }, { bank: 6, rel: 0x0A17 }, { bank: 6, rel: 0x0A20 },
  { bank: 7, rel: 0x2A61 },
];
export const FQSLOTS = [0x1428, 0x147E, 0x14C8, 0x1521, 0x1590, 0x1608].map(function (rel) {
  return { bank: 6, rel: rel, note: "STA $030D,Y slot fill (reads $11)" };
});
export const FQDMG = [0x0674, 0x0878, 0x0F43, 0x11B8, 0x16E0, 0x17CD].map(function (rel) {
  return { bank: 6, rel: rel, note: "DEC $030D,X (lifted, hooked: count = fq_enemy_dmg)" };
});

export const FQ_STATS_DEF = { dmg: 1 };

function byteAt(banks, bank, rel) { return banks[bank][rel]; }
function isBanks(banks) {
  return Array.isArray(banks) && banks.length === 8 && banks.every(function (b) { return b instanceof Uint8Array && b.length === 16384; });
}
function allSpawnSites() {
  var out = [];
  FQSPAWN03_B4.forEach(function (r) { out.push({ bank: 4, rel: r, stock: 3, cls: "std" }); });
  FQSPAWN03_B5.forEach(function (r) { out.push({ bank: 5, rel: r, stock: 3, cls: "std" }); });
  FQSPAWN03_B6.forEach(function (r) { out.push({ bank: 6, rel: r, stock: 3, cls: "std" }); });
  FQSPAWN_FF_B6.forEach(function (r) { out.push({ bank: 6, rel: r, stock: 255, cls: "boss" }); });
  FQSPAWN_04_B7.forEach(function (r) { out.push({ bank: 7, rel: r, stock: 4, cls: "tough" }); });
  FQSPAWN_01.forEach(function (s) { out.push({ bank: s.bank, rel: s.rel, stock: 1, cls: "weak" }); });
  out.push({ bank: 7, rel: 0x1EC0, stock: 0, cls: "inert" });
  return out;
}
export function fqSpawnSites() { return allSpawnSites(); }
function romOnlyKey(bank, rel) {
  for (var i = 0; i < FQSPAWN_ROMONLY.length; i++) {
    if (FQSPAWN_ROMONLY[i].bank === bank && FQSPAWN_ROMONLY[i].rel === rel) return true;
  }
  return false;
}
export function fqSiteKey(bank, rel) { return bank + ":" + rel.toString(16); }
export function fqParseSiteKey(k) {
  var p = String(k).split(":");
  if (p.length !== 2) return null;
  var b = +p[0], r = parseInt(p[1], 16);
  if (!(b >= 0 && b <= 7 && r >= 0 && r <= 0x3FFF)) return null;
  return { bank: b, rel: r };
}

// Verifies every stock byte (unchanged from v1).
export function parseFqStats(banks) {
  var errors = [];
  if (!isBanks(banks)) return { ok: false, errors: ["banks:need-8x16K"] };
  function needLda(sites, bank, val) {
    sites.forEach(function (rel, i) {
      var b = banks[bank];
      if (b[rel] !== 0xA9 || b[rel + 1] !== val || b[rel + 2] !== 0x85 || b[rel + 3] !== 0x11) errors.push("lda:" + bank + ":" + rel.toString(16) + ":" + i);
    });
  }
  needLda(FQSPAWN03_B4, 4, 0x03);
  needLda(FQSPAWN03_B5, 5, 0x03);
  needLda(FQSPAWN03_B6, 6, 0x03);
  needLda(FQSPAWN_FF_B6, 6, 0xFF);
  needLda(FQSPAWN_04_B7, 7, 0x04);
  FQSPAWN_01.forEach(function (s, i) {
    if (byteAt(banks, s.bank, s.rel) !== 0xA9 || byteAt(banks, s.bank, s.rel + 1) !== 0x01 || byteAt(banks, s.bank, s.rel + 2) !== 0x85 || byteAt(banks, s.bank, s.rel + 3) !== 0x11) errors.push("lda01:" + i);
  });
  if (byteAt(banks, 7, 0x1EC0) !== 0xA9 || byteAt(banks, 7, 0x1EC1) !== 0x00) errors.push("lda00");
  FQSLOTS.forEach(function (s, i) {
    var b = banks[s.bank];
    if (b[s.rel] !== 0x99 || b[s.rel + 1] !== 0x0D || b[s.rel + 2] !== 0x03) errors.push("slot:" + i);
  });
  FQDMG.forEach(function (s, i) {
    var b = banks[s.bank];
    if (b[s.rel] !== 0xDE || b[s.rel + 1] !== 0x0D || b[s.rel + 2] !== 0x03) errors.push("dmg:" + i);
  });
  if (errors.length) return { ok: false, errors: errors };
  return { ok: true, errors: [] };
}

// ROM-byte writer (all 156 sites incl. unlifted: keeps the ROM image
// consistent for Mesen/HW/IPS/future lifts).
export function setFqSiteByte(banks, bank, rel, v) {
  if (!isBanks(banks)) return false;
  if (!(v >= 0 && v <= 255 && bank >= 0 && bank <= 7 && rel >= 0 && rel + 3 < 16384)) return false;
  var b = banks[bank];
  if (b[rel] !== 0xA9 || b[rel + 2] !== 0x85 || b[rel + 3] !== 0x11) return false;
  b[rel + 1] = v & 255;
  return true;
}

// Knob descriptors for the editor.
export function fqStatKnobs() {
  return [
    { key: "dmg", label: "enemy damage (per hit)", def: 1, min: 0, max: 16, effect: "live", note: "6x DEC $030D,X loops (wasm fq_enemy_dmg); force-proven live: staged collision-hit burns 3 to 2 (dmg1) / 3 to 253 (dmg6) every frame (verifier live-force pins); gameplay states {0,5,6,7,8,9,32} route to DEC-less dispatch targets and never burn (per-state staged force + TAS-70k census + parity pins)" },
  ];
}

// editedSites: {"bank:relhex": val} with val != stock. Returns ROM patches
// for changed bytes only (caller diffs against stock via site stock map).
export function fqStatsPatches(stockBanks, editedSites) {
  var out = [];
  var stockByKey = {};
  allSpawnSites().forEach(function (s) { stockByKey[fqSiteKey(s.bank, s.rel)] = s.stock; });
  Object.keys(editedSites || {}).forEach(function (k) {
    var sk = fqParseSiteKey(k);
    var v = editedSites[k] | 0;
    if (!sk || !(v >= 0 && v <= 255)) return;
    if (!(k in stockByKey) || stockByKey[k] === v) return;
    var b = stockBanks[sk.bank];
    if (b[sk.rel] === 0xA9 && b[sk.rel + 2] === 0x85 && b[sk.rel + 3] === 0x11) {
      out.push({ bank: sk.bank, off: sk.rel + 1, bytes: Uint8Array.from([v & 255]) });
    }
  });
  return out;
}

// doc.stats payload: sparse site map (non-stock only) + non-default dmg.
export function fqStatsDocVals(editedSites, dmg) {
  var o = {};
  var stockByKey = {};
  allSpawnSites().forEach(function (s) { stockByKey[fqSiteKey(s.bank, s.rel)] = s.stock; });
  var sites = {};
  Object.keys(editedSites || {}).forEach(function (k) {
    var sk = fqParseSiteKey(k);
    var v = editedSites[k] | 0;
    if (!sk || !(v >= 0 && v <= 255)) return;
    if (stockByKey[k] === undefined || stockByKey[k] === v) return;
    sites[k] = v;
  });
  if (Object.keys(sites).length) o.sites = sites;
  if (dmg !== undefined && (dmg | 0) !== FQ_STATS_DEF.dmg) o.dmg = dmg | 0;
  return o;
}

// Census rows for the editor (effect: live for the 143 lifted, rom-only
// for the 13 unlifted, none for structural damage/slots).
export function fqStatRowDescs() {
  var rows = [];
  function push(bank, rel, cls, val, note) {
    rows.push({ bank: bank, rel: rel, cls: cls, val: val, note: note, effect: romOnlyKey(bank, rel) ? "rom-only" : "live", key: fqSiteKey(bank, rel) });
  }
  FQSPAWN03_B4.forEach(function (r) { push(4, r, "std", 3, "LDA #03 STA $11 (standard)"); });
  FQSPAWN03_B5.forEach(function (r) { push(5, r, "std", 3, "LDA #03 STA $11 (standard)"); });
  FQSPAWN03_B6.forEach(function (r) { push(6, r, "std", 3, "LDA #03 STA $11 (standard)"); });
  FQSPAWN_FF_B6.forEach(function (r) { push(6, r, "boss", 255, "LDA #FF STA $11 (boss-tier)"); });
  FQSPAWN_04_B7.forEach(function (r) { push(7, r, "tough", 4, "LDA #04 STA $11 (tough, fixed-bank)"); });
  FQSPAWN_01.forEach(function (s) { push(s.bank, s.rel, "weak", 1, "LDA #01 STA $11 (weak)"); });
  push(7, 0x1EC0, "inert", 0, "LDA #00 STA $11 (single inert site)");
  FQSLOTS.forEach(function (s) { rows.push({ bank: s.bank, rel: s.rel, cls: "slot", val: null, note: s.note, effect: "none" }); });
  FQDMG.forEach(function (s) { rows.push({ bank: s.bank, rel: s.rel, cls: "dmg1", val: null, note: s.note + " [dmg knob]", effect: "live" }); });
  return rows;
}
