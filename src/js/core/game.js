// ゲームの状態と1ターンの進行（ポイント1 詳細設計 7章、ポイント2 詳細設計 5章、ポイント3 詳細設計 4章）
import {
  FOV_RADIUS, CHASE_DISTANCE, TILE_STAIRS,
} from './constants.js';
import { createRng, deriveSeed } from './rng.js';
import { generateDungeon, getTile, isWalkableTile } from './dungeon.js';
import { computeFov } from './fov.js';
import { attack } from './combat.js';
import { spawnMonsters, distanceMap, monsterAct } from './monster.js';
import { addMessage, batchMessages } from './message.js';
import { createPlayerStats, gainExp } from './progression.js';
import { expForKill } from './bestiary.js';
import { resetRest, regenTick, descendHeal } from './rest.js';

export { addMessage, batchMessages };

function createPlayer() {
  return {
    id: 0, kind: 'player', name: 'あなた', x: 0, y: 0,
    ...createPlayerStats(),
  };
}

/**
 * 新しいゲームを作る（1階から）。
 */
export function createGame(seed) {
  const s = seed >>> 0;
  const state = {
    seed: s,
    rng: createRng(deriveSeed(s, 0)),
    floor: 0,
    turn: 0,
    map: null,
    player: createPlayer(),
    monsters: [],
    explored: null,
    visible: null,
    messages: [],
    status: 'playing',
    kills: 0,
    nextId: 1,
    restLeft: 0,
    restNotified: false,
    messageTotal: 0,
    batchStart: 0,
  };
  setupFloor(state, 1);
  addMessage(state, '地下1階。階段を探して、深くへ進もう。');
  return state;
}

/**
 * 指定した階を作り、主人公を開始位置に置く。
 */
export function setupFloor(state, floor) {
  const floorRng = createRng(deriveSeed(state.seed, floor));
  state.floor = floor;
  state.map = generateDungeon(floorRng);
  state.monsters = spawnMonsters(state.map, floorRng, floor, state.nextId);
  state.nextId += state.monsters.length;
  state.player.x = state.map.start.x;
  state.player.y = state.map.start.y;
  state.explored = new Uint8Array(state.map.width * state.map.height);
  resetRest(state);
  updateVisibility(state);
}

export function updateVisibility(state) {
  state.visible = computeFov(state.map, state.player.x, state.player.y, FOV_RADIUS);
  for (let i = 0; i < state.visible.length; i++) {
    if (state.visible[i]) state.explored[i] = 1;
  }
}

export function isWalkable(state, x, y) {
  return isWalkableTile(getTile(state.map, x, y));
}

export function monsterAt(state, x, y) {
  return state.monsters.find((m) => m.x === x && m.y === y) || null;
}

export function isOnStairs(state) {
  return getTile(state.map, state.player.x, state.player.y) === TILE_STAIRS;
}

/** レベルアップのメッセージ（ポイント2 詳細設計 2.4） */
export function levelUpMessage(up) {
  let text = `レベル${up.level}に上がった！ 最大HP+${up.maxHp} 攻撃力+${up.atk}`;
  if (up.def > 0) text += ` 防御力+${up.def}`;
  return text;
}

function endTurn(state, events, details) {
  state.turn += 1;
  const p = state.player;
  if (regenTick(state) === 'restLimit') {
    events.push('restLimit');
    details.push({ type: 'restLimit' });
  }
  updateVisibility(state);
  if (p.hp <= 0) {
    state.status = 'dead';
    events.push('dead');
    details.push({ type: 'dead', at: { x: p.x, y: p.y } });
  }
}

/**
 * 主人公の操作を1回処理する。
 * @param {{type:'move',dx:number,dy:number}|{type:'wait'}|{type:'descend'}} action
 * @returns {{acted:boolean, events:string[], details:Object[]}} details は出来事の詳細（ポイント3 基本設計 3章）
 */
export function performAction(state, action) {
  if (state.status !== 'playing' || !action) return { acted: false, events: ['ignored'], details: [] };
  state.batchStart = state.messageTotal || 0;
  const p = state.player;
  const events = [];
  const details = [];

  if (action.type === 'move') {
    const nx = p.x + action.dx;
    const ny = p.y + action.dy;
    const target = monsterAt(state, nx, ny);
    if (target) {
      const { damage, killed } = attack(p, target, state.rng);
      addMessage(state, `${target.name}に ${damage} のダメージを与えた。`);
      events.push('attack');
      details.push({
        type: 'hit', targetId: target.id, kind: target.kind,
        from: { x: p.x, y: p.y }, at: { x: nx, y: ny }, damage, killed,
      });
      if (killed) {
        state.monsters = state.monsters.filter((m) => m !== target);
        state.kills += 1;
        const gained = expForKill(target.kind, target.floor || state.floor);
        addMessage(state, `${target.name}を倒した。経験値を ${gained} 得た。`);
        events.push('kill', 'exp');
        details.push({ type: 'kill', targetId: target.id, kind: target.kind, at: { x: nx, y: ny }, exp: gained });
        for (const up of gainExp(p, gained)) {
          addMessage(state, levelUpMessage(up));
          events.push('levelup');
          details.push({ type: 'levelup', level: up.level });
        }
      } else if (target.kind === 'lurkerCrab') {
        target.awake = true;
      }
    } else if (!isWalkable(state, nx, ny)) {
      return { acted: false, events: ['blocked'], details: [{ type: 'blocked', at: { x: nx, y: ny } }] };
    } else {
      const from = { x: p.x, y: p.y };
      p.x = nx;
      p.y = ny;
      events.push('move');
      details.push({ type: 'move', from, to: { x: nx, y: ny } });
      if (isOnStairs(state)) {
        addMessage(state, '階段がある。Enter キーか［降りる］で下の階へ。');
        details.push({ type: 'stairs', at: { x: nx, y: ny } });
      }
    }
  } else if (action.type === 'wait') {
    events.push('wait');
    details.push({ type: 'wait' });
  } else if (action.type === 'descend') {
    if (!isOnStairs(state)) {
      addMessage(state, 'ここに階段はない。');
      return { acted: false, events: ['noStairs'], details: [] };
    }
    setupFloor(state, state.floor + 1);
    const healed = descendHeal(state);
    addMessage(state, healed > 0 ? `地下${state.floor}階に降りた。ひと息ついて HP が ${healed} 戻った。` : `地下${state.floor}階に降りた。`);
    events.push('descend');
    details.push({ type: 'descend', floor: state.floor, healed });
    endTurn(state, events, details);
    return { acted: true, events, details };
  } else {
    return { acted: false, events: ['ignored'], details: [] };
  }

  // 主人公の行動後の位置で視界を計算する（ひそみガニが「見えているか」を判定するため）
  updateVisibility(state);
  const dist = distanceMap(state.map, p.x, p.y, CHASE_DISTANCE);
  // 敵の行動の文脈：待ったかどうか（踏み込み）と、出来事の詳細を入れる配列（ポイント3 詳細設計 4章）
  const ctx = { waited: action.type === 'wait', details };
  for (const m of state.monsters) {
    if (p.hp <= 0) break;
    events.push(...monsterAct(state, m, dist, ctx));
  }
  endTurn(state, events, details);
  return { acted: true, events, details };
}
