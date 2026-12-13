// ゲームの状態と1ターンの進行（ポイント1 詳細設計 7章、ポイント2 詳細設計 5章、ポイント3 詳細設計 4章、ポイント4 詳細設計 6章）
import { CHASE_DISTANCE, TILE_STAIRS, RULES, ITEM_SEED_BASE } from './constants.js';
import { createRng, deriveSeed } from './rng.js';
import { generateDungeon, getTile, isWalkableTile } from './dungeon.js';
import { computeFov } from './fov.js';
import { attack } from './combat.js';
import { spawnMonsters, distanceMap, monsterAct } from './monster.js';
import { addMessage, batchMessages } from './message.js';
import { createPlayerStats, gainExp } from './progression.js';
import { expForKill } from './bestiary.js';
import { regenTick, descendHeal, resetRest } from './rest.js';
import { burnTick, darkTick, fovRadius } from './lantern.js';
import { placeItems, pickUp, applyItem } from './items.js';
import { getCharacter, DEFAULT_CHARACTER } from './characters.js';

export { addMessage, batchMessages };

export const CLOSE_IN_MESSAGE = '立ち止まったすきに、敵が詰め寄ってきた！';

function createPlayer(char) {
  return {
    id: 0, kind: 'player', name: 'あなた', x: 0, y: 0,
    ...createPlayerStats(char),
    lantern: char.lanternMax,
    lanternMax: char.lanternMax,
    lanternWarned: 0,
    bag: [],
    bagSize: char.bagSize,
    skillLeft: char.skill.perFloor,
    buffs: { raise: 0, brace: 0 },
  };
}

/**
 * 新しいゲームを作る（1階から）。
 * @param {number} seed
 * @param {{charId?:string, rules?:object}} [options] charId はキャラ（省略すると1人目）。rules は自動プレイ用の上書き
 */
export function createGame(seed, options = {}) {
  const s = seed >>> 0;
  const char = options.charPatch ? { ...getCharacter(options.charId || DEFAULT_CHARACTER), ...options.charPatch } : getCharacter(options.charId || DEFAULT_CHARACTER);
  const state = {
    seed: s,
    charId: char.id,
    charPatch: options.charPatch || null,
    rules: options.rules ? { ...RULES, ...options.rules } : RULES,
    rng: createRng(deriveSeed(s, 0)),
    floor: 0,
    turn: 0,
    map: null,
    player: createPlayer(char),
    monsters: [],
    items: [],
    explored: null,
    visible: null,
    messages: [],
    status: 'playing',
    kills: 0,
    nextId: 1,
    revealed: false,
    killer: null,
    messageTotal: 0,
    batchStart: 0,
  };
  setupFloor(state, 1);
  addMessage(state, '地下1階。階段を探して、深くへ進もう。');
  return state;
}

/** 階の地形（シードと階だけで決まる。中断データからの復元でも使う） */
export function floorMap(seed, floor) {
  const floorRng = createRng(deriveSeed(seed, floor));
  const map = generateDungeon(floorRng);
  return { map, floorRng };
}

/**
 * 指定した階を作り、主人公を開始位置に置く。
 */
export function setupFloor(state, floor) {
  const { map, floorRng } = floorMap(state.seed, floor);
  state.floor = floor;
  state.map = map;
  state.monsters = spawnMonsters(state.map, floorRng, floor, state.nextId);
  state.nextId += state.monsters.length;
  // アイテムは、地形と敵を変えないよう別の派生シードで置く（ポイント4 基本設計 4.2）
  state.items = placeItems(map, createRng(deriveSeed(state.seed, ITEM_SEED_BASE + floor)), floor, state.rules || RULES);
  state.player.x = state.map.start.x;
  state.player.y = state.map.start.y;
  state.explored = new Uint8Array(state.map.width * state.map.height);
  state.revealed = false;
  resetRest(state);
  if (state.player.skillLeft !== undefined) state.player.skillLeft = getCharacter(state.charId).skill.perFloor;
  updateVisibility(state);
}

