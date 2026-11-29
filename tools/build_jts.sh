#!/bin/sh
# build_jts.sh: JTS Phase-A wasm build (frozen TU + setjmp-free rewrite + traps).
# Fails loudly if the frozen TU drifted (integration contract: jts-recomp
# build/engine/combined.c at the frozen sha; regenerate + refreeze by policy).
set -e
cd "$(dirname "$0")/.."
FROZEN_SHA=bd7108053df805853e4a2e0df23c9651405556223850c209b325990c21f72f9f
ACTUAL=$(sha256sum ../jts-recomp/build/engine/combined.c | cut -d" " -f1)
if [ "$ACTUAL" != "$FROZEN_SHA" ]; then echo "frozen TU drift: $ACTUAL"; exit 1; fi
mkdir -p build/vendor_jts
cp ../jts-recomp/build/engine/combined.c build/vendor_jts/combined_jts.c
cp ../jts-recomp/tools/lift/runtime.h build/vendor_jts/runtime.h
python3 tools/jts_vendor.py
clang --target=wasm32-unknown-unknown ${O_LEVEL:--O0} -mtail-call -ffreestanding -nostdlib -c -Itools/wasm-shim -Ibuild/vendor_jts src/core/jts_api.c -o build/jts.o
wasm-ld --no-entry --export-all --no-gc-sections --allow-undefined build/jts.o -o build/jts.wasm
ls -la build/jts.wasm
