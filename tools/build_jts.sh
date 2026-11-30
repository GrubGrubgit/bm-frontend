#!/bin/sh
# build_jts.sh: JTS Phase-A wasm build (TU + APU ring + setjmp-free rewrite + traps).
# Sibling jts-recomp checkout preferred; tracked vendor copy
# tools/vendor_tu/combined_jts.c otherwise. Nothing frozen: builds current sources.
set -e
cd "$(dirname "$0")/.."
if [ -f ../jts-recomp/build/engine/combined.c ]; then
  SRC=../jts-recomp/build/engine/combined.c
else
  SRC=tools/vendor_tu/combined_jts.c
fi
echo "jts TU source: $SRC"
if [ -f ../jts-recomp/tools/lift/runtime.h ]; then
  RT=../jts-recomp/tools/lift/runtime.h
else
  echo "missing runtime.h (need jts-recomp checkout)"; exit 1
fi
mkdir -p build/vendor_jts
cp "$SRC" build/vendor_jts/combined_jts.c
cp "$RT" build/vendor_jts/runtime.h
python3 tools/apu_vendor.py build/vendor_jts
python3 tools/jts_vendor.py
clang --target=wasm32-unknown-unknown ${O_LEVEL:--O0} -mtail-call -ffreestanding -nostdlib -c -Itools/wasm-shim -Ibuild/vendor_jts src/core/jts_api.c -o build/jts.o
wasm-ld --no-entry --export-all --no-gc-sections --allow-undefined build/jts.o -o build/jts.wasm
ls -la build/jts.wasm
