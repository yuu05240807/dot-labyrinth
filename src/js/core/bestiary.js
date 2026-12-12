// 敵の種類の定義：能力の式、経験値の式、出現表（ポイント2 詳細設計 3章）
import {
  RAT_BASE_HP, RAT_BASE_ATK, RAT_BASE_DEF, RAT_NAME, CRAB_NAME, TURTLE_NAME,
} from './constants.js';

const grow2 = (f) => Math.floor((f - 1) / 2);
const grow3 = (f) => Math.floor((f - 1) / 3);

export const MONSTER_KINDS = Object.freeze({
  // 影ネズミ：追いかける（ポイント1の式のまま）
  shadowRat: Object.freeze({
    kind: 'shadowRat',
    name: RAT_NAME,
    minFloor: 1,
    stats: (f) => ({ hp: RAT_BASE_HP + 2 * (f - 1), atk: RAT_BASE_ATK + grow2(f), def: RAT_BASE_DEF + grow3(f) }),
    exp: (f) => 3 + (f - 1),
    weight: (f) => Math.max(3, 12 - 2 * f),
  }),
  // ひそみガニ：待ち伏せて、見つけると2歩ずつ詰める
  lurkerCrab: Object.freeze({
    kind: 'lurkerCrab',
    name: CRAB_NAME,
    minFloor: 2,
    stats: (f) => ({ hp: 8 + 2 * (f - 1), atk: 3 + grow2(f), def: 1 + grow3(f) }),
    exp: (f) => 6 + 2 * (f - 1),
    weight: (f) => Math.min(6, f + 1),
  }),
  // 苔がめ：2ターンに1歩。硬くて重い
  mossTurtle: Object.freeze({
    kind: 'mossTurtle',
    name: TURTLE_NAME,
    minFloor: 3,
    stats: (f) => ({ hp: 14 + 3 * (f - 1), atk: 4 + grow2(f), def: 2 + grow3(f) }),
    exp: (f) => 10 + 2 * (f - 1),
    weight: (f) => Math.min(5, f - 1),
  }),
});

export const KIND_ORDER = Object.freeze(['shadowRat', 'lurkerCrab', 'mossTurtle']);

export function monsterStats(kind, floor) {
  return MONSTER_KINDS[kind].stats(floor);
}

export function expForKill(kind, floor) {
  const def = MONSTER_KINDS[kind] || MONSTER_KINDS.shadowRat;
  return def.exp(floor);
}

/** その階で出られる種類と重み（KIND_ORDER の順） */
export function spawnWeights(floor) {
  const list = [];
  for (const kind of KIND_ORDER) {
    const def = MONSTER_KINDS[kind];
    if (floor < def.minFloor) continue;
    const weight = def.weight(floor);
    if (weight > 0) list.push({ kind, weight });
  }
  return list;
}

/** 重みに比例して種類を選ぶ。候補が1種類なら乱数を使わない */
export function pickKind(rng, floor) {
  const list = spawnWeights(floor);
  if (list.length === 1) return list[0].kind;
  const total = list.reduce((sum, e) => sum + e.weight, 0);
  const r = rng.int(1, total);
  let acc = 0;
  for (const e of list) {
    acc += e.weight;
    if (acc >= r) return e.kind;
  }
  return list[list.length - 1].kind;
}
