// 敵の種類の定義：能力の式、経験値の式、出現表（ポイント2 詳細設計 3章、ポイント3 詳細設計 2章）
import { RAT_NAME, CRAB_NAME, TURTLE_NAME } from './constants.js';

/**
 * 能力と経験値の表（ポイント3 詳細設計 2.2）。d ＝ 階 − 出始める階（0 から）。
 * HP ＝ hp ＋ hpG×d、攻撃力 ＝ atk ＋ floor(atkG×d)、防御力 ＝ def ＋ floor(defG×d)、経験値 ＝ exp ＋ floor(expG×d)
 * 重み ＝ min(wMax, max(wMin, w0 ＋ wG×d))
 */
export const KIND_TABLE = Object.freeze({
  shadowRat: Object.freeze({ name: RAT_NAME, minFloor: 1, hp: 6, hpG: 2, atk: 2, atkG: 1 / 2, def: 0, defG: 1 / 3, exp: 3, expG: 1, w0: 10, wG: -2, wMin: 3, wMax: 10 }),
  lurkerCrab: Object.freeze({ name: CRAB_NAME, minFloor: 2, hp: 8, hpG: 3, atk: 3, atkG: 1 / 2, def: 1, defG: 1 / 3, exp: 6, expG: 2, w0: 3, wG: 1, wMin: 1, wMax: 6 }),
  mossTurtle: Object.freeze({ name: TURTLE_NAME, minFloor: 4, hp: 18, hpG: 3, atk: 4, atkG: 1 / 2, def: 2, defG: 1 / 2, exp: 10, expG: 2, w0: 2, wG: 1, wMin: 1, wMax: 6 }),
});

const grow = (g, d) => Math.floor(g * d + 1e-9);

function makeKind(kind) {
  const t = KIND_TABLE[kind];
  return Object.freeze({
    kind,
    name: t.name,
    minFloor: t.minFloor,
    stats: (f) => {
      const d = Math.max(0, f - t.minFloor);
      return { hp: t.hp + t.hpG * d, atk: t.atk + grow(t.atkG, d), def: t.def + grow(t.defG, d) };
    },
    exp: (f) => t.exp + grow(t.expG, Math.max(0, f - t.minFloor)),
    weight: (f) => (f < t.minFloor ? 0 : Math.min(t.wMax, Math.max(t.wMin, t.w0 + t.wG * (f - t.minFloor)))),
  });
}

export const MONSTER_KINDS = Object.freeze({
  // 影ネズミ：追いかける
  shadowRat: makeKind('shadowRat'),
  // ひそみガニ：待ち伏せて、見つけると2歩ずつ詰める
  lurkerCrab: makeKind('lurkerCrab'),
  // 苔がめ：2ターンに1歩。硬くて重い
  mossTurtle: makeKind('mossTurtle'),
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
