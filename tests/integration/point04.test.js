// ポイント4の結合テスト（詳細設計 14.2）：中断と再開で同じ結果、倒れたら中断データが消える、
// 持ち物・ともしび・特技の残りの保存、解放の流れ、待つ・その場の行動の得が無いこと（局所の比べ）。
import { describe, test, assert, note } from '../lib/runner.js';
import { createGame, performAction, isOnStairs } from '../../src/js/core/game.js';
import { serializeGame } from '../../src/js/core/save.js';
import { createStorage, RUN_KEY, META_KEY } from '../../src/js/ui/storage.js';
import { createApp } from '../../src/js/ui/app.js';
import { isUnlocked } from '../../src/js/core/characters.js';
import { stepToward } from '../lib/helpers.js';

const WAIT = { type: 'wait' };
const DESCEND = { type: 'descend' };
const DIRS = [{ dx: 1, dy: 0 }, { dx: 0, dy: 1 }, { dx: -1, dy: 0 }, { dx: 0, dy: -1 }];

function lcg(seed) {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

function fakeBackend() {
  const m = new Map();
  return { map: m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

/** 操作の列：階段へ向かう・待つ・ランダムに歩く・アイテムを使う・特技を使う・降りる を混ぜる */
function nextAction(g, rnd) {
  const r = rnd();
  if (isOnStairs(g)) return DESCEND;
  if (r < 0.15) return WAIT;
  if (r < 0.2 && g.player.bag.length > 0) return { type: 'useItem', index: Math.floor(rnd() * g.player.bag.length) };
  if (r < 0.23) return { type: 'skill' };
  if (r < 0.7) return stepToward(g, g.map.stairs.x, g.map.stairs.y) || WAIT;
  const d = DIRS[Math.floor(rnd() * 4)];
  return { type: 'move', dx: d.dx, dy: d.dy };
}

function play(g, rnd, n) {
  const log = [];
  for (let i = 0; i < n && g.status === 'playing'; i++) {
    const a = nextAction(g, rnd);
    const res = performAction(g, a);
    log.push(JSON.stringify([a, res.events, g.player.hp, g.player.lantern, g.player.bag.length, g.restLeft]));
  }
  return log;
}

/** 本物の index.html の body で app を作る */
let bodyHtml = null;
async function mount(storage, seed) {
  if (bodyHtml === null) {
    const html = await fetch(new URL('../../src/index.html', import.meta.url)).then((r) => r.text());
    const d = new DOMParser().parseFromString(html, 'text/html');
    d.querySelectorAll('script').forEach((s) => s.remove());
    bodyHtml = d.body.innerHTML;
  }
  const box = document.createElement('div');
  box.innerHTML = bodyHtml;
  document.body.appendChild(box);
  const win = { addEventListener() {}, performance, requestAnimationFrame: () => 0, cancelAnimationFrame() {} };
  const app = createApp({ doc: document, win, fixedSeed: seed, newSeed: () => 1, audioFactory: () => null, storage });
  return { app, box, $: (id) => box.querySelector(`#${id}`) };
}

describe('integration（ポイント4）', () => {
  test('IT-17 F-31・N-06：途中で保存して読み直しても、続きは中断しなかったときと同じ結果（2キャラ×5シード、保存の場所を通す）', () => {
    const lines = [];
    for (const charId of ['honoka', 'mokko']) {
      for (const seed of [1, 2, 3, 4, 5]) {
        const be = fakeBackend();
        const st = createStorage(be);
        const cut = 100 + seed * 37;
        // 中断しない
        const a = createGame(seed, { charId });
        const ra = lcg(seed * 7919);
        play(a, ra, cut);
        // 同じところまで遊んで保存し、読み直して続ける
        const b0 = createGame(seed, { charId });
        const rb = lcg(seed * 7919);
        play(b0, rb, cut);
        if (a.status !== 'playing') {
          lines.push(`${charId}/${seed}：保存の前に倒れた`);
          continue;
        }
        assert.equal(st.saveRun(b0), true);
        const b = st.loadRun();
        assert.ok(b, '読み直せた');
        const logA = play(a, ra, 600);
        const logB = play(b, rb, 600);
        assert.deepEqual(logB, logA, `${charId}/シード${seed}：続きの操作の結果が同じ`);
        assert.equal(JSON.stringify(serializeGame({ ...b, status: 'playing' })), JSON.stringify(serializeGame({ ...a, status: 'playing' })));
        lines.push(`${charId}/${seed}：${cut}手で保存（${be.getItem(RUN_KEY).length}文字）→続き ${logA.length}手が一致（地下${a.floor}階、${a.status}）`);
      }
    }
    note(`IT-17：${lines.join('／')}`);
  });

  test('IT-18 F-31・F-39：持ち物・ともしび・特技の残り・効いている特技・床のアイテム・見た範囲が保存され、倒れたら中断データが消える（app を通す）', async () => {
    const be = fakeBackend();
    const one = await mount(createStorage(be), 4242);
    let snap;
    try {
      const { app } = one;
      app.handleCommand('newgame');
      app.handleCommand('confirm');
      const g = app.game;
      g.player.bag.push({ kind: 'lightDrop' }, { kind: 'sunBerry' });
      g.player.lantern = 33;
      app.handleCommand('skill');
      app.handleCommand('wait');
      snap = JSON.stringify(serializeGame(g));
      assert.equal(g.player.skillLeft, 0);
      assert.ok(g.player.buffs.raise > 0);
    } finally {
      one.box.remove();
    }
    const two = await mount(createStorage(be), 4242);
    try {
      const { app, $ } = two;
      assert.equal(JSON.stringify(serializeGame(app.resumable)), snap, '読み直した状態は保存したときと同じ');
      app.handleCommand('continue');
      const g = app.game;
      assert.deepEqual(g.player.bag.map((i) => i.kind), ['lightDrop', 'sunBerry']);
      assert.equal(g.player.skillLeft, 0, '特技の残り');
      assert.equal($('hud-lantern').textContent, `灯 ${g.player.lantern}`);
      assert.includes($('btn-bag').textContent, '2/6');
      g.player.hp = 0;
      app.handleCommand('wait');
      assert.equal(app.screen, 'gameover');
      assert.equal(be.getItem(RUN_KEY), null, '倒れたら中断データは消える');
      assert.ok(be.getItem(META_KEY), '記録は残る');
    } finally {
      two.box.remove();
    }
    const three = await mount(createStorage(be), 4242);
    try {
      assert.equal(three.app.resumable, null, '開き直しても［つづきから］は出ない');
      assert.equal(three.$('btn-continue').hidden, true);
    } finally {
      three.box.remove();
    }
  });

  test('IT-19 F-36：ほのかで地下7階まで進むとモッコが解放され、開き直してもモッコで始められる（app を通す、実際の階を降りる）', async () => {
    const be = fakeBackend();
    const one = await mount(createStorage(be), 7);
    try {
      const { app } = one;
      app.handleCommand('newgame');
      app.handleCommand('confirm');
      const KEY = { '1,0': 'right', '-1,0': 'left', '0,1': 'down', '0,-1': 'up' };
      let steps = 0;
      while (app.game.floor < 7 && steps < 5000 && app.screen === 'playing') {
        const g = app.game;
        g.player.hp = g.player.maxHp; // 解放の流れを見るテストなので、倒れないようにする
        g.player.lantern = g.player.lanternMax;
        if (isOnStairs(g)) app.handleCommand('descend');
        else {
          const a = stepToward(g, g.map.stairs.x, g.map.stairs.y);
          app.handleCommand(a ? KEY[`${a.dx},${a.dy}`] : 'wait');
        }
        steps++;
      }
      assert.equal(app.game.floor, 7, `地下7階に着いた（${steps}操作）`);
      assert.ok(isUnlocked(app.meta, 'mokko'));
      assert.equal(JSON.parse(be.getItem(META_KEY)).records.honoka.bestFloor, 7);
      note(`IT-19：シード7、${steps}操作で地下7階 → モッコ解放`);
    } finally {
      one.box.remove();
    }
    const two = await mount(createStorage(be), 8);
    try {
      const { app, $ } = two;
      app.handleCommand('newgame');
      assert.includes($('char-card-2').textContent, 'あたらしい仲間');
      app.handleCommand('char2');
      app.handleCommand('confirm');
      assert.equal(app.screen, 'playing');
      assert.equal(app.game.charId, 'mokko');
      assert.equal(app.game.player.lanternMax, 130);
    } finally {
      two.box.remove();
    }
  });

  test('IT-20 F-40・No.18：同じ場面から「その場で1ターン使う」と「歩いて戻る」を比べても、敵との間合いの偶奇は変わらない（影ネズミ、距離 3〜7。8 は歩くと追う距離の外に出るので比べない）', () => {
    // 一直線の通路：主人公の右に影ネズミ。待つ・アイテム・特技・歩く（左へ）で、次のターンの間合いの偶奇を比べる
    const results = [];
    for (let d = 3; d <= 7; d++) {
      const row = `#${'.'.repeat(12)}@${'.'.repeat(d - 1)}r${'.'.repeat(3)}#`;
      const base = () => {
        const g = createGame(1);
        const w = row.length;
        g.map = { width: w, height: 3, tiles: new Uint8Array(w * 3), rooms: [{ x: 1, y: 1, w: w - 2, h: 1 }], start: { x: 13, y: 1 }, stairs: { x: 1, y: 1 } };
        for (let x = 1; x < w - 1; x++) g.map.tiles[w + x] = 1;
        g.player.x = 13;
        g.player.y = 1;
        g.items = [];
        g.monsters = [{ id: 900, kind: 'shadowRat', name: '影ネズミ', x: 13 + d, y: 1, hp: 50, maxHp: 50, atk: 0, def: 0, floor: 1 }];
        g.explored = new Uint8Array(w * 3);
        g.player.bag = [{ kind: 'lightDrop' }];
        return g;
      };
      const gap = (g) => g.monsters[0].x - g.player.x;
      const out = {};
      for (const [name, act] of [['wait', WAIT], ['item', { type: 'useItem', index: 0 }], ['skill', { type: 'skill' }], ['walk', { type: 'move', dx: -1, dy: 0 }]]) {
        const g = base();
        performAction(g, act);
        out[name] = gap(g);
      }
      for (const k of ['wait', 'item', 'skill']) assert.equal(out[k] % 2, out.walk % 2, `距離${d}：${k} と歩くで間合いの偶奇が同じ`);
      results.push(`${d}→待${out.wait}/使${out.item}/技${out.skill}/歩${out.walk}`);
    }
    note(`IT-20：距離→次の間合い ${results.join('、')}`);
  });
});
