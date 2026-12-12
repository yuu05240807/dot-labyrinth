// 演出（src/js/ui/effects.js）の単体テスト。ポイント3 詳細設計 5章、10章。
import { describe, test, assert } from '../lib/runner.js';
import {
  FX_BUMP_MS, FX_BUMP_PX, FX_FLASH_MS, FX_NUMBER_MS, FX_NUMBER_RISE, FX_POOF_MS, FX_MAX_MS, FX_COLORS,
  effectsFromDetails, createEffects,
} from '../../src/js/ui/effects.js';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

function hit(from, at, damage, killed = false) {
  return { type: 'hit', targetId: 5, from, at, damage, killed };
}
function hurt(sourceId, from, at, damage) {
  return { type: 'hurt', sourceId, kind: 'shadowRat', from, at, damage, lunge: false };
}

describe('effects', () => {
  test('UT-FX-01 定数：長さはすべて 150 ms 以内、色は設計の値', () => {
    assert.deepEqual([FX_BUMP_MS, FX_FLASH_MS, FX_NUMBER_MS, FX_POOF_MS, FX_MAX_MS], [120, 120, 150, 150, 150]);
    for (const d of [FX_BUMP_MS, FX_FLASH_MS, FX_NUMBER_MS, FX_POOF_MS]) assert.ok(d <= FX_MAX_MS);
    assert.equal(FX_BUMP_PX, 4);
    assert.equal(FX_NUMBER_RISE, 6);
    assert.deepEqual({ ...FX_COLORS }, { hitFlash: '#ffffff', hurtFlash: '#ff4d4d', dealt: '#ffe14a', taken: '#ff6b6b' });
  });

  test('UT-FX-02 hit：主人公（id 0）の体当たり（向き＝at−from）、白い光、黄色の数字', () => {
    const list = effectsFromDetails([hit({ x: 5, y: 5 }, { x: 6, y: 5 }, 4)]);
    assert.deepEqual(list.map((e) => e.type), ['bump', 'flash', 'number']);
    assert.equal(list[0].id, 0);
    assert.deepEqual(list[0].dir, { x: 1, y: 0 });
    assert.equal(list[0].duration, FX_BUMP_MS);
    assert.deepEqual([list[1].x, list[1].y, list[1].color], [6, 5, '#ffffff']);
    assert.deepEqual([list[2].x, list[2].y, list[2].text, list[2].color, list[2].shift], [6, 5, '4', '#ffe14a', 0]);
    // 上向き
    const up = effectsFromDetails([hit({ x: 5, y: 5 }, { x: 5, y: 4 }, 1)]);
    assert.deepEqual(up[0].dir, { x: 0, y: -1 });
  });

  test('UT-FX-03 hurt：敵（sourceId）の体当たり、主人公のマスが赤く光る、赤い数字', () => {
    const list = effectsFromDetails([hurt(7, { x: 3, y: 4 }, { x: 3, y: 3 }, 2)]);
    assert.deepEqual(list.map((e) => e.type), ['bump', 'flash', 'number']);
    assert.equal(list[0].id, 7);
    assert.deepEqual(list[0].dir, { x: 0, y: -1 });
    assert.deepEqual([list[1].x, list[1].y, list[1].color], [3, 3, '#ff4d4d']);
    assert.deepEqual([list[2].text, list[2].color], ['2', '#ff6b6b']);
  });

  test('UT-FX-04 kill：消える演出（kind、at）。とどめの hit も体当たり・光・数字を出す', () => {
    const list = effectsFromDetails([
      hit({ x: 1, y: 1 }, { x: 2, y: 1 }, 6, true),
      { type: 'kill', targetId: 5, kind: 'lurkerCrab', at: { x: 2, y: 1 }, exp: 6 },
    ]);
    assert.deepEqual(list.map((e) => e.type), ['bump', 'flash', 'number', 'poof']);
    assert.deepEqual([list[3].x, list[3].y, list[3].kind, list[3].duration], [2, 1, 'lurkerCrab', FX_POOF_MS]);
  });

  test('UT-FX-05 それ以外の details と空の details は演出なし', () => {
    assert.deepEqual(effectsFromDetails([]), []);
    assert.deepEqual(effectsFromDetails(undefined), []);
    const others = ['move', 'stairs', 'wait', 'descend', 'blocked', 'levelup', 'wake', 'restLimit', 'dead']
      .map((type) => ({ type, at: { x: 1, y: 1 } }));
    assert.deepEqual(effectsFromDetails(others), []);
  });

  test('UT-FX-06 同じマスに続く数字は 2つ目から +7、−7、+14、−14 とずらす（別のマスは0から）', () => {
    const at = { x: 4, y: 4 };
    const list = effectsFromDetails([
      hurt(1, { x: 5, y: 4 }, at, 1), hurt(2, { x: 3, y: 4 }, at, 2), hurt(3, { x: 4, y: 5 }, at, 3),
      hurt(4, { x: 4, y: 3 }, at, 4), hurt(5, { x: 5, y: 4 }, at, 5),
      hit({ x: 4, y: 4 }, { x: 5, y: 4 }, 9),
    ]);
    const nums = list.filter((e) => e.type === 'number');
    assert.deepEqual(nums.map((n) => n.shift), [0, 7, -7, 14, -14, 0]);
  });

  test('UT-FX-07 時刻ごとの値：体当たりは sin で行って戻る、光は 0.7×(1−p)', () => {
    const fx = createEffects();
    fx.start([hit({ x: 5, y: 5 }, { x: 6, y: 5 }, 4)], 1000);
    const f0 = fx.frame(1000);
    assert.ok(near(f0.offsets[0].dx, 0) && near(f0.offsets[0].dy, 0), '始めはずれなし');
    assert.ok(near(f0.flashes[0].alpha, 0.7), '始めの光は 0.7');
    const mid = fx.frame(1060); // p=0.5（120ms）
    assert.ok(near(mid.offsets[0].dx, 4), `途中で 4px 前へ（実際 ${mid.offsets[0].dx}）`);
    assert.ok(near(mid.flashes[0].alpha, 0.35), '途中の光は 0.35');
    const late = fx.frame(1119);
    assert.ok(late.offsets[0].dx < 0.2 && late.offsets[0].dx > 0, '終わり近くでほぼ戻る');
  });

  test('UT-FX-08 時刻ごとの値：数字は上がり、p≧0.6 から薄くなる。消える演出は progress＝p', () => {
    const fx = createEffects();
    fx.start([
      hit({ x: 1, y: 1 }, { x: 2, y: 1 }, 6, true),
      { type: 'kill', targetId: 5, kind: 'shadowRat', at: { x: 2, y: 1 }, exp: 3 },
    ], 0);
    const a = fx.frame(0).numbers[0];
    assert.ok(near(a.rise, 0) && near(a.alpha, 1));
    const b = fx.frame(75); // p=0.5
    assert.ok(near(b.numbers[0].rise, 3) && near(b.numbers[0].alpha, 1));
    assert.ok(near(b.poofs[0].progress, 0.5));
    const c = fx.frame(120); // p=0.8
    assert.ok(near(c.numbers[0].rise, 4.8));
    assert.ok(near(c.numbers[0].alpha, 0.5), `p=0.8 で 0.5（実際 ${c.numbers[0].alpha}）`);
    assert.equal(c.flashes.length, 0, '光は 120 ms で終わる');
    assert.equal(c.offsets[0], undefined, '体当たりも 120 ms で終わる');
  });

  test('UT-FX-09 どの演出も 150 ms で終わる（active が false、frame で消える）', () => {
    const fx = createEffects();
    fx.start([
      hit({ x: 1, y: 1 }, { x: 2, y: 1 }, 6, true),
      { type: 'kill', targetId: 5, kind: 'shadowRat', at: { x: 2, y: 1 }, exp: 3 },
      hurt(8, { x: 1, y: 2 }, { x: 1, y: 1 }, 2),
    ], 500);
    assert.ok(fx.active(500));
    assert.ok(fx.active(649));
    assert.ok(!fx.active(650), '150 ms で終わる');
    const f = fx.frame(650);
    assert.deepEqual(f, { offsets: {}, flashes: [], numbers: [], poofs: [] });
    assert.equal(fx.count(), 0, '終わった演出は消える');
  });

  test('UT-FX-10 clear：すぐに全部消える。新しい start はその時刻から数える', () => {
    const fx = createEffects();
    fx.start([hit({ x: 1, y: 1 }, { x: 2, y: 1 }, 6)], 0);
    assert.equal(fx.count(), 3);
    fx.clear();
    assert.equal(fx.count(), 0);
    assert.ok(!fx.active(10));
    fx.start([hurt(2, { x: 2, y: 1 }, { x: 1, y: 1 }, 1)], 100);
    assert.ok(fx.active(240) && !fx.active(250));
  });

  test('UT-FX-11 2体から体当たりされたとき、それぞれの id にずれが付く。同じ id は足し合わせる', () => {
    const fx = createEffects();
    fx.start([hurt(2, { x: 2, y: 1 }, { x: 1, y: 1 }, 1), hurt(3, { x: 1, y: 2 }, { x: 1, y: 1 }, 1)], 0);
    const f = fx.frame(60);
    assert.ok(near(f.offsets[2].dx, -4) && near(f.offsets[2].dy, 0));
    assert.ok(near(f.offsets[3].dx, 0) && near(f.offsets[3].dy, -4));
    const fx2 = createEffects();
    fx2.start([hit({ x: 1, y: 1 }, { x: 2, y: 1 }, 1)], 0);
    fx2.start([hit({ x: 1, y: 1 }, { x: 2, y: 1 }, 1)], 0);
    assert.ok(near(fx2.frame(60).offsets[0].dx, 8));
  });
});
