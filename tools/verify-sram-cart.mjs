// SRAM-cart mechanism proof (S1): WRAM mapping + MMC1 disable + battery image model,
// proven against all three engine runtimes with a standalone C harness
// (no game code needed: harness drives RD/WR directly, cycles pinned so
// sync_dots is a no-op). Battery model: harness dumps the 8KB image, a
// fresh process restores it (what the shell will do with battery files),
// then verifies byte-exact.
// Usage (cwd = frontend/): node tools/verify-sram-cart.mjs
import { execFileSync } from 'child_process';
import { mkdirSync, writeFileSync, rmSync, statSync } from 'fs';

const HARNESS = `#include <stdio.h>
#include <string.h>
#include "runtime.h"
int main(int argc, char **argv) {
  int fails = 0;
  int i;
  cycles = synced_cyc;
  if (argc > 1 && !strcmp(argv[1], "write")) {
    for (i = 0; i < 0x2000; i++) WR(0x6000 + i, (uint8_t)((i & 0xFF) ^ 0xA5));
    FILE *f = fopen(argv[2], "wb");
    if (!f) { puts("open-fail"); return 2; }
    fwrite(wram, 1, 0x2000, f); fclose(f);
    puts("wrote-ok"); return 0;
  }
  if (argc > 1 && !strcmp(argv[1], "verify")) {
    FILE *f = fopen(argv[2], "rb");
    if (!f) { puts("open-fail"); return 2; }
    fread(wram, 1, 0x2000, f); fclose(f);
    for (i = 0; i < 0x2000; i++) {
      uint8_t want = (uint8_t)((i & 0xFF) ^ 0xA5);
      if (RD(0x6000 + i) != want) fails++;
    }
    puts(fails ? "verify-FAIL" : "verify-ok"); return fails ? 1 : 0;
  }
  for (i = 0; i < 0x2000; i++) WR(0x6000 + i, (uint8_t)(i & 0xFF));
  for (i = 0; i < 0x2000; i++) if (RD(0x6000 + i) != (uint8_t)(i & 0xFF)) fails++;
  puts(fails ? "roundtrip-FAIL" : "roundtrip-ok");
  WR(0xA000, 0); WR(0xA000, 0); WR(0xA000, 0); WR(0xA000, 0); WR(0xA000, 1);
  if (RD(0x6000) != 0) { puts("disable-read-FAIL"); fails++; }
  WR(0x6000, 0xBE);
  if (RD(0x6000) != 0) { puts("disable-write-FAIL"); fails++; }
  WR(0xA000, 0); WR(0xA000, 0); WR(0xA000, 0); WR(0xA000, 0); WR(0xA000, 0);
  if (RD(0x6000) != 0) { puts("reenable-FAIL"); fails++; }
  if (RD(0x5FFF) != 0) { puts("guard-lo-FAIL"); fails++; }
  if (RD(0x8000) != 0) { puts("guard-hi-FAIL"); fails++; }
  puts(fails ? "RESULT-FAIL" : "RESULT-OK");
  return fails ? 1 : 0;
}
`;

const RUNTIMES = [
  ['bm', '../recomp/tools/lift'],
  ['fq', '../fq-recomp/tools/lift'],
  ['jts', '../jts-recomp/tools/lift'],
];

let fail = 0;
const ck = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ' ' + n); if (!ok) fail = 1; };
const dir = 'build/sram-cart-tmp';
mkdirSync(dir, { recursive: true });
try {
  writeFileSync(dir + '/harness.c', HARNESS);
  for (const [tag, inc] of RUNTIMES) {
    const bin = dir + '/h' + tag;
    let built = true;
    try {
      execFileSync('gcc', ['-O1', '-I', inc, dir + '/harness.c', '-o', bin], { stdio: 'pipe' });
    } catch (e) { built = false; }
    ck(tag + ' compiles', built);
    if (!built) continue;
    const run = (args) => execFileSync(bin, args, { encoding: 'utf8' });
    let out1 = '', out2 = '';
    try { out1 = run([]); out2 = run([]); } catch (e) { out1 = 'CRASH'; }
    ck(tag + ' roundtrip+disable', out1.includes('roundtrip-ok') && out1.includes('RESULT-OK'));
    ck(tag + ' determinism x2', out1 === out2 && out1.includes('RESULT-OK'));
    const img = dir + '/sram-' + tag + '.img';
    let wrok = false,rok = false;
    try { run(['write', img]); wrok = statSync(img).size === 8192; } catch (e) {}
    ck(tag + ' battery image 8192B', wrok);
    try { const v = run(['verify', img]); rok = v.includes('verify-ok'); } catch (e) {}
    ck(tag + ' battery restore exact', rok);
  }
} finally {
  try { rmSync(dir, { recursive: true, force: true }); } catch (e) {}
}
console.log(fail ? 'RESULT FAIL' : 'RESULT ALL-GREEN');
process.exit(fail);
