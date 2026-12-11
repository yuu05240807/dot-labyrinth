import { describe, test, assert } from '../lib/runner.js';
import { calcDamage, attack } from '../../src/js/core/combat.js';
import { createRng } from '../../src/js/core/rng.js';

describe('combat', () => {
  test('UT-CMB-01 ダメージは 攻撃力＋0〜2−防御力（主人公→影ネズミ1階は3〜5、すべて出る）', () => {
    const rng = createRng(1);
    const seen = new Set();
    for (let i = 0; i < 2000; i++) {
      const d = calcDamage({ atk: 3 }, { def: 0 }, rng);
      assert.between(d, 3, 5);
      seen.add(d);
    }
    assert.equal(seen.size, 3);
  });

  test('UT-CMB-02 影ネズミ1階→主人公は 1〜3', () => {
    const rng = createRng(2);
    for (let i = 0; i < 2000; i++) assert.between(calcDamage({ atk: 2 }, { def: 1 }, rng), 1, 3);
  });

  test('UT-CMB-03 防御力が高くてもダメージは最低1', () => {
    const rng = createRng(3);
    for (let i = 0; i < 200; i++) assert.equal(calcDamage({ atk: 1 }, { def: 50 }, rng), 1);
  });

  test('UT-CMB-04 attack は HP を減らし、0 で killed になる。HP は負にならない', () => {
    const rng = createRng(4);
    const target = { hp: 6, def: 0 };
    const r1 = attack({ atk: 3 }, target, rng);
    assert.equal(target.hp, 6 - r1.damage);
    assert.equal(r1.killed, false);
    const r2 = attack({ atk: 100 }, target, rng);
    assert.equal(target.hp, 0);
    assert.equal(r2.killed, true);
  });
});
