// src/ui/tweaks.js -- cheats panel (Blaster Master RAM cheats).
// Built dynamically by app.js L6 wiring (no index.html change). Per-frame
// pins run via the host cheatsApply hook while the engine is suspended in
// host_frame; one-shot writes go straight through the bm_ram_wr export.
// Wasm engine only (MesenHost has no RAM exports). All addresses verified
// against recomp/gen/combined_off.c + ROM tables (see CURRENT_TASK.md).
export const cheatState = {
  pinLives: false, lives: 2,
  pinCont: false, cont: 5,
  invincible: false,
  ammoH: 0, ammoL: 0, ammoM: 0, pinAmmo: false,
  pinHover: false,
  gunSel: 7, gunLock: false,
  upgrades99: 0,
};
// Tank-part names for 9 bits (pause-overlay names); SPIKE 0 is dead.
const PARTS = [
  ["HOVER", 0x01], ["DIVE", 0x02], ["WALL1", 0x04], ["WALL2", 0x08],
  ["CRUSHER", 0x10], ["SPIKE*", 0x20], ["HYPER", 0x40], ["KEY", 0x80],
];
// Boss-grant link: 9 bit -> FC bit (L_BF8A per area, via b4_9FF1).
const FC_LINK = { 0x40: 0x01, 0x10: 0x02, 0x01: 0x04, 0x80: 0x08, 0x02: 0x10, 0x04: 0x20, 0x08: 0x40 };
export function applyTweaks(ex) {
  if (!ex || !ex.bm_ram_wr) return;
  const s = cheatState;
  if (s.pinLives) ex.bm_ram_wr(0xDD, s.lives);
  if (s.pinCont) ex.bm_ram_wr(0x37E, s.cont);
  if (s.invincible) ex.bm_ram_wr(0x7E, 0);
  if (s.pinHover) ex.bm_ram_wr(0x92, 0xFF);
  if (s.pinAmmo) { ex.bm_ram_wr(0x6F0, 99); ex.bm_ram_wr(0x6F1, 99); ex.bm_ram_wr(0x6F2, 99); }
  if (s.gunLock) ex.bm_ram_wr(0xC3, s.gunSel);
}
function numInput(parent, label, value, min, max, onSet) {
  const lab = document.createElement("label");
  lab.textContent = label + " ";
  const inp = document.createElement("input");
  inp.type = "number"; inp.min = String(min); inp.max = String(max);
  inp.value = String(value); inp.style.width = "56px";
  inp.addEventListener("change", () => {
    let v = Math.round(Number(inp.value));
    if (!(v >= min)) v = min;
    if (v > max) v = max;
    inp.value = String(v);
    onSet(v);
  });
  lab.appendChild(inp);
  parent.appendChild(lab);
  return inp;
}
function checkBox(parent, label, value, onSet) {
  const lab = document.createElement("label");
  const inp = document.createElement("input");
  inp.type = "checkbox"; inp.checked = !!value;
  inp.addEventListener("change", () => onSet(!!inp.checked));
  lab.appendChild(inp);
  lab.appendChild(document.createTextNode(" " + label));
  parent.appendChild(lab);
  return inp;
}
function btn(parent, label, onClick) {
  const b = document.createElement("button");
  b.textContent = label;
  b.addEventListener("click", () => { try { onClick(); } catch (e) {} });
  parent.appendChild(b);
  return b;
}
function row(parent) {
  const d = document.createElement("div");
  d.className = "shellRow";
  parent.appendChild(d);
  return d;
}
export function buildTweaksPanel(env) {
  const log = env.log || (() => {});
  const ram = () => { try { return env.ram() || null; } catch (e) { return null; } };
  const anchor = document.getElementById("logEl");
  if (!anchor) { log("tweaks: logEl missing"); return; }
  const det = document.createElement("details");
  det.id = "tweaksCtn";
  const sum = document.createElement("summary");
  sum.textContent = "Tweaks (cheats, wasm engine only)";
  sum.style.cssText = "cursor:pointer;padding:8px;background:#223;font-size:16px";
  det.appendChild(sum);
  const s = cheatState;
  let r = row(det);
  const livesInp = numInput(r, "lives", s.lives, 0, 99, (v) => { s.lives = v; });
  btn(r, "Set", () => { const ex = ram(); if (!ex) return log("tweaks: start the game first (wasm)"); ex.bm_ram_wr(0xDD, s.lives); log("tweaks: lives=" + s.lives); });
  checkBox(r, "unlimited", s.pinLives, (v) => { s.pinLives = v; s.lives = Math.round(Number(livesInp.value)); log("tweaks: unlimited lives " + (v ? "on" : "off")); });
  r = row(det);
  const contInp = numInput(r, "continues", s.cont, 0, 9, (v) => { s.cont = v; });
  btn(r, "Set", () => { const ex = ram(); if (!ex) return log("tweaks: start the game first (wasm)"); ex.bm_ram_wr(0x37E, s.cont); log("tweaks: continues=" + s.cont); });
  checkBox(r, "unlimited", s.pinCont, (v) => { s.pinCont = v; s.cont = Math.round(Number(contInp.value)); log("tweaks: unlimited continues " + (v ? "on" : "off")); });
  r = row(det);
  checkBox(r, "invincible (no contact damage)", s.invincible, (v) => { s.invincible = v; log("tweaks: invincible " + (v ? "on" : "off")); });
  r = row(det);
  const aH = numInput(r, "homing", s.ammoH, 0, 99, (v) => { s.ammoH = v; });
  const aL = numInput(r, "lightning", s.ammoL, 0, 99, (v) => { s.ammoL = v; });
  const aM = numInput(r, "multi", s.ammoM, 0, 99, (v) => { s.ammoM = v; });
  btn(r, "Set", () => {
    const ex = ram(); if (!ex) return log("tweaks: start the game first (wasm)");
    s.ammoH = Math.round(Number(aH.value)); s.ammoL = Math.round(Number(aL.value)); s.ammoM = Math.round(Number(aM.value));
    ex.bm_ram_wr(0x6F0, s.ammoH); ex.bm_ram_wr(0x6F1, s.ammoL); ex.bm_ram_wr(0x6F2, s.ammoM);
    log("tweaks: ammo=" + s.ammoH + "/" + s.ammoL + "/" + s.ammoM);
  });
  checkBox(r, "unlimited (99)", s.pinAmmo, (v) => { s.pinAmmo = v; log("tweaks: unlimited ammo " + (v ? "on" : "off")); });
  r = row(det);
  checkBox(r, "unlimited hover energy", s.pinHover, (v) => { s.pinHover = v; log("tweaks: unlimited hover " + (v ? "on" : "off")); });
  r = row(det);
  const glab = document.createElement("label");
  glab.textContent = "gun ";
  const gsel = document.createElement("select");
  for (let g = 0; g <= 7; g++) { const o = document.createElement("option"); o.value = String(g); o.textContent = String(g); gsel.appendChild(o); }
  gsel.value = String(s.gunSel);
  gsel.addEventListener("change", () => { s.gunSel = Math.round(Number(gsel.value)); });
  glab.appendChild(gsel);
  r.appendChild(glab);
  btn(r, "Set", () => { const ex = ram(); if (!ex) return log("tweaks: start the game first (wasm)"); ex.bm_ram_wr(0xC3, s.gunSel); log("tweaks: gun=" + s.gunSel); });
  checkBox(r, "lock (no loss on damage)", s.gunLock, (v) => { s.gunLock = v; log("tweaks: gun lock " + (v ? "on" : "off")); });
  r = row(det);
  const ulab = document.createElement("span");
  ulab.textContent = "tank: ";
  r.appendChild(ulab);
  const boxes = [];
  for (const pair of PARTS) {
    const lab = document.createElement("label");
    const inp = document.createElement("input");
    inp.type = "checkbox";
    lab.appendChild(inp);
    lab.appendChild(document.createTextNode(pair[0]));
    lab.title = "$" + pair[1].toString(16).toUpperCase();
    r.appendChild(lab);
    boxes.push([pair[1], inp]);
  }
  const applyUp = () => {
    const ex = ram(); if (!ex) { log("tweaks: start the game first (wasm)"); return; }
    let m = 0, fc = 0;
    for (const pr of boxes) { if (pr[1].checked) { m |= pr[0]; if (FC_LINK[pr[0]]) fc |= FC_LINK[pr[0]]; } }
    s.upgrades99 = m;
    ex.bm_ram_wr(0x99, m);
    ex.bm_ram_wr(0x3FC, (ex.bm_ram_rd(0x3FC) | fc) & 0xFF);
    log("tweaks: tank=$" + m.toString(16));
  };
  btn(r, "Apply tank", applyUp);
  btn(r, "All", () => { for (const pr of boxes) pr[1].checked = (pr[0] !== 0x20); applyUp(); });
  btn(r, "Clear", () => { for (const pr of boxes) pr[1].checked = false; applyUp(); });
  r = row(det);
  const wlab = document.createElement("span");
  wlab.textContent = "warp: ";
  r.appendChild(wlab);
  for (let a = 1; a <= 8; a++) {
    ((area) => btn(r, "A" + area, () => {
      if (env.engine && env.engine() !== "wasm") return log("tweaks: warp needs the wasm engine");
      try { env.warp(area - 1); log("tweaks: warp area " + area + " (load resets lives to 2; pins re-apply)"); }
      catch (e) { log("tweaks: warp err " + String((e && e.message) || e).slice(0, 80)); }
    }))(a);
  }
  anchor.before(det);
  return det;
}
// ---- FQ/JTS RAM cheats (PAR/GameShark-verified, wasm engine only) ----
// Same UX pattern as the BM panel above: one-shot Set writes go straight
// through, per-frame pins run via the host cheatsApply hook while the
// engine is suspended in host_frame. FQ/JTS engines export no ram_wr, so
// writes go straight to wasm linear memory at the exported `ram` base
// (identical mapping to fq_ram_rd/jts_ram_rd: ram[addr & 0x7FF]).
// PAR addresses verified live on device (native eng_run vs TAS movies):
// FQ health/gun/items move during gameplay (health 02, gun 01->02, money
// 01->06 over 3000f); JTS lives/energy/weapon read exactly 03/0F/3F at
// game start, matching the PAR pin values (jts-recomp RE.md RAM map
// independently lists 0x53 lives, 0xB0 health). Published code reference:
// libretro-database cht (PAR `ADDR:VALUE` = CPU RAM poke).
function ramWr(ex, addr, val) {
  try {
    if (!ex) return;
    if (typeof ex.bm_ram_wr === "function") { ex.bm_ram_wr(addr, val); return; }
    if (typeof ex.fq_ram_wr === "function") { ex.fq_ram_wr(addr, val); return; }
    if (typeof ex.jts_ram_wr === "function") { ex.jts_ram_wr(addr, val); return; }
    const mem = new Uint8Array(ex.memory.buffer);
    mem[ex.ram.value + (addr & 0x7FF)] = val & 0xFF;
  } catch (e) {}
}
export const fqCheatState = {
  pinHealth: false,
  gun: 8, pinGun: false,
  whip: 4, pinWhip: false,
  invincible: false,
  items: [99, 99, 99, 99, 99, 99, 99, 99, 99], pinItems: false,
};
// FQ pickup/flag slots (PAR base 015C..0164; TRACER notes slot handlers
// over $015C+; gun/whip/health cluster 04E5..04F8 verified live).
const FQ_ITEMS = [
  ["bulbs", 0x15C], ["keys", 0x15D], ["nooses", 0x15E], ["grips", 0x15F],
  ["potions", 0x160], ["invis", 0x161], ["money", 0x162], ["missiles", 0x163], ["tnt", 0x164],
];
export function applyFQTweaks(ex) {
  if (!ex) return;
  const s = fqCheatState;
  if (s.pinHealth) { ramWr(ex, 0x4E5, 3); ramWr(ex, 0x4E9, 3); }
  if (s.pinGun) ramWr(ex, 0x4E7, 8);
  if (s.pinWhip) ramWr(ex, 0x4E8, 4);
  if (s.invincible) ramWr(ex, 0x4F8, 0xC0);
  if (s.pinItems) for (let i = 0; i < FQ_ITEMS.length; i++) ramWr(ex, FQ_ITEMS[i][1], 99);
}
export function buildFQTweaksPanel(env) {
  const log = env.log || (() => {});
  const ram = () => { try { return env.ram() || null; } catch (e) { return null; } };
  const anchor = document.getElementById("logEl");
  if (!anchor) { log("fq tweaks: logEl missing"); return; }
  const det = document.createElement("details");
  det.id = "fqTweaksCtn";
  const sum = document.createElement("summary");
  sum.textContent = "FQ cheats (PAR-verified, wasm engine only)";
  sum.style.cssText = "cursor:pointer;padding:8px;background:#223;font-size:16px";
  det.appendChild(sum);
  const s = fqCheatState;
  let r = row(det);
  checkBox(r, "infinite health", s.pinHealth, (v) => { s.pinHealth = v; log("fq: infinite health " + (v ? "on" : "off")); });
  btn(r, "Max energy bars", () => { const ex = ram(); if (!ex) return log("fq tweaks: start the game first (wasm)"); ramWr(ex, 0x4EA, 4); log("fq: energy bars=4"); });
  r = row(det);
  const gInp = numInput(r, "gun", s.gun, 0, 8, (v) => { s.gun = v; });
  btn(r, "Set", () => { const ex = ram(); if (!ex) return log("fq tweaks: start the game first (wasm)"); const v = Math.round(Number(gInp.value)) || 0; s.gun = v; ramWr(ex, 0x4E7, v); log("fq: gun=" + v); });
  checkBox(r, "always max", s.pinGun, (v) => { s.pinGun = v; s.gun = Math.round(Number(gInp.value)) || 0; log("fq: gun max pin " + (v ? "on" : "off")); });
  r = row(det);
  const wInp = numInput(r, "whip", s.whip, 0, 4, (v) => { s.whip = v; });
  btn(r, "Set", () => { const ex = ram(); if (!ex) return log("fq tweaks: start the game first (wasm)"); const v = Math.round(Number(wInp.value)) || 0; s.whip = v; ramWr(ex, 0x4E8, v); log("fq: whip=" + v); });
  checkBox(r, "always max", s.pinWhip, (v) => { s.pinWhip = v; s.whip = Math.round(Number(wInp.value)) || 0; log("fq: whip max pin " + (v ? "on" : "off")); });
  r = row(det);
  checkBox(r, "invincibility", s.invincible, (v) => { s.invincible = v; log("fq: invincibility " + (v ? "on" : "off")); });
  r = row(det);
  const iInps = [];
  for (let i = 0; i < FQ_ITEMS.length; i++) {
    const inp = numInput(r, FQ_ITEMS[i][0], s.items[i], 0, 99, ((idx) => (v) => { s.items[idx] = v; })(i));
    inp.style.width = "42px";
    iInps.push(inp);
  }
  btn(r, "Set", () => {
    const ex = ram(); if (!ex) return log("fq tweaks: start the game first (wasm)");
    for (let i = 0; i < FQ_ITEMS.length; i++) { s.items[i] = Math.max(0, Math.min(99, Math.round(Number(iInps[i].value)) || 0)); ramWr(ex, FQ_ITEMS[i][1], s.items[i]); }
    log("fq: items set");
  });
  checkBox(r, "unlimited (99)", s.pinItems, (v) => { s.pinItems = v; log("fq: unlimited items " + (v ? "on" : "off")); });
  anchor.before(det);
  return det;
}
export const jtsCheatState = {
  pinLives: false, lives: 9,
  pinEnergy: false,
  pinWeapon: false,
  pinUntouch: false,
  pinAir: false,
  pinBoss: false,
  pinStage: false, stage: 0,
};
export function applyJTSTweaks(ex) {
  if (!ex) return;
  const s = jtsCheatState;
  if (s.pinLives) ramWr(ex, 0x53, s.lives & 0xFF);
  if (s.pinEnergy) ramWr(ex, 0xB0, 0x0F);
  if (s.pinWeapon) ramWr(ex, 0xB1, 0x3F);
  if (s.pinUntouch) ramWr(ex, 0x50C, 2);
  if (s.pinAir) ramWr(ex, 0x509, 0);
  if (s.pinBoss) { ramWr(ex, 0x40F, 0); ramWr(ex, 0x4FF, 0); }
  if (s.pinStage) ramWr(ex, 0x170, s.stage & 0xFF);
}
export function buildJTSTweaksPanel(env) {
  const log = env.log || (() => {});
  const ram = () => { try { return env.ram() || null; } catch (e) { return null; } };
  const anchor = document.getElementById("logEl");
  if (!anchor) { log("jts tweaks: logEl missing"); return; }
  const det = document.createElement("details");
  det.id = "jtsTweaksCtn";
  const sum = document.createElement("summary");
  sum.textContent = "JTS cheats (PAR-verified, wasm engine only)";
  sum.style.cssText = "cursor:pointer;padding:8px;background:#223;font-size:16px";
  det.appendChild(sum);
  const s = jtsCheatState;
  let r = row(det);
  const livesInp = numInput(r, "lives", s.lives, 0, 99, (v) => { s.lives = v; });
  btn(r, "Set", () => { const ex = ram(); if (!ex) return log("jts tweaks: start the game first (wasm)"); const v = Math.max(0, Math.min(99, Math.round(Number(livesInp.value)) || 0)); s.lives = v; ramWr(ex, 0x53, v); log("jts: lives=" + v); });
  checkBox(r, "unlimited", s.pinLives, (v) => { s.pinLives = v; s.lives = Math.max(0, Math.min(99, Math.round(Number(livesInp.value)) || 0)); log("jts: unlimited lives " + (v ? "on" : "off")); });
  r = row(det);
  checkBox(r, "infinite energy", s.pinEnergy, (v) => { s.pinEnergy = v; log("jts: infinite energy " + (v ? "on" : "off")); });
  r = row(det);
  checkBox(r, "infinite weapon energy", s.pinWeapon, (v) => { s.pinWeapon = v; log("jts: infinite weapon " + (v ? "on" : "off")); });
  r = row(det);
  checkBox(r, "untouchable", s.pinUntouch, (v) => { s.pinUntouch = v; log("jts: untouchable " + (v ? "on" : "off")); });
  r = row(det);
  checkBox(r, "jump in midair", s.pinAir, (v) => { s.pinAir = v; log("jts: midair jump " + (v ? "on" : "off")); });
  r = row(det);
  checkBox(r, "1-hit boss kills", s.pinBoss, (v) => { s.pinBoss = v; log("jts: 1-hit bosses " + (v ? "on" : "off")); });
  r = row(det);
  btn(r, "All regular guns", () => { const ex = ram(); if (!ex) return log("jts tweaks: start the game first (wasm)"); ramWr(ex, 0xB7, 0x1F); log("jts: all regular guns"); });
  btn(r, "Machine gun", () => { const ex = ram(); if (!ex) return log("jts tweaks: start the game first (wasm)"); ramWr(ex, 0xAF, 2); log("jts: machine gun"); });
  r = row(det);
  const stInp = numInput(r, "stage", s.stage, 0, 4, (v) => { s.stage = v; });
  checkBox(r, "lock (new game/continue starts here)", s.pinStage, (v) => { s.pinStage = v; s.stage = Math.max(0, Math.min(4, Math.round(Number(stInp.value)) || 0)); log("jts: stage lock " + (v ? "on (" + s.stage + ")" : "off")); });
  anchor.before(det);
  return det;
}

