import { describe, test, assert } from '../lib/runner.js';
import { computeFov, lineCells } from '../../src/js/core/fov.js';
import { generateDungeon } from '../../src/js/core/dungeon.js';
import { createRng } from '../../src/js/core/rng.js';
import { parseMap } from '../lib/helpers.js';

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

describe('fov', () => {
  test('UT-FOV-01 lineCells は両端を含み、1歩ずつ隣のマスへ進む', () => {
    const cases = [[0, 0, 5, 2], [3, 3, -2, 7], [0, 0, 0, 0], [1, 1, 1, -4]];
    for (const [x0, y0, x1, y1] of cases) {
      const cells = lineCells(x0, y0, x1, y1);
      assert.deepEqual(cells[0], { x: x0, y: y0 });
      assert.deepEqual(cells[cells.length - 1], { x: x1, y: y1 });
      for (let i = 1; i < cells.length; i++) {
        assert.ok(Math.abs(cells[i].x - cells[i - 1].x) <= 1 && Math.abs(cells[i].y - cells[i - 1].y) <= 1);
      }
    }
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
});
