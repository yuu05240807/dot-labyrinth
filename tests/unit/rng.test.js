import { describe, test, assert } from '../lib/runner.js';
import { createRng, deriveSeed, normalizeSeed } from '../../src/js/core/rng.js';

describe('rng', () => {
  test('UT-RNG-01 同じシードなら同じ列になる', () => {
    const a = createRng(12345);
    const b = createRng(12345);
    for (let i = 0; i < 1000; i++) assert.equal(a.next(), b.next());
  });

  test('UT-RNG-02 違うシードなら違う列になる', () => {
    const a = createRng(1);
    const b = createRng(2);
    let same = 0;
    for (let i = 0; i < 100; i++) if (a.next() === b.next()) same++;
    assert.ok(same < 5, `一致 ${same}`);
  });

  test('UT-RNG-03 next は 0 以上 1 未満', () => {
    const r = createRng(99);
    for (let i = 0; i < 10000; i++) assert.between(r.next(), 0, 0.9999999999);
  });

  test('UT-RNG-04 int は両端を含む範囲の値だけを返し、すべての値が出る', () => {
    const r = createRng(7);
    const seen = new Set();
    for (let i = 0; i < 10000; i++) {
      const v = r.int(1, 6);
      assert.ok(Number.isInteger(v));
      assert.between(v, 1, 6);
      seen.add(v);
    }
    assert.equal(seen.size, 6);
  });

  test('UT-RNG-05 chance(0) は常に false、chance(1) は常に true', () => {
    const r = createRng(3);
    for (let i = 0; i < 1000; i++) {
      assert.equal(r.chance(0), false);
      assert.equal(r.chance(1), true);
    }
  });

  test('UT-RNG-06 pick は配列の要素を返す', () => {
    const r = createRng(5);
    const arr = ['a', 'b', 'c'];
    for (let i = 0; i < 300; i++) assert.ok(arr.includes(r.pick(arr)));
  });

  test('UT-RNG-07 deriveSeed は同じ入力で同じ値、番号が違えば違う値、32bit 符号なし整数', () => {
    assert.equal(deriveSeed(100, 1), deriveSeed(100, 1));
    const set = new Set();
    for (let n = 0; n < 50; n++) {
      const v = deriveSeed(100, n);
      assert.ok(Number.isInteger(v) && v >= 0 && v <= 0xffffffff);
      set.add(v);
    }
    assert.equal(set.size, 50);
  });

  test('UT-RNG-08 normalizeSeed は数字・文字列・空を正しく扱う', () => {
    assert.equal(normalizeSeed('123'), 123);
    assert.equal(normalizeSeed(' 42 '), 42);
    assert.equal(normalizeSeed('4294967297'), 1);
    assert.equal(normalizeSeed(''), null);
    assert.equal(normalizeSeed(null), null);
    assert.equal(normalizeSeed(undefined), null);
    const h = normalizeSeed('dragon');
    assert.ok(Number.isInteger(h) && h >= 0 && h <= 0xffffffff);
    assert.equal(normalizeSeed('dragon'), h);
    assert.notEqual(normalizeSeed('dragon'), normalizeSeed('dragoN'));
  });
});
