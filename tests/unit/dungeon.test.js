import { describe, test, assert } from '../lib/runner.js';
import { createRng } from '../../src/js/core/rng.js';
import {
  generateDungeon, roomCenter, getTile, inBounds, isWalkableTile,
} from '../../src/js/core/dungeon.js';
import {
  MAP_WIDTH, MAP_HEIGHT, TILE_WALL, TILE_FLOOR, TILE_STAIRS, MIN_ROOMS, MAX_ROOMS,
  ROOM_MIN_W, ROOM_MAX_W, ROOM_MIN_H, ROOM_MAX_H, DIRS,
} from '../../src/js/core/constants.js';
import { sameTiles } from '../lib/helpers.js';

const SEEDS = Array.from({ length: 200 }, (_, i) => i + 1);
const maps = SEEDS.map((s) => generateDungeon(createRng(s)));

function inRoom(room, x, y) {
  return x >= room.x && x < room.x + room.w && y >= room.y && y < room.y + room.h;
}

describe('dungeon', () => {
  test('UT-DGN-01 マップの大きさは 40×30（200 シード）', () => {
    for (const m of maps) {
      assert.equal(m.width, MAP_WIDTH);
      assert.equal(m.height, MAP_HEIGHT);
      assert.equal(m.tiles.length, MAP_WIDTH * MAP_HEIGHT);
    }
  });

  test('UT-DGN-02 外周はすべて壁', () => {
    for (const m of maps) {
      for (let x = 0; x < m.width; x++) {
        assert.equal(getTile(m, x, 0), TILE_WALL);
        assert.equal(getTile(m, x, m.height - 1), TILE_WALL);
      }
      for (let y = 0; y < m.height; y++) {
        assert.equal(getTile(m, 0, y), TILE_WALL);
        assert.equal(getTile(m, m.width - 1, y), TILE_WALL);
      }
    }
  });

  test('UT-DGN-03 部屋の数は 4〜9、大きさは設計の範囲内', () => {
    for (const m of maps) {
      assert.between(m.rooms.length, MIN_ROOMS, MAX_ROOMS);
      for (const r of m.rooms) {
        assert.between(r.w, ROOM_MIN_W, ROOM_MAX_W);
        assert.between(r.h, ROOM_MIN_H, ROOM_MAX_H);
      }
    }
  });

  test('UT-DGN-04 部屋どうしは重ならず、間に壁が1マス以上ある', () => {
    for (const m of maps) {
      for (let i = 0; i < m.rooms.length; i++) {
        for (let j = i + 1; j < m.rooms.length; j++) {
          const a = m.rooms[i];
          const b = m.rooms[j];
          const apart = a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y;
          assert.ok(apart, `部屋${i}と${j}`);
        }
      }
    }
  });

  test('UT-DGN-05 部屋の中はすべて床（または階段）', () => {
    for (const m of maps) {
      for (const r of m.rooms) {
        for (let y = r.y; y < r.y + r.h; y++) {
          for (let x = r.x; x < r.x + r.w; x++) assert.notEqual(getTile(m, x, y), TILE_WALL);
        }
      }
    }
  });

  test('UT-DGN-06 通れるマスはすべて開始位置からたどれる（部屋と通路が連結）', () => {
    for (const m of maps) {
      const seen = new Uint8Array(m.width * m.height);
      const q = [m.start.y * m.width + m.start.x];
      seen[q[0]] = 1;
      for (let h = 0; h < q.length; h++) {
        const c = q[h];
        const cx = c % m.width;
        const cy = (c - cx) / m.width;
        for (const { dx, dy } of DIRS) {
          const ni = (cy + dy) * m.width + (cx + dx);
          if (!seen[ni] && isWalkableTile(m.tiles[ni])) { seen[ni] = 1; q.push(ni); }
        }
      }
      let walkable = 0;
      for (let i = 0; i < m.tiles.length; i++) if (isWalkableTile(m.tiles[i])) walkable++;
      assert.equal(q.length, walkable);
    }
  });

  test('UT-DGN-07 開始位置は部屋0の中心の床', () => {
    for (const m of maps) {
      assert.deepEqual(m.start, roomCenter(m.rooms[0]));
      assert.equal(getTile(m, m.start.x, m.start.y), TILE_FLOOR);
    }
  });

  test('UT-DGN-08 階段はちょうど1つで、開始の部屋以外の、開始から最も遠い部屋にある', () => {
    for (const m of maps) {
      let count = 0;
      for (const t of m.tiles) if (t === TILE_STAIRS) count++;
      assert.equal(count, 1);
      assert.equal(getTile(m, m.stairs.x, m.stairs.y), TILE_STAIRS);
      assert.ok(!inRoom(m.rooms[0], m.stairs.x, m.stairs.y));
      const d = (r) => { const c = roomCenter(r); return Math.abs(c.x - m.start.x) + Math.abs(c.y - m.start.y); };
      const far = Math.max(...m.rooms.slice(1).map(d));
      const room = m.rooms.find((r, i) => i > 0 && inRoom(r, m.stairs.x, m.stairs.y));
      assert.ok(room, '階段が部屋の中にない');
      assert.equal(d(room), far);
    }
  });

  test('UT-DGN-09 同じシードなら同じマップ、違うシードなら違うマップ', () => {
    const a = generateDungeon(createRng(777));
    const b = generateDungeon(createRng(777));
    const c = generateDungeon(createRng(778));
    assert.ok(sameTiles(a.tiles, b.tiles));
    assert.deepEqual(a.rooms, b.rooms);
    assert.deepEqual(a.stairs, b.stairs);
    assert.ok(!sameTiles(a.tiles, c.tiles));
  });

  test('UT-DGN-10 補助関数：roomCenter、inBounds、getTile（範囲外は壁）、isWalkableTile', () => {
    assert.deepEqual(roomCenter({ x: 2, y: 3, w: 5, h: 4 }), { x: 4, y: 5 });
    const m = maps[0];
    assert.equal(inBounds(m, 0, 0), true);
    assert.equal(inBounds(m, -1, 0), false);
    assert.equal(inBounds(m, m.width, 0), false);
    assert.equal(getTile(m, -1, -1), TILE_WALL);
    assert.equal(getTile(m, 999, 5), TILE_WALL);
    assert.equal(isWalkableTile(TILE_WALL), false);
    assert.equal(isWalkableTile(TILE_FLOOR), true);
    assert.equal(isWalkableTile(TILE_STAIRS), true);
  });
});
