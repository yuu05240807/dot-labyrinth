import { describe, test, assert, note } from '../lib/runner.js';
import { levelForExp, statsForLevel } from '../../src/js/core/progression.js';
import { expForKill } from '../../src/js/core/bestiary.js';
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
    if (m.kind === 'lurkerCrab') m.awake = true; // 眠っているひそみガニは攻撃しないため起こしておく（ポイント2）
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

  // ---- IT-06（ポイント2で見直し。指摘 No.8、詳細設計 9章） ----
  test('IT-06 N-05・技術ルール：core の全ファイル（ディレクトリの一覧＋import のたどり）が DOM・Canvas・ui・Math.random を参照しない', () => {
    const coreDir = new URL('../../src/js/core/', import.meta.url);
    const read = (url) => {
      const xhr = new XMLHttpRequest();
      xhr.open('GET', url, false);
      xhr.send();
      return xhr.responseText;
    };
    // 1. ディレクトリの一覧（file:// では Chromium 系が addRow(...) の一覧ページを返す）
    const listed = new Set();
    let listingOk = false;
    const walk = (dirUrl) => {
      let html = '';
      try { html = read(dirUrl.href); } catch { return; }
      const rows = [...html.matchAll(/addRow\("([^"]+)","([^"]+)",(\d)/g)];
      if (rows.length > 0) listingOk = true;
      for (const [, name, href, isDir] of rows) {
        if (name === '..') continue;
        const u = new URL(href, dirUrl);
        if (isDir === '1') walk(new URL(`${u.href.replace(/\/?$/, '/')}`));
        else if (name.endsWith('.js')) listed.add(u.href);
      }
    };
    walk(coreDir);
    // 2. game.js と save.js から import をたどる
    const traced = new Set();
    const outside = [];
    // ポイント4：save.js は game.js から読まれない（ui/storage.js が読む）ので、たどりの出発点に加える
    const queue = [new URL('game.js', coreDir).href, new URL('save.js', coreDir).href];
    const importRe = /(?:import|export)\s+(?:[^'";]*?\sfrom\s+)?['"](\.{1,2}\/[^'"]+)['"]/g;
    while (queue.length > 0) {
      const href = queue.shift();
      if (traced.has(href)) continue;
      traced.add(href);
      for (const [, spec] of read(href).matchAll(importRe)) {
        const dep = new URL(spec, href).href;
        if (!dep.startsWith(coreDir.href)) outside.push(`${href.slice(coreDir.href.length)} → ${spec}`);
        else queue.push(dep);
      }
    }
    assert.deepEqual(outside, [], 'core の外を import している');
    if (listingOk) {
      for (const href of traced) assert.ok(listed.has(href), `一覧にないファイルを読み込んでいる ${href}`);
    } else {
      note('IT-06：ディレクトリの一覧を取得できなかったため、import のたどりだけで対象を決めた');
    }
    // 3. 対象＝和集合。4. 禁止の言葉を調べる
    const targets = [...new Set([...listed, ...traced])].sort();
    assert.ok(targets.length >= 10, `対象が少ない ${targets.length}`);
    const banned = [/\bdocument\b/, /\bwindow\b/, /getContext/, /HTMLElement/, /Canvas/, /\bnavigator\b/, /localStorage/, /from '\.\.\/ui\//, /Math\.random\s*\(/];
    for (const href of targets) {
      const name = href.slice(coreDir.href.length);
      const code = read(href).replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      assert.ok(code.length > 50, `${name} を読めない`);
      for (const re of banned) assert.ok(!re.test(code), `${name} に ${re} がある`);
    }
    // 5. 対象のファイル名を記録する
    const names = targets.map((h) => h.slice(coreDir.href.length));
    const notTraced = names.filter((n) => !traced.has(new URL(n, coreDir).href));
    note(`IT-06：一覧 ${listingOk ? listed.size : '取得できず'}件、import のたどり ${traced.size}件、対象 ${names.length}件（${names.join('、')}）${notTraced.length ? `。game.js から読まれないファイル：${notTraced.join('、')}` : ''}`);
  });

  test('IT-06b IT-06 の確認方法そのものが働く（禁止の言葉と、ui への import を見つけられる）', () => {
    const banned = [/\bdocument\b/, /\bwindow\b/, /getContext/, /from '\.\.\/ui\//, /Math\.random\s*\(/];
    const bad = ["const c = document.createElement('canvas');", "import { x } from '../ui/app.js';", 'const r = Math.random();'];
    for (const code of bad) assert.ok(banned.some((re) => re.test(code)), code);
    const importRe = /(?:import|export)\s+(?:[^'";]*?\sfrom\s+)?['"](\.{1,2}\/[^'"]+)['"]/g;
    const sample = "import { a } from './a.js';\nimport './b.js';\nexport { c } from '../ui/c.js';\nimport {\n  d,\n} from './d.js';";
    assert.deepEqual([...sample.matchAll(importRe)].map((m) => m[1]), ['./a.js', './b.js', '../ui/c.js', './d.js']);
  });

  // ---- ポイント2：成長と新しい敵の流れ ----
  /** 階の敵を（たどり着ける限り）倒しに行く。倒した敵の [種類, 階] を返す */
  function huntFloor(g, killed, maxSteps = 3000) {
    for (let i = 0; i < maxSteps && g.status === 'playing' && g.monsters.length > 0; i++) {
      const before = new Map(g.monsters.map((m) => [m, { kind: m.kind, floor: m.floor }]));
      let a = null;
      for (const m of g.monsters) { a = stepToward(g, m.x, m.y); if (a) break; }
      if (!a) break;
      performAction(g, a);
      for (const [m, info] of before) if (!g.monsters.includes(m) && m.hp === 0) killed.push(info);
      checkInvariants(g);
      checkGrowth(g);
    }
  }

  function checkGrowth(g) {
    const p = g.player;
    assert.equal(p.level, levelForExp(p.exp), 'レベルと経験値が合わない');
    const s = statsForLevel(p.level);
    assert.equal(p.atk, s.atk, '攻撃力がレベルと合わない');
    assert.equal(p.def, s.def, '防御力がレベルと合わない');
  }

  test('IT-07 F-15〜F-19 敵を倒して経験値を得てレベルが上がり、深い階で新しい敵と戦う（5シード、5階まで）', () => {
    const summary = [];
    const kindsAll = new Set();
    for (let seed = 1; seed <= 5; seed++) {
      const g = createGame(seed);
      g.player.maxHp = 9999;
      g.player.hp = 9999;
      const killed = [];
      let levelups = 0;
      while (g.floor <= 5 && g.status === 'playing') {
        const floorKinds = new Set(g.monsters.map((m) => m.kind));
        if (g.floor === 1) assert.deepEqual([...floorKinds], ['shadowRat'], '1階は影ネズミだけ');
        if (g.floor === 2) assert.ok(!floorKinds.has('mossTurtle'), '2階に苔がめ');
        huntFloor(g, killed);
        if (g.floor === 5) break;
        const startFloor = g.floor;
        let guard = 0;
        while (g.floor === startFloor && guard++ < 2000) {
          const a = isOnStairs(g) ? DESCEND : stepToward(g, g.map.stairs.x, g.map.stairs.y);
          const r = performAction(g, a);
          levelups += r.events.filter((e) => e === 'levelup').length;
        }
        assert.equal(g.floor, startFloor + 1, `シード${seed} ${startFloor}階から降りられない`);
      }
      const expected = killed.reduce((sum, k) => sum + expForKill(k.kind, k.floor), 0);
      assert.equal(g.player.exp, expected, `シード${seed} 経験値の合計`);
      assert.equal(g.kills, killed.length);
      assert.ok(g.player.level >= 5, `シード${seed} 5階までにレベル5以上（実際 ${g.player.level}）`);
      killed.forEach((k) => kindsAll.add(k.kind));
      const by = (kind) => killed.filter((k) => k.kind === kind).length;
      summary.push(`シード${seed}：Lv${g.player.level} EXP${g.player.exp} 影ネズミ${by('shadowRat')} ひそみガニ${by('lurkerCrab')} 苔がめ${by('mossTurtle')}`);
    }
    assert.deepEqual([...kindsAll].sort(), ['lurkerCrab', 'mossTurtle', 'shadowRat'], '3種類すべてと戦っている');
    note(`IT-07：${summary.join('／')}`);
  });

  test('IT-08 F-20 レベルが上がった後に倒れてやり直すと、レベル1・経験値0から同じ1階で始まる', () => {
    const seed = 31;
    const g = createGame(seed);
    const firstTiles = g.map.tiles.slice();
    g.player.maxHp = 9999;
    g.player.hp = 9999;
    huntFloor(g, []);
    assert.ok(g.player.level >= 2, `1階の敵を倒してレベル2以上（実際 ${g.player.level}、EXP ${g.player.exp}）`);
    g.player.hp = 0;
    const r = performAction(g, WAIT);
    assert.ok(r.events.includes('dead'));
    const g2 = createGame(seed);
    assert.deepEqual([g2.player.level, g2.player.exp, g2.player.hp, g2.player.maxHp, g2.player.atk, g2.player.def], [1, 0, 30, 30, 3, 1]);
    assert.equal(g2.floor, 1);
    assert.ok(sameTiles(g2.map.tiles, firstTiles));
  });

  test('IT-09 N-06：同じシードなら、途中の行動が違っても各階の敵の種類・位置が同じ（1〜6階）', () => {
    for (const seed of [4242, 20261211]) {
      const a = createGame(seed);
      const b = createGame(seed);
      for (const g of [a, b]) { g.player.maxHp = 9999; g.player.hp = 9999; }
      const sig = (g) => g.monsters.map((m) => `${m.kind}@${m.x},${m.y}`).join(' ');
      assert.equal(sig(a), sig(b), '1階の初期配置');
      for (let i = 0; i < 5; i++) performAction(b, WAIT);
      huntFloor(b, []); // b だけ1階の敵を倒しに行く（ゲームの乱数の進み方が変わる）
      for (let f = 2; f <= 6; f++) {
        assert.ok(walkDownStairs(a), `${f}階へ（a）`);
        assert.ok(walkDownStairs(b), `${f}階へ（b）`);
        assert.equal(a.floor, f);
        assert.ok(sameTiles(a.map.tiles, b.map.tiles), `${f}階のマップ`);
        assert.equal(sig(a), sig(b), `シード${seed} ${f}階の敵の種類と位置`);
      }
    }
  });
});
// 1回の操作の処理時間（N-03）は、仮想時間の影響を受けないよう tests/perf.html で測る
