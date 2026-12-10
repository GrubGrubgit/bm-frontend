# tools/ng_vendor.py -- NG stats override (build-time C rewrite).
# Runs from build_ng.sh after the trap rewrite, before clang (same hook idea
# as BM tools/patch_hook7.py + FQ tools/fq_vendor.py + JTS tools/jts_vendor.py).
# The static recomp bakes the kind-indexed HP table reads (LDA $B530,Y, 16x
# bank7 spawn sites) + the single contact-damage SBC $B560,Y (b7_LE188,
# A=$65 player HP minus kind damage) + the sword-hit SBC #$01 (b7_LDEB3,
# slot HP $0490+X minus 1) into wasm. This turns each spawn HP read into
# ng_kind_hp(Y, STOCK), the damage-table SBC operand into
# ng_kind_dmg(Y, STOCK), and the sword decrement into an ng_sword_dmg loop,
# all defined in src/core/ng_api.c with stock defaults => bit-identical
# boots. Keyed by enemy KIND (00-49): NG tables are kind-indexed, so
# class-wide overrides are faithful (unlike FQ where HP bytes double as
# state). Y at every site holds the enemy kind ($0400+X slot kind).
# Counts asserted (lift coverage changes fail loudly).
import pathlib
FE = pathlib.Path(__file__).resolve().parent.parent
TU = FE / "build" / "vendor_ng" / "combined_ng.c"
s = TU.read_text()
# 1. spawn HP: A = RD(0xB530+Y) -> A = ng_kind_hp(Y, RD(0xB530+Y))
old_spawn = "A = RD((uint16_t)(0xB530 + Y)); setZN(A);"
new_spawn = "A = ng_kind_hp(Y, RD((uint16_t)(0xB530 + Y))); setZN(A);"
n_spawn = s.count(old_spawn)
assert n_spawn == 16, n_spawn
s = s.replace(old_spawn, new_spawn)
print("ng stats spawn hooks:", n_spawn)
# 2. contact damage: _m = RD(0xB560+Y) -> _m = ng_kind_dmg(Y, RD(0xB560+Y))
old_dmg = "{ uint8_t _m = RD((uint16_t)(0xB560 + Y));"
new_dmg = "{ uint8_t _m = ng_kind_dmg(Y, RD((uint16_t)(0xB560 + Y)));"
n_dmg = s.count(old_dmg)
assert n_dmg == 1, n_dmg
s = s.replace(old_dmg, new_dmg)
print("ng stats damage hooks: 1")
# 3. hit decrements (b7_LDEB3 + b7_LDF1F): single SBC #$01 -> ng_sword_dmg loop.
# Two hit-resolution chains end in an identical SBC #$01 on slot HP $0490+X:
# LDEB3 (sword chain via LDE9E) and LDF1F (second chain via LDEFA).
# Both get the loop. Repeating the SBC preserves the carry chain exactly
# (first iter C=1 from the preceding SEC, later iters from each result).
SBC = "{ uint8_t _m = 0x01; uint16_t _r = (uint16_t)A - _m - ((P & 1) ? 0 : 1); uint8_t _R = (uint8_t)_r; P = (uint8_t)((P & 0x3C) | (_R == 0 ? 0x02 : 0) | (_R & 0x80) | ((_r & 0x100) ? 0 : 0x01) | ((((A ^ _m) & (A ^ _R)) & 0x80) ? 0x40 : 0)); A = _R; }"
LOOP = "{ uint8_t _k; for (_k = 0; _k < ng_sword_dmg; _k++) " + SBC + " }"
n_sword = 0
for _pc, _fn in (("0xDEB7", "b7_LDEB3"), ("0xDF23", "b7_LDF1F")):
  _old = "nmi_pc = " + _pc + ";" + chr(10) + "nmi_poll(" + chr(34) + _fn + chr(34) + ");" + chr(10) + SBC
  assert s.count(_old) == 1, (_pc, s.count(_old))
  s = s.replace(_old, "nmi_pc = " + _pc + ";" + chr(10) + "nmi_poll(" + chr(34) + _fn + chr(34) + ");" + chr(10) + LOOP)
  n_sword += 1
