import { describe, test, assert, note } from '../lib/runner.js';
import { computeFov } from '../../src/js/core/fov.js';
import { generateDungeon, roomCenter } from '../../src/js/core/dungeon.js';
import { createRng, deriveSeed } from '../../src/js/core/rng.js';
import { TILE_WALL, TILE_FLOOR, TILE_STAIRS } from '../../src/js/core/constants.js';

/** 文字列の配列からマップを作る。'#'＝壁、'.'＝床、'>'＝階段、'@'＝中心（床） */
function parseMap(rows) {
  const height = rows.length;
  const width = rows[0].length;
  const tiles = new Uint8Array(width * height);
  let player = null;
  rows.forEach((row, y) => {
    for (let x = 0; x < width; x++) {
      const ch = row[x];
      let t = TILE_FLOOR;
      if (ch === '#') t = TILE_WALL;
      if (ch === '>') t = TILE_STAIRS;
      if (ch === '@') player = { x, y };
      tiles[y * width + x] = t;
    }
  });
  return { map: { width, height, tiles, rooms: [] }, player };
}

function openMap(size) {
  const rows = [];
  for (let y = 0; y < size; y++) {
    let row = '';
    for (let x = 0; x < size; x++) row += (x === 0 || y === 0 || x === size - 1 || y === size - 1) ? '#' : '.';
    rows.push(row);
  }
  const c = Math.floor(size / 2);
  rows[c] = rows[c].slice(0, c) + '@' + rows[c].slice(c + 1);
  return parseMap(rows);
}

/** ゲームの f 階と同じマップ（game.js の setupFloor と同じ乱数の作り方） */
function floorMap(seed, floor = 1) {
  return generateDungeon(createRng(deriveSeed(seed >>> 0, floor)));
}

const R = 6;
const LIMIT = R * (R + 1);

