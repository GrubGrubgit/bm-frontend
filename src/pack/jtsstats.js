// src/pack/jtsstats.js -- JTS player/enemy HP/damage/lives model (EDITABLE v2).
//
// RE ground truth (device, 2026-12-10+; GDB watchpoints + headless wasm):
// - Player max HP = 15 ($0F), lives = 3: written by lifted fixed-bank
//   b7_entry_DE14 (nmi_pc DE16: A=0x0F STA $B0; DE1A: A=0x03 STA $53),
//   called via C0A9 <- C089. GDB: single WRITE nmi=392 pc=0xDE16 B0=15 and
//   pc=0xDE1A lives=3 on the confirm-tape path (Start 240/900 + Right 940).
// - Sibling HP inits at 808B (file 0x0093), C093 (gameplay init via C089),
//   E858 (clamp path) + lives sites DBCA/DBE2 (file 1BCA/1BE2) are all
//   lifted and live. File 0x06B6 (C6B6) init bytes are real but its lift
//   was not found in the TU (ROM-patch only).
// - The static recomp bakes lifted immediates into wasm, so ROM-overlay
//   bytes alone cannot change lifted code. The vendor rewrite
//   (tools/jts_vendor.py) turns the lifted HP/lives LDAs + all three lifted
//   damage paths into sticky-global reads (stock defaults / passthrough =>
//   bit-identical): HP inits + E854 clamp-CMP read jts_hp_max; lives inits
//   read jts_lives_init; damage (b6 DEC-pair count, b6_LAD35 B0-=$03,
//   b7_LEA36 B0-=$0000) reads jts_dmg when the override is set, else the
//   DEC count is 2 and the SBC paths pass the live operand through
//   (caller scratch varies per enemy: preserves stock behavior exactly).
//   Probed live: LEA36 is the stage-1 hitter (subtrahend $0000 = 2);
//   DEC-pair never fires on the confirm path (other stages/enemies).
// - Damage knob: -1 = stock (passthrough), 0 = harmless enemies,
//   1..16 = forced contact damage on all three paths (dmg5 live-proven:
//   15->10->5->0 + life loss 3->2; dmg0 => god mode).
// - Regen: lifted LE846 (A=B0; CLC; ADC step; clamp to max). Step baked 2,
//   hooked to jts_heal (default 2). TRIGGER IDENTIFIED (static, shipped TU):
//   pickup type $18==0x54 (spawner b6 A607 sets $18=0x54) -> E7D2 (checks
//   $18==0x22/0x28/0x54 -> LE7F5) -> LE7F5 ($0509&8 -> LE803) -> LE803
//   ($18==0x54 -> LE846; $18==0x22 -> LE82C B1+0x10; $18==0x28 -> LE82A
//   reject). Live encounter NOT on confirm-tape (R damages 15->9 with no
//   pickup, U/D/L avoid damage entirely; heal 2 vs 10 identical) and NOT in
//   14602f of wandering (sparse seen $18 = {0,8,9,13,14}, never 0x22/0x28/
//   0x54; every-frame 1600f histogram {0:1179, 9:136, 13:285} and 6000f
//   {0:4672, 7:75, 8:714, 9:218, 13:322} also clean, plus fire-wander
//   8000f (dir cycle + A+B held, 2026-12-11: {0:5295, 8:579, 9:268, 13:1858})
//   clean, so any staging is
//   sub-frame or off-route);
//   heal hook is live-ready. Regen TICK-TIME PROOF, tap-fire route (2026-12-11,
//   instrumented probe build statpay/jts-probe.wasm, trap-free, K=8000): 2472
//   spawner ticks, 55 DEC-$1E-to-0 events, A607 visits = 0. Gate chain
//   (lifted b6 8C79): $171==0 -> DEC $1E; $171!=0 -> L8CDC early return
//   (WR $19=0, spawner frozen). DEC->0 -> L8CCD: A=$19; ASL; N = old-bit6:
//   bit6==0 -> L8CD5 (A&4 tests old-bit1: ==1 -> A607 stages $18=0x54 /
//   $1A=0x80; ==0 -> L8CDC clears $19); bit6==1 -> A5EC. Observed tick-time
//   old-$19: {1 x48, 25 x1, 29 x6} - old-bit1 NEVER set, so every event runs
//   3->5->7 (L8CDC) and A607 never fires there (tag4=0, tag6=0). Post-state $19=35
//   (bit1=1) comes from the later 883A setter - ticks always see pre-setter
//   values. $171 window (frame-boundary, shipped bytes): $171=127 on 93f
//   spanning f1180-1531 (route-dependent; earlier probes saw f1180-1198) -
//   yet the tick NEVER samples nonzero $171 (2472/2472 zero): while the
//   window is open the spawner tick does not run (caller-gated alternate
//   mode). $1A frame-boundary max 144 (reloads 40/64/75 + countdown tails),
//   NEVER 0x80 on 8000f: A607's mark never staged (verifier pin
//   live-tas8k-no-1A80). $18 never 0x54 at frame boundary (sub-frame only).
//   CONSUMPTION PROVEN LIVE 2026-12-11 (shipped wasm, TAS route, det-x2):
//   wound B0=9 (jts_ram_wr f401-423) -> B0=11 @f425, i.e. +2 = jts_heal
//   step consuming the f424 A607 staging, with NO gate staging at all.
//   The earlier static E7D2-gate reading ($050C bit1 + $0509 N==0 +
//   $0509&0x50 -> LE82A reject) was WRONG: consumption runs with
//   $0509=0/$050C=0 at frame boundary (the game itself writes $0509=4
//   from f437; the real gate conditions must be mid-frame). At maxed B0
//   the same heal is clamp-masked (verifier live-tas8k-no-heal still
//   green: zero rises); the wound run is the positive pin
//   (live-tas-wound-heal-9to11: B0==11 @f500, trap-free, det-x2).
//   Earlier frame-boundary notes (pinned $1E=0/$19=35,
//   entry-poke overwrite, CEC6 census) stand; the probe supersedes the
//   inferred bit7/NMI-poke parts (test is old-bit6; ticks predate setter).
//   A607 VISITED LIVE 2026-12-11 (TAS-8k heavy-combat tape, probe, det-x2:
//   240 ticks / 10 DEC->0 / 1 visit): f400 setter 883A fires ($153!=0 + scan,
//   pre-$19=29 -> bit1 set); bit1 survives 24f; f424 tick samples old-$19=31
//   (bit6==0, bit1==1) + DEC->0 -> A607 stages $18=0x54/$1A=0x80 (entry
//   $18=35). Staging masked same-frame (window driver $18=9/13, $1A
//   reloader 64; neither 0x54 nor 0x80 visible at any frame boundary) and
//   consumed same-frame at sub-max B0 (9->11 @f425, see CONSUMPTION above;
//   at maxed B0 15 the same heal is clamp-masked). So the trigger chain
//   CAN fire live (rare: 1x/8k) AND the heal lands live end-to-end.
//   Bit1-setter 883A
//   fired 1x (tap-fire: 3x at f3288/5080/6872, never within ~1700f of a
//   bit1-bearing tick); $153==0 at every frame boundary (8000 samples).
//   BIT1-CLEARER NAILED 2026-12-11 (probe site9 @ b6_entry_8841, det-x2):
//   tap-fire 8k: 48 clearer visits on a ~128f cadence INTERLEAVED with the
//   spawner ticks (~48f before each tick), never immediately pre-tick. On
//   all 3 setter frames the clearer runs the SAME frame AFTER the setter
//   (tag8 pre-$19=1 -> tag9 pre-$19=3: eats bit1 before any tick samples
//   it) - why tap-fire ticks never see bit1. On the TAS route the clearer
//   NEVER runs in f0-3000 (0 visits), which is why the f400 setter survived
//   24f to the f424 tick. TAS f0-3000 events: setter f400 (pre-29), A607
//   f424 (entry $18=35), ticks f479/506/635/673/720/810/847/961/1437
//   (f635+f847 old-$19=93 -> A5EC branch x2), then steady bit1-less ticks.
//   FORCED FULL-CHAIN HEAL: NEGATIVE (shipped wasm + jts_ram_wr, tap-fire
//   K=2000): staging $19|=2 + $0509=0x58 + $050C=2 + B0cap9 every frame
//   f>400 gives rises=1 (boot artifact only), b0end=9, $18==0x54 / $1A==
//   0x80 NEVER seen. Wedge bisect on probe: +$0509=0x58 alone stops ALL
//   task dispatch (n=0, trap-free; $0509 is the dispatcher control), while
//   +$050C / +B0cap / bit1-only leave ticks running (216-249 ticks/2k).
//   The full chain was doubly gated on tap-fire (clearer eats staged
//   bit1, $0509 staging wedges dispatch); on the TAS route the clearer
//   never runs and no staging is needed at all - wound B0 and the f424
//   trigger heals +2 same-frame.
//   NEXT: regen fully proven both directions (trigger live + heal lands);
//   verifier pins live-tas8k-no-heal (clamp-masked at max) +
//   live-tas-wound-heal-9to11 (positive) guard it. No open items.
//   Probes: statpay jtsProbeTas(+F/+Order9/Tas9/txt, jtstas.json),
//   jtsProbeTick(+9/txt), jtsBisect, jtsForceHeal(+txt), jtsProbeStaged,
//   jtsProbeBit1, jts153(+txt), jts1Ahist(+txt), mkjtsprobe.py (sites 1-9),
//   pjts/, jts-probe.wasm
//   (probe-only) + jtsForce/jtsForce2/jts1C/jts1E5/jtsStageHeal/jtsRecon
//   (+jts171/jtsTap2). Stock wander DOES lose lives live (15/3 ->
//   9/3 -> 3/3 -> 15/2 -> 15/1 -> lives 0 with B0=0x80 death flag, then the
//   unlifted game-over path traps ~f14602). Sibling B1 path
//   ($18==0x22 -> LE82C B1+0x10 clamp 3F): producer b6 A5EC is LIFTED and
//   unconditional (entry: $18=0x22, $1A=0x80, $19&=~0x10); consumer E7D2->
//   LE7F5->LE803->LE82C is lifted (heal path proves the chain). FIRES LIVE:
//   TAS route A5EC visits (f635/f847 old-93 ticks) consume to B1+16 (10->26
//   @f697 when drained below cap; pinned live-tas-b1refill x2). Prior
//   no-B1up pins held only because B1 sat at cap 63 (refill invisible).
//   (Static census: A635 compare has zero *direct* lifted callers; A607
//   one, A622 three. Behavior flows through the lifted chain regardless.)
//   B1 = BURST METER (later-stage multispawn budget), PROVEN live + static
//   2026-12-10: spender is lifted b6 8E20 (STA $00 / B1==0-noreturn /
//   B1 = B1-$00, B8=0 on equality), single lifted caller 84DD passes A=2
//   (multispawn burst), so each burst costs 2; gate 84C0 (B1==0 -> B8=0,
//   bursts off); refills DB4A ($BD==0 -> 63) + LE82C (+16). Live on TAS
//   replay: 63 (init) -> 57 @f1000 -> 33/7/3 @2k/4k/6k (det x2), 3 @27k,
//   with no B1up after boot and no HEAL tick (full-trace, det x2);
//   B2/B3 stay 63; confirm-tape never bursts (B1=63 throughout, so the
//   +16 pickup is a no-op there). Readers b1 974C/97A6, b7 C403.
//   06AE INC block is unlifted (ROM bytes only).
// - Other-stage: 6x unlifted LDA $B0/SEC/SBC #$04/STA $B0 (E9 operands b6
//   152E/1AB3/1B2C/1C46/200E/2F83, all $04) + variable SBC $03 (b6 2D3A) are
//   inert in the current TU (no lifted reader). Their ROM bytes ARE editable
//   (Mesen/real-HW + future lifts read them); wasm effect: none yet.
// - Bank2 0x13D8+ / bank0 / bank5 tables are consumed only by unlifted code
//   => ROM bytes only, not editable here. Census hardened in jtstables.js +
//   verify-pack-jtstables (golden bytes + TU: b0/b3 zero defs, b2 defs all
//   <0x93D8, b5 gap [0x95E0,0x9800), no same-bank table-zone reads).
// - FQ player HP: $4E5 (mirror $4E9), 2 = full (proven live 2026-12-10, see fqstats.js).
//
// v2: HP/lives/dmg/heal knobs (live via pack stats map + host-applied wasm
// overrides) + ROM-byte setters for every census immediate (so the ROM image
// stays consistent for Mesen/HW/IPS/future lifts). Save path bumps to jtsc6.

