// 戦闘の計算（詳細設計 5章、ポイント4 詳細設計 2.5）
import { DAMAGE_VARIANCE } from './constants.js';

export function calcDamage(attacker, defender, rng) {
  return Math.max(1, attacker.atk + rng.int(0, DAMAGE_VARIANCE) - defender.def);
}

/** ふんばっているときの受けるダメージ（半分、切り上げ。1以上） */
export function bracedDamage(damage) {
  return Math.max(1, Math.ceil(damage / 2));
}

/**
 * attacker が defender を攻撃する。defender の hp を減らす。
 * defender がふんばっている（buffs.brace > 0）ときは、ダメージが半分になる（ポイント4）。
 * @returns {{damage:number, killed:boolean}}
 */
export function attack(attacker, defender, rng) {
  let damage = calcDamage(attacker, defender, rng);
  if (defender.buffs && defender.buffs.brace > 0) damage = bracedDamage(damage);
  defender.hp = Math.max(0, defender.hp - damage);
  return { damage, killed: defender.hp === 0 };
}
