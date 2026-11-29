# apu_vendor.py: game-independent APU ring injection for the FQ/JTS adapters.
# Mirrors the BM precedent (tools/patch_vendor.py hooks 1-2): injects the
# ApuEv event ring globals into a vendored runtime.h copy and logs every
# $4000-$4017 WR with a cycles timestamp. Canonical recomp sources are
# never modified. Fails loudly on anchor drift.
# Usage: python3 tools/apu_vendor.py build/vendor_fq   (or build/vendor_jts)
import sys, pathlib
A1 = "uint8_t chr0, chr1;"
R1 = ("uint8_t chr0, chr1;" + chr(10)
      + "typedef struct { uint16_t a; uint8_t v; uint8_t _r; uint32_t c; } ApuEv;" + chr(10)
      + "ApuEv apu_ring[256];" + chr(10)
      + "int apu_head;")
A2 = "    if (a < 0x4020) return;"
R2 = ("    if (a >= 0x4000 && a < 0x4018) {" + chr(10)
      + "        int _ah = apu_head & 255;" + chr(10)
      + "        apu_ring[_ah].a = a; apu_ring[_ah].v = v;" + chr(10)
      + "        apu_ring[_ah].c = (uint32_t)(cycles & 0xFFFFFFFFu);" + chr(10)
      + "        apu_head++;" + chr(10)
      + "    }" + chr(10)
      + "    if (a < 0x4020) return;")
def main():
    vdir = pathlib.Path(sys.argv[1])
    rt = vdir / "runtime.h"
    s = rt.read_text()
    assert s.count(A1) == 1, "apu anchor1 drift: %s" % rt
    assert s.count(A2) == 1, "apu anchor2 drift: %s" % rt
    s = s.replace(A1, R1).replace(A2, R2)
    rt.write_text(s)
    print("apu ring injected: %s" % rt)
main()
