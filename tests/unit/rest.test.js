// 休める量（src/js/core/rest.js）の単体テスト。ポイント3 詳細設計 2.3、2.5、10章。
import { describe, test, assert } from '../lib/runner.js';
import { restCapFor, resetRest, regenTick, descendHeal } from '../../src/js/core/rest.js';
import { REGEN_INTERVAL, REST_RATIO, REST_LIMIT_MESSAGE, DESCEND_HEAL_RATIO } from '../../src/js/core/constants.js';
import { createGame, performAction, setupFloor } from '../../src/js/core/game.js';
import { gainExp } from '../../src/js/core/progression.js';
import { makeState } from '../lib/helpers.js';

const ROOM = [
  '#########',
  '#.......#',
  '#...@...#',
  '#.......#',
  '#########',
];

/** turn を REGEN_INTERVAL の倍数にして regenTick を呼ぶ */
function tickAt(state, turn) {
  state.turn = turn;
  return regenTick(state);
}

describe('rest', () => {
  test('UT-RST-01 定数と restCapFor：最大HPの2割（切り捨て）', () => {
    assert.equal(REST_RATIO, 0.2);
    assert.equal(DESCEND_HEAL_RATIO, 0.1);
    assert.equal(REGEN_INTERVAL, 10);
    assert.deepEqual([30, 36, 42, 54, 99, 4].map(restCapFor), [6, 7, 8, 10, 19, 0]);
  });

  test('UT-RST-02 resetRest：restLeft＝restCapFor(maxHp)、restNotified＝false', () => {
    const s = makeState(ROOM);
    s.player.maxHp = 42;
    s.restLeft = 0;
    s.restNotified = true;
    resetRest(s);
    assert.equal(s.restLeft, 8);
    assert.equal(s.restNotified, false);
  });

  test('UT-RST-03 regenTick：10ターンごとに HP が1戻り、休める量が1減る。倍数でないターン・満タンでは戻らない', () => {
    const s = makeState(ROOM);
    resetRest(s);
    s.player.hp = 20;
    assert.equal(tickAt(s, 9), null);
    assert.equal(tickAt(s, 10), 'regen');
    assert.deepEqual([s.player.hp, s.restLeft], [21, 5]);
    assert.equal(tickAt(s, 11), null);
    s.player.hp = s.player.maxHp;
    assert.equal(tickAt(s, 20), null, '満タンなら戻らない');
    assert.equal(s.restLeft, 5, '満タンのときは減らない');
    s.player.hp = 0;
    assert.equal(tickAt(s, 30), null, 'HP 0 なら戻らない');
  });

  test('UT-RST-04 使い切ると回復しなくなり、メッセージは1回だけ出る', () => {
    const s = makeState(ROOM);
    resetRest(s); // 30 → 6
    s.player.hp = 10;
    const results = [];
    for (let t = 10; t <= 200; t += 10) results.push(tickAt(s, t));
    assert.deepEqual(results.slice(0, 6), ['regen', 'regen', 'regen', 'regen', 'regen', 'restLimit']);
    assert.ok(results.slice(6).every((r) => r === null), '使い切ったあとは null');
    assert.equal(s.player.hp, 16, '戻ったのは6だけ');
    assert.equal(s.restLeft, 0);
    assert.equal(s.messages.filter((m) => m === REST_LIMIT_MESSAGE).length, 1, 'メッセージは1回');
    assert.equal(REST_LIMIT_MESSAGE, 'この階では、もう体を休められない。先へ進もう。');
  });

  test('UT-RST-05 restLeft がない状態（テスト用など）では、最初に resetRest する', () => {
    const s = makeState(ROOM);
    delete s.restLeft;
    s.player.hp = 1;
    assert.equal(tickAt(s, 10), 'regen');
    assert.equal(s.restLeft, 5);
  });

  test('UT-RST-06 レベルアップで増えた HP は休める量を減らさない', () => {
    const s = makeState(ROOM);
    resetRest(s);
    gainExp(s.player, 10);
    assert.equal(s.player.level, 2);
    assert.equal(s.restLeft, 6, 'レベルアップでは減らない');
  });

  test('UT-RST-07 descendHeal：最大HPの1割戻り、最大HPを超えない。HP 0 や満タンでは0', () => {
    const s = makeState(ROOM);
    s.player.hp = 10;
    assert.equal(descendHeal(s), 3);
    assert.equal(s.player.hp, 13);
    s.player.hp = 29;
    assert.equal(descendHeal(s), 1);
    assert.equal(s.player.hp, 30);
    assert.equal(descendHeal(s), 0, '満タン');
    s.player.hp = 0;
    assert.equal(descendHeal(s), 0, 'HP 0');
    assert.equal(s.player.hp, 0);
    const before = s.restLeft;
    s.player.hp = 5;
    descendHeal(s);
    assert.equal(s.restLeft, before, 'ひと息は休める量を減らさない');
  });

  test('UT-RST-08 setupFloor（新しい階）で休める量が戻る。そのときの最大HPで計算する', () => {
    const g = createGame(20261211);
    assert.equal(g.restLeft, 6, '始めは 6');
    g.restLeft = 0;
    g.restNotified = true;
    g.player.maxHp = 54;
    setupFloor(g, 2);
    assert.equal(g.restLeft, 10);
    assert.equal(g.restNotified, false);
  });

  test('UT-RST-09 実際のゲームで待ち続けても、1つの階で戻る HP は休める量まで', () => {
    const g = createGame(4242);
    g.monsters = [];
    g.player.hp = 5;
    let limitTurns = 0;
    for (let i = 0; i < 500; i++) {
      const r = performAction(g, { type: 'wait' });
      if (r.details.some((d) => d.type === 'restLimit')) limitTurns++;
    }
    assert.equal(g.player.hp, 11, '5＋6');
    assert.equal(limitTurns, 1, 'restLimit は1回');
  });
});
