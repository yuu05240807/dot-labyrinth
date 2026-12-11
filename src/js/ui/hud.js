// 情報欄とメッセージ欄（詳細設計 8.4）
import { isOnStairs } from '../core/game.js';

export const VISIBLE_MESSAGES = 4;

export function formatFloor(floor) {
  return `地下${floor}階`;
}

export function hpColor(hp, maxHp) {
  const r = maxHp > 0 ? hp / maxHp : 0;
  if (r > 0.5) return '#4cc36a';
  if (r > 0.25) return '#e6c440';
  return '#e5484d';
}

/**
 * @param {{floor:HTMLElement, hp:HTMLElement, hpBar:HTMLElement, messages:HTMLElement, descend:HTMLElement}} el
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
    const recent = state.messages.slice(-VISIBLE_MESSAGES);
    el.messages.textContent = '';
    recent.forEach((text, i) => {
      const li = doc.createElement('li');
      li.textContent = text;
      li.style.opacity = String(1 - (recent.length - 1 - i) * 0.2);
      el.messages.appendChild(li);
    });
    el.descend.classList.toggle('ready', isOnStairs(state));
  }
  return { update };
}
