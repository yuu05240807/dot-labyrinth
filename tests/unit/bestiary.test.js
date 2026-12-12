import { describe, test, assert, note } from '../lib/runner.js';
import {
  MONSTER_KINDS, KIND_ORDER, monsterStats, expForKill, spawnWeights, pickKind,
} from '../../src/js/core/bestiary.js';
import { createRng } from '../../src/js/core/rng.js';

describe('bestiary', () => {
  test('UT-BST-01 3種類の定義（種類、名前、出始める階）', () => {
    assert.deepEqual(KIND_ORDER, ['shadowRat', 'lurkerCrab', 'mossTurtle']);
    assert.deepEqual(KIND_ORDER.map((k) => MONSTER_KINDS[k].name), ['影ネズミ', 'ひそみガニ', '苔がめ']);
    assert.deepEqual(KIND_ORDER.map((k) => MONSTER_KINDS[k].minFloor), [1, 2, 4]);
  });

  test('UT-BST-02 能力の式（ポイント3 詳細設計 2.2 の KIND_TABLE）', () => {
    assert.deepEqual(monsterStats('shadowRat', 1), { hp: 6, atk: 2, def: 0 });
    assert.deepEqual(monsterStats('shadowRat', 5), { hp: 14, atk: 4, def: 1 });
    assert.deepEqual(monsterStats('lurkerCrab', 2), { hp: 8, atk: 3, def: 1 });
    assert.deepEqual(monsterStats('lurkerCrab', 4), { hp: 14, atk: 4, def: 1 });
    assert.deepEqual(monsterStats('mossTurtle', 4), { hp: 18, atk: 4, def: 2 });
    assert.deepEqual(monsterStats('mossTurtle', 6), { hp: 24, atk: 5, def: 3 });
    assert.deepEqual(monsterStats('lurkerCrab', 5), { hp: 17, atk: 4, def: 2 });
    assert.deepEqual(monsterStats('shadowRat', 10), { hp: 24, atk: 6, def: 3 });
  });

  test('UT-BST-03 経験値の式：種類と階で決まる', () => {
    assert.deepEqual([1, 2, 3].map((f) => expForKill('shadowRat', f)), [3, 4, 5]);
    assert.deepEqual([2, 3, 4].map((f) => expForKill('lurkerCrab', f)), [6, 8, 10]);
    assert.deepEqual([4, 5, 6].map((f) => expForKill('mossTurtle', f)), [10, 12, 14]);
    assert.equal(expForKill('unknown', 1), 3, '不明な種類は影ネズミとして扱う');
  });

  test('UT-BST-04 出現表の重み（ポイント3 詳細設計 2.2。苔がめは4階から）', () => {
    const w = (f) => spawnWeights(f).map((e) => `${e.kind}:${e.weight}`).join(',');
    assert.equal(w(1), 'shadowRat:10');
    assert.equal(w(2), 'shadowRat:8,lurkerCrab:3');
    assert.equal(w(3), 'shadowRat:6,lurkerCrab:4');
    assert.equal(w(4), 'shadowRat:4,lurkerCrab:5,mossTurtle:2');
    assert.equal(w(5), 'shadowRat:3,lurkerCrab:6,mossTurtle:3');
    assert.equal(w(8), 'shadowRat:3,lurkerCrab:6,mossTurtle:6');
    assert.equal(w(20), 'shadowRat:3,lurkerCrab:6,mossTurtle:6');
  });

  test('UT-BST-05 pickKind：候補が1種類（1階）なら乱数を使わない', () => {
    const a = createRng(7);
    const b = createRng(7);
    for (let i = 0; i < 20; i++) assert.equal(pickKind(a, 1), 'shadowRat');
    assert.equal(a.next(), b.next(), '乱数の状態が進んでいない');
  });

  test('UT-BST-06 pickKind：出始める前の階には出ず、割合は重みに近い（各階 6000 回）', () => {
    const lines = [];
    for (const f of [2, 3, 5]) {
      const rng = createRng(1000 + f);
      const count = { shadowRat: 0, lurkerCrab: 0, mossTurtle: 0 };
      const n = 6000;
      for (let i = 0; i < n; i++) count[pickKind(rng, f)]++;
      const list = spawnWeights(f);
      const total = list.reduce((s, e) => s + e.weight, 0);
      for (const kind of KIND_ORDER) {
        const e = list.find((x) => x.kind === kind);
        const expect = e ? e.weight / total : 0;
        const ratio = count[kind] / n;
        assert.ok(Math.abs(ratio - expect) < 0.03, `${f}階 ${kind} ${ratio.toFixed(3)}（期待 ${expect.toFixed(3)}）`);
      }
      lines.push(`${f}階 ${KIND_ORDER.map((k) => `${MONSTER_KINDS[k].name}${(count[k] / n * 100).toFixed(1)}%`).join(' ')}`);
    }
    assert.equal(spawnWeights(2).some((e) => e.kind === 'mossTurtle'), false, '2階に苔がめは出ない');
    assert.equal(spawnWeights(3).some((e) => e.kind === 'mossTurtle'), false, '3階にも苔がめは出ない（4階から）');
    note(`UT-BST-06：${lines.join('／')}`);
  });

  test('UT-BST-07 pickKind：同じシードなら同じ並び', () => {
    const seq = (s) => { const r = createRng(s); return Array.from({ length: 50 }, () => pickKind(r, 4)).join(','); };
    assert.equal(seq(99), seq(99));
    assert.notEqual(seq(99), seq(100));
  });
});
