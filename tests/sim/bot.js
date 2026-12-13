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
  // ポイント4：待つ得の確認（ポイント3 レビュー報告 4.2 の定義）
  S5: 'S1 ＋ いちばん近い敵が影ネズミで道のりが4〜8の偶数なら1回待つ',
  S6: 'S2 ＋ 同じ決まり',
  S5b: 'S1 ＋ 対象を追ってくる全種類の敵に広げる',
  S6b: 'S2 ＋ 対象を追ってくる全種類の敵に広げる',
  S7: 'S1 ＋ いちばん近い敵が影ネズミで道のりが5〜7の奇数なら1回待つ（対照）',
  S5c: 'S1 ＋ S5 の決まりで、待つ代わりに特技かアイテムを使う',
  S6c: 'S2 ＋ S5 の決まりで、待つ代わりに特技かアイテムを使う',
  // 調べる用（詳細設計 2.6 の S5c の分析）。judgeP4 の判定には使わない
  S5d: 'S1 ＋ S5 の決まりで、待つ代わりに特技だけを使う（特技がなければ S1 のまま）',
  S5e: 'S1 ＋ S5 の決まりで、待つ代わりにひかりの雫だけを使う（雫がなければ S1 のまま）',
  S7c: 'S1 ＋ S7 の決まり（奇数）で、待つ代わりに特技かアイテムを使う（S5c の対照）',
});

/** 遊び方の土台（S5 以降は S1 か S2 に「待つ決まり」を加えたもの） */
export const BASE_OF = Object.freeze({ S5: 'S1', S6: 'S2', S5b: 'S1', S6b: 'S2', S7: 'S1', S5c: 'S1', S6c: 'S2', S5d: 'S1', S5e: 'S1', S7c: 'S1' });
/** 1回の接近（同じ敵）で、待つ決まりを使う最大回数（レビューの定義） */
export const PARITY_MAX_PER_ENEMY = 3;

export const GOAL_FLOOR = 10;
export const MAX_TURNS = 20000;
export const LINGER_TURNS = 300;
/** 回復を待っても HP が増えないターンがこれだけ続いたら、その階では休むのをやめる */
const REST_GIVE_UP = 40;
/** ともしびがこれ以下なら休まない（ポイント4：灯を消してまで休まない） */
const REST_LANTERN_MIN = 30;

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


// ---- ポイント4：アイテム、ともしび、特技（詳細設計 2.6） ----

function bagIndex(state, kind) {
  return state.player.bag ? state.player.bag.findIndex((it) => it.kind === kind) : -1;
}

/** 雫と砂は、いちばん近い敵の道のりがこれより遠いときだけ使う（使ったターンに踏み込まれないため） */
const SAFE_DIST = 3;

/** いちばん近い敵までの道のり（いなければ Infinity） */
function nearestMonsterDist(state) {
  const paths = bfs(state);
  const w = state.map.width;
  let best = Infinity;
  for (const m of state.monsters) {
    const d = paths.dist[m.y * w + m.x];
    if (d > 0 && d < best) best = d;
  }
  return best;
}

/** アイテム・特技を使うか（S1〜S6 共通。ゲーム側に持ち物がなければ何もしない） */
function supportAction(state, strategy, adj) {
  const p = state.player;
  if (!p.bag) return null;
  // HP が 35% 未満ならひだまりの実を食べる
  const berry = bagIndex(state, 'sunBerry');
  if (berry >= 0 && p.hp < p.maxHp * 0.35) return { type: 'useItem', index: berry };
  // モッコ：隣に敵がいて HP が 60% 未満なら、ふんばる
  if (state.charId === 'mokko' && adj && p.skillLeft > 0 && p.hp < p.maxHp * 0.6 && !(p.buffs.brace > 0)) return { type: 'skill' };
  if (adj || nearestMonsterDist(state) <= SAFE_DIST) return null;
  // 近くに敵がいないとき：ともしびが細くなったら（30 以下）、ひかりの雫を注ぐ。持ち物の空きが1つ以下なら、注ぐ量の半分以上減っていれば注ぐ（ほかのアイテムを拾う枠を空けておく）
  const drop = bagIndex(state, 'lightDrop');
  const pour = 50 + (state.charId === 'honoka' ? 10 : 0);
  if (drop >= 0 && (p.lantern <= 30 || (p.bag.length >= p.bagSize - 1 && p.lantern <= p.lanternMax - pour / 2))) return { type: 'useItem', index: drop };
  // 星見の砂は、近くに敵がいないときにすぐまく（ボットは地図を知っているので効果はないが、枠を空ける）
  const sand = bagIndex(state, 'starSand');
  if (sand >= 0) return { type: 'useItem', index: sand };
  return null;
}

