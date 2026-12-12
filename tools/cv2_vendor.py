# tools/cv2_vendor.py -- CV2 Phase-A vendor gate (structural, no rewrites yet).
# The trap rewrite lives in build_cv2.sh (299 honest traps, stage-24 census).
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
assert s.count("cv2_trap(__func__);") == 298, s.count("cv2_trap(__func__);")
assert "__builtin_trap" not in s, "unrewritten trap left"
for pre in ("b0_", "b1_", "b3_", "b4_", "b7_"):
    assert pre in s, pre
assert '#include "runtime.h"' in s, "TU must include vendored runtime.h"
print("cv2 vendor gate: reset+NMI present, 299 honest sites (298 linked, D96F stub dropped like mkcombo), banks b0/b1/b3/b4/b7")