export const JTSHP_INITS = [
  { bank: 7, rel: 0x0093, val: 0x0F, note: "808B gameplay init (lifted, hooked to jts_hp_max)" },
  { bank: 7, rel: 0x06B6, val: 0x0F, note: "C6B6 init (lift unlocated: ROM-patch only)" },
  { bank: 7, rel: 0x1E14, val: 0x0F, note: "DE14 init, GDB-proven live writer (nmi 392; hooked)" },
  { bank: 7, rel: 0x2858, val: 0x0F, note: "E858 clamp (lifted, hooked)" },
];
export const JTS_CLAMP_CMP = { bank: 7, rel: 0x2854, val: 0x0F, note: "E854 CMP #$0F (lifted, hooked to jts_hp_max)" };
export const JTSHP_DEAD = [
  { bank: 7, rel: 0x06CE, val: 0x10, note: "dead: sits after an RTS, never executes" },
  { bank: 7, rel: 0x0FA9, val: 0x80, note: "death flag (BEQ-tested vs $80), not HP init" },
];
export const JTSLIVES_INITS = [
  { bank: 7, rel: 0x1BCA, val: 0x03, note: "lives init DBCA (lifted, hooked to jts_lives_init)" },
  { bank: 7, rel: 0x1BE2, val: 0x03, note: "lives init DBE2 (lifted, hooked)" },
  { bank: 7, rel: 0x1E18, val: 0x03, note: "DE18 init, GDB-proven live writer (nmi 392; hooked)" },
];
export const JTSDMG4 = [0x152E, 0x1AB3, 0x1B2C, 0x1C46, 0x200E, 0x2F83].map(function (rel) {
  return { bank: 6, rel: rel, val: 0x04, note: "SBC #$04 operand (unlifted: ROM-only until lifted)" };
});
export const JTSDMG2 = [
  { bank: 6, rel: 0x1C8E, note: "DEC-pair (unlifted)" },
  { bank: 6, rel: 0x1E6D, note: "DEC-pair, lifted 9E68 (hooked: count = ovr?dmg:2)" },
  { bank: 6, rel: 0x1EEF, note: "DEC-pair (unlifted)" },
  { bank: 6, rel: 0x2332, note: "DEC-pair (unlifted)" },
  { bank: 6, rel: 0x3676, note: "DEC-pair (unlifted)" },
];
export const JTSDMGV = [
  { bank: 6, rel: 0x2D3A, note: "SBC $03 (b6_LAD35, lifted, hooked: ovr?dmg:passthrough)" },
  { bank: 7, rel: 0x2A3B, note: "SBC $0000 (b7_LEA36, lifted live hitter, hooked: ovr?dmg:passthrough)" },
];
export const JTSREGEN = { bank: 7, rel: 0x06AE, note: "INC $B0 + CMP 0F/LDA 0F cap (unlifted: ROM-only)" };
export const JTSHEAL = { bank: 7, rel: 0x2852, val: 0x02, note: "E852 ADC step (lifted, hooked to jts_heal)" };

