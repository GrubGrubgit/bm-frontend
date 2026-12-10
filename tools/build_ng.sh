#!/bin/sh
# build_ng.sh: NG wasm build (pilot TU banks 3-7 + runtime, trap rewrite, freestanding).
set -e
cd "$(dirname "$0")/.."
NG=../ng-recomp
for b in 3 4 5 6 7; do
  if [ ! -f "$NG/tools/lift/build/bank$b.c" ]; then echo "missing NG bank lift output"; exit 1; fi
done
if [ ! -f "$NG/tools/lift/runtime.h" ]; then echo "missing NG runtime.h"; exit 1; fi
echo "ng TU source: $NG/tools/lift/build"
mkdir -p build/vendor_ng
cp "$NG/tools/lift/runtime.h" build/vendor_ng/runtime.h
python3 tools/apu_vendor.py build/vendor_ng ng
python3 - "$NG" build/vendor_ng <<"PYEOF"
import sys
ng, vd = sys.argv[1], sys.argv[2]
q = chr(34)
inc = chr(35) + "include " + q + "runtime.h" + q
out = []
for b in ["3", "4", "5", "6", "7"]:
    s = open(ng + "/tools/lift/build/bank" + b + ".c").read()
    assert s.count(inc) == 1, "bank" + b + " include drift"
    out.append(s.replace(inc, ""))
body = "".join(out)
n = body.count("__builtin_trap();")
body = body.replace("__builtin_trap();", "ng_trap(__func__);")
open(vd + "/combined_ng.c", "w").write('#include "runtime.h"' + chr(10) + body)
print("ng traps rewritten:", n)
PYEOF
python3 tools/ng_vendor.py
clang --target=wasm32-unknown-unknown ${O_LEVEL:--O1} -mtail-call -ffreestanding -nostdlib -c -Itools/wasm-shim -Ibuild/vendor_ng src/core/ng_api.c -o build/ng.o
wasm-ld --no-entry --export-all --no-gc-sections --allow-undefined build/ng.o -o build/ng.wasm
ls -la build/ng.wasm
