// 戦闘の計算（詳細設計 5章）
import { DAMAGE_VARIANCE } from './constants.js';

export function calcDamage(attacker, defender, rng) {
  return Math.max(1, attacker.atk + rng.int(0, DAMAGE_VARIANCE) - defender.def);
}

/**
 * attacker が defender を攻撃する。defender の hp を減らす。
 * @returns {{damage:number, killed:boolean}}
 */
export function attack(attacker, defender, rng) {
  const damage = calcDamage(attacker, defender, rng);
  defender.hp = Math.max(0, defender.hp - damage);
  return { damage, killed: defender.hp === 0 };
}