export const JTS_STATS_DEF = { hp: 15, lives: 3, dmg: -1, dmg4: 4, heal: 2 };

function u8(n) { return Number.isInteger(n) && n >= 0 && n <= 255; }
function isBanks(banks) {
  return Array.isArray(banks) && banks.length === 8 && banks.every(function (b) { return b instanceof Uint8Array && b.length === 16384; });
}

// Verifies every stock byte (unchanged from v1 + clamp-CMP + heal-step).
export function parseJtsStats(banks) {
  var errors = [];
  if (!isBanks(banks)) return { ok: false, errors: ["banks:need-8x16K"] };
  function needA9(sites) {
    sites.forEach(function (s, i) {
      var b = banks[s.bank];
      if (b[s.rel] !== 0xA9 || !u8(s.val) || b[s.rel + 1] !== s.val) errors.push("a9:" + s.bank + ":" + s.rel.toString(16) + ":" + i);
      if (b[s.rel + 2] !== 0x85) errors.push("sta:" + s.bank + ":" + s.rel.toString(16) + ":" + i);
    });
  }
  needA9(JTSHP_INITS.concat(JTSHP_DEAD.filter(function (s) { return s.bank === 7 && s.rel !== 0x0FA9; })));
  var d = banks[7];
  if (d[0x0FA9] !== 0xA9 || d[0x0FAA] !== 0x80 || d[0x0FAB] !== 0x85 || d[0x0FAC] !== 0xB0) errors.push("deathflag");
  needA9(JTSLIVES_INITS.map(function (s) { return { bank: s.bank, rel: s.rel, val: s.val }; }));
  JTSLIVES_INITS.forEach(function (s, i) {
    if (banks[s.bank][s.rel + 2] !== 0x85 || banks[s.bank][s.rel + 3] !== 0x53) errors.push("lives-sta:" + i);
  });
  JTSHP_INITS.forEach(function (s, i) {
    if (banks[s.bank][s.rel + 2] !== 0x85 || banks[s.bank][s.rel + 3] !== 0xB0) errors.push("hp-sta:" + i);
  });
  // E854: CMP #$0F (C9 0F) feeding the clamp branch.
  if (banks[7][JTS_CLAMP_CMP.rel] !== 0xC9 || banks[7][JTS_CLAMP_CMP.rel + 1] !== 0x0F) errors.push("clamp-cmp");
  // E852: ADC immediate step is `A + _m` with _m lifted from `LDA #$02`-class
  // byte sequence; pin the ROM byte both stock forms share (ADC #$02 = E9 02).
  if (banks[7][JTSHEAL.rel] !== 0x69 || banks[7][JTSHEAL.rel + 1] !== 0x02) errors.push("heal-step");
  JTSDMG4.forEach(function (s, i) {
    var b = banks[s.bank];
    if (b[s.rel] !== 0x04) errors.push("dmg4:" + i);
    if (b[s.rel - 4] !== 0xA5 || b[s.rel - 3] !== 0xB0 || b[s.rel - 2] !== 0x38 || b[s.rel - 1] !== 0xE9 || b[s.rel + 1] !== 0x85 || b[s.rel + 2] !== 0xB0) errors.push("dmg4-shape:" + i);
  });
  JTSDMG2.forEach(function (s, i) {
    var b = banks[s.bank];
    if (b[s.rel] !== 0xC6 || b[s.rel + 1] !== 0xB0 || b[s.rel + 2] !== 0xC6 || b[s.rel + 3] !== 0xB0) errors.push("dmg2:" + i);
  });
  if (banks[7][JTSREGEN.rel] !== 0xE6 || banks[7][JTSREGEN.rel + 1] !== 0xB0) errors.push("regen-inc");
  if (errors.length) return { ok: false, errors: errors };
  return { ok: true, errors: [] };
}

