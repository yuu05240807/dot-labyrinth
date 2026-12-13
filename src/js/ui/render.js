// Canvas への描画（ポイント1 詳細設計 8.2、ポイント2 詳細設計 7.2、ポイント3 詳細設計 5.4、ポイント4 詳細設計 12章）
import { TILE_WALL, TILE_STAIRS } from '../core/constants.js';
import { SPRITES, ITEM_SPRITES, spriteSize, createSpriteCanvas } from './sprites.js';
import { getCharacter, CHARACTER_ORDER, CHARACTERS } from '../core/characters.js';

export const VIEW_COLS = 15;
export const VIEW_ROWS = 11;
export const TILE_PX = 16;
export const DARK_ALPHA = 0.6;
/** 敵の種類ごとの絵（kind と同じ名前） */
export const MONSTER_SPRITES = Object.freeze(['shadowRat', 'lurkerCrab', 'mossTurtle']);
/** ダメージの数字（3×5 のドット。'#' が点） */
export const DIGITS = Object.freeze([
  ['###', '#.#', '#.#', '#.#', '###'],
  ['.#.', '##.', '.#.', '.#.', '###'],
  ['###', '..#', '###', '#..', '###'],
  ['###', '..#', '###', '..#', '###'],
  ['#.#', '#.#', '###', '..#', '..#'],
  ['###', '#..', '###', '..#', '###'],
  ['###', '#..', '###', '#.#', '###'],
  ['###', '..#', '.#.', '.#.', '.#.'],
  ['###', '#.#', '###', '#.#', '###'],
  ['###', '#.#', '###', '..#', '###'],
]);
export const DIGIT_DOT = 2;
const SPARK_COLOR = '#fff4c2';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * 主人公を中心にした表示範囲の左上（マップの外に出ないよう寄せる）。
 */
export function computeCamera(px, py, mapW, mapH) {
  return {
    x0: clamp(px - Math.floor(VIEW_COLS / 2), 0, Math.max(0, mapW - VIEW_COLS)),
    y0: clamp(py - Math.floor(VIEW_ROWS / 2), 0, Math.max(0, mapH - VIEW_ROWS)),
  };
}

/** 絵を1マス（TILE_PX）に描くための倍率 */
export function spriteScale(sprite) {
  return TILE_PX / spriteSize(sprite);
}

