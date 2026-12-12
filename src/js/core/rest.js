// 休める量：1つの階で自然回復で戻せる HP の上限（ポイント3 詳細設計 3章）
import { REGEN_INTERVAL, REST_RATIO, REST_LIMIT_MESSAGE, DESCEND_HEAL_RATIO } from './constants.js';
import { addMessage } from './message.js';

/** 最大HP maxHp のときの、1つの階の休める量 */
export function restCapFor(maxHp) {
  return Math.floor(maxHp * REST_RATIO);
}

/** 新しい階に着いたときに、休める量を戻す */
export function resetRest(state) {
  state.restLeft = restCapFor(state.player.maxHp);
  state.restNotified = false;
}

/**
 * ターンの終わりの自然回復。REGEN_INTERVAL ターンごとに、休める量が残っていれば HP を1戻す。
 * 休める量を使い切ったターンに、一度だけメッセージを出す。
 * @returns {'regen'|'restLimit'|null}
 */
export function regenTick(state) {
  const p = state.player;
  if (state.restLeft === undefined) resetRest(state);
  if (p.hp <= 0 || p.hp >= p.maxHp || state.turn % REGEN_INTERVAL !== 0) return null;
  if (state.restLeft <= 0) return null;
  p.hp += 1;
  state.restLeft -= 1;
  if (state.restLeft === 0 && !state.restNotified) {
    state.restNotified = true;
    addMessage(state, REST_LIMIT_MESSAGE);
    return 'restLimit';
  }
  return 'regen';
}

/**
 * 階段を降りて新しい階に着いたときの回復（ひと息つく）。最大HPを超えない。
 * @returns {number} 戻った HP
 */
export function descendHeal(state) {
  const p = state.player;
  const amount = Math.min(p.maxHp - p.hp, Math.floor(p.maxHp * DESCEND_HEAL_RATIO));
  if (amount <= 0 || p.hp <= 0) return 0;
  p.hp += amount;
  return amount;
}
