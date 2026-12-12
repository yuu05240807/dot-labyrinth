// 情報欄とメッセージ欄（ポイント1 詳細設計 8.4、ポイント2 詳細設計 7.3、ポイント3 詳細設計 7章）
import { isOnStairs, batchMessages } from '../core/game.js';
import { expToNext, levelProgress } from '../core/progression.js';

/** その操作の文が少ないときに、前の文と合わせて並べる最大件数 */
export const VISIBLE_MESSAGES = 4;

export function formatFloor(floor) {
  return `地下${floor}階`;
}

export function formatLevel(level) {
  return `Lv ${level}`;
}

/** 「EXP 37（あと 8）」。上限なら「EXP 999（最大）」 */
export function formatExp(player) {
  const rest = expToNext(player);
  return rest === null ? `EXP ${player.exp}（最大）` : `EXP ${player.exp}（あと ${rest}）`;
}

/** 休める量の表示「休 6」 */
export function formatRest(restLeft) {
  return `休 ${Math.max(0, restLeft || 0)}`;
}

export function hpColor(hp, maxHp) {
  const r = maxHp > 0 ? hp / maxHp : 0;
  if (r > 0.5) return '#4cc36a';
  if (r > 0.25) return '#e6c440';
  return '#e5484d';
}

/**
 * メッセージ欄に出す文（7.1）。その操作の文はすべて、残りの枠に前の文を並べる。
 * @returns {{text:string, now:boolean}[]} 古い順
 */
export function messageLines(state) {
  const batch = batchMessages(state);
  const olderAll = state.messages.slice(0, state.messages.length - batch.length);
  const room = Math.max(0, VISIBLE_MESSAGES - batch.length);
  const older = room > 0 ? olderAll.slice(-room) : [];
  return [...older.map((text) => ({ text, now: false })), ...batch.map((text) => ({ text, now: true }))];
}

/**
 * @param {{floor:HTMLElement, hp:HTMLElement, hpBar:HTMLElement, messages:HTMLElement, descend:HTMLElement,
 *   level?:HTMLElement, exp?:HTMLElement, expBar?:HTMLElement, rest?:HTMLElement}} el
 */
export function createHud(el) {
  const doc = el.messages.ownerDocument;
  function update(state) {
    const p = state.player;
    el.floor.textContent = formatFloor(state.floor);
    el.hp.textContent = `HP ${p.hp}/${p.maxHp}`;
    const pct = p.maxHp > 0 ? Math.round((p.hp / p.maxHp) * 100) : 0;
    el.hpBar.style.width = `${pct}%`;
    el.hpBar.style.backgroundColor = hpColor(p.hp, p.maxHp);
    if (el.level) el.level.textContent = formatLevel(p.level);
    if (el.exp) el.exp.textContent = formatExp(p);
    if (el.expBar) el.expBar.style.width = `${Math.round(levelProgress(p) * 100)}%`;
    if (el.rest) {
      el.rest.textContent = formatRest(state.restLeft);
      el.rest.classList.toggle('empty', !(state.restLeft > 0));
    }
    const lines = messageLines(state);
    el.messages.textContent = '';
    lines.forEach((line, i) => {
      const li = doc.createElement('li');
      li.textContent = line.text;
      li.className = line.now ? 'now' : 'old';
      if (i === lines.length - 1) li.classList.add('latest');
      el.messages.appendChild(li);
    });
    el.descend.classList.toggle('ready', isOnStairs(state));
  }
  return { update };
}
