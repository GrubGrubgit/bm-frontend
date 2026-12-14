#!/bin/sh
# build_cv2.sh: CV2 Phase-A wasm build (TU + trap rewrite + freestanding).
# Mirrors tools/build_fq.sh. Differences from FQ, all load-bearing:
# - No apu_vendor.py: CV2 runtime.h (cv2-recomp/tools/lift) is self-contained
#   (own RD/WR/NMI/MMC1, no nes-core wrapper); its WR drops $4000-$4017, so
#   Phase-A is video+input only and the APU ring is deferred to Phase-B.
# - No stats vendor rewrites yet (Phase-B editor value); cv2_vendor.py is a
#   structural gate (reset/NMI entries + honest-trap census).
# - Reset/NMI entries are game-specific: b7_entry_C000 (reset) +
#   b7_entry_C046 (NMI), same pair the native engine drives.
set -e
cd "$(dirname "$0")/.."
if [ -f ../cv2-recomp/tools/lift/build/eng/combined.c ]; then
  SRC=../cv2-recomp/tools/lift/build/eng/combined.c
else
  echo "missing live CV2 TU (need ../cv2-recomp checkout + mkpilot.sh)" >&2; exit 1
fi
echo "cv2 TU source: $SRC"
if [ -f ../cv2-recomp/tools/lift/runtime.h ]; then
  RT=../cv2-recomp/tools/lift/runtime.h
else
  echo "missing runtime.h (need cv2-recomp checkout)"; exit 1
fi
mkdir -p build/vendor_cv2
cp "$SRC" build/vendor_cv2/combined_cv2.c
cp "$RT" build/vendor_cv2/runtime.h
if [ -z "$O_LEVEL" ]; then O_LEVEL=-O1; fi
# 313 honest traps (stage-34 census: 309 +4 win_L wrappers 8D12/A7B8/A767/A785 +1 LFFFF/+1 vec-7F84 default +1 dup D96F -2 LA767/LA785 now real).
python3 -c "c=open('build/vendor_cv2/combined_cv2.c').read();assert c.count('__builtin_trap();')==313,c.count('__builtin_trap();');c=c.replace('__builtin_trap();','cv2_trap(__func__);');open('build/vendor_cv2/combined_cv2.c','w').write(c);print('traps rewritten: 313')"
python3 tools/cv2_vendor.py
clang --target=wasm32-unknown-unknown $O_LEVEL -mtail-call -ffreestanding -nostdlib -c -Itools/wasm-shim -Ibuild/vendor_cv2 src/core/cv2_api.c -o build/cv2.o
wasm-ld --no-entry --export-all --no-gc-sections --allow-undefined build/cv2.o -o build/cv2.wasm
ls -la build/cv2.wasm
