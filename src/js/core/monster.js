// 敵の生成と行動（ポイント1 詳細設計 6章、ポイント2 詳細設計 4章、ポイント4 詳細設計 2.3）
import {
  MONSTERS_BASE, MONSTERS_MAX, CHASE_DISTANCE, WANDER_CHANCE,
  CRAB_WAKE_DISTANCE, CRAB_STEPS, TILE_STAIRS, DIRS,
} from './constants.js';
import { MONSTER_KINDS, monsterStats, pickKind } from './bestiary.js';
import { getTile, isWalkableTile } from './dungeon.js';
import { attack } from './combat.js';
import { addMessage } from './message.js';

/** 影ネズミの能力（ポイント1との互換のため残す） */
export function ratStats(floor) {
  return monsterStats('shadowRat', floor);
}

export function createMonster(id, x, y, floor, kind = 'shadowRat') {
  const s = monsterStats(kind, floor);
  const m = {
    id, kind, name: MONSTER_KINDS[kind].name, x, y,
    hp: s.hp, maxHp: s.hp, atk: s.atk, def: s.def, floor,
  };
  if (kind === 'lurkerCrab') m.awake = false;
  if (kind === 'mossTurtle') m.rest = false;
  return m;
}

export function monsterCount(floor) {
  return Math.min(MONSTERS_BASE + floor, MONSTERS_MAX);
}

/**
 * 開始の部屋以外に敵を配置する。種類は出現表（bestiary.js）で選ぶ。
 */
