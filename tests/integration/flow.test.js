import { describe, test, assert } from '../lib/runner.js';
import { createGame, performAction, isOnStairs } from '../../src/js/core/game.js';
import { getTile, isWalkableTile } from '../../src/js/core/dungeon.js';
import { stepToward, sameTiles } from '../lib/helpers.js';

const WAIT = { type: 'wait' };
const DESCEND = { type: 'descend' };

/** 階段まで歩いて（途中の敵は体当たりで倒して）降りる。降りられたら true */
function walkDownStairs(g, maxSteps = 600) {
  const floor = g.floor;
  for (let i = 0; i < maxSteps && g.status === 'playing'; i++) {
    if (isOnStairs(g)) {
      performAction(g, DESCEND);
      return g.floor === floor + 1;
    }
    const a = stepToward(g, g.map.stairs.x, g.map.stairs.y);
    if (!a) return false;
    performAction(g, a);
  }
  return false;
}

function checkInvariants(g) {
  const p = g.player;
  assert.ok(isWalkableTile(getTile(g.map, p.x, p.y)), '主人公が壁の中');
  assert.between(p.hp, 0, p.maxHp);
  const keys = new Set([`${p.x},${p.y}`]);
  for (const m of g.monsters) {
    assert.ok(isWalkableTile(getTile(g.map, m.x, m.y)), '敵が壁の中');
    assert.between(m.hp, 1, m.maxHp);
    keys.add(`${m.x},${m.y}`);
  }
  assert.equal(keys.size, g.monsters.length + 1, '同じマスに2体');
  for (let i = 0; i < g.visible.length; i++) if (g.visible[i]) assert.equal(g.explored[i], 1);
  assert.ok(g.visible[p.y * g.map.width + p.x] === 1, '自分のマスが見えない');
}