assert n_sword == 2, n_sword
print("ng stats sword hooks: 2")
# 4. AFC6 area-seed staging log (5x bank7: LC0A6/E429/E511/E526/LE8A8).
# Stock-identical observer: records (pc,X,A) of every A=[AFC6+X] -> $0600
# staging; game state untouched.
old_afc6 = "A = RD((uint16_t)(0xAFC6 + X)); setZN(A);"
new_afc6 = "A = RD((uint16_t)(0xAFC6 + X)); setZN(A); ng_afc6_log(nmi_pc, X, A);"
n_afc6 = s.count(old_afc6)
assert n_afc6 == 5, n_afc6
s = s.replace(old_afc6, new_afc6)
print("ng afc6 hooks:", n_afc6)
# 5. Spawn-table fetch + record-entry observers (bank3 seed->spawn path).
# b3_L8243: after ($877D+Y)->$F0/$F1, log (slot X, Y, F0, F1).
# b3_L8266: at record-parse entry, log record byte0.
# Stock-identical observers: log arrays only, game state untouched.
old_spf = "nmi_pc = 0x8256;" + chr(10) + "nmi_poll(" + chr(34) + "b3_L8243" + chr(34) + ");" + chr(10) + "WR(0xF1, A);"
assert s.count(old_spf) == 1, s.count(old_spf)
s = s.replace(old_spf, old_spf + chr(10) + "ng_spfetch_log(X, Y, RD(0xF0), A);")
print("ng spawn fetch hook: 1")
old_spr = "nmi_poll(" + chr(34) + "b3_L8266" + chr(34) + ");" + chr(10) + "WR(0xF4, A);"
assert s.count(old_spr) == 1, s.count(old_spr)
s = s.replace(old_spr, old_spr + chr(10) + "ng_sprec_log(A);")
print("ng spawn record hook: 1")

TU.write_text(s)

# 6. $77 write-PC log (11x bank7 WR $77 -> ng_w77_log; stock-identical observer).
old_w77 = "WR(0x77, A);"
new_w77 = "WR(0x77, A); ng_w77_log(nmi_pc, A);"
n_w77 = s.count(old_w77)
assert n_w77 == 11, n_w77
s = s.replace(old_w77, new_w77)
print("ng w77 hooks:", n_w77)
TU.write_text(s)
print("w77 TU rewritten")

# 7. f8941/f8942 + mid-frame order observer (stock-identical).
# (a) $86/$6E/$6D write attribution: log (nmi_pc, frame, value).
old86 = "WR(0x86, A);"
new86 = "WR(0x86, A); ng_pce_log(nmi_pc, A);"
n86 = s.count(old86)
assert n86 == 4, n86
s = s.replace(old86, new86)
print("ng pce w86 hooks:", n86)
old6e = "WR(0x6E, A);"
new6e = "WR(0x6E, A); ng_pce_log(nmi_pc, A);"
n6e = s.count(old6e)
assert n6e == 5, n6e
s = s.replace(old6e, new6e)
print("ng pce w6e hooks:", n6e)
old6d = "WR(0x6D, X);"
new6d = "WR(0x6D, X); ng_pce_log(nmi_pc, X);"
n6d = s.count(old6d)
assert n6d == 2, n6d
s = s.replace(old6d, new6d)
print("ng pce w6d hooks:", n6d)
old6di = "{ uint8_t _v = (uint8_t)(RD(0x6D) + 1); WR(0x6D, _v); setZN(_v); }"
assert s.count(old6di) == 2, s.count(old6di)
s = s.replace("WR(0x6D, _v); setZN(_v); }", "WR(0x6D, _v); setZN(_v); ng_pce_log(nmi_pc, _v); }")
print("ng pce w6d-inc hooks: 2")
old6ei = "{ uint8_t _v = (uint8_t)(RD(0x6E) + 1); WR(0x6E, _v); setZN(_v); }"
assert s.count(old6ei) == 1, s.count(old6ei)
s = s.replace("WR(0x6E, _v); setZN(_v); }", "WR(0x6E, _v); setZN(_v); ng_pce_log(nmi_pc, _v); }")
old6ed = "{ uint8_t _v = (uint8_t)(RD(0x6E) - 1); WR(0x6E, _v); setZN(_v); }"
pass  # folded into the WR(0x6E, _v) replace above (both RMW forms share the tail)
print("ng pce w6e-rmw hooks: 2")
# (b) function-entry PCs (E902 family + mid-frame order set), frame-windowed.
for _pc, _fn in (("0xE902","b7_entry_E902"), ("0xE9E0","b7_entry_E9E0"),
    ("0xEA1A","b7_LEA1A"), ("0xE8A8","b7_LE8A8"), ("0xE8A0","b7_entry_E8A0"),
    ("0xEAC1","b7_entry_EAC1"), ("0xEB7B","b7_entry_EB7B"),
    ("0xD5BD","b7_LD5BD"), ("0xE677","b7_entry_E677"),
    ("0xEFF1","b7_entry_EFF1"), ("0xF031","b7_LF031")):
    _old = _fn + "(void) {" + chr(10) + "nmi_pc = " + _pc + ";"
    assert s.count(_old) == 1, (_pc, _fn, s.count(_old))
    s = s.replace(_old, _old + chr(10) + "ng_pce_log(" + _pc + ", 0);")
print("ng pce entry hooks: 11")
TU.write_text(s)
print("pce TU rewritten")

# 8. $8C write routing (mid-frame $10 vs boundary $00; stock-identical).
old8c = "WR(0x8C, A);"
new8c = "WR(0x8C, A); ng_pce_log(nmi_pc, A);"
n8c = s.count(old8c)
assert n8c == 9, n8c
s = s.replace(old8c, new8c)
print("ng pce w8c hooks:", n8c)
TU.write_text(s)
print("pce8c TU rewritten")
