// アイテムと持ち物（src/js/core/items.js）の単体テスト。ポイント4 詳細設計 3章、10章。
import { describe, test, assert } from '../lib/runner.js';
import { ITEM_KINDS, ITEM_ORDER, itemName, placeItems, pickUp, applyItem, itemAt } from '../../src/js/core/items.js';
import { RULES, ITEM_SEED_BASE, TILE_FLOOR } from '../../src/js/core/constants.js';
import { createRng, deriveSeed } from '../../src/js/core/rng.js';
import { createGame, performAction, floorMap } from '../../src/js/core/game.js';
import { makeState } from '../lib/helpers.js';

function withBag(rows, bag = [], size = 6) {
  const s = makeState(rows);
  Object.assign(s.player, { lantern: 40, lanternMax: 100, lanternWarned: 0, bag: bag.map((kind) => ({ kind })), bagSize: size, skillLeft: 1, buffs: { raise: 0, brace: 0 } });
  s.charId = 'honoka';
  s.items = [];
  return s;
}

describe('items', () => {
  test('UT-ITM-01 種類は3つ（ひかりの雫・ひだまりの実・星見の砂）。データは名前・説明・効果（type）の形', () => {
    assert.deepEqual([...ITEM_ORDER], ['lightDrop', 'sunBerry', 'starSand']);
    assert.deepEqual(ITEM_ORDER.map(itemName), ['ひかりの雫', 'ひだまりの実', '星見の砂']);
    for (const k of ITEM_ORDER) {
      const d = ITEM_KINDS[k];
      assert.equal(d.kind, k);
      assert.ok(d.name && d.desc && d.sprite && d.effect && d.effect.type, k);
    }
    assert.deepEqual(ITEM_KINDS.lightDrop.effect, { type: 'lantern', amount: 50 });
    assert.deepEqual(ITEM_KINDS.sunBerry.effect, { type: 'heal', ratio: 0.25, min: 8 });
    assert.equal(itemName('nothing'), '？');
  });

  test('UT-ITM-02 placeItems：同じシードなら同じ。部屋の床（階段・開始位置以外）に重ならずに置く。雫は1〜2個', () => {
    for (let seed = 1; seed <= 30; seed++) {
      for (const floor of [1, 4]) {
        const { map } = floorMap(seed, floor);
        const a = placeItems(map, createRng(deriveSeed(seed, ITEM_SEED_BASE + floor)), floor);
        const b = placeItems(map, createRng(deriveSeed(seed, ITEM_SEED_BASE + floor)), floor);
        assert.deepEqual(a, b);
        const drops = a.filter((it) => it.kind === 'lightDrop').length;
        assert.between(drops, 1, 2, `シード${seed}`);
        const keys = new Set();
        for (const it of a) {
          assert.equal(map.tiles[it.y * map.width + it.x], TILE_FLOOR, '床の上（階段でない）');
          assert.ok(!(it.x === map.start.x && it.y === map.start.y), '開始位置でない');
          keys.add(`${it.x},${it.y}`);
        }
        assert.equal(keys.size, a.length, '重ならない');
      }
    }
  });

  test('UT-ITM-03 アイテムを置いても地形と敵の配置は変わらない（別の派生シード）', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const g = createGame(seed);
      const g2 = createGame(seed, { rules: { dropLight: [0, 0], dropBerry: 0, dropSand: 0 } });
      assert.deepEqual(Array.from(g.map.tiles), Array.from(g2.map.tiles));
      assert.deepEqual(g.monsters.map((m) => [m.kind, m.x, m.y]), g2.monsters.map((m) => [m.kind, m.x, m.y]));
      assert.ok(g.items.length >= 1 && g2.items.length === 0);
    }
  });

  test('UT-ITM-04 出る割合（シード1〜400、1階）：雫は平均1.5個、実は約8%、砂は約20%', () => {
    let drop = 0; let berry = 0; let sand = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const { map } = floorMap(seed, 1);
      for (const it of placeItems(map, createRng(deriveSeed(seed, ITEM_SEED_BASE + 1)), 1)) {
        if (it.kind === 'lightDrop') drop++; else if (it.kind === 'sunBerry') berry++; else sand++;
      }
    }
    assert.between(drop / 400, 1.4, 1.6);
    assert.between(berry / 400, 0.04, 0.12);
    assert.between(sand / 400, 0.15, 0.25);
    assert.equal(RULES.dropBerry, 0.08);
  });

  test('UT-ITM-05 拾う：動いて上に乗ると自動で拾う（ターンは移動の1回だけ）。いっぱいなら拾わずに知らせる', () => {
    const s = withBag(['#######', '#@....#', '#######']);
    s.items = [{ kind: 'lightDrop', x: 2, y: 1 }, { kind: 'sunBerry', x: 3, y: 1 }];
    const r = performAction(s, { type: 'move', dx: 1, dy: 0 });
    assert.equal(s.turn, 1);
    assert.ok(r.details.some((d) => d.type === 'pickup' && d.kind === 'lightDrop'));
    assert.deepEqual(s.player.bag, [{ kind: 'lightDrop' }]);
    assert.equal(itemAt(s, 2, 1), null);
    assert.ok(s.messages.includes('ひかりの雫を拾った。（持ち物 1/6）'));
    s.player.bagSize = 1;
    const r2 = performAction(s, { type: 'move', dx: 1, dy: 0 });
    assert.ok(r2.details.some((d) => d.type === 'bagFull'));
    assert.equal(s.player.bag.length, 1);
    assert.ok(itemAt(s, 3, 1), '床に残る');
    assert.ok(s.messages.includes('ひだまりの実がある。持ち物がいっぱいで拾えない。'));
    assert.equal(pickUp(withBag(['###', '#@#', '###'])), null, '何もなければ null');
  });

  test('UT-ITM-06 使う：ひかりの雫でともしびが 50＋特性（ほのか +10）戻る。上限まで。灯が消えていればともる', () => {
    const s = withBag(['#####', '#@..#', '#####'], ['lightDrop', 'lightDrop']);
    s.player.lantern = 0;
    const d = applyItem(s, 0);
    assert.deepEqual(d.map((x) => x.type), ['useItem']);
    assert.equal(s.player.lantern, 60);
    assert.ok(s.messages[s.messages.length - 1].includes('灯がともった'));
    s.charId = 'mokko';
    s.player.lantern = 80;
    applyItem(s, 0);
    assert.equal(s.player.lantern, 100, 'モッコは +50、上限で止まる');
    assert.deepEqual(s.player.bag, []);
  });

  test('UT-ITM-07 使う：ひだまりの実は最大HPの 25%（8 以上）、最大HPを超えない。星見の砂で地図がすべて分かる', () => {
    const s = withBag(['########', '#@.....#', '#......#', '########'], ['sunBerry', 'sunBerry', 'starSand']);
    s.player.maxHp = 40; s.player.hp = 10;
    applyItem(s, 0);
    assert.equal(s.player.hp, 20, '40×0.25＝10');
    s.player.maxHp = 20; s.player.hp = 15;
    applyItem(s, 0);
    assert.equal(s.player.hp, 20, '8 戻るが上限まで');
    s.explored.fill(0);
    applyItem(s, 0);
    assert.equal(s.revealed, true);
    assert.ok(Array.from(s.explored).every((v) => v === 1), '床とまわりの壁がすべて分かる');
  });

  test('UT-ITM-08 使う：番号がおかしければ null（ターンを使わない）。performAction の useItem はその場で1ターン使う', () => {
    const s = withBag(['#####', '#@..#', '#####'], ['lightDrop']);
    assert.equal(applyItem(s, 5), null);
    assert.equal(applyItem(s, -1), null);
    assert.equal(applyItem(s, 'x'), null);
    const r0 = performAction(s, { type: 'useItem', index: 3 });
    assert.equal(r0.acted, false);
    assert.equal(s.turn, 0);
    const r = performAction(s, { type: 'useItem', index: 0 });
    assert.equal(r.acted, true);
    assert.equal(s.turn, 1);
    assert.deepEqual([s.player.x, s.player.y], [1, 1], '動かない');
  });
});