describe('fov', () => {
  test('UT-FOV-01 対称性：床どうしで A から B が見えるなら B から A も見える（20 シード、開始位置と各部屋の中心から半径6）', () => {
    let pairs = 0;
    for (let s = 1; s <= 20; s++) {
      const m = floorMap(s);
      const cache = new Map();
      const fov = (x, y) => {
        const k = y * m.width + x;
        if (!cache.has(k)) cache.set(k, computeFov(m, x, y, R));
        return cache.get(k);
      };
      const centers = [m.start, ...m.rooms.map(roomCenter)];
      for (const a of centers) {
        const va = fov(a.x, a.y);
        for (let dy = -R; dy <= R; dy++) {
          for (let dx = -R; dx <= R; dx++) {
            if (dx * dx + dy * dy > LIMIT) continue;
            const bx = a.x + dx;
            const by = a.y + dy;
            if (bx < 0 || by < 0 || bx >= m.width || by >= m.height) continue;
            if (m.tiles[by * m.width + bx] === TILE_WALL) continue;
            const vb = fov(bx, by);
            assert.equal(va[by * m.width + bx], vb[a.y * m.width + a.x],
              `シード${s} (${a.x},${a.y})→(${bx},${by})`);
            pairs++;
          }
        }
      }
    }
    note(`UT-FOV-01：比べた床の組 ${pairs} 組`);
  });

  test('UT-FOV-02 中心は見え、広い部屋では半径内が見えて半径外は見えない', () => {
    const { map, player } = openMap(31);
    const r = 6;
    const v = computeFov(map, player.x, player.y, r);
    assert.equal(v[player.y * map.width + player.x], 1);
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const dx = x - player.x;
        const dy = y - player.y;
        const inside = dx * dx + dy * dy <= r * (r + 1);
        assert.equal(v[y * map.width + x], inside ? 1 : 0, `(${dx},${dy})`);
      }
    }
  });

  test('UT-FOV-03 壁の向こうは見えないが、壁そのものは見える', () => {
    const { map, player } = parseMap([
      '#########',
      '#.......#',
      '#..@.#..#',
      '#.......#',
      '#########',
    ]);
    const v = computeFov(map, player.x, player.y, 6);
    const at = (x, y) => v[y * map.width + x];
    assert.equal(at(5, 2), 1, '壁そのもの');
    assert.equal(at(6, 2), 0, '壁のすぐ後ろ');
    assert.equal(at(7, 2), 0, '壁の2つ後ろ');
    assert.equal(at(6, 1), 1, '斜めに見通せるマス');
  });

  test('UT-FOV-04 見えている床に接する壁は補完されて見える', () => {
    const { map, player } = parseMap([
      '#######',
      '#.....#',
      '#..@..#',
      '#.....#',
      '#######',
    ]);
    const v = computeFov(map, player.x, player.y, 6);
    for (let i = 0; i < v.length; i++) assert.equal(v[i], 1, `マス${i}`);
  });

  test('UT-FOV-05 実際のダンジョンでも、見えるマスは半径の内側だけ', () => {
    for (let s = 1; s <= 30; s++) {
      const m = generateDungeon(createRng(s));
      const v = computeFov(m, m.start.x, m.start.y, 6);
      for (let i = 0; i < v.length; i++) {
        if (!v[i]) continue;
        const x = i % m.width;
        const y = (i - x) / m.width;
        const dx = x - m.start.x;
        const dy = y - m.start.y;
        assert.ok(dx * dx + dy * dy <= 42, `シード${s} (${dx},${dy})`);
      }
    }
  });

  test('UT-FOV-06 マップの外を中心にしても例外にならず何も見えない', () => {
    const { map } = openMap(9);
    const v = computeFov(map, -5, -5, 6);
    assert.equal(v.reduce((a, b) => a + b, 0), 0);
  });

  test('UT-FOV-07 指摘No.3の例：シード20261211の1階、中心(16,18)で、奥の(17,23)が見えるなら手前の(17,22)も見える', () => {
    const m = floorMap(20261211, 1);
    const at = (v, x, y) => v[y * m.width + x];
    assert.ok(m.tiles[22 * m.width + 17] !== TILE_WALL, '(17,22) は床');
    assert.ok(m.tiles[18 * m.width + 16] !== TILE_WALL, '(16,18) は床');
    const v = computeFov(m, 16, 18, 6);
    const a = at(v, 17, 22);
    const b = at(v, 17, 23);
    const c = at(v, 18, 22);
    note(`UT-FOV-07：中心(16,18) のとき (17,22)=${a}、(17,23)=${b}、(18,22)=${c}（1=見える）`);
    assert.ok(!b || a, '(17,23) が見えるのに (17,22) が見えない');
    assert.ok(!c || a, '(18,22) の壁が見えるのに手前の (17,22) が見えない');
    // 対称性：(17,22) と (16,18) は互いに同じ見え方
    assert.equal(at(computeFov(m, 17, 22, 6), 16, 18), a, '(17,22) から (16,18) の見え方が違う');
  });

  test('UT-FOV-08 手前から奥へのつながり：見えている床はすべて、見えている床だけをたどって中心に戻れる（30 シード）', () => {
    for (let s = 1; s <= 30; s++) {
      const m = floorMap(s);
      const { width, height } = m;
      const v = computeFov(m, m.start.x, m.start.y, R);
      const seen = new Uint8Array(width * height);
      const start = m.start.y * width + m.start.x;
      const queue = [start];
      seen[start] = 1;
      for (let h = 0; h < queue.length; h++) {
        const cur = queue[h];
        const cx = cur % width;
        const cy = (cur - cx) / width;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const ni = ny * width + nx;
            if (seen[ni] || !v[ni] || m.tiles[ni] === TILE_WALL) continue;
            seen[ni] = 1;
            queue.push(ni);
          }
        }
      }
      for (let i = 0; i < v.length; i++) {
        if (v[i] && m.tiles[i] !== TILE_WALL) {
          assert.equal(seen[i], 1, `シード${s} マス(${i % width},${Math.floor(i / width)}) が中心とつながらない`);
        }
      }
    }
  });

  test('UT-FOV-09 半径の決まり：dx²＋dy² ＞ r(r＋1) のマスは見えない（30 シード、半径4と6）', () => {
    for (const r of [4, 6]) {
      const limit = r * (r + 1);
      for (let s = 1; s <= 30; s++) {
        const m = floorMap(s);
        const centers = [m.start, ...m.rooms.map(roomCenter)];
        for (const c of centers) {
          const v = computeFov(m, c.x, c.y, r);
          for (let i = 0; i < v.length; i++) {
            if (!v[i]) continue;
            const x = i % m.width;
            const y = (i - x) / m.width;
            const dx = x - c.x;
            const dy = y - c.y;
            assert.ok(dx * dx + dy * dy <= limit, `半径${r} シード${s} 中心(${c.x},${c.y}) (${dx},${dy})`);
          }
        }
      }
    }
  });
});
