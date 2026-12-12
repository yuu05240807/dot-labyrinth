import { describe, test, assert } from '../lib/runner.js';
import {
  expForLevel, statsForLevel, levelForExp, expToNext, levelProgress, createPlayerStats, gainExp,
} from '../../src/js/core/progression.js';
import { MAX_LEVEL } from '../../src/js/core/constants.js';

function player(level = 1, exp = 0) {
  const s = statsForLevel(level);
  return { level, exp, hp: s.maxHp, maxHp: s.maxHp, atk: s.atk, def: s.def };
}

describe('progression', () => {
  test('UT-PRG-01 経験値表：floor(5×(L−1)×(L+2)×(L+14)÷32)（L1〜L13 が設計の表どおり）', () => {
    assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map(expForLevel), [0, 10, 26, 50, 83, 125, 177, 240, 316, 405, 507, 625, 759]);
    assert.equal(expForLevel(0), 0);
    for (let l = 1; l <= MAX_LEVEL; l++) assert.ok(Number.isInteger(expForLevel(l)), `L${l} が整数`);
  });

  test('UT-PRG-02 レベルごとの能力：HP 30＋6(L−1)、攻撃 3＋(L−1)、防御 1＋floor((L−1)/2)', () => {
    assert.deepEqual(statsForLevel(1), { maxHp: 30, atk: 3, def: 1 });
    assert.deepEqual(statsForLevel(2), { maxHp: 36, atk: 4, def: 1 });
    assert.deepEqual(statsForLevel(3), { maxHp: 42, atk: 5, def: 2 });
    assert.deepEqual(statsForLevel(6), { maxHp: 60, atk: 8, def: 3 });
  });

  test('UT-PRG-03 levelForExp：境目の値と上限', () => {
    assert.equal(levelForExp(0), 1);
    assert.equal(levelForExp(9), 1);
    assert.equal(levelForExp(10), 2);
    assert.equal(levelForExp(25), 2);
    assert.equal(levelForExp(26), 3);
    assert.equal(levelForExp(405), 10);
    assert.equal(levelForExp(404), 9);
    assert.equal(levelForExp(99999999), MAX_LEVEL);
  });

  test('UT-PRG-04 次のレベルまでの残りと進み具合', () => {
    assert.equal(expToNext(player(1, 0)), 10);
    assert.equal(expToNext(player(3, 37)), 13);
    assert.equal(levelProgress(player(1, 0)), 0);
    assert.equal(levelProgress(player(2, 15)), 5 / 16);
    assert.equal(expToNext(player(MAX_LEVEL, expForLevel(MAX_LEVEL))), null);
    assert.equal(levelProgress(player(MAX_LEVEL, expForLevel(MAX_LEVEL))), 1);
  });

  test('UT-PRG-05 createPlayerStats：レベル1、経験値0、HP30／攻撃3／防御1', () => {
    assert.deepEqual(createPlayerStats(), { level: 1, exp: 0, hp: 30, maxHp: 30, atk: 3, def: 1 });
  });

  test('UT-PRG-06 gainExp：足りなければ上がらず、経験値だけ増える', () => {
    const p = player();
    assert.deepEqual(gainExp(p, 9), []);
    assert.equal(p.exp, 9);
    assert.equal(p.level, 1);
    assert.deepEqual(gainExp(p, 0), []);
    assert.deepEqual(gainExp(p, -5), []);
    assert.equal(p.exp, 9);
  });

  test('UT-PRG-07 gainExp：1つ上がると能力が上がり、HP は最大HPの増加分だけ増える', () => {
    const p = player();
    p.hp = 12;
    const ups = gainExp(p, 10);
    assert.deepEqual(ups, [{ level: 2, maxHp: 6, atk: 1, def: 0 }]);
    assert.equal(p.level, 2);
    assert.equal(p.maxHp, 36);
    assert.equal(p.hp, 18, '全回復ではなく +6');
    assert.equal(p.atk, 4);
    assert.equal(p.def, 1);
  });

  test('UT-PRG-08 gainExp：一度に2つ上がると2件返り、防御力も上がる', () => {
    const p = player();
    const ups = gainExp(p, 30);
    assert.deepEqual(ups, [{ level: 2, maxHp: 6, atk: 1, def: 0 }, { level: 3, maxHp: 6, atk: 1, def: 1 }]);
    assert.equal(p.level, 3);
    assert.deepEqual({ maxHp: p.maxHp, hp: p.hp, atk: p.atk, def: p.def }, { maxHp: 42, hp: 42, atk: 5, def: 2 });
  });

  test('UT-PRG-09 gainExp：能力は差を足す（テストで最大HPを変えていても増えた分だけ）', () => {
    const p = player();
    p.maxHp = 999;
    p.hp = 999;
    gainExp(p, 10);
    assert.equal(p.maxHp, 1005);
    assert.equal(p.hp, 1005);
  });

  test('UT-PRG-10 gainExp：上限のレベルより上には上がらない', () => {
    const p = player();
    const ups = gainExp(p, 99999999);
    assert.equal(ups.length, MAX_LEVEL - 1);
    assert.equal(p.level, MAX_LEVEL);
    assert.deepEqual(gainExp(p, 1000), []);
    assert.equal(p.level, MAX_LEVEL);
    assert.deepEqual({ maxHp: p.maxHp, atk: p.atk, def: p.def }, statsForLevel(MAX_LEVEL));
  });
});