// ROM-byte writers (edited values vs stock; structural damage has no bytes).
export function setJtsHp(banks, v) {
  if (!u8(v)) return false;
  JTSHP_INITS.forEach(function (s) { banks[s.bank][s.rel + 1] = v; });
  banks[JTS_CLAMP_CMP.bank][JTS_CLAMP_CMP.rel + 1] = v;
  return true;
}
export function setJtsLives(banks, v) {
  if (!u8(v)) return false;
  JTSLIVES_INITS.forEach(function (s) { banks[s.bank][s.rel + 1] = v; });
  return true;
}
export function setJtsDmg4(banks, v) {
  if (!u8(v)) return false;
  JTSDMG4.forEach(function (s) { banks[s.bank][s.rel] = v; });
  return true;
}
export function setJtsHeal(banks, v) {
  if (!u8(v)) return false;
  banks[JTSHEAL.bank][JTSHEAL.rel + 1] = v;
  return true;
}

// Knob descriptors for the editor (min/max/def + live-vs-ROM effect).
export function jtsStatKnobs() {
  return [
    { key: "hp", label: "player HP max", def: 15, min: 1, max: 255, effect: "live", note: "4 init LDAs + clamp CMP (ROM) + jts_hp_max (wasm)" },
    { key: "lives", label: "lives", def: 3, min: 1, max: 255, effect: "live", note: "3 init LDAs (ROM) + jts_lives_init (wasm)" },
    { key: "dmg", label: "contact damage", def: -1, min: -1, max: 16, effect: "live", note: "-1 = stock passthrough; else forced on DEC-pair + LAD35 + LEA36" },
    { key: "heal", label: "regen step", def: 2, min: 0, max: 64, effect: "live", note: "E852 ADC step (ROM) + jts_heal (wasm); trigger $18==0x54 pickup (A607->E7D2->LE803->LE846)" },
    { key: "dmg4", label: "other-stage SBC (6x, unlifted)", def: 4, min: 0, max: 255, effect: "rom-only", note: "ROM bytes only until lifted (Mesen/HW/future)" },
  ];
}

