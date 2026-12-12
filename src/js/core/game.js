// ゲームの状態と1ターンの進行（ポイント1 詳細設計 7章、ポイント2 詳細設計 5章）
import {
  REGEN_INTERVAL, FOV_RADIUS, CHASE_DISTANCE, TILE_STAIRS,
} from './constants.js';
import { createRng, deriveSeed } from './rng.js';
import { generateDungeon, getTile, isWalkableTile } from './dungeon.js';
import { computeFov } from './fov.js';
import { attack } from './combat.js';
import { spawnMonsters, distanceMap, monsterAct } from './monster.js';
import { addMessage } from './message.js';
import { createPlayerStats, gainExp } from './progression.js';
import { expForKill } from './bestiary.js';

export { addMessage };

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

function endTurn(state, events) {
  state.turn += 1;
  const p = state.player;
  if (p.hp > 0 && p.hp < p.maxHp && state.turn % REGEN_INTERVAL === 0) p.hp += 1;
  updateVisibility(state);
  if (p.hp <= 0) {
    state.status = 'dead';
    events.push('dead');
  }
}

/**
 * 主人公の操作を1回処理する。
 * @param {{type:'move',dx:number,dy:number}|{type:'wait'}|{type:'descend'}} action
 * @returns {{acted:boolean, events:string[]}}
 */
export function performAction(state, action) {
  if (state.status !== 'playing' || !action) return { acted: false, events: ['ignored'] };
  const p = state.player;
  const events = [];

  if (action.type === 'move') {
    const nx = p.x + action.dx;
    const ny = p.y + action.dy;
    const target = monsterAt(state, nx, ny);
    if (target) {
      const { damage, killed } = attack(p, target, state.rng);
      addMessage(state, `${target.name}に ${damage} のダメージを与えた。`);
      events.push('attack');
      if (killed) {
        state.monsters = state.monsters.filter((m) => m !== target);
        state.kills += 1;
        const gained = expForKill(target.kind, target.floor || state.floor);
        addMessage(state, `${target.name}を倒した。経験値を ${gained} 得た。`);
        events.push('kill', 'exp');
        for (const up of gainExp(p, gained)) {
          addMessage(state, levelUpMessage(up));
          events.push('levelup');
        }
      } else if (target.kind === 'lurkerCrab') {
        target.awake = true;
      }
    } else if (!isWalkable(state, nx, ny)) {
      return { acted: false, events: ['blocked'] };
    } else {
      p.x = nx;
      p.y = ny;
      events.push('move');
      if (isOnStairs(state)) addMessage(state, '階段がある。Enter キーか［降りる］で下の階へ。');
    }
  } else if (action.type === 'wait') {
    events.push('wait');
  } else if (action.type === 'descend') {
    if (!isOnStairs(state)) {
      addMessage(state, 'ここに階段はない。');
      return { acted: false, events: ['noStairs'] };
    }
    setupFloor(state, state.floor + 1);
    addMessage(state, `地下${state.floor}階に降りた。`);
    events.push('descend');
    endTurn(state, events);
    return { acted: true, events };
  } else {
    return { acted: false, events: ['ignored'] };
  }

  // 主人公の行動後の位置で視界を計算する（ひそみガニが「見えているか」を判定するため）
  updateVisibility(state);
  const dist = distanceMap(state.map, p.x, p.y, CHASE_DISTANCE);
  for (const m of state.monsters) {
    if (p.hp <= 0) break;
    events.push(...monsterAct(state, m, dist));
  }
  endTurn(state, events);
  return { acted: true, events };
}
