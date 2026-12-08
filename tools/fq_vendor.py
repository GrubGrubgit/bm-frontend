# tools/fq_vendor.py -- FQ stats override (build-time C rewrite).
# Runs from build_fq.sh after the trap rewrite, before clang (same hook idea
# as BM tools/patch_hook7.py + JTS tools/jts_vendor.py stats section).
# The static recomp bakes spawn-HP immediates (LDA #imm -> STA $11) + the 6x
# DEC $030D,X damage sites into wasm. This turns each lifted spawn LDA into
# A = fq_site_hp(BANK, REL, STOCK) + each damage DEC into an fq_enemy_dmg
# loop, both defined in src/core/fq_api.c with stock defaults => bit-identical
# boots. Keys are ROM-stable (bank + file offset): the TU function prefix
# (b4_/b5_/b6_/b7_) names the PRG bank and nmi_pc names the bus address
# (switchable banks at $8000, fixed bank7 at $C000), so REL = bus - base.
# Per-site (NOT per-class): FQ reuses HP bytes as enemy state at some sites,
# so class-wide changes can destabilize the spawn state machine (walk-run
# crash at THIS-SHOULD-NOT-HAPPEN values). Unedited sites always read stock.
# Count asserted (lift coverage changes fail loudly).
import re
import pathlib
FE = pathlib.Path(__file__).resolve().parent.parent
TU = FE / "build" / "vendor_fq" / "combined_fq.c"
s = TU.read_text()
BASE = {"b4": 0x8000, "b5": 0x8000, "b6": 0x8000, "b7": 0xC000}
BANK = {"b4": 4, "b5": 5, "b6": 6, "b7": 7}
pat = re.compile(
    r"A = 0x(00|01|03|04|FF); setZN\(A\);\ncycles \+= 2;\n"
    r"nmi_pc = 0x([0-9A-F]+);\nnmi_poll\(\"(b[4567])_([^\"\)]+)\"\);\nWR\(0x11, A\);"
)
n_spawn = [0]
def _sub(m):
    stock, bus, pre, _rest = m.group(1), m.group(2), m.group(3), m.group(4)
    bank = BANK[pre]
    rel = int(bus, 16) - BASE[pre]
    assert 0 <= rel < 0x4000, (bus, pre, rel)
    # Key by the LDA's file offset (2 bytes before the WR): matches the ROM
    # census/model lists, so pack code needs no +2 translation.
    lda = rel - 2
    assert 0 <= lda < 0x4000, (bus, pre, rel)
    n_spawn[0] += 1
    return (
        "A = fq_site_hp(%d, 0x%04X, 0x%s); setZN(A);\ncycles += 2;\n"
        "nmi_pc = 0x%s;\nnmi_poll(\"%s_%s\");\nWR(0x11, A);" % (bank, lda, stock, bus, pre, _rest)
    )
s = pat.sub(_sub, s)
print("fq stats spawn hooks:", n_spawn[0])
assert n_spawn[0] >= 100, n_spawn[0]
old = "{ uint8_t _v = (uint8_t)(RD((uint16_t)(0x030D + X)) - 1); WR((uint16_t)(0x030D + X), _v); setZN(_v); }"
new = "{ uint8_t _k; for (_k = 0; _k < fq_enemy_dmg; _k++) { uint8_t _v = (uint8_t)(RD((uint16_t)(0x030D + X)) - 1); WR((uint16_t)(0x030D + X), _v); } setZN(RD((uint16_t)(0x030D + X))); }"
n_dmg = s.count(old)
assert n_dmg == 6, n_dmg
s = s.replace(old, new)
print("fq stats damage hooks: 6")
TU.write_text(s)
