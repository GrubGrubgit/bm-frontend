// src/games.js -- multi-game registry (Phase B). The app NEVER ships a ROM:
// each game entry names its engine wasm + IDB namespaces; the user supplies
// each ROM via the in-page picker and it is cached per-game in the browser.
// All four games share the same cartridge layout (8x16KB PRG + 16x8KB CHR,
// mapper 1), so one pack builder/validator serves all of them.
// Per-game extras (Mesen engine, editor packs, enhancements) are flagged here
// so the shell can gate panels that touch game-specific engine exports.
export const GAMES = {
  bm: { id: 'bm', title: 'Blaster Master', short: 'BM', wasm: 'build/game.wasm', prefix: 'bm', prgBanks: 8, chrBanks: 16, engines: ['wasm', 'mesen'], editor: true },
  fq: { id: 'fq', title: "Fester's Quest", short: 'FQ', wasm: 'build/fq.wasm', prefix: 'fq', prgBanks: 8, chrBanks: 16, engines: ['wasm', 'mesen'], editor: true },
  jts: { id: 'jts', title: 'Journey to Silius', short: 'JTS', wasm: 'build/jts.wasm', prefix: 'jts', prgBanks: 8, chrBanks: 16, engines: ['wasm', 'mesen'], editor: true },
  ng: { id: 'ng', title: 'Ninja Gaiden', short: 'NG', wasm: 'build/ng.wasm', prefix: 'ng', prgBanks: 8, chrBanks: 16, engines: ['wasm', 'mesen'], editor: false },
};
export const GAME_ORDER = ['bm', 'fq', 'jts', 'ng'];
export function gameDef(id) { return GAMES[id] || GAMES.bm; }
export function gameTitle(id) { return gameDef(id).title; }
