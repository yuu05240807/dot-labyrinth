import { describe, test, assert } from '../lib/runner.js';
import {
  createGame, performAction, isOnStairs, monsterAt, isWalkable, addMessage, updateVisibility,
} from '../../src/js/core/game.js';
import { TILE_WALL, MAX_MESSAGES } from '../../src/js/core/constants.js';
import { makeState } from '../lib/helpers.js';

const UP = { type: 'move', dx: 0, dy: -1 };
const DOWN = { type: 'move', dx: 0, dy: 1 };
const LEFT = { type: 'move', dx: -1, dy: 0 };
const RIGHT = { type: 'move', dx: 1, dy: 0 };
const WAIT = { type: 'wait' };
const DESCEND = { type: 'descend' };

describe('game', () => {
  test('UT-GAM-01 createGame：1階、HP30、開始位置、playing、最初のメッセージ', () => {
    const g = createGame(123);
    assert.equal(g.seed, 123);
    assert.equal(g.floor, 1);
    assert.equal(g.turn, 0);
    assert.equal(g.player.hp, 30);
    assert.equal(g.player.maxHp, 30);
    assert.deepEqual({ x: g.player.x, y: g.player.y }, g.map.start);
    assert.equal(g.status, 'playing');
    assert.equal(g.monsters.length, 4);
    assert.equal(g.messages.length, 1);
    assert.includes(g.messages[0], '地下1階');
  });

  test('UT-GAM-02 床へ移動すると位置が変わり、ターンが進む', () => {
    const s = makeState(['#####', '#.@.#', '#####']);
    const r = performAction(s, RIGHT);
    assert.equal(r.acted, true);
    assert.ok(r.events.includes('move'));
    assert.deepEqual({ x: s.player.x, y: s.player.y }, { x: 3, y: 1 });
    assert.equal(s.turn, 1);
    performAction(s, LEFT);
    performAction(s, LEFT);
    assert.deepEqual({ x: s.player.x, y: s.player.y }, { x: 1, y: 1 });
  });

  test('UT-GAM-03 壁には入れず、ターンも進まない（4方向）', () => {
    const s = makeState(['###', '#@#', '###']);
    for (const a of [UP, DOWN, LEFT, RIGHT]) {
      const r = performAction(s, a);
      assert.equal(r.acted, false);
      assert.deepEqual(r.events, ['blocked']);
      assert.deepEqual({ x: s.player.x, y: s.player.y }, { x: 1, y: 1 });
    }
    assert.equal(s.turn, 0);
    assert.equal(s.messages.length, 0);
  });

  test('UT-GAM-04 敵のいるマスへ移動すると攻撃になる（体当たり）', () => {
    const s = makeState(['######', '#@r..#', '######']);
    const rat = s.monsters[0];
    const r = performAction(s, RIGHT);
    assert.ok(r.events.includes('attack'));
    assert.deepEqual({ x: s.player.x, y: s.player.y }, { x: 1, y: 1 });
    assert.between(rat.hp, 1, 3);
    assert.includes(s.messages.join('\n'), '影ネズミに');
    assert.ok(r.events.includes('hurt'), '生き残った敵は反撃する');
  });

  test('UT-GAM-05 敵の HP が0になると倒れ、一覧から消え、倒した数が増える', () => {
    const s = makeState(['######', '#@r..#', '######']);
    s.monsters[0].hp = 1;
    const r = performAction(s, RIGHT);
    assert.ok(r.events.includes('kill'));
    assert.equal(s.monsters.length, 0);
    assert.equal(s.kills, 1);
    assert.equal(monsterAt(s, 2, 1), null);
    assert.includes(s.messages.join('\n'), '影ネズミを倒した。');
  });

  test('UT-GAM-06 階段の上でないときの「降りる」は何も起きない', () => {
    const s = makeState(['#####', '#@.>#', '#####']);
    const r = performAction(s, DESCEND);
    assert.equal(r.acted, false);
    assert.equal(s.floor, 1);
    assert.equal(s.turn, 0);
    assert.includes(s.messages[s.messages.length - 1], 'ここに階段はない');
  });

  test('UT-GAM-07 階段に乗るとメッセージが出て、降りると新しい階（2階）になる', () => {
    const s = makeState(['#####', '#.@>#', '#####'], { seed: 55 });
    performAction(s, RIGHT);
    assert.equal(isOnStairs(s), true);
    assert.includes(s.messages[s.messages.length - 1], '階段がある');
    const r = performAction(s, DESCEND);
    assert.equal(r.acted, true);
    assert.ok(r.events.includes('descend'));
    assert.equal(s.floor, 2);
    assert.equal(s.map.width, 40);
    assert.deepEqual({ x: s.player.x, y: s.player.y }, s.map.start);
    assert.equal(s.monsters.length, 5);
    assert.equal(s.monsters[0].maxHp, 8, '2階の影ネズミの HP');
    assert.includes(s.messages[s.messages.length - 1], '地下2階に降りた');
  });

  test('UT-GAM-08 待つとターンが進み、敵が行動する', () => {
    const s = makeState(['#########', '#@....r.#', '#########']);
    const before = s.monsters[0].x;
    const r = performAction(s, WAIT);
    assert.equal(r.acted, true);
    assert.equal(s.turn, 1);
    assert.equal(s.monsters[0].x, before - 1);
  });

  test('UT-GAM-09 10ターンごとに HP が1回復し、最大値は超えない', () => {
    const s = makeState(['#####', '#@..#', '#####']);
    s.player.hp = 20;
    for (let i = 0; i < 9; i++) performAction(s, WAIT);
    assert.equal(s.player.hp, 20);
    performAction(s, WAIT);
    assert.equal(s.player.hp, 21);
    s.player.hp = 30;
    for (let i = 0; i < 30; i++) performAction(s, WAIT);
    assert.equal(s.player.hp, 30);
  });

  test('UT-GAM-10 メッセージは最大50件で、古いものから消える', () => {
    const s = makeState(['###', '#@#', '###']);
    for (let i = 0; i < 70; i++) addMessage(s, `m${i}`);
    assert.equal(s.messages.length, MAX_MESSAGES);
    assert.equal(s.messages[0], 'm20');
    assert.equal(s.messages[49], 'm69');
  });

  test('UT-GAM-11 視界：見えたマスは記録され、離れると見えなくなっても記録は残る', () => {
    const rows = ['#########################', '#@......................#', '#########################'];
    const s = makeState(rows);
    const w = s.map.width;
    assert.equal(s.visible[1 * w + 2], 1);
    assert.equal(s.visible[1 * w + 20], 0);
    for (let i = 0; i < 15; i++) performAction(s, RIGHT);
    assert.equal(s.visible[1 * w + 2], 0, '離れたので見えない');
    assert.equal(s.explored[1 * w + 2], 1, '記録は残る');
    assert.equal(s.visible[1 * w + 20], 1);
    for (let i = 0; i < s.visible.length; i++) if (s.visible[i]) assert.equal(s.explored[i], 1);
  });

  test('UT-GAM-12 主人公の HP が0になると dead になり、その後の操作は無視される', () => {
    const s = makeState(['#####', '#@r.#', '#####']);
    s.player.hp = 1;
    const r = performAction(s, WAIT);
    assert.ok(r.events.includes('dead'));
    assert.equal(s.status, 'dead');
    assert.equal(s.player.hp, 0);
    assert.includes(s.messages.join('\n'), 'あなたは倒れた');
    const turn = s.turn;
    const r2 = performAction(s, RIGHT);
    assert.deepEqual(r2, { acted: false, events: ['ignored'] });
    assert.equal(s.turn, turn);
  });

  test('UT-GAM-13 不明な操作は無視される', () => {
    const s = makeState(['#####', '#@..#', '#####']);
    assert.deepEqual(performAction(s, { type: 'fly' }), { acted: false, events: ['ignored'] });
    assert.deepEqual(performAction(s, null), { acted: false, events: ['ignored'] });
  });

  test('UT-GAM-14 isWalkable と monsterAt', () => {
    const s = makeState(['#####', '#@r.#', '#####']);
    assert.equal(isWalkable(s, 0, 0), false);
    assert.equal(isWalkable(s, 3, 1), true);
    assert.equal(isWalkable(s, -3, 1), false);
    assert.equal(monsterAt(s, 2, 1), s.monsters[0]);
    assert.equal(monsterAt(s, 3, 1), null);
  });

  test('UT-GAM-15 敵を倒したターンは、残りの敵だけが行動する（倒した敵は攻撃しない）', () => {
    const s = makeState(['#####', '#@r.#', '#####']);
    s.monsters[0].hp = 1;
    performAction(s, RIGHT);
    assert.equal(s.player.hp, 30);
  });

  test('UT-GAM-16 updateVisibility は壁の向こうを見せない', () => {
    const s = makeState(['#######', '#@.#..#', '#######']);
    updateVisibility(s);
    const w = s.map.width;
    assert.equal(s.visible[1 * w + 3], 1);
    assert.equal(s.visible[1 * w + 4], 0);
    assert.equal(s.map.tiles[1 * w + 3], TILE_WALL);
  });
});
