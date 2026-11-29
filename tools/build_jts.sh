#!/bin/sh
# build_jts.sh: JTS Phase-A wasm build (frozen TU + APU ring + setjmp-free rewrite + traps).
# CI fallback: sibling jts-recomp checkout preferred; tracked vendor copy
# tools/vendor_tu/combined_jts.c otherwise (same sha gate either way).
set -e
cd "$(dirname "$0")/.."
FROZEN_SHA=c0361a85d21babb5c126aa17dae1ddae849e029398763f7b0a5c6636d3b1974d
if [ -f ../jts-recomp/build/engine/combined.c ]; then
  SRC=../jts-recomp/build/engine/combined.c
else
  SRC=tools/vendor_tu/combined_jts.c
fi
ACTUAL=$(sha256sum "$SRC" | cut -d" " -f1)
if [ "$ACTUAL" != "$FROZEN_SHA" ]; then echo "frozen TU drift ($SRC): $ACTUAL"; exit 1; fi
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