export function spawnMonsters(map, rng, floor, firstId) {
  const monsters = [];
  const rooms = map.rooms.slice(1);
  if (rooms.length === 0) return monsters;
  const count = monsterCount(floor);
  let id = firstId;
  for (let n = 0; n < count; n++) {
    const kind = pickKind(rng, floor);
    for (let tryNo = 0; tryNo < 50; tryNo++) {
      const r = rng.pick(rooms);
      const x = rng.int(r.x, r.x + r.w - 1);
      const y = rng.int(r.y, r.y + r.h - 1);
      if (getTile(map, x, y) === TILE_STAIRS) continue;
      if (monsters.some((m) => m.x === x && m.y === y)) continue;
      monsters.push(createMonster(id++, x, y, floor, kind));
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

function isAdjacent(state, monster) {
  return Math.abs(monster.x - state.player.x) + Math.abs(monster.y - state.player.y) === 1;
}

function distAt(state, dist, monster) {
  return dist[monster.y * state.map.width + monster.x];
}

/**
 * 主人公を攻撃する（ポイント2 詳細設計 4.2、ポイント3 詳細設計 4.2）。
 * lunge が true なら踏み込み（待っていた主人公の隣に歩いてきて、そのまま攻撃した）。
 */
function monsterAttack(state, monster, ctx, lunge = false) {
  const p = state.player;
  const { damage, killed } = attack(monster, p, state.rng);
  const verb = lunge ? '踏み込み' : '攻撃';
  addMessage(state, `${monster.name}の${verb}！あなたは ${damage} のダメージを受けた。`);
  if (ctx && ctx.details) {
    ctx.details.push({
      type: 'hurt', sourceId: monster.id, kind: monster.kind,
      from: { x: monster.x, y: monster.y }, at: { x: p.x, y: p.y }, damage, lunge,
    });
  }
  const events = lunge ? ['lunge', 'hurt'] : ['hurt'];
  if (killed) {
    addMessage(state, 'あなたは倒れた……');
    state.killer = monster.name;
    events.push('playerKilled');
  }
  return events;
}

/** 歩いたあとの踏み込みの判定：主人公が待ったターンで、隣に来ていれば攻撃する */
function afterStep(state, monster, ctx, events) {
  if (ctx && ctx.waited && isAdjacent(state, monster)) return [...events, ...monsterAttack(state, monster, ctx, true)];
  return events;
}

/** 距離マップに従って1歩近づく。動いたら true（4.2） */
function chaseStep(state, monster, dist) {
  const { width, height } = state.map;
  let best = null;
  let bestDist = distAt(state, dist, monster);
  for (const { dx, dy } of DIRS) {
    const nx = monster.x + dx;
    const ny = monster.y + dy;
    if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
    const nd = dist[ny * width + nx];
    if (nd < 0 || nd >= bestDist) continue;
    if (!isFree(state, nx, ny, monster)) continue;
    best = { x: nx, y: ny };
    bestDist = nd;
  }
  if (!best) return false;
  monster.x = best.x;
  monster.y = best.y;
  return true;
}

/** 影ネズミ：追いかける。遠ければうろつく */
function ratAct(state, monster, dist, ctx) {
  if (isAdjacent(state, monster)) return monsterAttack(state, monster, ctx);
  const d = distAt(state, dist, monster);
  if (d >= 0 && d <= CHASE_DISTANCE) {
    return chaseStep(state, monster, dist) ? afterStep(state, monster, ctx, ['chase']) : ['stay'];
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

/** ひそみガニ：眠って待ち伏せ、見えて近いと目を覚まし、2歩ずつ詰める */
function crabAct(state, monster, dist, ctx) {
  const d = distAt(state, dist, monster);
  if (!monster.awake) {
    const seen = state.visible && state.visible[monster.y * state.map.width + monster.x] === 1;
    if (seen && d >= 0 && d <= CRAB_WAKE_DISTANCE) {
      monster.awake = true;
      addMessage(state, `${monster.name}が飛び出してきた！`);
      if (ctx && ctx.details) ctx.details.push({ type: 'wake', sourceId: monster.id, kind: monster.kind, at: { x: monster.x, y: monster.y } });
      return ['wake'];
    }
    return ['sleep'];
  }
  if (isAdjacent(state, monster)) return monsterAttack(state, monster, ctx);
  if (d >= 0 && d <= CHASE_DISTANCE) {
    let moved = false;
    for (let step = 0; step < CRAB_STEPS; step++) {
      if (!chaseStep(state, monster, dist)) break;
      moved = true;
      if (isAdjacent(state, monster)) break;
    }
    return moved ? afterStep(state, monster, ctx, ['chase']) : ['stay'];
  }
  monster.awake = false;
  return ['hide'];
}

/** 苔がめ：2ターンに1歩だけ近づく。隣なら毎ターン噛みつく。うろつかない */
function turtleAct(state, monster, dist, ctx) {
  if (isAdjacent(state, monster)) return monsterAttack(state, monster, ctx);
  const d = distAt(state, dist, monster);
  if (d >= 0 && d <= CHASE_DISTANCE) {
    if (monster.rest) {
      monster.rest = false;
      return ['rest'];
    }
    if (chaseStep(state, monster, dist)) {
      monster.rest = true;
      return afterStep(state, monster, ctx, ['chase']);
    }
  }
  return ['stay'];
}

const BEHAVIORS = { shadowRat: ratAct, lurkerCrab: crabAct, mossTurtle: turtleAct };

/**
 * 詰め寄り（ポイント4 詳細設計 2.3）：主人公がその場で1ターン使ったとき（待つ・アイテム・特技）、
 * 追ってきている敵は、そのターンの行動のあとにもう1歩近づく。
 * 主人公が歩けば「主人公1歩＋敵1歩」、その場で使えば「敵2歩」となり、間合いの偶奇が変わらない。
 * @returns {boolean} 詰め寄ったら true
 */
function closeInStep(state, monster, dist, ctx, wasChasing, events) {
  if (!ctx || !ctx.closeIn || !wasChasing || state.player.hp <= 0) return false;
  if (events.includes('hurt') || events.includes('wake') || events.includes('hide')) return false;
  if (isAdjacent(state, monster)) return false;
  const d = distAt(state, dist, monster);
  if (d < 0 || d > CHASE_DISTANCE) return false;
  return chaseStep(state, monster, dist);
}

/** そのターンの行動の前に、この敵が主人公を追っているか */
function isChasing(state, monster, dist) {
  if (monster.kind === 'lurkerCrab' && !monster.awake) return false;
  const d = distAt(state, dist, monster);
  return d >= 0 && d <= CHASE_DISTANCE;
}

/**
 * 敵1体の行動。種類ごとの行動に振り分ける。メッセージは state.messages に加える。
 * @param {{waited:boolean, closeIn?:boolean, closedIn?:number[], details:Array}} [ctx] そのターンの文脈（ポイント3・4）。
 *   ないときは踏み込みなし、詰め寄りなし、details なし
 * @returns {string[]} 出来事
 */
export function monsterAct(state, monster, dist, ctx) {
  const act = BEHAVIORS[monster.kind] || ratAct;
  const wasChasing = isChasing(state, monster, dist);
  const events = act(state, monster, dist, ctx);
  if (closeInStep(state, monster, dist, ctx, wasChasing, events)) {
    if (ctx.closedIn) ctx.closedIn.push(monster.id);
    const base = events.filter((e) => e !== 'stay' && e !== 'rest');
    return afterStep(state, monster, ctx, [...base, 'closeIn']);
  }
  return events;
}
