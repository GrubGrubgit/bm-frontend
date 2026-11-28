// verify-enhance-sync: shell adopt-only visits + watchdog (DOM-stubbed, no boot).
// Run: node tools/verify-enhance-sync.mjs (from frontend/)
import { readFileSync } from 'fs';
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };

// ---- statics on shipped source ----
const src = readFileSync(new URL('../src/ui/enhance.js', import.meta.url));
const S = src.toString();
ok('statics: adopt-only, no restore path', S.includes('Adopt-only') && !S.includes('loadVisits') && !S.includes('writeVisitBytes'), '');
ok('statics: watchdog + pack reset wired', S.includes('watchTimer') && S.includes('healed enhanced') && S.includes('healed saves') && S.includes('bm_visit_reset'), '');

// ---- minimal DOM/localStorage stubs ----
const els = [];
function mkEl(tag) {
  const el = {
    tag, children: [], style: {}, dataset: {}, checked: false, disabled: false,
    textContent: '', id: '', type: '', title: '',
    appendChild(c) { this.children.push(c); return c; },
    removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); },
    addEventListener() {}, before() {}, remove() {},
  };
  Object.defineProperty(el, 'firstChild', { get() { return this.children[0] || null; } });
  els.push(el);
  return el;
}
const logLines = [];
globalThis.document = {
  createElement: (t) => mkEl(t),
  createTextNode: (s) => ({ text: String(s) }),
  getElementById: (id) => {
    if (id === 'logEl') return mkEl('div');
    return null;
  },
};
const lsMap = new Map();
globalThis.localStorage = {
  getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
  setItem: (k, v) => { lsMap.set(k, String(v)); },
  removeItem: (k) => { lsMap.delete(k); },
};

// ---- fake engine ----
function fakeEngine() {
  const visits = new Uint8Array(128);
  const memBuf = new ArrayBuffer(65536);
  const ex = {
    __calls: { set: 0, reset: 0, enhancedSet: 0, savingSet: 0, mapSet: 0 },
    __enh: 0, __sav: 0, __map: 1,
    bm_enhanced_set(v) { this.__enh = v ? 1 : 0; this.__calls.enhancedSet++; },
    bm_enhanced_get() { return this.__enh; },
    bm_saving_set(v) { this.__sav = v ? 1 : 0; this.__calls.savingSet++; },
    bm_saving_get() { return this.__sav; },
    bm_map_show_set(v) { this.__map = v ? 1 : 0; this.__calls.mapSet++; },
    bm_map_show_get() { return this.__map; },
    bm_visit_ptr() { return 1000; },
    bm_visit_cur() { return 5; },
    bm_visit_set() { this.__calls.set++; },
    bm_visit_reset() { visits.fill(0); this.__calls.reset++; },
    bm_ram_rd(a) { if (a === 221) return 1; if (a === 894) return 1; if (a === 20) return 9; return 0; },
    bm_map_invalidate() {},
    memory: { buffer: memBuf },
  };
  // expose visits at ptr
  const u8 = new Uint8Array(memBuf);
  // leave visits zeroed; readVisitBytes slices [1000,1128)
  return ex;
}

const { buildEnhancePanel } = await import('../src/ui/enhance.js');

// one host slot whose .inst we can swap to simulate respawn
let curInst = null;
const hostObj = { get inst() { return curInst; } };
let packId = 'test-pack';
const env = {
  log: (m) => { logLines.push(String(m)); },
  host: () => hostObj,
  packTag: () => ({ pack: packId, packCrc: 'crc1' }),
  engine: () => 'wasm',
  frame: () => 0,
};
const apply = buildEnhancePanel(env);
// enable master + saving + map via localStorage defaults? panel reads LS (empty => false).
// Drive through the checkboxes? Simpler: set LS then rebuild? Instead call apply with ex that has setters;
// first apply on fresh inst should push defaults (0/0/1). Then simulate user enabling via direct LS + rebuild.
ok('panel builds + apply callable', typeof apply === 'function', '');

{
  const ex1 = fakeEngine();
  curInst = { exports: ex1 };
  // default flags off: apply should push 0/0 (map default true => 1)
  apply(ex1);
  await new Promise((r) => setTimeout(r, 50));
  ok('fresh engine gets initial push', ex1.__calls.enhancedSet >= 1 && ex1.__calls.savingSet >= 1, JSON.stringify(ex1.__calls));
  const n0 = ex1.__calls.enhancedSet;
  apply(ex1);
  await new Promise((r) => setTimeout(r, 20));
  ok('steady frames push nothing new', ex1.__calls.enhancedSet === n0, 'n0=' + n0 + ' now=' + ex1.__calls.enhancedSet);
  // simulate respawn: new inst, same desired flags -> must re-push
  const ex2 = fakeEngine();
  curInst = { exports: ex2 };
  logLines.length = 0;
  apply(ex2);
  await new Promise((r) => setTimeout(r, 50));
  ok('respawn re-pushes all flags', ex2.__calls.enhancedSet >= 1 && ex2.__calls.savingSet >= 1, JSON.stringify(ex2.__calls));
  ok('respawn logs fresh-engine line', logLines.some((l) => l.includes('fresh engine')), logLines.join(' | ').slice(0, 300));
  // watchdog: externally clear enhanced on live engine, run 35 applies -> healed
  ex2.__enh = 1; // pretend desired is on? defaults are off (master false) so live 1 vs want 0 would heal to 0.
  // Force desired ON by flipping internal? Can't reach st; instead verify heal direction agnostic: corrupt to opposite and expect re-push.
  // With defaults (master off => want 0): set live to 1, watchdog should set back to 0 within 30 frames.
  ex2.__enh = 1;
  const before = ex2.__calls.enhancedSet;
  for (let i = 0; i < 35; i++) apply(ex2);
  await new Promise((r) => setTimeout(r, 20));
  ok('watchdog heals enhanced desync <=30f', ex2.__enh === 0 && ex2.__calls.enhancedSet > before, 'enh=' + ex2.__enh + ' calls=' + ex2.__calls.enhancedSet);
  ok('watchdog logs heal line', logLines.some((l) => l.includes('healed')), logLines.join(' | ').slice(0, 400));
  // adopt-only: syncVisits must never call bm_visit_set (no restore). Run several applies incl timer path.
  const setBefore = ex2.__calls.set;
  for (let i = 0; i < 250; i++) apply(ex2);
  await new Promise((r) => setTimeout(r, 100));
  ok('adopt-only never restores visits (no bm_visit_set)', ex2.__calls.set === setBefore, 'set=' + ex2.__calls.set);
  // pack switch calls bm_visit_reset once (fresh map for new pack)
  const rstBefore = ex2.__calls.reset;
  packId = 'other-pack';
  apply(ex2);
  await new Promise((r) => setTimeout(r, 100));
  ok('pack switch resets visits', ex2.__calls.reset === rstBefore + 1, 'reset=' + ex2.__calls.reset);
}

console.log('---- enhance-sync: ' + pass + ' pass / ' + fail + ' ----');
process.exit(fail ? 1 : 0);
