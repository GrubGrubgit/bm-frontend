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
//   heal hook is live-ready. Regen ROOT CAUSE, tap-fire route (2026-12-11,
//   headless wasm probes, trap-free): $171 window: b7 LCDC4/LCE00 (CF07
//   bullet-vs-enemy chains) set $171=0x7F for ~19f (f1180-1198 on Start-tap +
//   Right + edge-B taps); cleared f1199. In-window post-state is pinned every
//   frame: $1E=0, $19=35 (bits 0,1,5), $18=9, $1A 39->21 countdown. NO writer
//   of $1E=0 exists in the TU, so the pinned 0 is a DEC 1->0 product; the
//   window driver resets $1E (to 1) and $19 (to 35) AFTER the NMI-entry poke
//   point, so entry pokes ($1E=5, $19=0x33, $171=127, $18=0x54 with $0509=0x50
//   /$050C=2 consumption keys) never survive to use: staged $18 is
//   overwritten to 9/13, B0 stays 15. A607 needs the 8CCD branch
//   (pre-$1E==1 DEC->0) + old-$19 bit7==0 + old-$19 bit1==1 at tick time;
//   post-state satisfies the $19 part but the tick sees pre-overwriter values
//   (tick-time $19 unobserved; post bit1=1 comes from the later 883A setter).
//   CEC6 gate census f941-3999: $19b0==0 on 228f, $1Cb0==1 on 4f (gate holds
//   232f); $19 bit2 (death-signal) sets on 240f, yet $18 never stages 0x54
//   and $1A never 0x80: the spawner tick takes the 8C99 $1A-countdown branch
//   because pre-$1E==1 never holds at the 8CCD test. Consumption side is
//   also shut: E7D2 needs $050C bit1 + $0509 N==0 + $0509&0x50; route holds
//   $0509=0,$050C=0 always (E2AE snapshot copies $19=0/$1C=0;
//   LACD7/LACEF/LAD20 never run) -> LE82A reject. NEXT: (1) wasm
//   counter-rebuild (8C79/8CCD/8CDC/A607/CEC6 hits + tick-time $19/$1E) for
//   direct proof; or (2) gameplay: carrier-overlap route (bullets must overlap
//   a carrier INSIDE the $171 window; current-route enemies are decorative
//   y=120 line-marchers, bullets short-range) - Mesen exploration watching
//   $171 to find the carrier area, then tap-fire there. Probes: statpay
//   jtsForce/jtsForce2/jts1C/jts1E5/jtsStageHeal/jtsRecon (+jts171/jtsTap2). Stock wander DOES lose lives live (15/3 ->
//   9/3 -> 3/3 -> 15/2 -> 15/1 -> lives 0 with B0=0x80 death flag, then the
//   unlifted game-over path traps ~f14602). Sibling B1 path
//   ($18==0x22 -> LE82C B1+0x10 clamp 3F): spawn side UNLIFTED (b6 A635
//   zero lifted callers; A607 one, A622 three), so the +16 refill can never
//   stage in this build. Full 27k TAS stages no pickup value even once
//   (pinned live x2: 8k no-B1up / no-heal / no-pickup-18).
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
