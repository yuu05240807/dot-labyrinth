// キャラ：特性と特技、解放の条件、記録（ポイント4 基本設計 3章、詳細設計 3章）
// 画面や保存の場所（localStorage）には触らない。記録（meta）は素のデータとして受け取り、新しいデータを返す。

/** ランタンをかざしたときに広がる見える範囲 */
export const RAISE_RADIUS_BONUS = 3;

/**
 * キャラの表。能力の式は progression.js の statsForLevel が使う。
 * hpBase＋hpPerLevel×(Lv−1)、atkBase＋1×(Lv−1)、defBase＋floor((Lv−1)/2)
 */
export const CHARACTERS = Object.freeze({
  honoka: Object.freeze({
    id: 'honoka',
    name: 'ほのか',
    title: 'ランタンの子',
    sprite: 'hero',
    hpBase: 30,
    hpPerLevel: 6,
    atkBase: 3,
    defBase: 1,
    lanternMax: 100,
    bagSize: 6,
    lightBonus: 10,
    trait: Object.freeze({ name: '灯の心得', desc: 'ひかりの雫で戻るともしびが 10 多い' }),
    skill: Object.freeze({ id: 'raiseLantern', name: 'ランタンをかざす', desc: '12ターンの間、見える範囲が広がる', turns: 12, perFloor: 1 }),
    unlock: null,
  }),
  mokko: Object.freeze({
    id: 'mokko',
    name: 'モッコ',
    title: '背負いかごの子',
    sprite: 'mokko',
    hpBase: 40,
    hpPerLevel: 6,
    atkBase: 2,
    defBase: 1,
    lanternMax: 130,
    bagSize: 9,
    lightBonus: 0,
    trait: Object.freeze({ name: '大きな器', desc: 'HP とともしびの上限、持ち物の枠が大きい。始めの攻撃力は低め' }),
    skill: Object.freeze({ id: 'brace', name: 'ふんばる', desc: '8ターンの間、受けるダメージが半分になる', turns: 8, perFloor: 1 }),
    unlock: Object.freeze({ type: 'reachFloor', floor: 7, text: 'どのキャラでも地下7階に着く' }),
  }),
});

export const CHARACTER_ORDER = Object.freeze(['honoka', 'mokko']);
export const DEFAULT_CHARACTER = 'honoka';

export function getCharacter(id) {
  return CHARACTERS[id] || CHARACTERS[DEFAULT_CHARACTER];
}

/** 記録（meta）の版 */
export const META_VERSION = 1;

/** 記録の初期値 */
export function createMeta() {
  const records = {};
  for (const id of CHARACTER_ORDER) records[id] = { bestFloor: 0, bestLevel: 0, plays: 0 };
  return { v: META_VERSION, sound: true, unlocked: CHARACTER_ORDER.filter((id) => !CHARACTERS[id].unlock), lastChar: DEFAULT_CHARACTER, records, newlyUnlocked: [] };
}

const isInt = (v) => Number.isInteger(v) && v >= 0 && v < 1e9;

/**
 * 読み込んだ記録を、壊れた値や古い版があっても使える形に直す（F-32）。
 * 読めない項目は初期値にする。版が今より新しいときも、読める項目だけ使う。
 */
export function normalizeMeta(raw) {
  const meta = createMeta();
  if (!raw || typeof raw !== 'object') return meta;
  if (typeof raw.sound === 'boolean') meta.sound = raw.sound;
  if (Array.isArray(raw.unlocked)) {
    for (const id of raw.unlocked) if (CHARACTERS[id] && !meta.unlocked.includes(id)) meta.unlocked.push(id);
  }
  meta.unlocked = CHARACTER_ORDER.filter((id) => meta.unlocked.includes(id));
  if (Array.isArray(raw.newlyUnlocked)) meta.newlyUnlocked = raw.newlyUnlocked.filter((id) => meta.unlocked.includes(id));
  if (typeof raw.lastChar === 'string' && meta.unlocked.includes(raw.lastChar)) meta.lastChar = raw.lastChar;
  if (raw.records && typeof raw.records === 'object') {
    for (const id of CHARACTER_ORDER) {
      const r = raw.records[id];
      if (!r || typeof r !== 'object') continue;
      for (const k of ['bestFloor', 'bestLevel', 'plays']) if (isInt(r[k])) meta.records[id][k] = r[k];
    }
  }
  return meta;
}

export function isUnlocked(meta, id) {
  return !!meta && Array.isArray(meta.unlocked) && meta.unlocked.includes(id);
}

/** 遊び始めたときの記録（遊んだ回数を1増やし、前回のキャラにする）。新しい meta を返す */
export function recordStart(meta, charId) {
  const m = normalizeMeta(meta);
  m.records[charId].plays += 1;
  m.lastChar = charId;
  return m;
}

/**
 * 階に着いた・レベルが上がった・倒れたときの記録。最高記録を更新し、解放の条件を調べる。
 * @returns {{meta:object, unlocked:string[]}} unlocked は今回新しく解放したキャラ
 */
export function recordProgress(meta, charId, floor, level) {
  const m = normalizeMeta(meta);
  const r = m.records[charId] || m.records[DEFAULT_CHARACTER];
  r.bestFloor = Math.max(r.bestFloor, floor);
  r.bestLevel = Math.max(r.bestLevel, level);
  const unlocked = [];
  for (const id of CHARACTER_ORDER) {
    const u = CHARACTERS[id].unlock;
    if (!u || m.unlocked.includes(id)) continue;
    if (u.type === 'reachFloor' && floor >= u.floor) {
      m.unlocked.push(id);
      m.newlyUnlocked.push(id);
      unlocked.push(id);
    }
  }
  m.unlocked = CHARACTER_ORDER.filter((id) => m.unlocked.includes(id));
  return { meta: m, unlocked };
}
