// verify-bm-parity.mjs: BM wasm-vs-native A/B proof (NG verify-ng-parity pattern).
// cwd = frontend/. BM_SCRATCH overrides scratch dir (created if missing).
// Legs: boot no-input K=600; play K=4500 with the playtest pad program.
// Native TU rebuilt live in scratch from shipped build/vendor sources.
// Native notes: __heap_base stubbed (wasm-ld-only symbol); main ends via _exit(0) after all output is written (dodges a teardown-time Bionic fortify abort; runs are byte-deterministic).
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from "fs";
import { execFileSync } from "child_process";
import { resolve } from "path";
const FE = process.cwd();
const SCR = resolve(process.env.BM_SCRATCH || FE + "/work/_bmparity");
mkdirSync(SCR, { recursive: true });
const ROMPATH = "/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe/work/roms-dev/blaster-master-usa.nes";
const WASM = readFileSync(FE + "/build/game.wasm");
function padAt(leg, f) {
  const A = 1, B = 2, SEL = 4, START = 8, UP = 16, LEFT = 64, RIGHT = 128;
  if (leg === 0) return 0;
  if (f >= 2700 && f < 2705) return START;
  if (f < 2800) return 0;
  if (f < 4200) { const t = (f - 2800) % 120; return t < 5 ? RIGHT | B : RIGHT; }
  if (f < 4230) return SEL;
  if (f < 4330) return RIGHT;
  if (f < 4430) return LEFT;
  if (f < 4460) return 0;
  if (f < 4470) return B;
  if (f < 4800) return 0;
  if (f < 4830) return UP;
  if (f < 4835) return START;
  if (f < 4840) return 0;
  if (f < 4845) return START;
  if (f < 5200) return 0;
  if (f < 5300) return RIGHT | B;
  if (f < 5310) return A;
  if (f < 6200) { const t = f % 60; return t < 30 ? RIGHT : LEFT | B; }
  return 0;
}
const MAIN = [
"#include <stdio.h>",
"#include <string.h>",
"#include <stdint.h>",
"#include <stdlib.h>",
"#include <setjmp.h>",
"#include <unistd.h>",
"extern uint8_t prg[8][0x4000];",
"extern uint8_t chr[131072];",
"extern uint8_t ram[2048];",
"extern uint8_t vram[2048];",
"extern uint8_t pal[32];",
"extern uint8_t scx;",
"extern uint8_t scy;",
"extern uint8_t reg2000;",
"extern uint8_t reg2001;",
"extern uint8_t chr0;",
"extern uint8_t chr1;",
"extern uint8_t mmc_ctrl;",
"unsigned char __heap_base;",
"uint32_t bm_hash(void);",
"void bm_boot(void);",
"int bm_trap_flag(void);",
"void bm_set_pad(int m);",
"int bm_frame_no(void);",
"static jmp_buf jb;",
"static int Kg;",
"static int legg;",
"static int padprog(int f) {",
"  if (legg == 0) return 0;",
"  if (f >= 2700 && f < 2705) return 8;",
"  if (f < 2800) return 0;",
"  if (f < 4200) { int t = (f - 2800) % 120; return t < 5 ? 130 : 128; }",
"  if (f < 4230) return 4;",
"  if (f < 4330) return 128;",
"  if (f < 4430) return 64;",
"  if (f < 4460) return 0;",
"  if (f < 4470) return 2;",
"  if (f < 4800) return 0;",
"  if (f < 4830) return 16;",
"  if (f < 4835) return 8;",
"  if (f < 4840) return 0;",
"  if (f < 4845) return 8;",
"  if (f < 5200) return 0;",
"  if (f < 5300) return 130;",
"  if (f < 5310) return 1;",
"  if (f < 6200) { int t = f % 60; return t < 30 ? 128 : 66; }",
"  fflush(stdout); _exit(0);",
"}",
"void host_frame(int f) {",
"  bm_set_pad(padprog(f));",
"  printf(\"%08x\", bm_hash());",
"  putchar(10);",
"  if (f + 1 >= Kg) longjmp(jb, 1);",
"}",
"int main(int argc, char **argv) {",
"  Kg = atoi(argv[2]);",
"  legg = atoi(argv[3]);",
"  FILE *rf = fopen(argv[1], \"rb\");",
"  if (!rf) { puts(\"no rom\"); return 2; }",
"  uint8_t hdr[16];",
"  if (fread(hdr, 1, 16, rf) != 16) { puts(\"bad hdr\"); return 2; }",
"  if (fread(prg, 1, 131072, rf) != 131072) { puts(\"short prg\"); return 2; }",
"  if (fread(chr, 1, 131072, rf) != 131072) { puts(\"short chr\"); return 2; }",
"  fclose(rf);",
"  if (setjmp(jb) == 0) bm_boot();",
"  printf(\"TRAP %d FRAMES %d\", bm_trap_flag(), bm_frame_no());",
"  putchar(10);",
"  { FILE *wf = fopen(argv[4], \"wb\");",
"    uint8_t foot[64];",
"    int i;",
"    if (!wf) { puts(\"no snap out\"); return 2; }",
"    fwrite(ram, 1, 2048, wf);",
"    fwrite(vram, 1, 2048, wf);",
"    for (i = 0; i < 64; i++) foot[i] = 0;",
"    for (i = 0; i < 32; i++) foot[i] = pal[i];",
"    foot[32] = scx; foot[33] = scy; foot[34] = reg2000; foot[35] = chr0;",
"    foot[36] = chr1; foot[37] = mmc_ctrl; foot[38] = reg2001;",
"    fwrite(foot, 1, 39, wf);",
"    fclose(wf); }",
"  fflush(stdout); _exit(0);",
"}",
].join(String.fromCharCode(10));
copyFileSync(FE + "/build/vendor/combined_off.c", SCR + "/combined_off.c");
copyFileSync(FE + "/build/vendor/runtime.h", SCR + "/runtime.h");
copyFileSync(FE + "/build/vendor/nes_runtime.h", SCR + "/nes_runtime.h");
let tu = readFileSync(FE + "/src/core/bm_api.c", "utf8");
const ia = tu.indexOf("__attribute__((import_module");
const ib = tu.indexOf(";", ia);
tu = tu.slice(0, ia) + "void host_frame(int frame);" + tu.slice(ib + 1);
writeFileSync(SCR + "/bm_tu.c", tu);
writeFileSync(SCR + "/bm_main.c", MAIN);
execFileSync("cc", ["-O0", "-I", SCR, SCR + "/bm_tu.c", SCR + "/bm_main.c", "-o", SCR + "/bm_run"], { stdio: "inherit" });
function runNative(leg, K, snapPath) {
  const out = execFileSync(SCR + "/bm_run", [ROMPATH, String(K), String(leg), snapPath], { maxBuffer: 96 * 1024 * 1024, stdio: ["ignore", "pipe", "inherit"] }).toString().split(String.fromCharCode(10));
  const tail = out[K].split(" ");
  return { hashes: out.slice(0, K), trap: +(tail[1]), frames: +(tail[3]), snap: readFileSync(snapPath) };
}
async function runWasm(leg, K) {
  const hashes = [];
  let inst = null;
  const p = await WebAssembly.instantiate(WASM, { env: { host_frame: (f) => {
    inst.exports.bm_set_pad(padAt(leg, f));
    hashes.push((inst.exports.bm_hash() >>> 0).toString(16).padStart(8, "0"));
    if (f + 1 >= K) throw new Error("STOP");
  } } });
  inst = p.instance;
  const mem = () => new Uint8Array(inst.exports.memory.buffer);
  const rom = new Uint8Array(readFileSync(ROMPATH));
  mem().set(rom.slice(16, 16 + 131072), inst.exports.bm_stage_ptr());
  inst.exports.bm_load_prg();
  mem().set(rom.slice(16 + 131072, 16 + 262144), inst.exports.bm_stage_ptr());
  inst.exports.bm_load_chr();
  try { inst.exports.bm_boot(); } catch (e) { if (e.message !== "STOP") throw e; }
  const trap = inst.exports.bm_trap_flag();
  inst.exports.bm_snap();
  const sp = inst.exports.bm_stage_ptr();
  const snap = Buffer.from(new Uint8Array(inst.exports.memory.buffer).slice(sp, sp + 4135));
  return { hashes: hashes, trap: trap, snap: snap };
}
let fail = 0;
const ck = (ok, name) => { console.log((ok ? "PASS " : "FAIL ") + name); if (!ok) fail = 1; };
for (const leg of [{ tag: "boot", leg: 0, K: 600 }, { tag: "play", leg: 1, K: 4500 }]) {
  const a = await runWasm(leg.leg, leg.K);
  const b = await runWasm(leg.leg, leg.K);
  ck(a.hashes.join(",") === b.hashes.join(","), leg.tag + " reset-determinism K=" + leg.K);
  const n = runNative(leg.leg, leg.K, SCR + "/snap-" + leg.tag + ".bin");
  ck(n.trap === 0, leg.tag + " native trap-free");
  ck(a.trap === 0, leg.tag + " wasm trap-free");
  ck(n.frames === leg.K, leg.tag + " native frames K=" + leg.K);
  ck(n.hashes.join(",") === a.hashes.join(","), leg.tag + " wasm-vs-native hashes n=" + leg.K);
  ck(Buffer.from(n.snap).equals(a.snap), leg.tag + " wasm-vs-native snap bytes");
}
console.log(fail ? "RESULT FAIL" : "RESULT ALL-GREEN");
process.exit(fail);
