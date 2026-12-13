// ともしび（ランタンの灯）：減り方、知らせ、灯が消えたときの罰、見える範囲（ポイント4 基本設計 2章、詳細設計 2.1）
import { FOV_RADIUS, FOV_DARK_RADIUS, LANTERN_LOW, LANTERN_CRITICAL, RULES } from './constants.js';
import { RAISE_RADIUS_BONUS } from './characters.js';
import { addMessage } from './message.js';

export const LANTERN_MESSAGES = Object.freeze({
  1: 'ランタンの灯が細くなってきた。ひかりの雫を探そう。',
  2: '灯が消えかけている！ ひかりの雫を使おう。',
  3: '灯が消えた！ 暗くて先がよく見えず、体も冷えていく。',
});
export const DARK_DAMAGE_MESSAGE = '暗闇の冷たさで HP が 1 減った。';

/** ともしびの段階：0＝ふつう、1＝細い、2＝消えそう、3＝消えた */
export function lanternLevel(value) {
  if (value <= 0) return 3;
  if (value <= LANTERN_CRITICAL) return 2;
  if (value <= LANTERN_LOW) return 1;
  return 0;
}

/** 段階の言葉（色だけに頼らないための文字。F-37） */
export const LANTERN_WORDS = Object.freeze(['', '細い', '消えそう', '消えた']);

function rulesOf(state) {
  return state.rules || RULES;
}

/**
 * ともしびを amount 増減し、段階が下がったら一度だけ知らせる（上がったら知らせをやり直せるようにする）。
 * @returns {{type:'lantern', level:number}|null} 段階が下がったときの出来事
 */
export function changeLantern(state, amount) {
  const p = state.player;
  if (p.lantern === undefined) return null;
  p.lantern = Math.max(0, Math.min(p.lanternMax, p.lantern + amount));
  const level = lanternLevel(p.lantern);
  const before = p.lanternWarned || 0;
  if (level > before) {
    p.lanternWarned = level;
    addMessage(state, LANTERN_MESSAGES[level]);
    return { type: 'lantern', level };
  }
  if (level < before) p.lanternWarned = level;
  return null;
}

/**
 * ターンの終わりのともしびの減り（2.2）。burnInterval ターンごとに 1、待ったターンはさらに waitCost。
 * @returns {object|null} 段階が下がったときの出来事
 */
export function burnTick(state, waited) {
  const r = rulesOf(state);
  let cost = 0;
  if (r.burnInterval > 0 && state.turn % r.burnInterval === 0) cost += 1;
  if (waited) cost += r.waitCost;
  return cost > 0 ? changeLantern(state, -cost) : null;
}

/**
 * 灯が消えているときの罰：darkDamageInterval ターンごとに HP が 1 減る（2.3）。
 * @returns {object|null} 出来事 {type:'dark', damage:1}
 */
export function darkTick(state) {
  const p = state.player;
  const r = rulesOf(state);
  if (p.lantern === undefined || p.lantern > 0 || p.hp <= 0) return null;
  if (state.turn % r.darkDamageInterval !== 0) return null;
  p.hp = Math.max(0, p.hp - 1);
  addMessage(state, DARK_DAMAGE_MESSAGE);
  if (p.hp === 0) state.killer = '暗闇';
  return { type: 'dark', damage: 1, at: { x: p.x, y: p.y } };
}

/** 今の見える範囲の半径（灯が消えると狭く、ランタンをかざすと広い） */
export function fovRadius(state) {
  const p = state.player;
  let r = p.lantern !== undefined && p.lantern <= 0 ? FOV_DARK_RADIUS : FOV_RADIUS;
  if (p.buffs && p.buffs.raise > 0) r += RAISE_RADIUS_BONUS;
  return r;
}
