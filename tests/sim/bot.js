// 自動プレイ（釣り合いの確認。ポイント3 要件追加 調査3、詳細設計 2章）
// core（createGame、performAction）を直接動かす。マップと敵の位置はすべて分かっている前提で遊ぶ。
// 画面（DOM、Canvas）は使わない。
import { createGame, performAction, isOnStairs } from '../../src/js/core/game.js';
import { DIRS, TILE_WALL } from '../../src/js/core/constants.js';

export const STRATEGIES = Object.freeze({
  S1: '全部倒す・休まない',
  S2: '全部倒す・回復を待つ（HP 50% 未満で 90% まで）',
  S3: '階段へ直行（隣の敵だけ攻撃）',
  S4: '粘る（S2 に加え、各階で敵を全部倒したあと 300 ターンとどまる）',
});

export const GOAL_FLOOR = 10;
export const MAX_TURNS = 20000;
export const LINGER_TURNS = 300;
/** 回復を待っても HP が増えないターンがこれだけ続いたら、その階では休むのをやめる */
const REST_GIVE_UP = 40;

const WAIT = { type: 'wait' };
const DESCEND = { type: 'descend' };

/** 主人公から各マスへの歩数（壁は通れない。敵は通れるものとして数える） */
function bfs(state) {
  const { map, player } = state;
  const { width, height, tiles } = map;
  const dist = new Int32Array(width * height).fill(-1);
  const first = new Int32Array(width * height).fill(-1);
  const start = player.y * width + player.x;
  dist[start] = 0;
  const queue = [start];
  for (let h = 0; h < queue.length; h++) {
    const cur = queue[h];
    const cx = cur % width;
    const cy = (cur - cx) / width;
    for (let k = 0; k < DIRS.length; k++) {
      const nx = cx + DIRS[k].dx;
      const ny = cy + DIRS[k].dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const ni = ny * width + nx;
      if (dist[ni] !== -1 || tiles[ni] === TILE_WALL) continue;
      dist[ni] = dist[cur] + 1;
      first[ni] = cur === start ? k : first[cur];
      queue.push(ni);
    }
  }
  return { dist, first };
}

function moveDir(k) {
  return { type: 'move', dx: DIRS[k].dx, dy: DIRS[k].dy };
}

function adjacentMonster(state) {
  const p = state.player;
  let best = null;
  for (const m of state.monsters) {
    if (Math.abs(m.x - p.x) + Math.abs(m.y - p.y) !== 1) continue;
    if (!best || m.hp < best.hp) best = m;
  }
  return best;
}

function attackAction(state, m) {
  return { type: 'move', dx: m.x - state.player.x, dy: m.y - state.player.y };
}

/** いちばん近い敵へ1歩（いなければ null） */
function stepToNearestMonster(state, paths) {
  const w = state.map.width;
  let best = null;
  let bestD = Infinity;
  for (const m of state.monsters) {
    const d = paths.dist[m.y * w + m.x];
    if (d > 0 && d < bestD) { bestD = d; best = m; }
  }
  if (!best) return null;
  return moveDir(paths.first[best.y * w + best.x]);
}

function stepToStairs(state, paths) {
  if (isOnStairs(state)) return DESCEND;
  const s = state.map.stairs;
  const k = paths.first[s.y * state.map.width + s.x];
  return k >= 0 ? moveDir(k) : WAIT;
}

/** その場の近くで1歩動く（粘るときの「歩く」）。通れる方向を順に試す */
function wanderStep(state, n) {
  const p = state.player;
  for (let i = 0; i < 4; i++) {
    const k = (n + i) % 4;
    const nx = p.x + DIRS[k].dx;
    const ny = p.y + DIRS[k].dy;
    if (state.map.tiles[ny * state.map.width + nx] === TILE_WALL) continue;
    if (state.monsters.some((m) => m.x === nx && m.y === ny)) continue;
    return moveDir(k);
  }
  return WAIT;
}

/**
 * 遊び方 strategy で1回の操作を決める。mem は階ごとの記憶。
 */
export function decide(state, strategy, mem) {
  const p = state.player;
  const adj = adjacentMonster(state);
  if (adj) return attackAction(state, adj);
  if (strategy === 'S3') return stepToStairs(state, bfs(state));

  // S2・S4：HP が半分を切ったら、90% まで待って回復する（回復しなくなったらやめる）
  if (strategy === 'S2' || strategy === 'S4') {
    if (!mem.resting && !mem.restGiveUp && p.hp < p.maxHp * 0.5) {
      mem.resting = true;
      mem.restIdle = 0;
      mem.restHp = p.hp;
    }
    if (mem.resting) {
      if (p.hp >= p.maxHp * 0.9) mem.resting = false;
      else {
        if (p.hp > mem.restHp) { mem.restHp = p.hp; mem.restIdle = 0; } else mem.restIdle++;
        if (mem.restIdle > REST_GIVE_UP) { mem.resting = false; mem.restGiveUp = true; } else return WAIT;
      }
    }
  }

  const paths = bfs(state);
  const hunt = stepToNearestMonster(state, paths);
  if (hunt) return hunt;
  if (strategy === 'S4' && mem.linger < LINGER_TURNS) {
    mem.linger++;
    // 待つ・歩くを繰り返す（4ターンのうち2ターン待ち、2ターン歩く）
    return mem.linger % 4 < 2 ? WAIT : wanderStep(state, mem.linger);
  }
  return stepToStairs(state, paths);
}