export function createRenderer(canvas) {
  const doc = canvas.ownerDocument;
  canvas.width = VIEW_COLS * TILE_PX;
  canvas.height = VIEW_ROWS * TILE_PX;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const img = {};
  const dark = {};
  for (const name of ['floor', 'wall', 'stairs']) {
    img[name] = createSpriteCanvas(doc, SPRITES[name], spriteScale(SPRITES[name]));
    dark[name] = createSpriteCanvas(doc, SPRITES[name], spriteScale(SPRITES[name]), DARK_ALPHA);
  }
  const charSprites = CHARACTER_ORDER.map((id) => CHARACTERS[id].sprite);
  for (const name of [...charSprites, ...MONSTER_SPRITES]) img[name] = createSpriteCanvas(doc, SPRITES[name], spriteScale(SPRITES[name]));
  // アイテム（ポイント4）。見たことがあるが今は見えていない場所のアイテムは暗く描く
  for (const name of ITEM_SPRITES) {
    img[name] = createSpriteCanvas(doc, SPRITES[name], spriteScale(SPRITES[name]));
    dark[name] = createSpriteCanvas(doc, SPRITES[name], spriteScale(SPRITES[name]), DARK_ALPHA);
  }

  function tileName(tile) {
    if (tile === TILE_WALL) return 'wall';
    if (tile === TILE_STAIRS) return 'stairs';
    return 'floor';
  }

  function drawDigits(text, cx, top, color) {
    const w = text.length * 4 * DIGIT_DOT - DIGIT_DOT;
    const left = Math.round(cx - w / 2);
    const plot = (ox, oy, fill) => {
      ctx.fillStyle = fill;
      [...text].forEach((ch, i) => {
        const glyph = DIGITS[Number(ch)];
        if (!glyph) return;
        glyph.forEach((row, gy) => {
          for (let gx = 0; gx < 3; gx++) {
            if (row[gx] !== '#') continue;
            ctx.fillRect(left + (i * 4 + gx) * DIGIT_DOT + ox, Math.round(top) + gy * DIGIT_DOT + oy, DIGIT_DOT, DIGIT_DOT);
          }
        });
      });
    };
    for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) plot(ox, oy, '#000000');
    plot(0, 0, color);
  }

  /**
   * @param {object} state GameState
   * @param {object} [fx] 演出（effects.frame の戻り値）。省略すると演出なし
   */
  function draw(state, fx) {
    const { map, player, visible, explored } = state;
    const { x0, y0 } = computeCamera(player.x, player.y, map.width, map.height);
    const inView = (x, y) => x >= x0 && y >= y0 && x < x0 + VIEW_COLS && y < y0 + VIEW_ROWS;
    const px = (x) => (x - x0) * TILE_PX;
    const py = (y) => (y - y0) * TILE_PX;
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let vy = 0; vy < VIEW_ROWS; vy++) {
      for (let vx = 0; vx < VIEW_COLS; vx++) {
        const mx = x0 + vx;
        const my = y0 + vy;
        if (mx >= map.width || my >= map.height) continue;
        const i = my * map.width + mx;
        const name = tileName(map.tiles[i]);
        if (visible[i]) ctx.drawImage(img[name], vx * TILE_PX, vy * TILE_PX);
        else if (explored[i]) ctx.drawImage(dark[name], vx * TILE_PX, vy * TILE_PX);
      }
    }
    for (const it of state.items || []) {
      if (!inView(it.x, it.y)) continue;
      const i = it.y * map.width + it.x;
      const sprite = visible[i] ? img[it.kind] : (explored[i] ? dark[it.kind] : null);
      if (sprite) ctx.drawImage(sprite, px(it.x), py(it.y));
    }
    if (fx) {
      for (const f of fx.flashes) {
        if (!inView(f.x, f.y)) continue;
        ctx.globalAlpha = f.alpha;
        ctx.fillStyle = f.color;
        ctx.fillRect(px(f.x), py(f.y), TILE_PX, TILE_PX);
      }
      for (const f of fx.poofs) {
        if (!inView(f.x, f.y)) continue;
        ctx.globalAlpha = Math.max(0, 1 - f.progress);
        const sprite = img[f.kind] || img.shadowRat;
        ctx.drawImage(sprite, px(f.x), py(f.y));
        const r = 2 + 6 * f.progress;
        const cx = px(f.x) + TILE_PX / 2;
        const cy = py(f.y) + TILE_PX / 2;
        ctx.fillStyle = SPARK_COLOR;
        for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          ctx.fillRect(Math.round(cx + dx * r) - 1, Math.round(cy + dy * r) - 1, 2, 2);
        }
      }
      ctx.globalAlpha = 1;
    }
    const offsets = fx ? fx.offsets : {};
    for (const m of state.monsters) {
      if (!visible[m.y * map.width + m.x]) continue;
      if (!inView(m.x, m.y)) continue;
      const o = offsets[m.id] || { dx: 0, dy: 0 };
      ctx.drawImage(img[m.kind] || img.shadowRat, Math.round(px(m.x) + o.dx), Math.round(py(m.y) + o.dy));
    }
    const po = offsets[player.id || 0] || { dx: 0, dy: 0 };
    const heroImg = img[getCharacter(state.charId).sprite] || img.hero;
    ctx.drawImage(heroImg, Math.round(px(player.x) + po.dx), Math.round(py(player.y) + po.dy));
    if (fx) {
      for (const n of fx.numbers) {
        if (!inView(n.x, n.y)) continue;
        ctx.globalAlpha = Math.max(0, Math.min(1, n.alpha));
        drawDigits(n.text, px(n.x) + TILE_PX / 2 + n.shift, py(n.y) - 4 - n.rise, n.color);
      }
      ctx.globalAlpha = 1;
    }
  }

  return { draw };
}