/** いちばん近いアイテムへ1歩（持ち物がいっぱい・アイテムがなければ null） */
function stepToNearestItem(state, paths) {
  const p = state.player;
  if (!state.items || !p.bag || p.bag.length >= p.bagSize) return null;
  const w = state.map.width;
  let best = null;
  let bestD = Infinity;
  for (const it of state.items) {
    const d = paths.dist[it.y * w + it.x];
    if (d > 0 && d < bestD) { bestD = d; best = it; }
  }
  return best ? moveDir(paths.first[best.y * w + best.x]) : null;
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
 * 待つ決まり（ポイント3 レビュー報告 4.2）。隣に敵がおらず回復中でもないとき、
 * いちばん近い敵（道のり）が対象の種類で、道のりが条件に合えば、その場で1ターン使う。
 * @returns {object|null} 使う行動（なければ null）
 */
export function parityAction(state, strategy, mem) {
  if (!BASE_OF[strategy] || adjacentMonster(state) || mem.resting) return null;
  const paths = bfs(state);
  const w = state.map.width;
  let best = null;
  let bestD = Infinity;
  for (const m of state.monsters) {
    const d = paths.dist[m.y * w + m.x];
    if (d > 0 && d < bestD) { bestD = d; best = m; }
  }
  if (!best) return null;
  const allKinds = strategy === 'S5b' || strategy === 'S6b';
  if (!allKinds && best.kind !== 'shadowRat') return null;
  if (allKinds && best.kind === 'lurkerCrab' && !best.awake) return null;
  const odd = strategy === 'S7' || strategy === 'S7c';
  const ok = odd ? (bestD >= 5 && bestD <= 7 && bestD % 2 === 1) : (bestD >= 4 && bestD <= 8 && bestD % 2 === 0);
  if (!ok) return null;
  mem.parity = mem.parity || {};
  const used = mem.parity[best.id] || 0;
  if (used >= PARITY_MAX_PER_ENEMY) return null;
  const act = inPlaceAction(state, strategy);
  if (!act) return null;
  mem.parity[best.id] = used + 1;
  mem.parityUsed = (mem.parityUsed || 0) + 1;
  return act;
}

/**
 * その場で1ターン使う行動。S5c・S6c は待つ以外（特技、なければひかりの雫か星見の砂を使う）。
 */
export function inPlaceAction(state, strategy) {
  if (strategy === 'S5d') return state.player.skillLeft > 0 ? { type: 'skill' } : null; // 調べる用：特技だけ
  if (strategy === 'S5e') { const i = bagIndex(state, 'lightDrop'); return i >= 0 ? { type: 'useItem', index: i } : null; } // 調べる用：雫だけ
  if (strategy !== 'S5c' && strategy !== 'S6c' && strategy !== 'S7c') return WAIT;
  const p = state.player;
  if (p.skillLeft > 0) return { type: 'skill' };
  for (const kind of ['starSand', 'lightDrop']) {
    const i = bagIndex(state, kind);
    if (i >= 0) return { type: 'useItem', index: i };
  }
  return null;
}

/**
 * 遊び方 strategy で1回の操作を決める。mem は階ごとの記憶。
 */
export function decide(state, strategy, mem) {
  if (BASE_OF[strategy]) {
    const act = parityAction(state, strategy, mem);
    if (act) return act;
    return decide(state, BASE_OF[strategy], mem);
  }
  const p = state.player;
  const adj = adjacentMonster(state);
  const support = supportAction(state, strategy, adj);
  if (support) return support;
  if (adj) return attackAction(state, adj);
  if (strategy === 'S3') return stepToStairs(state, bfs(state));

  // S2・S4：HP が半分を切ったら、90% まで待って回復する（回復しなくなったらやめる。ともしびが細い（30 以下）ときは休まない）
  if (strategy === 'S2' || strategy === 'S4') {
    if (!mem.resting && !mem.restGiveUp && p.hp < p.maxHp * 0.5 && !(p.lantern <= REST_LANTERN_MIN)) {
      mem.resting = true;
      mem.restIdle = 0;
      mem.restHp = p.hp;
    }
    if (mem.resting) {
      if (p.hp >= p.maxHp * 0.9 || p.lantern <= REST_LANTERN_MIN) mem.resting = false;
      else {
        if (p.hp > mem.restHp) { mem.restHp = p.hp; mem.restIdle = 0; } else mem.restIdle++;
        if (mem.restIdle > REST_GIVE_UP) { mem.resting = false; mem.restGiveUp = true; } else return WAIT;
      }
    }
  }

  const paths = bfs(state);
  const hunt = stepToNearestMonster(state, paths);
  if (hunt) return hunt;
  const pick = stepToNearestItem(state, paths);
  if (pick) return pick;
  if (strategy === 'S4' && mem.linger < LINGER_TURNS) {
    mem.linger++;
    // 待つ・歩くを繰り返す（4ターンのうち2ターン待ち、2ターン歩く）
    return mem.linger % 4 < 2 ? WAIT : wanderStep(state, mem.linger);
  }
  return stepToStairs(state, paths);
}

/** そのターンに主人公を倒した敵の名前（メッセージから読む。ポイント4 からは state.killer を優先） */
function killerName(messages, from) {
  for (let i = messages.length - 1; i >= from; i--) {
    const m = /^(.+?)の(?:攻撃|踏み込み)！/.exec(messages[i]);
    if (m) return m[1];
  }
  return '不明';
}

/**
 * 1回遊ぶ。
 * @param {{charId?:string, rules?:object}} [options] キャラと、釣り合いの決まりの上書き（ポイント4）
 */
export function playOne(seed, strategy, options = {}) {
  const state = createGame(seed, options);
  const levelAt = { 1: state.player.level };
  let mem = { linger: 0, resting: false, restGiveUp: false };
  let floor = state.floor;
  let killer = null;
  let parityUsed = 0;
  let darkTurns = 0;
  let wentDark = false;
  let itemsUsed = 0;
  while (state.status === 'playing' && state.floor < GOAL_FLOOR && state.turn < MAX_TURNS) {
    const action = decide(state, strategy, mem);
    const before = state.messages.length;
    const r = performAction(state, action);
    if (r.acted && action.type === 'useItem') itemsUsed++;
    if (state.player.lantern !== undefined && state.player.lantern <= 0) { darkTurns++; wentDark = true; }
    if (state.status === 'dead') killer = state.killer || killerName(state.messages, Math.max(0, before - 5));
    if (!r.acted && action.type !== 'descend') performAction(state, WAIT); // 念のため（通れない方向・使えない特技）
    if (state.floor !== floor) {
      floor = state.floor;
      levelAt[floor] = state.player.level;
      parityUsed += mem.parityUsed || 0;
      mem = { linger: 0, resting: false, restGiveUp: false };
    }
  }
  parityUsed += mem.parityUsed || 0;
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
    parityUsed,
    darkTurns,
    wentDark,
    darkAtDeath: state.status === 'dead' && state.player.lantern !== undefined && state.player.lantern <= 0,
    itemsUsed,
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
  const parityUsed = results.reduce((a, r) => a + (r.parityUsed || 0), 0);
  const reachAt = {};
  for (let f = 2; f <= GOAL_FLOOR; f++) reachAt[f] = reached(f);
  return {
    parityUsed, n, reach5: reached(5), reach6: reached(6), reach10: reached(GOAL_FLOOR), deaths: deaths.length, byFloor, byKiller, avgLevel, timeouts, avgTurns,
    reachAt,
    darkKills: byKiller['暗闇'] || 0,
    darkDeaths: deaths.filter((r) => r.darkAtDeath).length,
    wentDark: results.filter((r) => r.wentDark).length,
    itemsUsed: results.reduce((a, r) => a + (r.itemsUsed || 0), 0),
  };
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

/**
 * ポイント4 の釣り合いの目標（進捗管理表 ポイント4「釣り合いの目標」）の判定。そろっている遊び方の分だけ返す。
 */
export function judgeP4(sum) {
  const pct = (s) => (100 * sum[s].reach10) / sum[s].n;
  const r = {};
  const diff = (key, a, b, goal) => {
    if (!sum[a] || !sum[b]) return;
    const v = pct(a) - pct(b);
    r[key] = { value: v, ok: v <= 5, goal };
  };
  diff('S5', 'S5', 'S1', 'S5 − S1 ≦ +5 ポイント');
  diff('S6', 'S6', 'S2', 'S6 − S2 ≦ +5 ポイント');
  if (sum.S6) r.S6max = { value: pct('S6'), ok: pct('S6') <= 75, goal: 'S6 ≦ 75%' };
  diff('S5b', 'S5b', 'S1', 'S5b − S1 ≦ +5 ポイント');
  diff('S6b', 'S6b', 'S2', 'S6b − S2 ≦ +5 ポイント');
  diff('S5c', 'S5c', 'S1', 'S5c − S1 ≦ +5 ポイント');
  diff('S6c', 'S6c', 'S2', 'S6c − S2 ≦ +5 ポイント');
  if (sum.S1 && sum.S2) {
    const deaths = sum.S1.deaths + sum.S2.deaths;
    const dark = sum.S1.darkDeaths + sum.S2.darkDeaths;
    r.dark = { value: deaths ? (100 * dark) / deaths : 0, ok: !deaths || (100 * dark) / deaths <= 15, goal: 'S1・S2 で倒れた回のうち、灯が消えたまま倒れた割合 ≦ 15%', count: `${dark}/${deaths}` };
    for (const s of ['S1', 'S2']) {
      const k = sum[s].byKiller;
      const top = Object.entries(k).sort((a, b) => b[1] - a[1])[0];
      if (top) r[`top${s}`] = { value: (100 * top[1]) / sum[s].deaths, ok: true, goal: `${s} のとどめの1種類の偏り（記録のみ。No.25）：${top[0]}`, count: `${top[1]}/${sum[s].deaths}` };
    }
    r.unlock = { value: (100 * sum.S1.reachAt[7]) / sum.S1.n, ok: true, goal: '（解放）S1 で地下7階に着く割合', count: `S2 ${(100 * sum.S2.reachAt[7] / sum.S2.n).toFixed(1)}%` };
  }
  return r;
}
