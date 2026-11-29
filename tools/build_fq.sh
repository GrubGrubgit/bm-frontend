#!/bin/sh
# build_fq.sh: FQ Phase-A wasm build (frozen TU + APU ring + trap rewrite + freestanding).
# CI fallback: sibling fq-recomp checkout preferred; tracked vendor copy
# tools/vendor_tu/combined_fq.c otherwise (same sha gate either way).
set -e
cd "$(dirname "$0")/.."
FROZEN_SHA=9fcc431a26414fcab9d1e42074a22d84a166b7552ae51a60c9851ce13fed71d4
if [ -f ../fq-recomp/build/engine/combined.c ]; then
  SRC=../fq-recomp/build/engine/combined.c
else
  SRC=tools/vendor_tu/combined_fq.c
fi
ACTUAL=$(sha256sum "$SRC" | cut -d" " -f1)
if [ "$ACTUAL" != "$FROZEN_SHA" ]; then echo "frozen TU drift ($SRC): $ACTUAL"; exit 1; fi
if [ -f ../fq-recomp/tools/lift/runtime.h ]; then
  RT=../fq-recomp/tools/lift/runtime.h
else
  echo "missing runtime.h (need fq-recomp checkout)"; exit 1
fi
mkdir -p build/vendor_fq
cp "$SRC" build/vendor_fq/combined_fq.c
cp "$RT" build/vendor_fq/runtime.h
python3 tools/apu_vendor.py build/vendor_fq
python3 -c "c=open('build/vendor_fq/combined_fq.c').read();assert c.count('__builtin_trap();')==17;c=c.replace('__builtin_trap();','fq_trap(__func__);');open('build/vendor_fq/combined_fq.c','w').write(c);print('traps rewritten: 17')"
clang --target=wasm32-unknown-unknown ${O_LEVEL:--O0} -mtail-call -ffreestanding -nostdlib -c -Itools/wasm-shim -Ibuild/vendor_fq src/core/fq_api.c -o build/fq.o
wasm-ld --no-entry --export-all --no-gc-sections --allow-undefined build/fq.o -o build/fq.wasm
ls -la build/fq.wasm
