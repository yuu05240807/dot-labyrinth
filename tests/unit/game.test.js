import { describe, test, assert } from '../lib/runner.js';
import {
  createGame, performAction, isOnStairs, monsterAt, isWalkable, addMessage, updateVisibility, levelUpMessage,
} from '../../src/js/core/game.js';
import { TILE_WALL, MAX_MESSAGES } from '../../src/js/core/constants.js';
import { monsterStats } from '../../src/js/core/bestiary.js';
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
    // ポイント2：2階はひそみガニも出るため、種類ごとの2階の HP と比べる
    for (const m of s.monsters) assert.equal(m.maxHp, monsterStats(m.kind, 2).hp, `2階の${m.name}の HP`);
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

  // ---- ポイント2：成長と新しい敵（詳細設計 5章） ----
  test('UT-GAM-17 F-15 敵を倒すと経験値を得て、メッセージで知らせる', () => {
    const s = makeState(['######', '#@r..#', '######']);
    s.monsters[0].hp = 1;
    const r = performAction(s, RIGHT);
    assert.ok(r.events.includes('kill') && r.events.includes('exp'));
    assert.ok(!r.events.includes('levelup'));
    assert.equal(s.player.exp, 3);
    assert.equal(s.player.level, 1);
    assert.includes(s.messages.join('\n'), '影ネズミを倒した。経験値を 3 得た。');
  });

  test('UT-GAM-18 F-16 経験値がたまるとレベルが上がり、能力が上がり、メッセージが出る', () => {
    const s = makeState(['######', '#@r..#', '######']);
    s.player.exp = 9;
    s.player.hp = 20;
    s.monsters[0].hp = 1;
    const r = performAction(s, RIGHT);
    assert.ok(r.events.includes('levelup'));
    assert.equal(s.player.level, 2);
    assert.equal(s.player.exp, 12);
    assert.equal(s.player.maxHp, 35);
    assert.equal(s.player.hp, 25);
    assert.equal(s.player.atk, 4);
    assert.equal(s.messages[s.messages.length - 1], 'レベル2に上がった！ 最大HP+5 攻撃力+1');
    assert.equal(levelUpMessage({ level: 3, maxHp: 5, atk: 1, def: 1 }), 'レベル3に上がった！ 最大HP+5 攻撃力+1 防御力+1');
  });

  test('UT-GAM-19 F-15 経験値は敵の種類と、その敵が出た階で決まる', () => {
    const s = makeState(['######', '#@c..#', '######'], { floor: 4 });
    s.monsters[0].hp = 1;
    performAction(s, RIGHT);
    assert.equal(s.player.exp, 12, '4階のひそみガニは 6＋2×3');
    const t = makeState(['######', '#@k..#', '######'], { floor: 3 });
    t.monsters[0].hp = 1;
    performAction(t, RIGHT);
    assert.equal(t.player.exp, 14, '3階の苔がめは 10＋2×2');
  });

  test('UT-GAM-20 眠っているひそみガニは、殴られて生き残ると目を覚まし、同じターンに反撃する', () => {
    const s = makeState(['######', '#@c..#', '######'], { floor: 2 });
    const c = s.monsters[0];
    c.hp = 99;
    c.maxHp = 99;
    const r = performAction(s, RIGHT);
    assert.equal(c.awake, true);
    assert.ok(r.events.includes('hurt'));
  });

  test('UT-GAM-21 ひそみガニは、主人公が動いた後の位置から見えるかで目を覚ます', () => {
    const s = makeState([
      '#######',
      '#@#...#',
      '#.#.c.#',
      '#.....#',
      '#######',
    ], { floor: 2 });
    const c = s.monsters[0];
    const r1 = performAction(s, DOWN);
    assert.ok(r1.events.includes('sleep'), `1歩目は見えない ${r1.events}`);
    const r2 = performAction(s, DOWN);
    assert.ok(r2.events.includes('wake'), `2歩目で見えて起きる ${r2.events}`);
    assert.equal(c.awake, true);
    assert.equal(s.visible[c.y * s.map.width + c.x], 1);
  });

  test('UT-GAM-22 F-20 やり直し（createGame）でレベルと経験値は初期の値に戻る', () => {
    const g = createGame(5);
    g.player.exp = 500;
    g.player.level = 9;
    g.player.maxHp = 70;
    g.status = 'dead';
    const g2 = createGame(5);
    assert.deepEqual(
      { level: g2.player.level, exp: g2.player.exp, hp: g2.player.hp, maxHp: g2.player.maxHp, atk: g2.player.atk, def: g2.player.def },
      { level: 1, exp: 0, hp: 30, maxHp: 30, atk: 3, def: 1 },
    );
  });
});
