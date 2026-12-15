# tools/cv2_vendor.py -- CV2 Phase-A vendor gate (structural, no rewrites yet).
# The trap rewrite lives in build_cv2.sh (314 honest traps, stage-40 census).
# Stats/site hooks (FQ fq_vendor.py pattern) are Phase-B editor value; this
# gate fails loudly on TU drift: reset/NMI entries, bank prefixes, trap shape.
import pathlib
FE = pathlib.Path(__file__).resolve().parent.parent
TU = FE / "build" / "vendor_cv2" / "combined_cv2.c"
s = TU.read_text()
assert "void b7_entry_C000(void)" in s, "reset entry missing"
assert "void b7_entry_C046(void)" in s, "NMI entry missing"
# mkcombo parity: drop the never-called D96F honest-trap stub (the TU also
# carries the real __attribute__((used)) D96F body; keeping both redefines).
stub = "static void b7_entry_D96F(void) { cv2_trap(__func__); }"
assert s.count(stub) == 1, s.count(stub)
s = s.replace(stub, "")
TU.write_text(s)
assert s.count("cv2_trap(__func__);") == 313, s.count("cv2_trap(__func__);")
assert "__builtin_trap" not in s, "unrewritten trap left"
for pre in ("b0_", "b1_", "b3_", "b4_", "b7_"):
    assert pre in s, pre
assert '#include "runtime.h"' in s, "TU must include vendored runtime.h"
print("cv2 vendor gate: reset+NMI present, 314 honest sites (313 linked, D96F stub dropped like mkcombo), banks b0/b1/b3/b4/b7")

# tools/cv2_vendor.py -- CV2 stats overrides (build-time C rewrite, Phase-B editor value).
# Runs from build_cv2.sh after the trap rewrite, before clang (same hook idea
# as FQ tools/fq_vendor.py + BM tools/patch_hook7.py).
# Hooks (all stock-passthrough by default => bit-identical boots):
#   H-HP  b1_L8145 spawn HP store: WR(0x04C2+X,A) -> per-TYPE HP override.
#   H-33  b1_entry_838F type-$33 force-HP-1: A=0x01 -> per-type override.
#   H-WHIP b1_L89AA whip dmg: RD(0x8BE2+Y) (Y=$434 level) -> 8B whip table.
#   H-SUB b1_L898E sub dmg: RD(0x8BE7+Y) (Y=type) -> 10B sub table.
#   H-T88 b1_L88A0 whip dmg stage: RD(0x8BE2+Y) (Y=$434) -> same whip table
#         (staged to $13 for the b1_entry_8910 SBC path; $8BDD->$12 untouched).
#   H-NIB b1_L8818 touch nibble: capture attacker type ($3B4+X) pre-E373.
#   H-DMG b1_L8837 touch final: RD(_cycpp+Y) (($08),Y) -> per-type touch dmg.
#   ($8BF1 ptr table + $8BDD + NODBL logic + $93 doubling untouched.)
# Counts asserted (lift coverage changes fail loudly).
import pathlib
FE = pathlib.Path(__file__).resolve().parent.parent
TU = FE / "build" / "vendor_cv2" / "combined_cv2.c"
s = TU.read_text()
n = {}
def hook(name, old, new, expect=1):
    c = s.count(old)
    assert c == expect, (name, c)
    n[name] = c
    return s.replace(old, new)
# H-HP
old_hp = "nmi_pc = 0x8147;\nnmi_poll(\"b1_L8145\");\nWR((uint16_t)(0x04C2 + X), A);"
new_hp = ("nmi_pc = 0x8147;\nnmi_poll(\"b1_L8145\");\n{ uint8_t _h = cv2_kind_hp(RD((uint16_t)(0x03B4 + X)), A); "
           "WR((uint16_t)(0x04C2 + X), _h); }")
s = hook("hp", old_hp, new_hp)
# H-33
old_33 = "A = 0x01; setZN(A);\ncycles += 2;\nnmi_pc = 0x83A2;"
new_33 = ("A = cv2_kind_hp(RD((uint16_t)(0x03B4 + X)), 0x01); setZN(A);\ncycles += 2;\nnmi_pc = 0x83A2;")
s = hook("t33", old_33, new_33)
# H-WHIP (89AA, Y=$434)
old_whip = ("Y = RD(0x0434); setZN(Y);\ncycles += 4;\nnmi_pc = 0x89AD;\nnmi_poll(\"b1_L89AA\");\n"
              "A = RD((uint16_t)(0x8BE2 + Y)); setZN(A);")
new_whip = ("Y = RD(0x0434); setZN(Y);\ncycles += 4;\nnmi_pc = 0x89AD;\nnmi_poll(\"b1_L89AA\");\n"
              "A = cv2_whip_dmg(Y, RD((uint16_t)(0x8BE2 + Y))); setZN(A);")
s = hook("whip", old_whip, new_whip)
# H-SUB (898E, Y=type)
old_sub = ("Y = A; setZN(Y);\ncycles += 2;\nnmi_pc = 0x89A2;\nnmi_poll(\"b1_L898E\");\n"
             "A = RD((uint16_t)(0x8BE7 + Y)); setZN(A);")
new_sub = ("Y = A; setZN(Y);\ncycles += 2;\nnmi_pc = 0x89A2;\nnmi_poll(\"b1_L898E\");\n"
             "A = cv2_sub_dmg(Y, RD((uint16_t)(0x8BE7 + Y))); setZN(A);")
s = hook("sub", old_sub, new_sub)
# H-T88 (88A0, Y=$434)
old_t88 = ("nmi_pc = 0x88BA;\nnmi_poll(\"b1_L88A0\");\n"
             "A = RD((uint16_t)(0x8BE2 + Y)); setZN(A);")
new_t88 = ("nmi_pc = 0x88BA;\nnmi_poll(\"b1_L88A0\");\n"
             "A = cv2_whip_dmg(Y, RD((uint16_t)(0x8BE2 + Y))); setZN(A);")
s = hook("t88", old_t88, new_t88)
# H-NIB (8818: capture attacker type; X=slot live here, pre-E373)
old_nib = "A = RD((uint16_t)(0x8BB7 + Y)); setZN(A);"
new_nib = ("{ cv2_touch_type = RD((uint16_t)(0x03B4 + X)); "
             "A = RD((uint16_t)(0x8BB7 + Y)); setZN(A); }")
s = hook("nib", old_nib, new_nib)
# H-DMG (8837: ($08),Y final touch load)
old_dmg = ("Y = A; setZN(Y);\ncycles += 2;\nnmi_pc = 0x8838;\nnmi_poll(\"b1_L8837\");\n"
             "{ _cycpp = (uint16_t)(RD(0x8) | ((uint16_t)RD((uint16_t)(((0x8) + 1) & 0xFF)) << 8)); }\n"
             "A = RD((uint16_t)(_cycpp + Y)); setZN(A);")
new_dmg = ("Y = A; setZN(Y);\ncycles += 2;\nnmi_pc = 0x8838;\nnmi_poll(\"b1_L8837\");\n"
             "{ _cycpp = (uint16_t)(RD(0x8) | ((uint16_t)RD((uint16_t)(((0x8) + 1) & 0xFF)) << 8)); }\n"
             "{ uint8_t _s = RD((uint16_t)(_cycpp + Y)); A = cv2_touch_dmg(cv2_touch_type, _s); setZN(A); }")
s = hook("dmg", old_dmg, new_dmg)
TU.write_text(s)
print("cv2 vendor stats hooks:", n)
