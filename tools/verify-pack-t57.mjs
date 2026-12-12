// verify-pack-t57.mjs: dungeon t57 walker A/B/C/D animation frames.
// Single-walker B0 pack (only record 0 is type 57), warp_raw(8), START at f61,
// Right-drive from f860: slot 0 cycles A(f900-901)->B(f902-903)->C(f904-906)->
// D(f907-909)->A(f910-911). Raw OAM row updates are non-atomic (dy7/8/9), so
// frames are compared by normalized top/bottom tile/attribute patterns.
// Trap-free, det x2. Run: node tools/verify-pack-t57.mjs (from frontend/)
import { readFileSync } from 'fs';
import { buildPack } from '../src/pack/builder.js';
import { parseSpawns, serializeSpawns, actorSpriteFor, liveSpriteSummary } from '../src/pack/enemies.js';

const PROJ = '/data/data/com.termux/files/home/storage/AiAgent/def7cmrvqe';
let fail = 0;
const ck = (ok, name, extra) => {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' ' + extra : ''));
  if (!ok) fail = 1;
};
const sameTile = (a, b) => a.t === b.t && a.a === b.a && a.dx === b.dx && a.dy === b.dy;

// Hard-coded live geometry: complete tiles in marker order. Frames B-D reuse
// frame A's top row; only the bottom row changes.
const TOP = [
  { t: 0x20, a: 0x50, dx: 0, dy: 0 },
  { t: 0x10, a: 0x40, dx: 8, dy: 0 },
  { t: 0x15, a: 0x40, dx: 16, dy: 0 }
];
const BOTTOM = {
  A: [
    { t: 0x30, a: 0x10, dx: 0, dy: 8 },
    { t: 0x0c, a: 0x40, dx: 8, dy: 8 },
    { t: 0x40, a: 0x10, dx: 16, dy: 8 }
  ],
  B: [
    { t: 0x40, a: 0x10, dx: 0, dy: 8 },
    { t: 0x0c, a: 0x40, dx: 8, dy: 8 },
    { t: 0x30, a: 0x50, dx: 16, dy: 8 }
  ],
  C: [
    { t: 0x30, a: 0x50, dx: 0, dy: 8 },
    { t: 0x0c, a: 0x40, dx: 8, dy: 8 },
    { t: 0x50, a: 0x10, dx: 16, dy: 8 }
  ],
  D: [
    { t: 0x50, a: 0x10, dx: 0, dy: 8 },
    { t: 0x0c, a: 0x40, dx: 8, dy: 8 },
    { t: 0x30, a: 0x10, dx: 16, dy: 8 }
  ]
};
const NAMES = ['A', 'B', 'C', 'D'];

const spec = actorSpriteFor(false, 57);
ck(!!spec && spec.sub === 0 && spec.w === 24 && spec.h === 16, 't57 geometry');
ck(!!spec && Array.isArray(spec.frames) && spec.frames.map((f) => f.name).join('/') === 'A/B/C/D', 't57 frame names');
ck(!!spec && spec.frames.every((f, i) => f.tiles.length === 6 && f.tiles.every((z, j) => sameTile(z, [...TOP, ...BOTTOM[NAMES[i]]][j]))), 't57 frame tiles');
ck(!!spec && spec.tiles.length === 6 && spec.tiles.every((z, j) => sameTile(z, spec.frames[0].tiles[j])), 't57 marker stays frame A');
ck(liveSpriteSummary(false, 57).indexOf('6spr') >= 0, 't57 summary stays 6spr');

const rom = new Uint8Array(readFileSync(PROJ + '/work/roms-dev/blaster-master-usa.nes'));
const parsed = parseSpawns(buildPack(rom, 'ref.nes').pack.prg[3]);
const list = parsed.lists.find((z) => z.key === 'B0');
const types = new Uint8Array(list.n + 1);
types.fill(0);
types[0] = 57;
types[list.n] = list.types[list.n];
const cooked = serializeSpawns(parsed, { B0: { types, xs: list.xs.slice(), ys: list.ys.slice() } });
ck(cooked.ok, 't57 single-walker pack cooks');
const pack = { prg: buildPack(rom, 'ref.nes').pack.prg.map((b) => b.slice()), chr: buildPack(rom, 'ref.nes').pack.chr.map((b) => b.slice()) };
pack.prg[3] = cooked.bytes;
const concat = (banks) => {
  const out = new Uint8Array(banks[0].length * banks.length);
  banks.forEach((b, i) => out.set(b, i * banks[0].length));
  return out;
};
const wasm = await WebAssembly.compile(readFileSync(PROJ + '/frontend/build/game.wasm'));

