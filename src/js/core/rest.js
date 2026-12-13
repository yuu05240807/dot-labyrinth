// 自然回復とひと息（ポイント3 詳細設計 3章、ポイント4 詳細設計 2章）
// ポイント4：自然回復は、ともしびが残っているときだけ起きる（灯が消えると体を休められない）。
// 1つの階で戻せる量の上限（休める量）はポイント3のまま残す。
import { DESCEND_HEAL_RATIO, RULES, REST_LIMIT_MESSAGE } from './constants.js';
import { addMessage } from './message.js';
import { changeLantern } from './lantern.js';

function rulesOf(state) {
  return state.rules || RULES;
}

/** 最大HP maxHp のときの、1つの階の休める量 */
export function restCapFor(maxHp, rules = RULES) {
  return Math.floor(maxHp * rules.restRatio);
}

/** 新しい階に着いたときに、休める量を戻す */
export function resetRest(state) {
  state.restLeft = restCapFor(state.player.maxHp, rulesOf(state));
  state.restNotified = false;
}

/**
 * ターンの終わりの自然回復。regenInterval ターンごとに、休める量とともしびが残っていれば HP を1戻す
 * （ともしびを regenCost 使う）。休める量を使い切ったターンに、一度だけメッセージを出す。
 * @returns {{result:('regen'|'restLimit'|null), detail:(object|null)}} detail はともしびの段階が下がったときの出来事
 */
export function regenTick(state) {
  const p = state.player;
  const r = rulesOf(state);
  const none = { result: null, detail: null };
  if (state.restLeft === undefined) resetRest(state);
  if (p.hp <= 0 || p.hp >= p.maxHp || state.turn % r.regenInterval !== 0) return none;
  if (state.restLeft <= 0) return none;
  if (p.lantern !== undefined && p.lantern <= 0) return none;
  p.hp += 1;
  state.restLeft -= 1;
  const detail = r.regenCost > 0 ? changeLantern(state, -r.regenCost) : null;
  if (state.restLeft === 0 && !state.restNotified) {
    state.restNotified = true;
    addMessage(state, REST_LIMIT_MESSAGE);
    return { result: 'restLimit', detail };
  }
  return { result: 'regen', detail };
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