export function updateVisibility(state) {
  state.visible = computeFov(state.map, state.player.x, state.player.y, fovRadius(state));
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

const BUFF_END_MESSAGES = Object.freeze({
  raise: 'ランタンの光がもとに戻った。',
  brace: 'ふんばりが解けた。',
});

function endTurn(state, events, details, waited) {
  state.turn += 1;
  const p = state.player;
  const push = (d) => {
    if (!d) return;
    events.push(d.type);
    details.push(d);
  };
  if (p.hp > 0) {
    push(burnTick(state, waited));
    const regen = regenTick(state);
    if (regen.result === 'restLimit') push({ type: 'restLimit' });
    push(regen.detail);
    push(darkTick(state));
    if (p.buffs) {
      for (const key of Object.keys(p.buffs)) {
        if (p.buffs[key] > 0) {
          p.buffs[key] -= 1;
          if (p.buffs[key] === 0) {
            addMessage(state, BUFF_END_MESSAGES[key]);
            push({ type: 'buffEnd', buff: key });
          }
        }
      }
    }
  }
  updateVisibility(state);
  if (p.hp <= 0) {
    state.status = 'dead';
    events.push('dead');
    details.push({ type: 'dead', at: { x: p.x, y: p.y } });
  }
}

/** 特技を使う（ポイント4 詳細設計 5章）。使えなければ null */
function useSkill(state) {
  const p = state.player;
  const skill = getCharacter(state.charId).skill;
  if (!(p.skillLeft > 0)) {
    addMessage(state, `「${skill.name}」は、この階ではもう使えない。`);
    return null;
  }
  p.skillLeft -= 1;
  if (skill.id === 'raiseLantern') {
    p.buffs.raise = skill.turns;
    addMessage(state, p.lantern > 0 ? 'ランタンを高くかざした。遠くまで照らせる！' : 'ランタンを高くかざした。弱い灯でも少し先が見える。');
  } else if (skill.id === 'brace') {
    p.buffs.brace = skill.turns;
    addMessage(state, 'ぐっとふんばった。しばらく受けるダメージが半分になる。');
  }
  updateVisibility(state);
  return [{ type: 'skill', skill: skill.id, at: { x: p.x, y: p.y } }];
}

/**
 * 主人公の操作を1回処理する。
 * @param {{type:'move',dx:number,dy:number}|{type:'wait'}|{type:'descend'}|{type:'useItem',index:number}|{type:'skill'}} action
 * @returns {{acted:boolean, events:string[], details:Object[]}} details は出来事の詳細（ポイント3 基本設計 3章）
 */
export function performAction(state, action) {
  if (state.status !== 'playing' || !action) return { acted: false, events: ['ignored'], details: [] };
  state.batchStart = state.messageTotal || 0;
  const p = state.player;
  const events = [];
  const details = [];
  const char = state.charPatch ? { ...getCharacter(state.charId), ...state.charPatch } : getCharacter(state.charId);
  // その場で1ターン使う行動（ポイント4：待つ・アイテム・特技。詰め寄りと踏み込みの対象）
  let inPlace = false;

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
        for (const up of gainExp(p, gained, char)) {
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
      const got = pickUp(state);
      if (got) {
        events.push(got.type);
        details.push(got);
      }
      if (isOnStairs(state)) {
        addMessage(state, '階段がある。Enter キーか［降りる］で下の階へ。');
        details.push({ type: 'stairs', at: { x: nx, y: ny } });
      }
    }
  } else if (action.type === 'wait') {
    inPlace = true;
    events.push('wait');
    details.push({ type: 'wait' });
  } else if (action.type === 'useItem') {
    const used = applyItem(state, action.index);
    if (!used) return { acted: false, events: ['ignored'], details: [] };
    inPlace = true;
    events.push('useItem');
    details.push(...used);
  } else if (action.type === 'skill') {
    const used = useSkill(state);
    if (!used) return { acted: false, events: ['noSkill'], details: [] };
    inPlace = true;
    events.push('skill');
    details.push(...used);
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
    endTurn(state, events, details, false);
    return { acted: true, events, details };
  } else {
    return { acted: false, events: ['ignored'], details: [] };
  }

  // 主人公の行動後の位置で視界を計算する（ひそみガニが「見えているか」を判定するため）
  updateVisibility(state);
  const dist = distanceMap(state.map, p.x, p.y, CHASE_DISTANCE);
  // 敵の行動の文脈：その場で1ターン使ったか（踏み込み・詰め寄り）と、出来事の詳細を入れる配列
  const rules = state.rules || RULES;
  const ctx = { waited: inPlace, closeIn: inPlace && rules.closeIn, closedIn: [], details };
  for (const m of state.monsters) {
    if (p.hp <= 0) break;
    events.push(...monsterAct(state, m, dist, ctx));
  }
  if (ctx.closedIn.length > 0) {
    const w = state.map.width;
    const seen = state.monsters.filter((m) => ctx.closedIn.includes(m.id) && state.visible[m.y * w + m.x]);
    if (seen.length > 0 && p.hp > 0) {
      addMessage(state, CLOSE_IN_MESSAGE);
      details.push({ type: 'closeIn', ids: seen.map((m) => m.id) });
    }
  }
  endTurn(state, events, details, action.type === 'wait');
  return { acted: true, events, details };
}