function clustersFor(vis) {
  const used = new Set();
  const out = [];
  for (let i = 0; i < vis.length; i += 1) {
    if (used.has(i)) continue;
    const stack = [i];
    used.add(i);
    const comp = [];
    while (stack.length) {
      const a = stack.pop();
      comp.push(vis[a]);
      for (let j = 0; j < vis.length; j += 1) {
        if (used.has(j)) continue;
        if (Math.abs(vis[j].x - vis[a].x) <= 16 && Math.abs(vis[j].y - vis[a].y) <= 16) {
          used.add(j);
          stack.push(j);
        }
      }
    }
    out.push(comp);
  }
  return out;
}

function patternFor(comp) {
  if (comp.length !== 6) return '';
  const rows = comp.slice().sort((a, b) => a.y - b.y || a.x - b.x);
  const top = rows.slice(0, 3).sort((a, b) => a.x - b.x);
  const bottom = rows.slice(3).sort((a, b) => a.x - b.x);
  return [...top, ...bottom].map((z) => z.t + ',' + z.a).join('|');
}
const wanted = {};
for (const name of NAMES) {
  wanted[name] = [...TOP, ...BOTTOM[name]].map((z) => z.t + ',' + z.a).join('|');
}
const TARGETS = [[900, 'A'], [902, 'B'], [904, 'C'], [907, 'D'], [910, 'A']];

async function runOnce() {
  let n = -1;
  const rows = [];
  const inst = await WebAssembly.instantiate(wasm, { env: { host_frame: () => {
    n += 1;
    const ex = inst.exports;
    ex.bm_set_pad(n === 61 ? 8 : (n >= 860 ? 128 : 0));
    if (n === 700) ex.bm_warp_raw(8);
    if (TARGETS.some(([f]) => f === n)) {
      ex.bm_snap();
      const ram = new Uint8Array(2048);
      for (let a = 0; a < 2048; a += 1) ram[a] = ex.bm_ram_rd(a);
      const mem = new Uint8Array(ex.memory.buffer);
      const op = ex.bm_oam_ptr();
      const vis = [];
      for (let s = 0; s < 64; s += 1) {
        const y = mem[op + s * 4];
        if (y >= 0xef) continue;
        vis.push({ y, t: mem[op + s * 4 + 1], a: mem[op + s * 4 + 2], x: mem[op + s * 4 + 3] });
      }
      rows.push({ n, hp: ram[0x40d], actor: ram[1024], pats: clustersFor(vis).map(patternFor).filter(Boolean) });
    }
    if (n > 910) throw new Error('STOP');
  } } });
  try {
    const ex = inst.exports;
    const mem = new Uint8Array(ex.memory.buffer);
    mem.set(concat(pack.prg), ex.bm_stage_ptr());
    ex.bm_load_prg();
    mem.set(concat(pack.chr), ex.bm_stage_ptr());
    ex.bm_load_chr();
    ex.bm_boot();
  } catch (e) { if (e.message !== 'STOP') throw e; }
  return { trap: inst.exports.bm_trap_flag(), rows };
}

const first = await runOnce();
const second = await runOnce();
ck(first.trap === 0 && second.trap === 0, 't57 live trap-free');
ck(JSON.stringify(first.rows) === JSON.stringify(second.rows), 't57 live det-x2');
ck(first.rows.length === TARGETS.length && first.rows.every((r) => r.hp === 255 && r.actor === 3), 't57 live slot/hp');
for (const [frame, name] of TARGETS) {
  const row = first.rows.find((r) => r.n === frame);
  ck(!!row && row.pats.includes(wanted[name]), 't57 live f' + frame + ' frame ' + name);
}

console.log(fail ? 'RESULT FAIL' : 'RESULT ALL-GREEN');
process.exit(fail ? 1 : 0);
