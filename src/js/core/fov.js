// 視界の計算（ポイント2 詳細設計 6章：対称なシャドウキャスティング）
import { TILE_WALL } from './constants.js';
import { inBounds } from './dungeon.js';

// 四分円ごとの (depth, col) → マップの座標への変換（上、下、右、左）
const QUADRANTS = [
  (ox, oy, depth, col) => [ox + col, oy - depth],
  (ox, oy, depth, col) => [ox + col, oy + depth],
  (ox, oy, depth, col) => [ox + depth, oy + col],
  (ox, oy, depth, col) => [ox - depth, oy + col],
];

// 傾きは分数 {n: 分子, d: 分母（正）} で持つ（小数の誤差を避ける）
function slope(depth, col) {
  return { n: 2 * col - 1, d: 2 * depth };
}

// floor(depth × s ＋ 1/2)
function roundTiesUp(depth, s) {
  return Math.floor((2 * depth * s.n + s.d) / (2 * s.d));
}

// ceil(depth × s − 1/2)
function roundTiesDown(depth, s) {
  return Math.ceil((2 * depth * s.n - s.d) / (2 * s.d));
}

/**
 * (ox, oy) から半径 radius の範囲で見えるマスを求める。
 * 床どうしでは「A から B が見える ⇔ B から A が見える」が成り立つ。
 * @returns {Uint8Array} 見えるマスが1
 */
export function computeFov(map, ox, oy, radius) {
  const { width, height, tiles } = map;
  const visible = new Uint8Array(width * height);
  if (!inBounds(map, ox, oy)) return visible;
  visible[oy * width + ox] = 1;
  const limit = radius * (radius + 1);

  function isWallAt(x, y) {
    return !inBounds(map, x, y) || tiles[y * width + x] === TILE_WALL;
  }

  function reveal(x, y) {
    if (!inBounds(map, x, y)) return;
    const dx = x - ox;
    const dy = y - oy;
    if (dx * dx + dy * dy > limit) return;
    visible[y * width + x] = 1;
  }

  function scan(transform, depth, start, end) {
    if (depth > radius) return;
    const minCol = roundTiesUp(depth, start);
    const maxCol = roundTiesDown(depth, end);
    let prevWall = null;
    for (let col = minCol; col <= maxCol; col++) {
      const [x, y] = transform(ox, oy, depth, col);
      const wall = isWallAt(x, y);
      // 対称の条件：depth×start ≤ col ≤ depth×end
      const symmetric = col * start.d >= depth * start.n && col * end.d <= depth * end.n;
      if (wall || symmetric) reveal(x, y);
      if (prevWall === true && !wall) start = slope(depth, col);
      if (prevWall === false && wall) scan(transform, depth + 1, start, slope(depth, col));
      prevWall = wall;
    }
    if (prevWall === false) scan(transform, depth + 1, start, end);
  }

  for (const transform of QUADRANTS) scan(transform, 1, { n: -1, d: 1 }, { n: 1, d: 1 });

  // 補完：見えている床に接する壁は見えることにする（部屋の角の壁が欠けて見えるのを防ぐ）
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
