// 視界の計算（詳細設計 4章）
import { TILE_WALL } from './constants.js';
import { inBounds } from './dungeon.js';

/**
 * ブレゼンハムの直線で、始点から終点までのマスを返す（両端を含む）。
 */
export function lineCells(x0, y0, x1, y1) {
  const cells = [];
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    cells.push({ x, y });
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
  return cells;
}

/**
 * (ox, oy) から半径 radius の範囲で見えるマスを求める。
 * @returns {Uint8Array} 見えるマスが1
 */
export function computeFov(map, ox, oy, radius) {
  const { width, height, tiles } = map;
  const visible = new Uint8Array(width * height);
  if (!inBounds(map, ox, oy)) return visible;
  visible[oy * width + ox] = 1;
  const limit = radius * (radius + 1);

  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy > limit) continue;
      const tx = ox + dx;
      const ty = oy + dy;
      if (!inBounds(map, tx, ty)) continue;
      const line = lineCells(ox, oy, tx, ty);
      let blocked = false;
      for (let i = 1; i < line.length - 1; i++) {
        if (tiles[line[i].y * width + line[i].x] === TILE_WALL) { blocked = true; break; }
      }
      if (!blocked) visible[ty * width + tx] = 1;
    }
  }

  // 補完：見えている床に接する壁は見えることにする
  const extra = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy > limit) continue;
      const tx = ox + dx;
      const ty = oy + dy;
      if (!inBounds(map, tx, ty)) continue;
      const i = ty * width + tx;
      if (visible[i] || tiles[i] !== TILE_WALL) continue;
      let near = false;
      for (let ny = ty - 1; ny <= ty + 1 && !near; ny++) {
        for (let nx = tx - 1; nx <= tx + 1; nx++) {
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const j = ny * width + nx;
          if (visible[j] && tiles[j] !== TILE_WALL) { near = true; break; }
        }
      }
      if (near) extra.push(i);
    }
  }
  for (const i of extra) visible[i] = 1;
  return visible;
}
