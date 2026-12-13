// シード付き乱数生成器（詳細設計 2章）。Math.random は使わない。

/**
 * Mulberry32 法の乱数生成器を作る。
 * @param {number} seed
 */
export function createRng(seed) {
  let state = seed >>> 0;
  const rng = {
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    int(min, max) {
      return min + Math.floor(rng.next() * (max - min + 1));
    },
    chance(p) {
      return rng.next() < p;
    },
    /** 内部の状態（ポイント4：中断データに保存する。createRng(状態) で同じ続きを作れる） */
    getState() {
      return state;
    },
    pick(array) {
      return array[rng.int(0, array.length - 1)];
    },
  };
  return rng;
}

/**
 * シードと番号を混ぜて、新しいシードを作る（階ごとのシードに使う）。
 */
export function deriveSeed(seed, n) {
  let h = ((seed >>> 0) ^ Math.imul((n + 1) >>> 0, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * URL などから受け取った値をシードにする。空なら null。
 */
export function normalizeSeed(value) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (text === '') return null;
  if (/^\d+$/.test(text)) return Number(BigInt(text) % 4294967296n) >>> 0;
  // FNV-1a
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}