// ---- NG Redux toggle + tune (wasm engine only) ----
import { loadPrefs, savePrefs } from "./prefs.js";
export const ngCheatState = { redux: false, bird: 3, knock: 1, drift: 0, wrap: 16, pinCustom: false };
function ngPersist() {
  try {
    const p = loadPrefs();
    p.ngRedux = !!ngCheatState.redux;
    p.ngPin = !!ngCheatState.pinCustom;
    p.ngBird = ngCheatState.bird | 0;
    p.ngKnock = ngCheatState.knock | 0;
    p.ngDrift = ngCheatState.drift | 0;
    p.ngWrap = ngCheatState.wrap | 0;
    savePrefs(p);
  } catch (e) {}
}
try {
  const ip = loadPrefs();
  ngCheatState.redux = !!ip.ngRedux;
  ngCheatState.pinCustom = !!ip.ngPin;
  ngCheatState.bird = Math.max(0, Math.min(255, ip.ngBird | 0));
  ngCheatState.knock = Math.max(0, Math.min(255, ip.ngKnock | 0));
  ngCheatState.drift = Math.max(0, Math.min(255, ip.ngDrift | 0));
  ngCheatState.wrap = Math.max(0, Math.min(255, ip.ngWrap | 0));
} catch (e) {}
export function applyNGTweaks(ex) {
  if (!ex) return;
  const s = ngCheatState;
  if (typeof ex.ng_redux_set !== "function") return;
  if (s.redux) { ex.ng_redux_set(1); return; }
  if (s.pinCustom && typeof ex.ng_tw_set === "function") {
    ex.ng_tw_set(0, s.bird); ex.ng_tw_set(1, s.knock); ex.ng_tw_set(2, s.drift); ex.ng_tw_set(3, s.wrap);
  }
}
export function buildNGTweaksPanel(env) {
  const log = env.log || (() => {});
  const ram = () => { try { return env.ram() || null; } catch (e) { return null; } };
  const anchor = document.getElementById("logEl");
  if (!anchor) { log("ng tweaks: logEl missing"); return; }
  const det = document.createElement("details");
  det.id = "ngTweaksCtn";
  const sum = document.createElement("summary");
  sum.textContent = "NG Redux + tune (wasm engine only)";
  sum.style.cssText = "cursor:pointer;padding:8px;background:#223;font-size:16px";
  det.appendChild(sum);
  const s = ngCheatState;
  let r = row(det);
  const info = document.createElement("span");
  info.textContent = "ROM auto-detects on boot; toggle overrides. base 3/1/0/16 redux 1/0/1/18.";
  info.style.cssText = "font-size:12px;opacity:0.8";
  r.appendChild(info);
  r = row(det);
  let pinBox = null;
  const reduxBox = checkBox(r, "Redux mode", s.redux, (v) => {
    s.redux = !!v;
    ngPersist();
    const ex = ram();
    if (ex) {
      if (s.redux) { ex.ng_redux_set(1); log("ng: redux ON"); }
      else { s.pinCustom = false; if (pinBox) pinBox.checked = false; ex.ng_tweaks_from_rom(); log("ng: redux OFF (ROM values)"); }
    } else log("ng: redux " + (s.redux ? "ON (applies on Start)" : "OFF"));
  });
  r = row(det);
  const bInp = numInput(r, "bird dmg", s.bird, 0, 255, (v) => { s.bird = v; ngPersist(); });
  btn(r, "Set", () => {
    const ex = ram(); if (!ex) return log("ng tweaks: start the game first (wasm)");
    s.bird = Math.max(0, Math.min(255, Math.round(Number(bInp.value)) || 0));
    if (s.redux) { s.redux = false; reduxBox.checked = false; }
    ngPersist(); ex.ng_tw_set(0, s.bird); log("ng: bird=" + s.bird);
  });
  r = row(det);
  const kInp = numInput(r, "knockback", s.knock, 0, 255, (v) => { s.knock = v; ngPersist(); });
  btn(r, "Set", () => {
    const ex = ram(); if (!ex) return log("ng tweaks: start the game first (wasm)");
    s.knock = Math.max(0, Math.min(255, Math.round(Number(kInp.value)) || 0));
    if (s.redux) { s.redux = false; reduxBox.checked = false; }
    ngPersist(); ex.ng_tw_set(1, s.knock); log("ng: knock=" + s.knock);
  });
  r = row(det);
  const dInp = numInput(r, "drift", s.drift, 0, 255, (v) => { s.drift = v; ngPersist(); });
  btn(r, "Set", () => {
    const ex = ram(); if (!ex) return log("ng tweaks: start the game first (wasm)");
    s.drift = Math.max(0, Math.min(255, Math.round(Number(dInp.value)) || 0));
    if (s.redux) { s.redux = false; reduxBox.checked = false; }
    ngPersist(); ex.ng_tw_set(2, s.drift); log("ng: drift=" + s.drift);
  });
  r = row(det);
  const wInp = numInput(r, "wrap", s.wrap, 0, 255, (v) => { s.wrap = v; ngPersist(); });
  btn(r, "Set", () => {
    const ex = ram(); if (!ex) return log("ng tweaks: start the game first (wasm)");
    s.wrap = Math.max(0, Math.min(255, Math.round(Number(wInp.value)) || 0));
    if (s.redux) { s.redux = false; reduxBox.checked = false; }
    ngPersist(); ex.ng_tw_set(3, s.wrap); log("ng: wrap=" + s.wrap);
  });
  r = row(det);
  btn(r, "Base", () => {
    const ex = ram(); if (!ex) return log("ng tweaks: start the game first (wasm)");
    s.redux = false; reduxBox.checked = false;
    s.bird = 3; s.knock = 1; s.drift = 0; s.wrap = 16; s.pinCustom = false; if (pinBox) pinBox.checked = false;
    bInp.value = "3"; kInp.value = "1"; dInp.value = "0"; wInp.value = "16";
    ngPersist(); ex.ng_tweaks_from_rom(); log("ng: base restored");
  });
  btn(r, "Redux", () => {
    const ex = ram(); if (!ex) return log("ng tweaks: start the game first (wasm)");
    s.redux = true; reduxBox.checked = true;
    s.bird = 1; s.knock = 0; s.drift = 1; s.wrap = 18; s.pinCustom = false; if (pinBox) pinBox.checked = false;
    bInp.value = "1"; kInp.value = "0"; dInp.value = "1"; wInp.value = "18";
    ngPersist(); ex.ng_redux_set(1); log("ng: redux applied");
  });
  pinBox = checkBox(r, "pin custom every frame", s.pinCustom, (v) => { s.pinCustom = !!v; ngPersist(); log("ng: pin custom " + (s.pinCustom ? "on" : "off")); });
  anchor.before(det);
  return det;
}