describe('integration', () => {
  test('IT-01 生成→移動→戦闘→階段→ゲームオーバー→やり直し の一連の流れ', () => {
    const seed = 20261211;
    const g = createGame(seed);
    const firstTiles = g.map.tiles.slice();
    const firstMonsters = g.monsters.map((m) => `${m.x},${m.y}`);
    // 移動
    const a = stepToward(g, g.map.stairs.x, g.map.stairs.y);
    const before = { x: g.player.x, y: g.player.y };
    const r = performAction(g, a);
    assert.ok(r.acted);
    assert.ok(g.player.x !== before.x || g.player.y !== before.y);
    // 戦闘：敵を主人公の隣に置いて体当たりで倒す
    const rat = g.monsters[0];
    const free = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dy]) =>
      isWalkableTile(getTile(g.map, g.player.x + dx, g.player.y + dy)) &&
      !g.monsters.some((m) => m.x === g.player.x + dx && m.y === g.player.y + dy));
    rat.x = g.player.x + free[0];
    rat.y = g.player.y + free[1];
    let hits = 0;
    while (g.monsters.includes(rat) && hits < 10) {
      performAction(g, { type: 'move', dx: free[0], dy: free[1] });
      hits++;
    }
    assert.ok(!g.monsters.includes(rat), '敵を倒せない');
    assert.equal(g.kills, 1);
    // 影ネズミ（HP6）は1回の攻撃（3〜5）では倒れないので、必ず反撃を受けている
    assert.ok(hits >= 2, `攻撃回数 ${hits}`);
    assert.ok(g.player.hp < 30, '反撃を受けていない');
    // 階段で降りる
    g.player.maxHp = 9999; // 階段までの道中で倒れないようにする
    g.player.hp = 9999;
    assert.ok(walkDownStairs(g), '階段で降りられない');
    assert.equal(g.floor, 2);
    assert.ok(!sameTiles(g.map.tiles, firstTiles), '新しい階になっていない');
    // ゲームオーバー
    g.player.maxHp = 30;
    g.player.hp = 1;
    const m = g.monsters[0];
    const dir = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dy]) =>
      isWalkableTile(getTile(g.map, g.player.x + dx, g.player.y + dy)));
    m.x = g.player.x + dir[0];
    m.y = g.player.y + dir[1];
    const rd = performAction(g, WAIT);
    assert.ok(rd.events.includes('dead'));
    assert.equal(g.status, 'dead');
    assert.equal(performAction(g, WAIT).acted, false);
    // やり直し（同じシード）：最初と同じ1階になる
    const g2 = createGame(seed);
    assert.equal(g2.status, 'playing');
    assert.equal(g2.floor, 1);
    assert.equal(g2.player.hp, 30);
    assert.equal(g2.kills, 0);
    assert.ok(sameTiles(g2.map.tiles, firstTiles));
    assert.deepEqual(g2.monsters.map((mm) => `${mm.x},${mm.y}`), firstMonsters);
  });

  test('IT-02 自動で5階まで進み、毎ターン状態の整合が保たれる（10 シード）', () => {
    let reached = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const g = createGame(seed);
      g.player.maxHp = 999; // 整合の確認が目的なので倒れにくくする
      g.player.hp = 999;
      let guard = 0;
      while (g.floor < 5 && g.status === 'playing' && guard < 3000) {
        const a = isOnStairs(g) ? DESCEND : stepToward(g, g.map.stairs.x, g.map.stairs.y);
        assert.ok(a, `シード${seed} 階段への道がない`);
        performAction(g, a);
        checkInvariants(g);
        guard++;
      }
      if (g.floor === 5) reached++;
    }
    assert.equal(reached, 10);
  });

  test('IT-03 N-06：同じシードなら、途中の行動が違っても各階のマップと敵の初期配置が同じ', () => {
    const seed = 4242;
    const a = createGame(seed);
    const b = createGame(seed);
    for (const g of [a, b]) { g.player.maxHp = 9999; g.player.hp = 9999; }
    // b だけ寄り道（待つ 7 回）してから階段へ
    for (let i = 0; i < 7; i++) performAction(b, WAIT);
    for (let f = 1; f <= 3; f++) {
      assert.ok(sameTiles(a.map.tiles, b.map.tiles), `${f}階のマップ`);
      assert.ok(walkDownStairs(a));
      assert.ok(walkDownStairs(b));
      assert.ok(sameTiles(a.map.tiles, b.map.tiles), `${f + 1}階のマップ`);
      assert.deepEqual(a.monsters.map((m) => [m.x, m.y]), b.monsters.map((m) => [m.x, m.y]), `${f + 1}階の敵`);
    }
  });

  test('IT-04 N-06：同じシード・同じ操作なら、戦闘を含む結果まで完全に同じ', () => {
    const run = () => {
      const g = createGame(99);
      for (let i = 0; i < 300 && g.status === 'playing'; i++) {
        const a = isOnStairs(g) ? DESCEND : stepToward(g, g.map.stairs.x, g.map.stairs.y);
        performAction(g, a);
      }
      return JSON.stringify({ f: g.floor, t: g.turn, hp: g.player.hp, k: g.kills, p: [g.player.x, g.player.y], msg: g.messages });
    };
    assert.equal(run(), run());
  });

  test('IT-05 違うシードなら違うダンジョンになる（20 シードで重複なし）', () => {
    const set = new Set();
    for (let s = 1; s <= 20; s++) set.add(Array.from(createGame(s).map.tiles).join(''));
    assert.equal(set.size, 20);
  });

  test('IT-06 N-05・技術ルール：core のソースは DOM・Canvas・ui・Math.random を参照しない', () => {
    // file:// ではモジュールの Worker が使えないため、ソースの文字列を読んで確認する
    const files = ['constants', 'rng', 'dungeon', 'fov', 'combat', 'monster', 'message', 'game'];
    const banned = [/\bdocument\b/, /\bwindow\b/, /getContext/, /HTMLElement/, /Canvas/, /\bnavigator\b/, /localStorage/, /from '\.\.\/ui\//, /Math\.random\s*\(/];
    for (const f of files) {
      const xhr = new XMLHttpRequest();
      xhr.open('GET', new URL(`../../src/js/core/${f}.js`, import.meta.url), false);
      xhr.send();
      const code = xhr.responseText.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      assert.ok(code.length > 50, `${f}.js を読めない`);
      for (const re of banned) assert.ok(!re.test(code), `${f}.js に ${re} がある`);
    }
  });
});
// 1回の操作の処理時間（N-03）は、仮想時間の影響を受けないよう tests/perf.html で測る
