// verify-live-fqjts.mjs: live-pad regression gate for the FQ/JTS wasm ports.
// Before the pad_fn fix, fq/jts_set_pad was write-only (pad_fn replayed the
// tape buffer only), so touch/keyboard/gamepad input died in the engine.
// Usage (cwd = frontend/): node --stack-size=65536 tools/verify-live-fqjts.mjs
// Checks per game: (1) 300f zero-input run is trap-free and deterministic;
// (2) same run with live pads driven via set_pad (Start, then Right+A)
// diverges from the zero-input hashes (input is live); (3) driven run is
// trap-free. ROMs default to build/fq-rom.nes + build/jts-rom.nes.
import { readFileSync } from "fs";
let fail = 0;
const ck = (ok, name) => { console.log((ok ? "PASS" : "FAIL") + " " + name); if (!ok) fail = 1; };
async function run(game, wasmPath, romPath, K, padAt) {
  const bytes = readFileSync(wasmPath);
  const rom = new Uint8Array(readFileSync(romPath));
  const prg = rom.slice(16, 16 + 131072), chr = rom.slice(16 + 131072, 16 + 262144);
  const hashes = [];
  const p = await WebAssembly.instantiate(bytes, { env: { host_frame: f => {
    inst.exports[game + "_set_pad"](padAt ? padAt(f) : 0);
    hashes.push(inst.exports[game + "_hash"]() >>> 0);
    if (f + 1 >= K) throw new Error("STOP");
  } } });
  const inst = p.instance;
  const ex = inst.exports;
  const mem = () => new Uint8Array(ex.memory.buffer);
  mem().set(prg, ex[game + "_stage_ptr"]()); ex[game + "_load_prg"]();
  mem().set(chr, ex[game + "_stage_ptr"]()); ex[game + "_load_chr"]();
  try { ex[game + "_boot"](); } catch (e) { if (e.message !== "STOP") throw e; }
  return { hashes, trap: ex[game + "_trap_flag"]() };
}
const eq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
// Player-like input: idle, hold Start (title dismiss), Right+A (move/act), release.
const play = f => (f < 30 ? 0 : (f < 90 ? 0x08 : (f < 240 ? 0x81 : 0)));
for (const game of ["fq", "jts"]) {
  const K = 300;
  const z1 = await run(game, "build/" + game + ".wasm", "build/" + game + "-rom.nes", K, null);
  const z2 = await run(game, "build/" + game + ".wasm", "build/" + game + "-rom.nes", K, null);
  ck(eq(z1.hashes, z2.hashes), game + " zero-input deterministic K=" + K);
  ck(z1.trap === 0, game + " zero-input trap-free");
  const p = await run(game, "build/" + game + ".wasm", "build/" + game + "-rom.nes", K, play);
  ck(p.trap === 0, game + " driven trap-free");
  ck(!eq(z1.hashes, p.hashes), game + " live pad diverges from zero-input (input reaches game)");
}
process.exit(fail);