// doc.stats payload for the edited knobs (only non-default entries).
export function jtsStatsDocVals(edited) {
  var e = edited || {};
  var d = JTS_STATS_DEF, o = {};
  if (e.hp !== undefined && (e.hp | 0) !== d.hp) o.hp = e.hp | 0;
  if (e.lives !== undefined && (e.lives | 0) !== d.lives) o.lives = e.lives | 0;
  if (e.dmg !== undefined && (e.dmg | 0) !== d.dmg) o.dmg = e.dmg | 0;
  if (e.heal !== undefined && (e.heal | 0) !== d.heal) o.heal = e.heal | 0;
  return o;
}

// ROM patches for changed bytes (compare edited plan vs stock banks).
// edited: {hp, lives, dmg4, heal} with undefined = stock.
export function jtsStatsPatches(stockBanks, edited) {
  var e = edited || {}, d = JTS_STATS_DEF, out = [];
  function emit(bank, off, val) { out.push({ bank: bank, off: off, bytes: Uint8Array.from([val & 255]) }); }
  if (e.hp !== undefined && (e.hp | 0) !== d.hp && u8(e.hp | 0)) {
    JTSHP_INITS.forEach(function (s) { emit(s.bank, s.rel + 1, e.hp | 0); });
    emit(JTS_CLAMP_CMP.bank, JTS_CLAMP_CMP.rel + 1, e.hp | 0);
  }
  if (e.lives !== undefined && (e.lives | 0) !== d.lives && u8(e.lives | 0)) {
    JTSLIVES_INITS.forEach(function (s) { emit(s.bank, s.rel + 1, e.lives | 0); });
  }
  if (e.dmg4 !== undefined && (e.dmg4 | 0) !== d.dmg4 && u8(e.dmg4 | 0)) {
    JTSDMG4.forEach(function (s) { emit(s.bank, s.rel, e.dmg4 | 0); });
  }
  if (e.heal !== undefined && (e.heal | 0) !== d.heal && u8(e.heal | 0)) {
    emit(JTSHEAL.bank, JTSHEAL.rel + 1, e.heal | 0);
  }
  return out;
}

