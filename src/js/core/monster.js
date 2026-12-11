// 敵の生成と行動（詳細設計 6章）
import {
  RAT_BASE_HP, RAT_BASE_ATK, RAT_BASE_DEF, RAT_NAME,
  MONSTERS_BASE, MONSTERS_MAX, CHASE_DISTANCE, WANDER_CHANCE,
  TILE_STAIRS, DIRS,
} from './constants.js';
import { getTile, isWalkableTile } from './dungeon.js';
import { attack } from './combat.js';
import { addMessage } from './message.js';

export function ratStats(floor) {
  return {
    hp: RAT_BASE_HP + 2 * (floor - 1),
    atk: RAT_BASE_ATK + Math.floor((floor - 1) / 2),
    def: RAT_BASE_DEF + Math.floor((floor - 1) / 3),
  };
}

export function createMonster(id, x, y, floor) {
  const s = ratStats(floor);
  return { id, kind: 'shadowRat', name: RAT_NAME, x, y, hp: s.hp, maxHp: s.hp, atk: s.atk, def: s.def };
}

export function monsterCount(floor) {
  return Math.min(MONSTERS_BASE + floor, MONSTERS_MAX);
}

/**
 * 開始の部屋以外に敵を配置する。
 */
export function spawnMonsters(map, rng, floor, firstId) {
  const monsters = [];
  const rooms = map.rooms.slice(1);
  if (rooms.length === 0) return monsters;
  const count = monsterCount(floor);
  let id = firstId;
  for (let n = 0; n < count; n++) {
    for (let tryNo = 0; tryNo < 50; tryNo++) {
      const r = rng.pick(rooms);
      const x = rng.int(r.x, r.x + r.w - 1);
      const y = rng.int(r.y, r.y + r.h - 1);
      if (getTile(map, x, y) === TILE_STAIRS) continue;
      if (monsters.some((m) => m.x === x && m.y === y)) continue;
      monsters.push(createMonster(id++, x, y, floor));
      break;
    }
  }
  return monsters;
}

/**
 * (tx, ty) からの歩数（上下左右）。通れないマスと maxDist を超えるマスは -1。
 */
export function distanceMap(map, tx, ty, maxDist) {
  const { width, height } = map;
  const dist = new Int16Array(width * height).fill(-1);
  if (!isWalkableTile(getTile(map, tx, ty))) return dist;
  const queue = [ty * width + tx];
  dist[queue[0]] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const d = dist[cur];
    if (d >= maxDist) continue;
    const cx = cur % width;
    const cy = (cur - cx) / width;
    for (const { dx, dy } of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const ni = ny * width + nx;
      if (dist[ni] !== -1 || !isWalkableTile(map.tiles[ni])) continue;
      dist[ni] = d + 1;
      queue.push(ni);
    }
  }
  return dist;
}

function isFree(state, x, y, self) {
  if (!isWalkableTile(getTile(state.map, x, y))) return false;
  if (state.player.x === x && state.player.y === y) return false;
  return !state.monsters.some((m) => m !== self && m.x === x && m.y === y);
}

/**
 * 敵1体の行動。メッセージは state.messages に加える。
 * @returns {string[]} 出来事
 */
export function monsterAct(state, monster, dist) {
  const p = state.player;
  const manhattan = Math.abs(monster.x - p.x) + Math.abs(monster.y - p.y);
  if (manhattan === 1) {
    const { damage, killed } = attack(monster, p, state.rng);
    addMessage(state, `${monster.name}の攻撃！あなたは ${damage} のダメージを受けた。`);
    if (killed) {
      addMessage(state, 'あなたは倒れた……');
      return ['hurt', 'playerKilled'];
    }
    return ['hurt'];
  }

  const width = state.map.width;
  const d = dist[monster.y * width + monster.x];
  if (d >= 0 && d <= CHASE_DISTANCE) {
    let best = null;
    let bestDist = d;
    for (const { dx, dy } of DIRS) {
      const nx = monster.x + dx;
      const ny = monster.y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= state.map.height) continue;
      const nd = dist[ny * width + nx];
      if (nd < 0 || nd >= bestDist) continue;
      if (!isFree(state, nx, ny, monster)) continue;
      best = { x: nx, y: ny };
      bestDist = nd;
    }
    if (best) {
      monster.x = best.x;
      monster.y = best.y;
      return ['chase'];
    }
    return ['stay'];
  }

  if (state.rng.chance(WANDER_CHANCE)) {
    const { dx, dy } = state.rng.pick(DIRS);
    const nx = monster.x + dx;
    const ny = monster.y + dy;
    if (isFree(state, nx, ny, monster)) {
      monster.x = nx;
      monster.y = ny;
      return ['wander'];
    }
  }
  return ['stay'];
}
