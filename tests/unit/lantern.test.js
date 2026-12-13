// ともしび（src/js/core/lantern.js）の単体テスト。ポイント4 詳細設計 2章、10章。
import { describe, test, assert } from '../lib/runner.js';
import {
  lanternLevel, LANTERN_WORDS, LANTERN_MESSAGES, DARK_DAMAGE_MESSAGE, changeLantern, burnTick, darkTick, fovRadius,
} from '../../src/js/core/lantern.js';
import { RULES, FOV_RADIUS, FOV_DARK_RADIUS, LANTERN_LOW, LANTERN_CRITICAL } from '../../src/js/core/constants.js';
import { RAISE_RADIUS_BONUS } from '../../src/js/core/characters.js';
import { createGame, performAction } from '../../src/js/core/game.js';
import { makeState } from '../lib/helpers.js';

const ROOM = ['#########', '#.......#', '#...@...#', '#.......#', '#########'];

/** ともしびを持たせた場面 */
function lit(value = 100, max = 100) {
  const s = makeState(ROOM);
  Object.assign(s.player, { lantern: value, lanternMax: max, lanternWarned: 0, buffs: { raise: 0, brace: 0 } });
  return s;
}

describe('lantern', () => {
  test('UT-LAN-01 定数：10ターンごとに1、待つとさらに1、灯が消えると半径2・5ターンごとに HP−1、境目は 30 と 10', () => {
    assert.equal(RULES.burnInterval, 10);
    assert.equal(RULES.waitCost, 1);
    assert.equal(RULES.darkDamageInterval, 5);
    assert.equal(RULES.regenCost, 0);
    assert.equal(FOV_DARK_RADIUS, 2);
    assert.deepEqual([LANTERN_LOW, LANTERN_CRITICAL], [30, 10]);
  });

  test('UT-LAN-02 lanternLevel と言葉：31 以上ふつう、30〜11 細い、10〜1 消えそう、0 消えた', () => {
    assert.deepEqual([100, 31, 30, 11, 10, 1, 0, -5].map(lanternLevel), [0, 0, 1, 1, 2, 2, 3, 3]);
    assert.deepEqual([...LANTERN_WORDS], ['', '細い', '消えそう', '消えた']);
  });

  test('UT-LAN-03 changeLantern：0〜上限に収め、段階が下がったときだけ1回知らせる。戻ればまた知らせる', () => {
    const s = lit(40);
    assert.equal(changeLantern(s, -5), null, '35 はふつう');
    assert.deepEqual(changeLantern(s, -5), { type: 'lantern', level: 1 });
    assert.equal(changeLantern(s, -1), null, '同じ段階では知らせない');
    assert.deepEqual(changeLantern(s, -20), { type: 'lantern', level: 2 });
    assert.deepEqual(changeLantern(s, -99), { type: 'lantern', level: 3 });
    assert.equal(s.player.lantern, 0, '0 より下がらない');
    assert.equal(changeLantern(s, 500), null, '上がったときは知らせない');
    assert.equal(s.player.lantern, 100, '上限を超えない');
    assert.deepEqual(changeLantern(s, -75), { type: 'lantern', level: 1 }, '戻ったあとは、また知らせる');
    assert.deepEqual(s.messages, [LANTERN_MESSAGES[1], LANTERN_MESSAGES[2], LANTERN_MESSAGES[3], LANTERN_MESSAGES[1]]);
  });

  test('UT-LAN-04 burnTick：turn が 10 の倍数で 1、待ったら +1（両方なら 2）', () => {
    const s = lit(100);
    s.turn = 9; burnTick(s, false); assert.equal(s.player.lantern, 100);
    s.turn = 10; burnTick(s, false); assert.equal(s.player.lantern, 99);
    s.turn = 11; burnTick(s, true); assert.equal(s.player.lantern, 98);
    s.turn = 20; burnTick(s, true); assert.equal(s.player.lantern, 96);
  });

  test('UT-LAN-05 darkTick：灯が消えているとき 5 ターンごとに HP−1、メッセージ。倒れたら killer は「暗闇」。灯があれば何もしない', () => {
    const s = lit(0);
    s.player.hp = 2;
    s.turn = 4; assert.equal(darkTick(s), null);
    s.turn = 5; assert.equal(darkTick(s).type, 'dark');
    assert.equal(s.player.hp, 1);
    assert.equal(s.messages[s.messages.length - 1], DARK_DAMAGE_MESSAGE);
    s.turn = 10; darkTick(s);
    assert.equal(s.player.hp, 0);
    assert.equal(s.killer, '暗闇');
    const t = lit(1);
    t.turn = 5;
    assert.equal(darkTick(t), null, '灯があれば冷えない');
  });

  test('UT-LAN-06 fovRadius：ふつう 6、灯が消えると 2、ランタンをかざすと +3', () => {
    const s = lit(50);
    assert.equal(fovRadius(s), FOV_RADIUS);
    s.player.buffs.raise = 3;
    assert.equal(fovRadius(s), FOV_RADIUS + RAISE_RADIUS_BONUS);
    s.player.lantern = 0;
    assert.equal(fovRadius(s), FOV_DARK_RADIUS + RAISE_RADIUS_BONUS);
    s.player.buffs.raise = 0;
    assert.equal(fovRadius(s), FOV_DARK_RADIUS);
  });

  test('UT-LAN-07 実際のゲーム：待つと歩くより早く減る（待つ 20 回で 22、歩く 20 回で 2）', () => {
    const a = createGame(31);
    a.monsters = [];
    for (let i = 0; i < 20; i++) performAction(a, { type: 'wait' });
    assert.equal(a.player.lantern, 100 - 22);
    const b = createGame(31);
    b.monsters = [];
    let moved = 0;
    for (let i = 0; i < 40 && moved < 20; i++) {
      const dir = i % 2 === 0 ? { dx: 1, dy: 0 } : { dx: -1, dy: 0 };
      if (performAction(b, { type: 'move', ...dir }).acted) moved++;
    }
    assert.equal(moved, 20);
    assert.equal(b.player.lantern, 100 - 2);
  });

  test('UT-LAN-08 実際のゲーム：灯が消えると見える範囲が狭くなり、自然回復せず、体が冷えて HP が減る', () => {
    const g = createGame(32);
    g.monsters = [];
    g.player.lantern = 1;
    g.player.hp = 20;
    const before = g.visible.reduce((a, v) => a + v, 0);
    let darkCount = 0;
    for (let i = 0; i < 20; i++) {
      const r = performAction(g, { type: 'wait' });
      darkCount += r.details.filter((d) => d.type === 'dark').length;
    }
    const after = g.visible.reduce((a, v) => a + v, 0);
    assert.equal(g.player.lantern, 0);
    assert.ok(after < before, `見えるマスが減る ${before} → ${after}`);
    assert.equal(darkCount, 4, '20 ターンで 4 回');
    assert.equal(g.player.hp, 16, '回復せず 4 減る');
  });
});
