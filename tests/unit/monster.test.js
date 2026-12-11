import { describe, test, assert } from '../lib/runner.js';
import {
  ratStats, createMonster, monsterCount, spawnMonsters, distanceMap, monsterAct,
} from '../../src/js/core/monster.js';
import { generateDungeon, getTile, isWalkableTile } from '../../src/js/core/dungeon.js';
import { createRng } from '../../src/js/core/rng.js';
import { CHASE_DISTANCE, TILE_STAIRS } from '../../src/js/core/constants.js';
import { makeState, parseMap } from '../lib/helpers.js';

function distTo(state, m) {
  return Math.abs(m.x - state.player.x) + Math.abs(m.y - state.player.y);
}

describe('monster', () => {
  test('UT-MON-01 影ネズミの能力は階数の式どおり', () => {
    assert.deepEqual(ratStats(1), { hp: 6, atk: 2, def: 0 });
    assert.deepEqual(ratStats(2), { hp: 8, atk: 2, def: 0 });
    assert.deepEqual(ratStats(4), { hp: 12, atk: 3, def: 1 });
    assert.deepEqual(ratStats(7), { hp: 18, atk: 5, def: 2 });
  });

  test('UT-MON-02 createMonster は種類・名前・位置・HP を設定する', () => {
    const m = createMonster(5, 3, 4, 1);
    assert.deepEqual(m, { id: 5, kind: 'shadowRat', name: '影ネズミ', x: 3, y: 4, hp: 6, maxHp: 6, atk: 2, def: 0 });
  });

  test('UT-MON-03 敵の数は min(3＋階数, 10)', () => {
    assert.equal(monsterCount(1), 4);
    assert.equal(monsterCount(3), 6);
    assert.equal(monsterCount(7), 10);
    assert.equal(monsterCount(30), 10);
  });

  test('UT-MON-04 配置：開始の部屋以外の床に置かれ、階段や重なりがない（100 シード）', () => {
    for (let s = 1; s <= 100; s++) {
      const rng = createRng(s);
      const map = generateDungeon(rng);
      const ms = spawnMonsters(map, rng, 1, 1);
      assert.equal(ms.length, 4, `シード${s}`);
      const r0 = map.rooms[0];
      const keys = new Set();
      for (const m of ms) {
        assert.ok(isWalkableTile(getTile(map, m.x, m.y)));
        assert.notEqual(getTile(map, m.x, m.y), TILE_STAIRS);
        const inStart = m.x >= r0.x && m.x < r0.x + r0.w && m.y >= r0.y && m.y < r0.y + r0.h;
        assert.ok(!inStart, '開始の部屋にいる');
        keys.add(`${m.x},${m.y}`);
      }
      assert.equal(keys.size, ms.length);
      assert.deepEqual(ms.map((m) => m.id), [1, 2, 3, 4]);
    }
  });

  test('UT-MON-05 距離マップ：歩数が正しく、壁と最大距離より先は -1', () => {
    const { map } = parseMap([
      '#######',
      '#@....#',
      '###.###',
      '#.....#',
      '#######',
    ]);
    const d = distanceMap(map, 1, 1, 4);
    const at = (x, y) => d[y * map.width + x];
    assert.equal(at(1, 1), 0);
    assert.equal(at(5, 1), 4);
    assert.equal(at(3, 2), 3);
    assert.equal(at(3, 3), 4);
    assert.equal(at(4, 3), -1, '最大距離より先');
    assert.equal(at(0, 0), -1, '壁');
    assert.equal(at(2, 2), -1, '壁');
  });

  test('UT-MON-06 隣り合っていれば主人公を攻撃する', () => {
    const s = makeState([
      '#####',
      '#@r.#',
      '#####',
    ]);
    const dist = distanceMap(s.map, s.player.x, s.player.y, CHASE_DISTANCE);
    const ev = monsterAct(s, s.monsters[0], dist);
    assert.ok(ev.includes('hurt'));
    assert.between(s.player.hp, 27, 29);
    assert.includes(s.messages.join('\n'), '影ネズミの攻撃！');
  });

  test('UT-MON-07 近く（8歩以内）なら近づく', () => {
    const s = makeState([
      '##########',
      '#@.....r.#',
      '##########',
    ]);
    const m = s.monsters[0];
    const before = distTo(s, m);
    const dist = distanceMap(s.map, s.player.x, s.player.y, CHASE_DISTANCE);
    const ev = monsterAct(s, m, dist);
    assert.ok(ev.includes('chase'));
    assert.equal(distTo(s, m), before - 1);
  });

  test('UT-MON-08 壁を回り込んで近づく（距離マップに従う）', () => {
    const s = makeState([
      '#######',
      '#@#r..#',
      '#.#.#.#',
      '#.....#',
      '#######',
    ]);
    const m = s.monsters[0];
    const dist = distanceMap(s.map, s.player.x, s.player.y, CHASE_DISTANCE);
    const before = dist[m.y * s.map.width + m.x];
    monsterAct(s, m, dist);
    assert.equal(dist[m.y * s.map.width + m.x], before - 1);
    assert.deepEqual({ x: m.x, y: m.y }, { x: 3, y: 2 });
  });

  test('UT-MON-09 遠い（8歩より先）なら追いかけない', () => {
    const s = makeState([
      '##############',
      '#@..........r#',
      '##############',
    ]);
    const m = s.monsters[0];
    for (let i = 0; i < 20; i++) {
      const dist = distanceMap(s.map, s.player.x, s.player.y, CHASE_DISTANCE);
      const ev = monsterAct(s, m, dist);
      assert.ok(!ev.includes('chase'));
      assert.ok(distTo(s, m) > CHASE_DISTANCE);
    }
  });

  test('UT-MON-10 ほかの敵がいるマスには入らない', () => {
    const s = makeState([
      '#######',
      '#@.rr.#',
      '#######',
    ]);
    const [a, b] = s.monsters;
    const dist = distanceMap(s.map, s.player.x, s.player.y, CHASE_DISTANCE);
    const evB = monsterAct(s, b, dist);
    assert.ok(evB.includes('stay'));
    assert.deepEqual({ x: b.x, y: b.y }, { x: 4, y: 1 });
    monsterAct(s, a, dist);
    assert.deepEqual({ x: a.x, y: a.y }, { x: 2, y: 1 });
  });

  test('UT-MON-11 うろつきでも壁・主人公・ほかの敵のマスには入らない（500 ターン）', () => {
    const s = makeState([
      '############################',
      '#@#........................#',
      '###..r..r..r...............#',
      '#..........................#',
      '############################',
    ]);
    for (let t = 0; t < 500; t++) {
      const dist = distanceMap(s.map, s.player.x, s.player.y, CHASE_DISTANCE);
      for (const m of s.monsters) monsterAct(s, m, dist);
      const keys = new Set();
      for (const m of s.monsters) {
        assert.ok(isWalkableTile(getTile(s.map, m.x, m.y)));
        assert.ok(!(m.x === s.player.x && m.y === s.player.y));
        keys.add(`${m.x},${m.y}`);
      }
      assert.equal(keys.size, s.monsters.length);
    }
  });
});
