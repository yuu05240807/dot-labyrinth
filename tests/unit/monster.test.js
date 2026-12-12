import { describe, test, assert } from '../lib/runner.js';
import {
  ratStats, createMonster, monsterCount, spawnMonsters, distanceMap, monsterAct,
} from '../../src/js/core/monster.js';
import { generateDungeon, getTile, isWalkableTile } from '../../src/js/core/dungeon.js';
import { createRng } from '../../src/js/core/rng.js';
import { CHASE_DISTANCE, TILE_STAIRS } from '../../src/js/core/constants.js';
import { makeState, parseMap } from '../lib/helpers.js';
import { note } from '../lib/runner.js';
import { monsterStats } from '../../src/js/core/bestiary.js';

function distTo(state, m) {
  return Math.abs(m.x - state.player.x) + Math.abs(m.y - state.player.y);
}

describe('monster', () => {
  test('UT-MON-01 影ネズミの能力は階数の式どおり', () => {
    assert.deepEqual(ratStats(1), { hp: 6, atk: 2, def: 0 });
    assert.deepEqual(ratStats(2), { hp: 8, atk: 2, def: 0 });
    assert.deepEqual(ratStats(4), { hp: 12, atk: 3, def: 1 });
    assert.deepEqual(ratStats(7), { hp: 18, atk: 5, def: 2 });
  });

  test('UT-MON-02 createMonster は種類・名前・位置・HP を設定する', () => {
    const m = createMonster(5, 3, 4, 1);
    assert.deepEqual(m, { id: 5, kind: 'shadowRat', name: '影ネズミ', x: 3, y: 4, hp: 6, maxHp: 6, atk: 2, def: 0, floor: 1 });
  });

  test('UT-MON-03 敵の数は min(3＋階数, 10)', () => {
    assert.equal(monsterCount(1), 4);
    assert.equal(monsterCount(3), 6);
    assert.equal(monsterCount(7), 10);
    assert.equal(monsterCount(30), 10);
  });

  test('UT-MON-04 配置：開始の部屋以外の床に置かれ、階段や重なりがない（100 シード）', () => {
    for (let s = 1; s <= 100; s++) {
      const rng = createRng(s);
      const map = generateDungeon(rng);
      const ms = spawnMonsters(map, rng, 1, 1);
      assert.equal(ms.length, 4, `シード${s}`);
      const r0 = map.rooms[0];
      const keys = new Set();
      for (const m of ms) {
        assert.ok(isWalkableTile(getTile(map, m.x, m.y)));
        assert.notEqual(getTile(map, m.x, m.y), TILE_STAIRS);
        const inStart = m.x >= r0.x && m.x < r0.x + r0.w && m.y >= r0.y && m.y < r0.y + r0.h;
        assert.ok(!inStart, '開始の部屋にいる');
        keys.add(`${m.x},${m.y}`);
      }
      assert.equal(keys.size, ms.length);
      assert.deepEqual(ms.map((m) => m.id), [1, 2, 3, 4]);
    }
  });

  test('UT-MON-05 距離マップ：歩数が正しく、壁と最大距離より先は -1', () => {
    const { map } = parseMap([
      '#######',
      '#@....#',
      '###.###',
      '#.....#',
      '#######',
    ]);
    const d = distanceMap(map, 1, 1, 4);
    const at = (x, y) => d[y * map.width + x];
    assert.equal(at(1, 1), 0);
    assert.equal(at(5, 1), 4);
    assert.equal(at(3, 2), 3);
    assert.equal(at(3, 3), 4);
    assert.equal(at(4, 3), -1, '最大距離より先');
    assert.equal(at(0, 0), -1, '壁');
    assert.equal(at(2, 2), -1, '壁');
  });

  test('UT-MON-06 隣り合っていれば主人公を攻撃する', () => {
    const s = makeState([
      '#####',
      '#@r.#',
      '#####',
    ]);
    const dist = distanceMap(s.map, s.player.x, s.player.y, CHASE_DISTANCE);
    const ev = monsterAct(s, s.monsters[0], dist);
    assert.ok(ev.includes('hurt'));
    assert.between(s.player.hp, 27, 29);
    assert.includes(s.messages.join('\n'), '影ネズミの攻撃！');
  });

  test('UT-MON-07 近く（8歩以内）なら近づく', () => {
    const s = makeState([
      '##########',
      '#@.....r.#',
      '##########',
    ]);
    const m = s.monsters[0];
    const before = distTo(s, m);
    const dist = distanceMap(s.map, s.player.x, s.player.y, CHASE_DISTANCE);
    const ev = monsterAct(s, m, dist);
    assert.ok(ev.includes('chase'));
    assert.equal(distTo(s, m), before - 1);
  });

  test('UT-MON-08 壁を回り込んで近づく（距離マップに従う）', () => {
    const s = makeState([
      '#######',
      '#@#r..#',
      '#.#.#.#',
      '#.....#',
      '#######',
    ]);
    const m = s.monsters[0];
    const dist = distanceMap(s.map, s.player.x, s.player.y, CHASE_DISTANCE);
    const before = dist[m.y * s.map.width + m.x];
    monsterAct(s, m, dist);
    assert.equal(dist[m.y * s.map.width + m.x], before - 1);
    assert.deepEqual({ x: m.x, y: m.y }, { x: 3, y: 2 });
  });

  test('UT-MON-09 遠い（8歩より先）なら追いかけない', () => {
    const s = makeState([
      '##############',
      '#@..........r#',
      '##############',
    ]);
    const m = s.monsters[0];
    for (let i = 0; i < 20; i++) {
      const dist = distanceMap(s.map, s.player.x, s.player.y, CHASE_DISTANCE);
      const ev = monsterAct(s, m, dist);
      assert.ok(!ev.includes('chase'));
      assert.ok(distTo(s, m) > CHASE_DISTANCE);
    }
  });

  test('UT-MON-10 ほかの敵がいるマスには入らない', () => {
    const s = makeState([
      '#######',
      '#@.rr.#',
      '#######',
    ]);
    const [a, b] = s.monsters;
    const dist = distanceMap(s.map, s.player.x, s.player.y, CHASE_DISTANCE);
    const evB = monsterAct(s, b, dist);
    assert.ok(evB.includes('stay'));
    assert.deepEqual({ x: b.x, y: b.y }, { x: 4, y: 1 });
    monsterAct(s, a, dist);
    assert.deepEqual({ x: a.x, y: a.y }, { x: 2, y: 1 });
  });

  test('UT-MON-11 うろつきでも壁・主人公・ほかの敵のマスには入らない（500 ターン）', () => {
    const s = makeState([
      '############################',
      '#@#........................#',
      '###..r..r..r...............#',
      '#..........................#',
      '############################',
    ]);
    for (let t = 0; t < 500; t++) {
      const dist = distanceMap(s.map, s.player.x, s.player.y, CHASE_DISTANCE);
      for (const m of s.monsters) monsterAct(s, m, dist);
      const keys = new Set();
      for (const m of s.monsters) {
        assert.ok(isWalkableTile(getTile(s.map, m.x, m.y)));
        assert.ok(!(m.x === s.player.x && m.y === s.player.y));
        keys.add(`${m.x},${m.y}`);
      }
      assert.equal(keys.size, s.monsters.length);
    }
  });

  // ---- ポイント2：新しい敵（詳細設計 4章） ----
  const act = (s, m) => monsterAct(s, m, distanceMap(s.map, s.player.x, s.player.y, CHASE_DISTANCE));

  test('UT-MON-12 createMonster：ひそみガニは眠った状態、苔がめは休みなしで作られる', () => {
    const c = createMonster(7, 2, 3, 2, 'lurkerCrab');
    assert.deepEqual(c, { id: 7, kind: 'lurkerCrab', name: 'ひそみガニ', x: 2, y: 3, hp: 8, maxHp: 8, atk: 3, def: 1, floor: 2, awake: false });
    const t = createMonster(8, 4, 5, 4, 'mossTurtle');
    assert.deepEqual(t, { id: 8, kind: 'mossTurtle', name: '苔がめ', x: 4, y: 5, hp: 18, maxHp: 18, atk: 4, def: 2, floor: 4, rest: false });
  });

  test('UT-MON-13 ひそみガニ：5歩以内でも主人公から見えなければ眠ったまま', () => {
    const s = makeState([
      '####',
      '#@.#',
      '##.#',
      '#c.#',
      '####',
    ], { floor: 2 });
    const c = s.monsters[0];
    const dist = distanceMap(s.map, s.player.x, s.player.y, CHASE_DISTANCE);
    assert.equal(dist[c.y * s.map.width + c.x], 4, 'テストの前提：4歩');
    assert.equal(s.visible[c.y * s.map.width + c.x], 0, 'テストの前提：見えない');
    for (let i = 0; i < 5; i++) assert.deepEqual(act(s, c), ['sleep']);
    assert.equal(c.awake, false);
    assert.deepEqual({ x: c.x, y: c.y }, { x: 1, y: 3 });
  });

  test('UT-MON-14 ひそみガニ：見えていて5歩以内なら目を覚ます（そのターンは動かない）。6歩なら起きない', () => {
    const far = makeState(['#########', '#@.....c#', '#########'], { floor: 2 });
    assert.deepEqual(act(far, far.monsters[0]), ['sleep'], '6歩');
    const s = makeState(['########', '#@....c#', '########'], { floor: 2 });
    const c = s.monsters[0];
    assert.deepEqual(act(s, c), ['wake']);
    assert.equal(c.awake, true);
    assert.equal(c.x, 6, '起きたターンは動かない');
    assert.includes(s.messages.join('\n'), 'ひそみガニが飛び出してきた！');
  });

  test('UT-MON-15 ひそみガニ：目を覚ますと1ターンに2歩進み、隣に着いたら止まり、次のターンに攻撃する', () => {
    const s = makeState(['########', '#@....c#', '########'], { floor: 2 });
    const c = s.monsters[0];
    c.awake = true;
    assert.deepEqual(act(s, c), ['chase']);
    assert.equal(c.x, 4, '2歩進む（6→4）');
    assert.deepEqual(act(s, c), ['chase']);
    assert.equal(c.x, 2, '2歩進んで隣に着く（4→2）');
    assert.equal(s.player.hp, 30, '着いたターンは攻撃しない');
    const s2 = makeState(['#######', '#@.c..#', '#######'], { floor: 2 });
    s2.monsters[0].awake = true;
    act(s2, s2.monsters[0]);
    assert.equal(s2.monsters[0].x, 2, '1歩で隣に着いたらそこで止まる');
    assert.equal(s2.player.hp, 30);
    assert.ok(act(s, c).includes('hurt'), '隣なら攻撃');
    assert.ok(s.player.hp < 30);
  });

  test('UT-MON-16 ひそみガニ：眠っていても隣なら目を覚ますだけ（攻撃はしない）', () => {
    const s = makeState(['#####', '#@c.#', '#####'], { floor: 2 });
    assert.deepEqual(act(s, s.monsters[0]), ['wake']);
    assert.equal(s.player.hp, 30);
    assert.ok(act(s, s.monsters[0]).includes('hurt'));
  });

  test('UT-MON-17 ひそみガニ：主人公が遠く（8歩より先）なら、その場で再び身をひそめる', () => {
    const s = makeState(['#############', '#@.........c#', '#############'], { floor: 2 });
    const c = s.monsters[0];
    c.awake = true;
    assert.deepEqual(act(s, c), ['hide']);
    assert.equal(c.awake, false);
    assert.equal(c.x, 11);
  });

  test('UT-MON-18 苔がめ：2ターンに1回だけ歩き、隣に着いたら毎ターン噛みつく', () => {
    const s = makeState(['########', '#@....k#', '########'], { floor: 4 });
    const t = s.monsters[0];
    const log = [];
    for (let i = 0; i < 7; i++) { log.push(act(s, t)[0]); }
    assert.deepEqual(log, ['chase', 'rest', 'chase', 'rest', 'chase', 'rest', 'chase']);
    assert.equal(t.x, 2, '7ターンで4歩（6→2）');
    for (let i = 0; i < 3; i++) assert.ok(act(s, t).includes('hurt'), `${i + 1}回目の噛みつき`);
    assert.ok(s.player.hp <= 30 - 3 * 3, `3回噛まれている HP${s.player.hp}`);
  });

  test('UT-MON-19 苔がめ：遠ければうろつかずに止まっている', () => {
    const s = makeState(['##############', '#@..........k#', '##############'], { floor: 4 });
    const t = s.monsters[0];
    for (let i = 0; i < 30; i++) assert.deepEqual(act(s, t), ['stay']);
    assert.equal(t.x, 12);
  });

  test('UT-MON-20 ひそみガニと苔がめの行動（攻撃以外）は乱数を使わない', () => {
    const s = makeState(['############', '#@...c....k#', '############'], { floor: 4 });
    const ref = createRng(s.seed);
    for (let i = 0; i < 6; i++) {
      for (const m of s.monsters) {
        if (Math.abs(m.x - s.player.x) + Math.abs(m.y - s.player.y) === 1) break;
        act(s, m);
      }
    }
    assert.equal(s.rng.next(), ref.next(), 'ゲームの乱数が進んでいない');
  });

  test('UT-MON-21 配置の種類：1階は影ネズミだけ、2階に苔がめは出ず、5階には3種類とも出る（各100シード）', () => {
    const counts = {};
    for (const f of [1, 2, 5]) {
      const c = { shadowRat: 0, lurkerCrab: 0, mossTurtle: 0 };
      for (let s = 1; s <= 100; s++) {
        const rng = createRng(s);
        const map = generateDungeon(rng);
        for (const m of spawnMonsters(map, rng, f, 1)) {
          c[m.kind]++;
          assert.equal(m.floor, f);
          assert.equal(m.maxHp, monsterStats(m.kind, f).hp);
        }
      }
      counts[f] = c;
    }
    assert.equal(counts[1].lurkerCrab + counts[1].mossTurtle, 0, '1階に新しい敵');
    assert.ok(counts[2].lurkerCrab > 0, '2階にひそみガニがいない');
    assert.equal(counts[2].mossTurtle, 0, '2階に苔がめ');
    assert.ok(counts[5].shadowRat > 0 && counts[5].lurkerCrab > 0 && counts[5].mossTurtle > 0, '5階に3種類そろわない');
    assert.ok(counts[5].shadowRat < counts[5].lurkerCrab, '5階はひそみガニのほうが多い');
    note(`UT-MON-21：${[1, 2, 5].map((f) => `${f}階 影ネズミ${counts[f].shadowRat} ひそみガニ${counts[f].lurkerCrab} 苔がめ${counts[f].mossTurtle}`).join('／')}`);
  });
  // ---- ポイント3：踏み込み（詳細設計 2.4）と details ----
  const actCtx = (s, m, ctx) => monsterAct(s, m, distanceMap(s.map, s.player.x, s.player.y, CHASE_DISTANCE), ctx);

  test('UT-MON-22 踏み込み：影ネズミは待ったターンに近づいて隣に着くと、そのまま攻撃する', () => {
    const s = makeState(['######', '#@.r.#', '######']);
    const details = [];
    const ev = actCtx(s, s.monsters[0], { waited: true, details });
    assert.deepEqual(ev, ['chase', 'lunge', 'hurt']);
    assert.equal(s.monsters[0].x, 2);
    assert.ok(s.player.hp < 30);
    assert.includes(s.messages[s.messages.length - 1], '影ネズミの踏み込み！あなたは ');
    assert.equal(details.length, 1);
    const d = details[0];
    assert.deepEqual([d.type, d.sourceId, d.kind, d.lunge, d.damage], ['hurt', s.monsters[0].id, 'shadowRat', true, 30 - s.player.hp]);
    assert.deepEqual([d.from, d.at], [{ x: 2, y: 1 }, { x: 1, y: 1 }]);
  });

  test('UT-MON-23 踏み込み：待たないターン（waited false）と ctx なしでは、着いたターンに攻撃しない', () => {
    for (const ctx of [{ waited: false, details: [] }, undefined]) {
      const s = makeState(['######', '#@.r.#', '######']);
      const ev = actCtx(s, s.monsters[0], ctx);
      assert.deepEqual(ev, ['chase']);
      assert.equal(s.player.hp, 30);
      if (ctx) assert.deepEqual(ctx.details, []);
    }
  });

  test('UT-MON-24 踏み込み：ひそみガニは2歩進んで隣に着くと攻撃する。目を覚ましたターンは動かず攻撃しない', () => {
    const s = makeState(['#######', '#@...c#', '#######'], { floor: 2 });
    const c = s.monsters[0];
    const details = [];
    assert.deepEqual(actCtx(s, c, { waited: true, details }), ['wake']);
    assert.equal(s.player.hp, 30, '目を覚ましたターンは攻撃しない');
    assert.deepEqual(details.map((d) => d.type), ['wake']);
    assert.deepEqual([details[0].sourceId, details[0].kind, details[0].at], [c.id, 'lurkerCrab', { x: 5, y: 1 }]);
    assert.deepEqual(actCtx(s, c, { waited: true, details }), ['chase']);
    assert.equal(c.x, 3, '2歩進んでもまだ隣ではない');
    const ev = actCtx(s, c, { waited: true, details });
    assert.deepEqual(ev, ['chase', 'lunge', 'hurt']);
    assert.equal(c.x, 2);
    assert.includes(s.messages.join('\n'), 'ひそみガニの踏み込み！');
  });

  test('UT-MON-25 踏み込み：苔がめは歩いたターンだけ。休むターンは攻撃しない。隣からは今までどおり「攻撃」', () => {
    const s = makeState(['#####', '#@.k#', '#####'], { floor: 4 });
    const t = s.monsters[0];
    const details = [];
    assert.deepEqual(actCtx(s, t, { waited: true, details }), ['chase', 'lunge', 'hurt']);
    const hp1 = s.player.hp;
    assert.ok(hp1 < 30);
    const ev = actCtx(s, t, { waited: true, details });
    assert.deepEqual(ev, ['hurt'], '隣からは普通の攻撃');
    assert.equal(details[1].lunge, false);
    assert.includes(s.messages[s.messages.length - 1], '苔がめの攻撃！');
    const s2 = makeState(['######', '#@..k#', '######'], { floor: 4 });
    const t2 = s2.monsters[0];
    actCtx(s2, t2, { waited: true, details: [] });
    assert.equal(t2.x, 3);
    assert.deepEqual(actCtx(s2, t2, { waited: true, details: [] }), ['rest'], '休むターン');
    assert.equal(s2.player.hp, 30);
  });

  test('UT-MON-26 踏み込みで HP が0になると playerKilled が付き、倒れたメッセージが出る', () => {
    const s = makeState(['######', '#@.r.#', '######']);
    s.player.hp = 1;
    const ev = actCtx(s, s.monsters[0], { waited: true, details: [] });
    assert.deepEqual(ev, ['chase', 'lunge', 'hurt', 'playerKilled']);
    assert.equal(s.messages[s.messages.length - 1], 'あなたは倒れた……');
  });

  test('UT-MON-27 遠くをうろつく影ネズミは、待ったターンでも踏み込まない', () => {
    const row = '#@' + '.'.repeat(CHASE_DISTANCE + 1) + 'r#';
    const wall = '#'.repeat(row.length);
    const s = makeState([wall, row, wall]);
    for (let i = 0; i < 20; i++) {
      const ev = actCtx(s, s.monsters[0], { waited: true, details: [] });
      assert.ok(!ev.includes('lunge'));
      if (distTo(s, s.monsters[0]) <= CHASE_DISTANCE) break;
    }
  });
});
