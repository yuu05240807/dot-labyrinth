// ポイント3の結合テスト（詳細設計 10章）：粘り、出来事から演出・効果音へ、画面とのつながり、やり直し、同じ結果（N-06）
import { describe, test, assert, note } from '../lib/runner.js';
import { createGame, performAction, isOnStairs, batchMessages } from '../../src/js/core/game.js';
import { restCapFor } from '../../src/js/core/rest.js';
import { createEffects, FX_MAX_MS } from '../../src/js/ui/effects.js';
import { soundsFor, MAX_SOUNDS_PER_ACTION } from '../../src/js/ui/audio.js';
import { createApp } from '../../src/js/ui/app.js';
import { REPEAT_DELAY_MS, REPEAT_INTERVAL_MS } from '../../src/js/ui/input.js';
import { stepToward } from '../lib/helpers.js';

const WAIT = { type: 'wait' };
const DESCEND = { type: 'descend' };
const DIRS = [{ dx: 1, dy: 0 }, { dx: 0, dy: 1 }, { dx: -1, dy: 0 }, { dx: 0, dy: -1 }];

/** シード付きの小さな乱数（テストの操作列を作るため。Math.random は使わない） */
function lcg(seed) {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

/** 操作の列を作る：移動・待つ・（階段の上なら）降りる を混ぜる */
function playScript(g, rnd, n) {
  const log = [];
  for (let i = 0; i < n && g.status === 'playing'; i++) {
    let a;
    const r = rnd();
    if (isOnStairs(g)) a = DESCEND;
    else if (r < 0.25) a = WAIT;
    else if (r < 0.6) a = stepToward(g, g.map.stairs.x, g.map.stairs.y) || WAIT;
    else { const d = DIRS[Math.floor(rnd() * 4)]; a = { type: 'move', dx: d.dx, dy: d.dy }; }
    const res = performAction(g, a);
    log.push(JSON.stringify([a, res.events, res.details, g.player.hp, g.restLeft]));
  }
  return log;
}

/** 偽の window：EventTarget とタイマーを手で進められる */
function fakeWindow() {
  const target = new EventTarget();
  let now = 0;
  let id = 1;
  const pending = new Map();
  const win = {
    addEventListener: (...a) => target.addEventListener(...a),
    dispatchEvent: (e) => target.dispatchEvent(e),
    setTimeout: (f, ms) => { const k = id++; pending.set(k, { f, at: now + ms, k }); return k; },
    clearTimeout: (k) => pending.delete(k),
    performance: { now: () => now },
    advance(ms) {
      const end = now + ms;
      for (;;) {
        let next = null;
        for (const p of pending.values()) if (p.at <= end && (!next || p.at < next.at)) next = p;
        if (!next) break;
        pending.delete(next.k);
        now = next.at;
        next.f();
      }
      now = end;
    },
    pendingCount: () => pending.size,
  };
  return win;
}

function gameDom() {
  const box = document.createElement('div');
  box.innerHTML = `
    <section id="screen-title"><div id="title-art"></div><p id="title-seed"></p><button id="btn-sound-title" data-cmd="sound"></button></section>
    <section id="screen-game" hidden>
      <span id="hud-floor"></span><span id="hud-hp"></span><div id="hud-hpbar"></div><span id="hud-rest"></span>
      <span id="hud-level"></span><span id="hud-exp"></span><div id="hud-expbar"></div><button id="btn-sound-game" data-cmd="sound"></button>
      <canvas id="map"></canvas><div class="messages-box"><ul id="messages"></ul></div>
      <button id="btn-descend" data-cmd="descend"></button><button id="btn-right" data-cmd="right"></button>
      <div id="screen-gameover" hidden><dd id="go-floor"></dd><dd id="go-level"></dd><dd id="go-kills"></dd><dd id="go-turns"></dd><dd id="go-seed"></dd></div>
    </section>`;
  document.body.appendChild(box);
  return box;
}

describe('integration', () => {
  test('IT-10 F-21・No.14：同じ階にとどまり続けても、HP は休める量までしか戻らず、経験値もレベルも増えない。ともしびが尽きると HP が減っていく（5シード、3000ターン）', () => {
    const lines = [];
    for (const seed of [1, 2, 3, 4, 5]) {
      // (a) ともしびを満たし続けても（ひかりの雫を無限に持っていても）、戻るのは休める量まで
      const g = createGame(seed);
      // 敵を倒し切った状態を作る（倒し切ったあとに粘っても強くならないことを見る）
      g.monsters = [];
      g.items = [];
      g.player.hp = 5;
      const cap = restCapFor(g.player.maxHp);
      const exp0 = g.player.exp;
      let restLimit = 0;
      for (let i = 0; i < 3000; i++) {
        g.player.lantern = g.player.lanternMax;
        const r = performAction(g, WAIT);
        if (r.events.includes('restLimit')) restLimit++;
      }
      assert.equal(g.player.hp, 5 + cap, `シード${seed}：戻ったのは休める量（${cap}）まで`);
      assert.equal(g.player.exp, exp0);
      assert.equal(g.player.level, 1);
      assert.equal(restLimit, 1, '使い切った知らせは1回');
      assert.equal(g.monsters.length, 0, '敵は新しく出てこない');
      // (b) ふつうに待ち続けると、ともしびが尽き、暗闇の冷たさで倒れる（ポイント4）
      const h = createGame(seed);
      h.monsters = [];
      h.items = [];
      let darkAt = -1;
      for (let i = 0; i < 3000 && h.status === 'playing'; i++) {
        performAction(h, WAIT);
        if (darkAt < 0 && h.player.lantern === 0) darkAt = h.turn;
      }
      assert.ok(darkAt > 0, 'ともしびが尽きた');
      assert.equal(h.status, 'dead', '待ち続けると倒れる');
      assert.equal(h.killer, '暗闇');
      lines.push(`シード${seed}：HP 5→${g.player.hp}（休める量 ${cap}）、待ち続けると ${darkAt} ターンで灯が消え ${h.turn} ターンで倒れた`);
    }
    note(`IT-10：${lines.join('／')}`);
  });

  test('IT-11 F-22・No.18：敵がいる階で待ち続けると、近づいてきた敵に踏み込まれ、待つだけで一方的には勝てない（20シード）', () => {
    let lunges = 0;
    let firstStrikeByPlayer = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const g = createGame(seed);
      for (let i = 0; i < 400 && g.status === 'playing'; i++) {
        const r = performAction(g, WAIT);
        if (r.events.includes('lunge')) lunges++;
        if (r.events.includes('attack')) firstStrikeByPlayer++;
      }
    }
    assert.ok(lunges > 0, `踏み込みが起きた（${lunges}回）`);
    assert.equal(firstStrikeByPlayer, 0, '待つだけでは主人公は攻撃しない');
    note(`IT-11：20シード×最大400ターン待ち続けて、踏み込み ${lunges}回`);
  });

  test('IT-12 F-27・F-28：実際のゲームの出来事から作る演出は 150 ms で終わり、効果音は1回の操作で3つまで（10シード、各300操作）', () => {
    const fx = createEffects();
    let actions = 0;
    let withFx = 0;
    let maxSounds = 0;
    const kinds = new Set();
    for (let seed = 1; seed <= 10; seed++) {
      const g = createGame(seed);
      const rnd = lcg(seed);
      for (let i = 0; i < 300 && g.status === 'playing'; i++) {
        const a = isOnStairs(g) ? DESCEND : (rnd() < 0.3 ? WAIT : (stepToward(g, g.map.stairs.x, g.map.stairs.y) || WAIT));
        const r = performAction(g, a);
        actions++;
        fx.clear();
        fx.start(r.details, 1000);
        if (fx.count() > 0) withFx++;
        assert.ok(!fx.active(1000 + FX_MAX_MS), '150 ms で終わる');
        const names = soundsFor(r.details);
        maxSounds = Math.max(maxSounds, names.length);
        assert.ok(names.length <= MAX_SOUNDS_PER_ACTION);
        for (const d of r.details) kinds.add(d.type);
      }
    }
    assert.ok(withFx > 0, '演出の出る操作があった');
    for (const k of ['move', 'hit', 'hurt', 'kill', 'descend']) assert.ok(kinds.has(k), `出来事 ${k} が起きた`);
    note(`IT-12：${actions}操作、演出あり ${withFx}操作、1回の効果音の最大 ${maxSounds}、出来事 ${[...kinds].sort().join(' ')}`);
  });

  test('IT-13 N-06：同じシード・同じ操作なら、踏み込み・休める量・降りるとひと息を含めて結果が完全に同じ（5シード、600操作）', () => {
    for (const seed of [11, 22, 33, 44, 55]) {
      const a = createGame(seed);
      const b = createGame(seed);
      const la = playScript(a, lcg(seed), 600);
      const lb = playScript(b, lcg(seed), 600);
      assert.equal(la.length, lb.length);
      assert.equal(la.join('\n'), lb.join('\n'), `シード${seed}：操作ごとの出来事・HP・休める量`);
      assert.equal(a.messages.join('\n'), b.messages.join('\n'));
      assert.equal(JSON.stringify([a.floor, a.turn, a.player, a.restLeft, a.kills]), JSON.stringify([b.floor, b.turn, b.player, b.restLeft, b.kills]));
    }
  });

  test('IT-14 画面：1回の操作で5件以上の文が出ても、メッセージ欄にすべて出る。HUD に休める量が出る', () => {
    const box = gameDom();
    const win = fakeWindow();
    try {
      const app = createApp({ doc: document, win, fixedSeed: 9, newSeed: () => 1, audioFactory: () => null });
      app.handleCommand('confirm');
      app.handleCommand('confirm'); // ポイント4：タイトル → キャラ選択 → 開始
      const g = app.game;
      // 隣に影ネズミ（HP1）、まわりに3匹。倒してレベルが上がり、3匹から攻撃される
      const { x, y } = g.player;
      const free = DIRS.filter((d) => g.map.tiles[(y + d.dy) * g.map.width + x + d.dx] !== 0);
      assert.ok(free.length >= 2, 'テストの前提：開始位置のまわりに床が2つ以上');
      g.monsters = free.map((d, i) => ({ id: 100 + i, kind: 'shadowRat', name: '影ネズミ', x: x + d.dx, y: y + d.dy, hp: i === 0 ? 1 : 30, maxHp: 30, atk: 1, def: 0, floor: 1 }));
      g.player.exp = 9;
      const d0 = free[0];
      const cmd = d0.dx === 1 ? 'right' : d0.dx === -1 ? 'left' : d0.dy === 1 ? 'down' : 'up';
      app.handleCommand(cmd);
      const batch = batchMessages(g);
      const lis = [...document.getElementById('messages').children];
      assert.ok(batch.length >= 4, `その操作の文 ${batch.length}件`);
      assert.deepEqual(lis.map((li) => li.textContent).slice(-batch.length), batch, 'その操作の文がすべて欄にある');
      assert.ok(lis.slice(-batch.length).every((li) => li.classList.contains('now')));
      assert.equal(lis[lis.length - 1].classList.contains('latest'), true);
      assert.includes(document.getElementById('hud-rest').textContent, '休 ');
      note(`IT-14：1回の操作で ${batch.length}件の文（${batch.join(' / ')}）`);
    } finally {
      box.remove();
    }
  });

  test('IT-15 F-26・M-4：キーの押しっぱなしで続けて歩き、壁・文・新しい敵で止まる（app と input の組み合わせ、偽のタイマー）', () => {
    const box = gameDom();
    const win = fakeWindow();
    try {
      const app = createApp({ doc: document, win, fixedSeed: 9, newSeed: () => 1, audioFactory: () => null });
      win.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      win.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }));
      assert.equal(app.screen, 'select', 'ポイント4：Enter でキャラ選択へ');
      win.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      assert.equal(app.screen, 'playing');
      win.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }));
      const g = app.game;
      g.monsters = [];
      // いちばん長く歩ける方向へ押しっぱなし：壁（または階段）に着くまで歩いて止まる
      const KEYS = { '1,0': 'ArrowRight', '0,1': 'ArrowDown', '-1,0': 'ArrowLeft', '0,-1': 'ArrowUp' };
      const runLen = (d) => {
        let k = 0;
        while (g.map.tiles[(g.player.y + d.dy * (k + 1)) * g.map.width + g.player.x + d.dx * (k + 1)] !== 0) k++;
        return k;
      };
      const best = DIRS.reduce((a, d) => (runLen(d) > runLen(a) ? d : a));
      const steps = runLen(best);
      const key = KEYS[`${best.dx},${best.dy}`];
      const x0 = g.player.x;
      const y0 = g.player.y;
      const turn0 = g.turn;
      win.dispatchEvent(new KeyboardEvent('keydown', { key }));
      win.advance(REPEAT_DELAY_MS + REPEAT_INTERVAL_MS * 60);
      const walked = g.turn - turn0;
      const onStairs = isOnStairs(g);
      if (!onStairs) {
        assert.equal(walked, steps, '壁に着くまで歩いた');
        assert.deepEqual([g.player.x, g.player.y], [x0 + best.dx * steps, y0 + best.dy * steps], '壁の手前で止まった');
      } else {
        assert.ok(walked >= 1 && walked <= steps, '階段に乗ったところで止まった');
      }
      assert.ok(steps >= 3, `テストの前提：3歩以上歩ける（${steps}）`);
      assert.equal(win.pendingCount(), 0, '止まったら繰り返しの予約は残らない');
      win.dispatchEvent(new KeyboardEvent('keyup', { key }));
      note(`IT-15：押しっぱなしで ${walked} 歩（壁まで ${steps} 歩${onStairs ? '、階段で停止' : ''}）`);
      // OS のキーリピートは無視される
      const t1 = g.turn;
      win.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
      for (let i = 0; i < 10; i++) win.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', repeat: true }));
      assert.equal(g.turn, t1 + 1, 'リピートのイベントでは進まない');
      win.advance(REPEAT_DELAY_MS + REPEAT_INTERVAL_MS * 2);
      assert.equal(g.turn, t1 + 4, '待つも 180 ms 後から 100 ms ごとに続く');
      win.dispatchEvent(new KeyboardEvent('keyup', { key: ' ' }));
      // 新しい敵が見えたら止まる：見える位置に敵を置いて待つを押しっぱなしにする
      const near = DIRS.map((d) => ({ x: g.player.x + d.dx * 2, y: g.player.y + d.dy * 2 }))
        .find((p) => g.map.tiles[p.y * g.map.width + p.x] !== 0 && g.visible[p.y * g.map.width + p.x]);
      if (near) {
        g.visible = new Uint8Array(g.visible.length); // 操作の前は見えていないことにする
        g.monsters = [{ id: 300, kind: 'mossTurtle', name: '苔がめ', x: near.x, y: near.y, hp: 50, maxHp: 50, atk: 0, def: 0, floor: 1, rest: true }];
        const t2 = g.turn;
        win.dispatchEvent(new KeyboardEvent('keydown', { key: '.' }));
        win.advance(REPEAT_DELAY_MS + REPEAT_INTERVAL_MS * 10);
        assert.equal(g.turn, t2 + 1, '新しい敵が見えたので1回で止まる');
        win.dispatchEvent(new KeyboardEvent('keyup', { key: '.' }));
        note('IT-15：新しい敵が見えたときに1回で止まることも確かめた');
      } else {
        note('IT-15：新しい敵の確認は、置ける場所がなく行わなかった');
      }
    } finally {
      box.remove();
    }
  });

  test('IT-16 F-20：やり直すと、休める量・演出・その操作の文が初期の状態になり、音の設定は保たれる', () => {
    const box = gameDom();
    const win = fakeWindow();
    try {
      const app = createApp({ doc: document, win, fixedSeed: 9, newSeed: () => 1, audioFactory: () => null });
      app.handleCommand('confirm');
      app.handleCommand('confirm'); // ポイント4：タイトル → キャラ選択 → 開始
      app.handleCommand('sound');
      const g = app.game;
      g.restLeft = 0;
      g.player.hp = 0;
      app.handleCommand('wait');
      assert.equal(app.screen, 'gameover');
      assert.equal(app.handleCommand('wait'), false, 'ゲームオーバー画面では待つで始まらない');
      assert.equal(app.screen, 'gameover');
      app.handleCommand('confirm');
      const n = app.game;
      assert.notEqual(n, g);
      assert.equal(n.restLeft, restCapFor(n.player.maxHp));
      assert.equal(n.player.level, 1);
      assert.equal(app.effectsActive(), false);
      assert.equal(app.audio.enabled, false, '音の設定（切）はやり直しても保たれる');
      assert.equal(document.getElementById('btn-sound-game').textContent, '♪切');
      assert.equal(document.getElementById('hud-rest').textContent, `休 ${n.restLeft}`);
    } finally {
      box.remove();
    }
  });
});