// Census rows for the editor site table (effect: live vs rom-only vs dead).
export function jtsStatRowDescs() {
  var rows = [];
  JTSHP_INITS.forEach(function (s, i) {
    rows.push({ bank: s.bank, rel: s.rel, cls: "hp-init", val: s.val, note: s.note, effect: i === 1 ? "rom-only" : "live" });
  });
  rows.push({ bank: JTS_CLAMP_CMP.bank, rel: JTS_CLAMP_CMP.rel, cls: "hp-clamp-cmp", val: 0x0F, note: JTS_CLAMP_CMP.note, effect: "live" });
  rows.push({ bank: JTSHEAL.bank, rel: JTSHEAL.rel, cls: "heal-step", val: 0x02, note: JTSHEAL.note, effect: "live" });
  JTSHP_DEAD.forEach(function (s) {
    rows.push({ bank: s.bank, rel: s.rel, cls: "hp-dead", val: s.val, note: s.note, effect: "none" });
  });
  JTSLIVES_INITS.forEach(function (s) {
    rows.push({ bank: s.bank, rel: s.rel, cls: "lives-init", val: s.val, note: s.note, effect: "live" });
  });
  JTSDMG4.forEach(function (s) {
    rows.push({ bank: s.bank, rel: s.rel, cls: "dmg4", val: s.val, note: s.note, effect: "rom-only" });
  });
  JTSDMG2.forEach(function (s, i) {
    rows.push({ bank: s.bank, rel: s.rel, cls: "dmg2", val: null, note: s.note + (i === 1 ? " [dmg knob]" : ""), effect: i === 1 ? "live" : "rom-only" });
  });
  JTSDMGV.forEach(function (s) {
    rows.push({ bank: s.bank, rel: s.rel, cls: "dmgV", val: null, note: s.note + " [dmg knob]", effect: "live" });
  });
  rows.push({ bank: JTSREGEN.bank, rel: JTSREGEN.rel, cls: "regen", val: null, note: JTSREGEN.note, effect: "rom-only" });
  return rows;
}
