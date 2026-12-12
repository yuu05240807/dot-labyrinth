// Canvas への描画（ポイント1 詳細設計 8.2、ポイント2 詳細設計 7.2）
import { TILE_WALL, TILE_STAIRS } from '../core/constants.js';
import { SPRITES, SPRITE_SIZE, createSpriteCanvas } from './sprites.js';

export const VIEW_COLS = 15;
export const VIEW_ROWS = 11;
export const TILE_PX = 16;
export const DARK_ALPHA = 0.6;
/** 敵の種類ごとの絵（kind と同じ名前） */
export const MONSTER_SPRITES = Object.freeze(['shadowRat', 'lurkerCrab', 'mossTurtle']);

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

export function createRenderer(canvas) {
  const doc = canvas.ownerDocument;
  canvas.width = VIEW_COLS * TILE_PX;
  canvas.height = VIEW_ROWS * TILE_PX;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const scale = TILE_PX / SPRITE_SIZE;
  const img = {};
  const dark = {};
  for (const name of ['floor', 'wall', 'stairs']) {
    img[name] = createSpriteCanvas(doc, SPRITES[name], scale);
    dark[name] = createSpriteCanvas(doc, SPRITES[name], scale, DARK_ALPHA);
  }
  for (const name of ['hero', ...MONSTER_SPRITES]) img[name] = createSpriteCanvas(doc, SPRITES[name], scale);

  function tileName(tile) {
    if (tile === TILE_WALL) return 'wall';
    if (tile === TILE_STAIRS) return 'stairs';
    return 'floor';
  }

  function draw(state) {
    const { map, player, visible, explored } = state;
    const { x0, y0 } = computeCamera(player.x, player.y, map.width, map.height);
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
    for (const m of state.monsters) {
      if (!visible[m.y * map.width + m.x]) continue;
      const vx = m.x - x0;
      const vy = m.y - y0;
      if (vx < 0 || vy < 0 || vx >= VIEW_COLS || vy >= VIEW_ROWS) continue;
      ctx.drawImage(img[m.kind] || img.shadowRat, vx * TILE_PX, vy * TILE_PX);
    }
    ctx.drawImage(img.hero, (player.x - x0) * TILE_PX, (player.y - y0) * TILE_PX);
  }

  return { draw };
}
