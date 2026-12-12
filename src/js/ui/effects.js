// ぶつかる演出（ポイント3 詳細設計 5章）。時刻を引数で受け取り、その時刻に描く内容を返す。
// 演出は見た目だけで、ゲームの状態を変えず、ゲームの乱数も使わない。

export const FX_BUMP_MS = 120;
export const FX_BUMP_PX = 4;
export const FX_FLASH_MS = 120;
export const FX_NUMBER_MS = 150;
export const FX_NUMBER_RISE = 6;
export const FX_POOF_MS = 150;
export const FX_MAX_MS = 150;

export const FX_COLORS = Object.freeze({
  hitFlash: '#ffffff',
  hurtFlash: '#ff4d4d',
  dealt: '#ffe14a',
  taken: '#ff6b6b',
});

const PLAYER_ID = 0;

function sign(v) {
  return v > 0 ? 1 : v < 0 ? -1 : 0;
}

/** details から演出の一覧を作る（5.2） */
export function effectsFromDetails(details) {
  const list = [];
  const numbersAt = {};
  function number(at, damage, color) {
    const key = `${at.x},${at.y}`;
    const n = numbersAt[key] || 0;
    numbersAt[key] = n + 1;
    // 2つ目から左右にずらす：+7, -7, +14, -14 …
    const shift = n === 0 ? 0 : (n % 2 === 1 ? 1 : -1) * 7 * Math.ceil(n / 2);
    list.push({ type: 'number', duration: FX_NUMBER_MS, x: at.x, y: at.y, text: String(damage), color, shift });
  }
  for (const d of details || []) {
    if (d.type === 'hit') {
      list.push({ type: 'bump', duration: FX_BUMP_MS, id: PLAYER_ID, dir: { x: sign(d.at.x - d.from.x), y: sign(d.at.y - d.from.y) } });
      list.push({ type: 'flash', duration: FX_FLASH_MS, x: d.at.x, y: d.at.y, color: FX_COLORS.hitFlash });
      number(d.at, d.damage, FX_COLORS.dealt);
    } else if (d.type === 'kill') {
      list.push({ type: 'poof', duration: FX_POOF_MS, x: d.at.x, y: d.at.y, kind: d.kind });
    } else if (d.type === 'hurt') {
      list.push({ type: 'bump', duration: FX_BUMP_MS, id: d.sourceId, dir: { x: sign(d.at.x - d.from.x), y: sign(d.at.y - d.from.y) } });
      list.push({ type: 'flash', duration: FX_FLASH_MS, x: d.at.x, y: d.at.y, color: FX_COLORS.hurtFlash });
      number(d.at, d.damage, FX_COLORS.taken);
    }
  }
  return list;
}

export function createEffects() {
  let items = [];
  return {
    /** details から演出を作って加える */
    start(details, now) {
      for (const item of effectsFromDetails(details)) items.push({ ...item, t0: now });
    },
    clear() {
      items = [];
    },
    active(now) {
      return items.some((it) => now - it.t0 < it.duration);
    },
    count() {
      return items.length;
    },
    /** その時刻に描く内容（5.3）。終わった演出は消す */
    frame(now) {
      const out = { offsets: {}, flashes: [], numbers: [], poofs: [] };
      items = items.filter((it) => now - it.t0 < it.duration);
      for (const it of items) {
        const p = Math.max(0, Math.min(1, (now - it.t0) / it.duration));
        if (it.type === 'bump') {
          const k = FX_BUMP_PX * Math.sin(Math.PI * p);
          const cur = out.offsets[it.id] || { dx: 0, dy: 0 };
          out.offsets[it.id] = { dx: cur.dx + it.dir.x * k, dy: cur.dy + it.dir.y * k };
        } else if (it.type === 'flash') {
          out.flashes.push({ x: it.x, y: it.y, color: it.color, alpha: 0.7 * (1 - p) });
        } else if (it.type === 'number') {
          out.numbers.push({
            x: it.x, y: it.y, text: it.text, color: it.color, shift: it.shift,
            rise: FX_NUMBER_RISE * p, alpha: p < 0.6 ? 1 : (1 - p) / 0.4,
          });
        } else if (it.type === 'poof') {
          out.poofs.push({ x: it.x, y: it.y, kind: it.kind, progress: p });
        }
      }
      return out;
    },
  };
}