/** そのターンに主人公を倒した敵の名前（メッセージから読む） */
function killerName(messages, from) {
  for (let i = messages.length - 1; i >= from; i--) {
    const m = /^(.+?)の(?:攻撃|踏み込み)！/.exec(messages[i]);
    if (m) return m[1];
  }
  return '不明';
}

/**
 * 1回遊ぶ。
 * @returns {{seed:number, strategy:string, reached:number, dead:boolean, deathFloor:(number|null), killer:(string|null),
 *   levelAt:Object<number,number>, turns:number, kills:number, finalLevel:number}}
 */
export function playOne(seed, strategy) {
  const state = createGame(seed);
  const levelAt = { 1: state.player.level };
  let mem = { linger: 0, resting: false, restGiveUp: false };
  let floor = state.floor;
  let killer = null;
  while (state.status === 'playing' && state.floor < GOAL_FLOOR && state.turn < MAX_TURNS) {
    const action = decide(state, strategy, mem);
    const before = state.messages.length;
    const r = performAction(state, action);
    if (state.status === 'dead') killer = killerName(state.messages, Math.max(0, before - 5));
    if (!r.acted && action.type === 'move') performAction(state, WAIT); // 念のため（通れない方向）
    if (state.floor !== floor) {
      floor = state.floor;
      levelAt[floor] = state.player.level;
      mem = { linger: 0, resting: false, restGiveUp: false };
    }
  }
  return {
    seed,
    strategy,
    reached: state.floor,
    dead: state.status === 'dead',
    deathFloor: state.status === 'dead' ? state.floor : null,
    killer,
    levelAt,
    turns: state.turn,
    kills: state.kills,
    finalLevel: state.player.level,
  };
}

/** 遊び方ごとに seeds を遊んで集計する */
export function summarize(results) {
  const n = results.length;
  const reached = (f) => results.filter((r) => r.reached >= f).length;
  const deaths = results.filter((r) => r.dead);
  const byFloor = {};
  const byKiller = {};
  for (const r of deaths) {
    byFloor[r.deathFloor] = (byFloor[r.deathFloor] || 0) + 1;
    byKiller[r.killer] = (byKiller[r.killer] || 0) + 1;
  }
  const avgLevel = {};
  for (let f = 1; f <= GOAL_FLOOR; f++) {
    const xs = results.filter((r) => r.levelAt[f] !== undefined).map((r) => r.levelAt[f]);
    avgLevel[f] = xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  }
  const timeouts = results.filter((r) => !r.dead && r.reached < GOAL_FLOOR).length;
  const avgTurns = results.reduce((a, r) => a + r.turns, 0) / n;
  return { n, reach5: reached(5), reach6: reached(6), reach10: reached(GOAL_FLOOR), deaths: deaths.length, byFloor, byKiller, avgLevel, timeouts, avgTurns };
}

/** 釣り合いの目標（進捗管理表 ポイント3）の判定 */
export function judge(sum) {
  const pct = (x, n) => (100 * x) / n;
  const r = {};
  r.S1 = { value: pct(sum.S1.reach10, sum.S1.n), ok: pct(sum.S1.reach10, sum.S1.n) >= 10 && pct(sum.S1.reach10, sum.S1.n) <= 40, goal: '10〜40%' };
  r.S2 = { value: pct(sum.S2.reach10, sum.S2.n), ok: pct(sum.S2.reach10, sum.S2.n) >= 40 && pct(sum.S2.reach10, sum.S2.n) <= 75, goal: '40〜75%' };
  r.S3 = { value: pct(sum.S3.reach10, sum.S3.n), ok: pct(sum.S3.reach10, sum.S3.n) <= 25, goal: '0〜25%' };
  const s4diff = pct(sum.S4.reach10, sum.S4.n) - pct(sum.S2.reach10, sum.S2.n);
  let maxLevelDiff = -Infinity;
  for (let f = 2; f <= GOAL_FLOOR; f++) {
    if (sum.S4.avgLevel[f] !== null && sum.S2.avgLevel[f] !== null) maxLevelDiff = Math.max(maxLevelDiff, sum.S4.avgLevel[f] - sum.S2.avgLevel[f]);
  }
  r.S4reach = { value: s4diff, ok: s4diff <= 5, goal: 'S4 の到達率 − S2 の到達率 ≦ 5 ポイント' };
  r.S4level = { value: maxLevelDiff, ok: maxLevelDiff < 2, goal: '各階に着いたときの平均レベルの差（S4 − S2）の最大 < 2' };
  let d6 = 0; let d35 = 0; let all = 0;
  for (const s of ['S1', 'S2']) {
    for (const [f, c] of Object.entries(sum[s].byFloor)) {
      all += c;
      if (Number(f) >= 6) d6 += c;
      if (Number(f) >= 3 && Number(f) <= 5) d35 += c;
    }
  }
  r.deep = { value: all ? pct(d6, all) : 0, ok: all > 0 && pct(d6, all) >= 25, goal: 'S1・S2 で倒れた回のうち 6階以降 25%以上', count: `${d6}/${all}` };
  r.mid = { value: all ? pct(d35, all) : 0, ok: all > 0 && pct(d35, all) <= 70, goal: 'S1・S2 で倒れた回のうち 3〜5階 70%以下', count: `${d35}/${all}` };
  const turtle = sum.S1.byKiller['苔がめ'] || 0;
  r.turtle = { value: sum.S1.deaths ? pct(turtle, sum.S1.deaths) : 0, ok: !sum.S1.deaths || pct(turtle, sum.S1.deaths) <= 50, goal: 'S1 でとどめを刺した敵のうち苔がめ 50%以下', count: `${turtle}/${sum.S1.deaths}` };
  return r;
}
