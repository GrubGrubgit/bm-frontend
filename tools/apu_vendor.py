# apu_vendor.py: game-independent APU ring injection for the FQ/JTS adapters.
# Mirrors the BM precedent (tools/patch_vendor.py hooks 1-2): the vendored
# runtime.h is the game wrapper (core include flattened to the vendored core
# copy), and the $4000-$4017 WR logging goes into the vendored nes_runtime.h
# copy. Canonical fq-recomp/jts-recomp/nes-core sources are never modified.
# Fails loudly on anchor drift.
# Usage: python3 tools/apu_vendor.py build/vendor_fq [fq|jts|ng]
import sys, pathlib
FE = pathlib.Path(__file__).resolve().parent.parent
A2 = "    if (a < 0x4020) return;"
R2 = ("    if (a >= 0x4000 && a < 0x4018) {\n"
      "        int _ah = apu_head & 255;\n"
      "        apu_ring[_ah].a = a; apu_ring[_ah].v = v;\n"
      "        apu_ring[_ah].c = (uint32_t)(cycles & 0xFFFFFFFFu);\n"
      "        apu_head++;\n"
      "    }\n"
      "    if (a < 0x4020) return;")
def main():
    vdir = pathlib.Path(sys.argv[1])
    game = sys.argv[2] if len(sys.argv) > 2 else ("fq" if "vendor_fq" in vdir.name else ("ng" if "vendor_ng" in vdir.name else "jts"))
    assert game in ("fq", "jts", "ng"), game
    wrapper = (FE.parent / ("%s-recomp" % game) / "tools" / "lift" / "runtime.h").resolve()
    rt = wrapper.read_text()
    assert ('#define GAME_ID "%s"' % game) in rt, "wrapper game drift: %s" % wrapper
    _rel = '#include "../../../nes-core/nes_runtime.h"'
    assert rt.count(_rel) == 1, "wrapper core-include drift: %s" % wrapper
    vdir.mkdir(parents=True, exist_ok=True)
    (vdir / "runtime.h").write_text(rt.replace(_rel, '#include "nes_runtime.h"'))
    nc = (FE.parent / "nes-core" / "nes_runtime.h").resolve().read_text()
    assert "ApuEv apu_ring[256];" in nc, "core must carry the APU ring"
    assert nc.count(A2) == 1, "core WR anchor drift"
    (vdir / "nes_runtime.h").write_text(nc.replace(A2, R2))
    print("apu ring injected: %s + nes_runtime.h" % (vdir / "runtime.h"))
main()
