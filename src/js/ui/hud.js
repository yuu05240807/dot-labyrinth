// 情報欄とメッセージ欄（ポイント1 詳細設計 8.4、ポイント2 詳細設計 7.3）
import { isOnStairs } from '../core/game.js';
import { expToNext, levelProgress } from '../core/progression.js';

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

export function hpColor(hp, maxHp) {
  const r = maxHp > 0 ? hp / maxHp : 0;
  if (r > 0.5) return '#4cc36a';
  if (r > 0.25) return '#e6c440';
  return '#e5484d';
}

/**
 * @param {{floor:HTMLElement, hp:HTMLElement, hpBar:HTMLElement, messages:HTMLElement, descend:HTMLElement,
 *   level?:HTMLElement, exp?:HTMLElement, expBar?:HTMLElement}} el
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
    const recent = state.messages.slice(-VISIBLE_MESSAGES);
    el.messages.textContent = '';
    recent.forEach((text, i) => {
      const li = doc.createElement('li');
      li.textContent = text;
      li.style.opacity = String(1 - (recent.length - 1 - i) * 0.2);
      if (i === recent.length - 1) li.className = 'latest';
      el.messages.appendChild(li);
    });
    el.descend.classList.toggle('ready', isOnStairs(state));
  }
  return { update };
}
