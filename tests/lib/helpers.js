// テスト用の補助関数
import { TILE_WALL, TILE_FLOOR, TILE_STAIRS, DIRS } from '../../src/js/core/constants.js';
import { createRng } from '../../src/js/core/rng.js';
import { createMonster } from '../../src/js/core/monster.js';
import { updateVisibility } from '../../src/js/core/game.js';
import { isWalkableTile } from '../../src/js/core/dungeon.js';

/**
 * 文字列の配列からマップを作る。'#'＝壁、'.'＝床、'>'＝階段、'@'＝主人公（床）、
 * 'r'＝影ネズミ、'c'＝ひそみガニ、'k'＝苔がめ（いずれも床）
 */
export function parseMap(rows) {
  const height = rows.length;
  const width = rows[0].length;
  const tiles = new Uint8Array(width * height);
  let player = null;
  let stairs = null;
  const rats = [];
  const KINDS = { r: 'shadowRat', c: 'lurkerCrab', k: 'mossTurtle' };
  rows.forEach((row, y) => {
    for (let x = 0; x < width; x++) {
      const ch = row[x];
      let t = TILE_FLOOR;
      if (ch === '#') t = TILE_WALL;
      if (ch === '>') { t = TILE_STAIRS; stairs = { x, y }; }
      if (ch === '@') player = { x, y };
      if (KINDS[ch]) rats.push({ x, y, kind: KINDS[ch] });
      tiles[y * width + x] = t;
    }
  });
  const map = { width, height, tiles, rooms: [{ x: 1, y: 1, w: width - 2, h: height - 2 }], start: player, stairs };
  return { map, player, rats };
}

/**
 * 文字列のマップから GameState を作る（createGame を使わずに場面を作るため）。
 */
export function makeState(rows, { seed = 1, floor = 1 } = {}) {
  const { map, player, rats } = parseMap(rows);
  const state = {
    seed,
    rng: createRng(seed),
    floor,
    turn: 0,
    map,
    player: { id: 0, kind: 'player', name: 'あなた', x: player.x, y: player.y, hp: 30, maxHp: 30, atk: 3, def: 1, level: 1, exp: 0 },
    monsters: rats.map((r, i) => createMonster(i + 1, r.x, r.y, floor, r.kind)),
    explored: new Uint8Array(map.width * map.height),
    visible: null,
    messages: [],
    status: 'playing',
    kills: 0,
    nextId: rats.length + 1,
  };
  updateVisibility(state);
  return state;
}

/**
 * 主人公から階段へ向かう最短経路の最初の1歩（敵は無視。敵がいれば攻撃になる）。
 */
export function stepToward(state, tx, ty) {
  const { map } = state;
  const { width, height } = map;
  const prev = new Int32Array(width * height).fill(-1);
  const start = state.player.y * width + state.player.x;
  const goal = ty * width + tx;
  const queue = [start];
  prev[start] = start;
  for (let h = 0; h < queue.length; h++) {
    const cur = queue[h];
    if (cur === goal) break;
    const cx = cur % width;
    const cy = (cur - cx) / width;
    for (const { dx, dy } of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const ni = ny * width + nx;
      if (prev[ni] !== -1 || !isWalkableTile(map.tiles[ni])) continue;
      prev[ni] = cur;
      queue.push(ni);
    }
  }
  if (prev[goal] === -1) return null;
  let cur = goal;
  while (prev[cur] !== start) cur = prev[cur];
  const nx = cur % width;
  const ny = (cur - nx) / width;
  return { type: 'move', dx: nx - state.player.x, dy: ny - state.player.y };
}

/** 全マスの比較 */
export function sameTiles(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
