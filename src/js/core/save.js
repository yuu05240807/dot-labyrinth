// 中断データ：ゲームの状態 ⇔ 素のデータ（JSON にできる形）の変換（ポイント4 基本設計 5章、詳細設計 7章）
// localStorage には触らない（保存の場所は ui/storage.js が持つ）。
import { MAX_MESSAGES, RULES } from './constants.js';
import { createRng } from './rng.js';
import { floorMap, updateVisibility } from './game.js';
import { CHARACTERS } from './characters.js';
import { ITEM_KINDS } from './items.js';
import { MONSTER_KINDS } from './bestiary.js';

/** 中断データの版。形を変えたら上げる（読めない版のデータは捨てて、タイトルから始める） */
export const RUN_VERSION = 1;
/** 中断データに残すメッセージの数 */
export const SAVED_MESSAGES = 12;

/** 0/1 の配列を base64 の文字列にする（8マスで1バイト） */
export function packBits(arr) {
  const bytes = new Uint8Array(Math.ceil(arr.length / 8));
  for (let i = 0; i < arr.length; i++) if (arr[i]) bytes[i >> 3] |= 1 << (i & 7);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** packBits の逆。length マス分の Uint8Array。読めなければ null */
export function unpackBits(text, length) {
  let bin;
  try {
    bin = atob(text);
  } catch {
    return null;
  }
  if (bin.length !== Math.ceil(length / 8)) return null;
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i++) out[i] = (bin.charCodeAt(i >> 3) >> (i & 7)) & 1;
  return out;
}

const PLAYER_KEYS = ['x', 'y', 'hp', 'maxHp', 'atk', 'def', 'level', 'exp', 'lantern', 'lanternMax', 'lanternWarned', 'bagSize', 'skillLeft'];
const MONSTER_KEYS = ['id', 'x', 'y', 'hp', 'maxHp', 'atk', 'def', 'floor'];

/**
 * ゲームの状態を、中断データ（素のデータ）にする。地形はシードと階から作り直せるので入れない。
 */
export function serializeGame(state) {
  const p = state.player;
  const player = {};
  for (const k of PLAYER_KEYS) player[k] = p[k];
  player.bag = p.bag.map((it) => ({ kind: it.kind }));
  player.buffs = { raise: p.buffs.raise, brace: p.buffs.brace };
  return {
    v: RUN_VERSION,
    seed: state.seed,
    charId: state.charId,
    rng: state.rng.getState(),
    floor: state.floor,
    turn: state.turn,
    status: state.status,
    kills: state.kills,
    nextId: state.nextId,
    revealed: !!state.revealed,
    restLeft: state.restLeft,
    restNotified: !!state.restNotified,
    messageTotal: state.messageTotal || 0,
    messages: state.messages.slice(-SAVED_MESSAGES),
    player,
    monsters: state.monsters.map((m) => {
      const o = { kind: m.kind };
      for (const k of MONSTER_KEYS) o[k] = m[k];
      if (m.awake !== undefined) o.awake = m.awake;
      if (m.rest !== undefined) o.rest = m.rest;
      return o;
    }),
    items: state.items.map((it) => ({ kind: it.kind, x: it.x, y: it.y })),
    explored: packBits(state.explored),
  };
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => Number.isInteger(v);
const isBool = (v) => typeof v === 'boolean';

/**
 * 中断データからゲームの状態を作る。壊れたデータ・版の違うデータ・遊び終わったデータなら null（F-32）。
 * 続きは、中断しなかったときと同じ結果になる（N-06）。
 */
export function deserializeGame(data) {
  try {
    if (!data || typeof data !== 'object' || data.v !== RUN_VERSION) return null;
    if (!isInt(data.seed) || data.seed < 0 || !CHARACTERS[data.charId] || !isInt(data.rng)) return null;
    if (!isInt(data.restLeft) || data.restLeft < 0) return null;
    if (!isInt(data.floor) || data.floor < 1 || data.floor > 999 || !isInt(data.turn) || data.turn < 0) return null;
    if (data.status !== 'playing' || !isInt(data.kills) || !isInt(data.nextId)) return null;
    const dp = data.player;
    if (!dp || typeof dp !== 'object') return null;
    for (const k of PLAYER_KEYS) if (!isNum(dp[k])) return null;
    if (dp.hp <= 0 || dp.hp > dp.maxHp || !Array.isArray(dp.bag) || dp.bag.length > dp.bagSize) return null;
    if (!dp.bag.every((it) => it && ITEM_KINDS[it.kind])) return null;
    if (!dp.buffs || !isInt(dp.buffs.raise) || !isInt(dp.buffs.brace)) return null;
    if (!Array.isArray(data.monsters) || !Array.isArray(data.items) || !Array.isArray(data.messages)) return null;

    const { map } = floorMap(data.seed >>> 0, data.floor);
    const inMap = (o) => isInt(o.x) && isInt(o.y) && o.x >= 0 && o.y >= 0 && o.x < map.width && o.y < map.height && map.tiles[o.y * map.width + o.x] !== 0;
    if (!inMap(dp)) return null;
    const monsters = [];
    for (const m of data.monsters) {
      if (!m || !MONSTER_KINDS[m.kind] || !inMap(m)) return null;
      for (const k of MONSTER_KEYS) if (!isNum(m[k])) return null;
      const o = { id: m.id, kind: m.kind, name: MONSTER_KINDS[m.kind].name };
      for (const k of MONSTER_KEYS) o[k] = m[k];
      if (m.kind === 'lurkerCrab') o.awake = isBool(m.awake) ? m.awake : false;
      if (m.kind === 'mossTurtle') o.rest = isBool(m.rest) ? m.rest : false;
      monsters.push(o);
    }
    const items = [];
    for (const it of data.items) {
      if (!it || !ITEM_KINDS[it.kind] || !inMap(it)) return null;
      items.push({ kind: it.kind, x: it.x, y: it.y });
    }
    const explored = unpackBits(data.explored, map.width * map.height);
    if (!explored) return null;

    const player = { id: 0, kind: 'player', name: 'あなた' };
    for (const k of PLAYER_KEYS) player[k] = dp[k];
    player.bag = dp.bag.map((it) => ({ kind: it.kind }));
    player.buffs = { raise: dp.buffs.raise, brace: dp.buffs.brace };
    const messages = data.messages.filter((t) => typeof t === 'string').slice(-MAX_MESSAGES);
    const state = {
      seed: data.seed >>> 0,
      charId: data.charId,
      rules: RULES,
      rng: createRng(data.rng >>> 0),
      floor: data.floor,
      turn: data.turn,
      map,
      player,
      monsters,
      items,
      explored,
      visible: null,
      messages,
      status: 'playing',
      kills: data.kills,
      nextId: data.nextId,
      revealed: !!data.revealed,
      restLeft: data.restLeft,
      restNotified: !!data.restNotified,
      killer: null,
      messageTotal: isInt(data.messageTotal) ? data.messageTotal : messages.length,
      batchStart: isInt(data.messageTotal) ? data.messageTotal : messages.length,
    };
    updateVisibility(state);
    return state;
  } catch {
    return null;
  }
}
