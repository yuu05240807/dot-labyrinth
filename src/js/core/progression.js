// 成長：経験値表、レベルごとの能力、経験値の加算とレベルアップ（ポイント2 詳細設計 2章）
import {
  PLAYER_MAX_HP, PLAYER_ATK, PLAYER_DEF,
  HP_PER_LEVEL, ATK_PER_LEVEL, DEF_LEVEL_STEP, MAX_LEVEL, EXP_BASE,
} from './constants.js';

/** レベル level になるのに必要な経験値の合計 */
export function expForLevel(level) {
  if (level <= 1) return 0;
  return Math.floor((EXP_BASE * (level - 1) * (level + 2) * (level + 14)) / 32);
}

/** レベルごとの能力 */
export function statsForLevel(level) {
  return {
    maxHp: PLAYER_MAX_HP + HP_PER_LEVEL * (level - 1),
    atk: PLAYER_ATK + ATK_PER_LEVEL * (level - 1),
    def: PLAYER_DEF + Math.floor((level - 1) / DEF_LEVEL_STEP),
  };
}

/** 経験値の合計から決まるレベル（1〜MAX_LEVEL） */
export function levelForExp(exp) {
  let level = 1;
  while (level < MAX_LEVEL && expForLevel(level + 1) <= exp) level++;
  return level;
}

/** 次のレベルまでの残り。上限なら null */
export function expToNext(player) {
  if (player.level >= MAX_LEVEL) return null;
  return expForLevel(player.level + 1) - player.exp;
}

/** 今のレベルの中での進み具合（0〜1） */
export function levelProgress(player) {
  if (player.level >= MAX_LEVEL) return 1;
  const lo = expForLevel(player.level);
  const hi = expForLevel(player.level + 1);
  return Math.max(0, Math.min(1, (player.exp - lo) / (hi - lo)));
}

/** レベル1の主人公の能力 */
export function createPlayerStats() {
  const s = statsForLevel(1);
  return { level: 1, exp: 0, hp: s.maxHp, maxHp: s.maxHp, atk: s.atk, def: s.def };
}

/**
 * 経験値を加え、レベルが上がれば能力を上げる（増えた分を足す）。
 * @returns {{level:number, maxHp:number, atk:number, def:number}[]} 上がったレベルごとの増加分
 */
export function gainExp(player, amount) {
  if (!(amount > 0)) return [];
  player.exp += amount;
  const newLevel = levelForExp(player.exp);
  const ups = [];
  for (let level = player.level + 1; level <= newLevel; level++) {
    const before = statsForLevel(level - 1);
    const after = statsForLevel(level);
    const up = {
      level,
      maxHp: after.maxHp - before.maxHp,
      atk: after.atk - before.atk,
      def: after.def - before.def,
    };
    player.maxHp += up.maxHp;
    player.hp += up.maxHp;
    player.atk += up.atk;
    player.def += up.def;
    player.level = level;
    ups.push(up);
  }
  return ups;
}
