// ポイント4 の単体テスト：キャラ（characters.js）、中断データ（save.js）、保存の場所（storage.js）、
// 詰め寄り（monster.js・game.js）、画面の流れ（app.js：キャラ選択、持ち物、つづきから、記録を消す、解放、No.24）、
// ?debug=1（main.js、No.6）、未使用の定数（No.26）。ポイント4 詳細設計 14.1。
import { describe, test, assert } from '../lib/runner.js';
import {
  CHARACTERS, CHARACTER_ORDER, DEFAULT_CHARACTER, getCharacter, createMeta, normalizeMeta, isUnlocked,
  recordStart, recordProgress, META_VERSION,
} from '../../src/js/core/characters.js';
import { statsForLevel } from '../../src/js/core/progression.js';
import { serializeGame, deserializeGame, packBits, unpackBits, RUN_VERSION, SAVED_MESSAGES } from '../../src/js/core/save.js';
import { getBackend, createStorage, META_KEY, RUN_KEY } from '../../src/js/ui/storage.js';
import { createGame, performAction, CLOSE_IN_MESSAGE } from '../../src/js/core/game.js';
import { createRng } from '../../src/js/core/rng.js';
import * as C from '../../src/js/core/constants.js';
import { createApp, shouldContinue, dangerSnapshot } from '../../src/js/ui/app.js';
import { makeState, stepToward } from '../lib/helpers.js';

const WAIT = { type: 'wait' };

/** Map で持つ偽物の localStorage。failSet が true なら書き込みで容量不足の例外 */
function fakeBackend() {
  const m = new Map();
  return {
    map: m,
    failSet: false,
    getItem(k) { return m.has(k) ? m.get(k) : null; },
    setItem(k, v) {
      if (this.failSet) { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; }
      m.set(k, String(v));
    },
    removeItem(k) { m.delete(k); },
  };
}

/** 決まった進め方：階段へ向かう（敵がいれば攻撃）。乗っていれば降りる。n 回 */
function playSteps(state, n) {
  for (let i = 0; i < n && state.status === 'playing'; i++) {
    const p = state.player;
    const st = state.map.stairs;
    if (st && p.x === st.x && p.y === st.y) performAction(state, { type: 'descend' });
    else performAction(state, stepToward(state, st.x, st.y) || WAIT);
  }
}

/** ともしび・持ち物・特技を持たせた場面（makeState はポイント3 の形なので足す） */
function withGear(s, extra = {}) {
  s.charId = 'honoka';
  s.items = [];
  Object.assign(s.player, { lantern: 100, lanternMax: 100, lanternWarned: 0, bag: [], bagSize: 6, skillLeft: 1, buffs: { raise: 0, brace: 0 } }, extra);
  return s;
}

describe('point04', () => {
  // ---- キャラ（詳細設計 3章） ----
  test('UT-P4-01 キャラの表：ほのか（30/6、攻3、灯100、6枠、雫+10）とモッコ（40/6、攻2、灯130、9枠、地下7階で解放）', () => {
    assert.deepEqual([...CHARACTER_ORDER], ['honoka', 'mokko']);
    assert.equal(DEFAULT_CHARACTER, 'honoka');
    const h = CHARACTERS.honoka;
    const m = CHARACTERS.mokko;
    assert.deepEqual([h.hpBase, h.hpPerLevel, h.atkBase, h.defBase, h.lanternMax, h.bagSize, h.lightBonus], [30, 6, 3, 1, 100, 6, 10]);
    assert.deepEqual([m.hpBase, m.hpPerLevel, m.atkBase, m.defBase, m.lanternMax, m.bagSize, m.lightBonus], [40, 6, 2, 1, 130, 9, 0]);
    assert.deepEqual([h.skill.id, h.skill.turns, h.skill.perFloor], ['raiseLantern', 12, 1]);
    assert.deepEqual([m.skill.id, m.skill.turns, m.skill.perFloor], ['brace', 8, 1]);
    assert.equal(h.unlock, null);
    assert.deepEqual([m.unlock.type, m.unlock.floor], ['reachFloor', 7]);
    assert.equal(getCharacter('nobody').id, 'honoka', '知らない id は1人目');
    assert.ok(Object.isFrozen(CHARACTERS) && Object.isFrozen(h));
  });

  test('UT-P4-02 statsForLevel：キャラごとの式で整数（ほのか Lv5 54/7/3、モッコ Lv5 64/6/3）', () => {
    assert.deepEqual(statsForLevel(1, CHARACTERS.honoka), { maxHp: 30, atk: 3, def: 1 });
    assert.deepEqual(statsForLevel(5, CHARACTERS.honoka), { maxHp: 54, atk: 7, def: 3 });
    assert.deepEqual(statsForLevel(1, CHARACTERS.mokko), { maxHp: 40, atk: 2, def: 1 });
    assert.deepEqual(statsForLevel(5, CHARACTERS.mokko), { maxHp: 64, atk: 6, def: 3 });
    const odd = statsForLevel(2, { ...CHARACTERS.honoka, hpPerLevel: 6.5 });
    assert.equal(odd.maxHp, 36, '小数の値を試しても整数');
    const g = createGame(3, { charId: 'mokko' });
    assert.deepEqual([g.player.maxHp, g.player.atk, g.player.lantern, g.player.lanternMax, g.player.bagSize, g.player.skillLeft], [40, 2, 130, 130, 9, 1]);
  });

  test('UT-P4-03 記録：初期値、遊び始め、最高記録、地下7階で解放（newlyUnlocked）', () => {
    const m0 = createMeta();
    assert.equal(m0.v, META_VERSION);
    assert.equal(m0.sound, true);
    assert.deepEqual(m0.unlocked, ['honoka']);
    assert.ok(isUnlocked(m0, 'honoka') && !isUnlocked(m0, 'mokko'));
    const m1 = recordStart(m0, 'honoka');
    assert.equal(m1.records.honoka.plays, 1);
    assert.equal(m0.records.honoka.plays, 0, 'もとの meta は変えない');
    const a = recordProgress(m1, 'honoka', 6, 4);
    assert.deepEqual(a.unlocked, [], '地下6階では解放しない');
    assert.deepEqual([a.meta.records.honoka.bestFloor, a.meta.records.honoka.bestLevel], [6, 4]);
    const b = recordProgress(a.meta, 'honoka', 7, 3);
    assert.deepEqual(b.unlocked, ['mokko']);
    assert.ok(isUnlocked(b.meta, 'mokko'));
    assert.deepEqual(b.meta.newlyUnlocked, ['mokko']);
    assert.equal(b.meta.records.honoka.bestLevel, 4, '最高記録は下がらない');
    assert.deepEqual(recordProgress(b.meta, 'mokko', 9, 5).unlocked, [], '2回は解放しない');
  });

  test('UT-P4-04 normalizeMeta：壊れた値・知らないキャラ・新しい版でも読める項目だけ使い、1人目は必ず使える', () => {
    for (const bad of [null, undefined, 42, 'x', [], { v: 'a' }]) {
      assert.deepEqual(normalizeMeta(bad), createMeta(), `壊れた記録 ${JSON.stringify(bad)}`);
    }
    const m = normalizeMeta({ v: 99, sound: false, unlocked: ['mokko', 'ghost'], lastChar: 'mokko', records: { honoka: { bestFloor: 5, bestLevel: 'x', plays: -1 }, ghost: {} }, newlyUnlocked: ['mokko', 'ghost'] });
    assert.equal(m.sound, false);
    assert.deepEqual(m.unlocked, ['honoka', 'mokko']);
    assert.equal(m.lastChar, 'mokko');
    assert.deepEqual(m.records.honoka, { bestFloor: 5, bestLevel: 0, plays: 0 });
    assert.deepEqual(m.newlyUnlocked, ['mokko']);
    assert.equal(normalizeMeta({ lastChar: 'mokko' }).lastChar, 'honoka', '解放していないキャラは前回のキャラにしない');
  });

  // ---- 中断データ（詳細設計 7章） ----
  test('UT-P4-05 packBits／unpackBits：往復で同じ。長さが合わない・base64 でないなら null', () => {
    const rng = createRng(9);
    const arr = new Uint8Array(1000).map(() => (rng.chance(0.3) ? 1 : 0));
    const text = packBits(arr);
    assert.ok(text.length < 200, `1000 マスが ${text.length} 文字`);
    assert.deepEqual([...unpackBits(text, 1000)], [...arr]);
    assert.equal(unpackBits(text, 2000), null);
    assert.equal(unpackBits('***', 8), null);
  });

  test('UT-P4-06 中断データの往復：JSON を通しても同じ状態になり、続きは中断しなかったときと同じ結果（N-06）', () => {
    const a = createGame(20261213, { charId: 'honoka' });
    playSteps(a, 120);
    a.player.bag.push({ kind: 'sunBerry' });
    const data = JSON.parse(JSON.stringify(serializeGame(a)));
    assert.equal(data.v, RUN_VERSION);
    assert.ok(data.messages.length <= SAVED_MESSAGES);
    assert.equal(data.map, undefined, '地形は入れない');
    const b = deserializeGame(data);
    assert.ok(b, '読める');
    assert.equal(JSON.stringify(serializeGame(b)), JSON.stringify(data), '読み直した状態をもう一度変換すると同じ');
    assert.deepEqual([...b.explored], [...a.explored]);
    assert.deepEqual([...b.visible], [...a.visible]);
    assert.equal(b.restLeft, a.restLeft);
    playSteps(a, 300);
    playSteps(b, 300);
    const strip = (s) => JSON.stringify(serializeGame(s.status === 'playing' ? s : { ...s, status: 'playing' }));
    assert.equal(strip(b), strip(a), '続きの300手が同じ結果');
    assert.equal(b.status, a.status);
    assert.ok(a.floor >= 2, `進んでいる（地下${a.floor}階）`);
  });

  test('UT-P4-07 中断データの大きさは小さい（N-09：1件 8KB 未満）', () => {
    const g = createGame(77, { charId: 'mokko' });
    playSteps(g, 200);
    const size = JSON.stringify(serializeGame(g)).length;
    assert.between(size, 200, 8000, `${size} 文字`);
  });

  test('UT-P4-08 壊れた・版の違う・つじつまの合わない中断データは null（例外を出さない。F-32）', () => {
    const g = createGame(5);
    playSteps(g, 30);
    const good = JSON.parse(JSON.stringify(serializeGame(g)));
    const wall = (() => {
      for (let i = 0; i < g.map.tiles.length; i++) if (g.map.tiles[i] === 0) return { x: i % g.map.width, y: Math.floor(i / g.map.width) };
      return null;
    })();
    const variants = {
      null: null,
      文字: 'abc',
      空: {},
      版が違う: { ...good, v: RUN_VERSION + 1 },
      古い版: { ...good, v: 0 },
      シードが文字: { ...good, seed: '5' },
      キャラが無い: { ...good, charId: 'ghost' },
      倒れたあと: { ...good, status: 'dead' },
      HPが0: { ...good, player: { ...good.player, hp: 0 } },
      HPが最大より大きい: { ...good, player: { ...good.player, hp: 999 } },
      壁の上: { ...good, player: { ...good.player, ...wall } },
      知らないアイテム: { ...good, player: { ...good.player, bag: [{ kind: 'ghost' }] } },
      持ち物が多すぎ: { ...good, player: { ...good.player, bag: Array(7).fill({ kind: 'lightDrop' }) } },
      buffsなし: { ...good, player: { ...good.player, buffs: null } },
      敵の種類が無い: { ...good, monsters: [{ ...good.monsters[0], kind: 'dragon' }] },
      見た範囲が短い: { ...good, explored: packBits(new Uint8Array(8)) },
      休める量が負: { ...good, restLeft: -1 },
      床のアイテムが地図の外: { ...good, items: [{ kind: 'lightDrop', x: -1, y: 0 }] },
    };
    for (const [name, v] of Object.entries(variants)) {
      let r;
      try {
        r = deserializeGame(v);
      } catch (e) {
        throw new Error(`${name}：例外 ${e.message}`);
      }
      assert.equal(r, null, name);
    }
    assert.ok(deserializeGame(good), '正しいデータは読める');
  });

  // ---- 保存の場所（詳細設計 8章） ----
  test('UT-P4-09 storage：記録の往復、中断データの保存と読み直し、倒れたら消す、記録を消す', () => {
    const be = fakeBackend();
    const st = createStorage(be);
    assert.equal(st.available, true);
    assert.deepEqual(st.loadMeta(), createMeta(), '何もなければ初期値');
    assert.equal(st.loadRun(), null);
    const meta = recordProgress(recordStart(createMeta(), 'honoka'), 'honoka', 7, 4).meta;
    meta.sound = false;
    assert.equal(st.saveMeta(meta), true);
    const back = st.loadMeta();
    assert.equal(back.sound, false, '音の設定が残る（F-30）');
    assert.ok(isUnlocked(back, 'mokko'));
    const g = createGame(11);
    playSteps(g, 40);
    assert.equal(st.saveRun(g), true);
    assert.ok(be.getItem(RUN_KEY).length > 0);
    const r = st.loadRun();
    assert.ok(r);
    assert.deepEqual([r.floor, r.turn, r.player.x, r.player.y], [g.floor, g.turn, g.player.x, g.player.y]);
    assert.ok(st.size() > 0 && st.size() < 100000, `合計 ${st.size()} 文字（N-09）`);
    g.status = 'dead';
    assert.equal(st.saveRun(g), false);
    assert.equal(be.getItem(RUN_KEY), null, '遊び終わった状態を保存しようとしたら消す');
    st.saveRun(r);
    st.clearRun();
    assert.equal(be.getItem(RUN_KEY), null);
    st.saveRun(r);
    const fresh = st.clearAll();
    assert.deepEqual(fresh, createMeta());
    assert.equal(be.map.size, 0, '記録を消すと両方消える');
  });

  test('UT-P4-10 storage：壊れた JSON・壊れた中断データは消して null。記録が壊れていても初期値で読める', () => {
    const be = fakeBackend();
    const st = createStorage(be);
    be.setItem(RUN_KEY, '{oops');
    be.setItem(META_KEY, '[[[');
    assert.equal(st.loadRun(), null);
    assert.equal(be.getItem(RUN_KEY), null, '壊れた JSON は消す');
    assert.deepEqual(st.loadMeta(), createMeta());
    be.setItem(RUN_KEY, JSON.stringify({ v: RUN_VERSION, seed: 1 }));
    assert.equal(st.loadRun(), null);
    assert.equal(be.getItem(RUN_KEY), null, '読めない中断データは消す');
  });

  test('UT-P4-11 storage：保存できない環境（localStorage が例外）・容量不足でも止まらない', () => {
    const throwing = {};
    Object.defineProperty(throwing, 'localStorage', { get() { throw new Error('SecurityError'); } });
    assert.equal(getBackend(throwing), null, '使用禁止なら null');
    assert.equal(getBackend({}), null, 'localStorage がなければ null');
    const broken = { localStorage: { setItem() { throw new Error('QuotaExceededError'); }, getItem() { return null; }, removeItem() {} } };
    assert.equal(getBackend(broken), null, '試しの書き込みに失敗すれば null');
    const be = fakeBackend();
    assert.equal(getBackend({ localStorage: be }), be);
    const none = createStorage(null);
    assert.equal(none.available, false);
    assert.deepEqual(none.loadMeta(), createMeta());
    assert.equal(none.saveMeta(createMeta()), false);
    assert.equal(none.saveRun(createGame(1)), false);
    assert.equal(none.loadRun(), null);
    assert.deepEqual(none.clearAll(), createMeta());
    assert.equal(none.size(), 0);
    const full = fakeBackend();
    const st = createStorage(full);
    full.failSet = true;
    assert.equal(st.saveMeta(createMeta()), false);
    assert.equal(st.saveRun(createGame(2)), false);
    assert.equal(st.lastError.name, 'QuotaExceededError', '最後の失敗を覚えている');
    assert.equal(st.saveRun({ status: 'playing', player: {} }), false, '変換できない状態でも例外を出さない');
  });

  // ---- 詰め寄り（詳細設計 2.3） ----
  test('UT-P4-12 詰め寄り：歩けば敵は1歩、待つ・アイテム・特技では2歩。詰め寄った敵が見えていればメッセージ', () => {
    const walk = withGear(makeState(['############', '#.@......r.#', '############']));
    performAction(walk, { type: 'move', dx: -1, dy: 0 });
    assert.equal(walk.monsters[0].x, 8, '歩いたターンは1歩');
    const wait = withGear(makeState(['############', '#.@......r.#', '############']));
    const rw = performAction(wait, WAIT);
    assert.equal(wait.monsters[0].x, 7, '待つと2歩');
    assert.ok(rw.details.some((d) => d.type === 'closeIn'));
    assert.includes(wait.messages.join('\n'), CLOSE_IN_MESSAGE);
    const item = withGear(makeState(['############', '#.@......r.#', '############']), { bag: [{ kind: 'lightDrop' }], lantern: 50 });
    performAction(item, { type: 'useItem', index: 0 });
    assert.equal(item.monsters[0].x, 7, 'アイテムでも2歩');
    const skill = withGear(makeState(['############', '#.@......r.#', '############']));
    performAction(skill, { type: 'skill' });
    assert.equal(skill.monsters[0].x, 7, '特技でも2歩');
    const again = performAction(skill, { type: 'skill' });
    assert.equal(again.acted, false, '2回目の特技はターンを使わない');
    assert.equal(skill.turn, 1);
    assert.equal(skill.monsters[0].x, 7);
  });

  test('UT-P4-13 詰め寄り：追う距離の外・潜っているひそみガニは詰め寄らない。RULES.closeIn が false なら詰め寄らない', () => {
    const far = withGear(makeState(['##############', '#@..........r#', '##############']));
    const x0 = far.monsters[0].x;
    performAction(far, WAIT);
    assert.equal(x0 - far.monsters[0].x <= 1, true, `追う距離（${C.CHASE_DISTANCE}）の外では詰め寄らない`);
    const crab = withGear(makeState(['#########', '#@....c.#', '#########']));
    performAction(crab, WAIT);
    assert.equal(crab.monsters[0].x, 6, '潜っているカニは動かない');
    const off = withGear(makeState(['############', '#.@......r.#', '############']));
    off.rules = { ...C.RULES, closeIn: false };
    performAction(off, WAIT);
    assert.equal(off.monsters[0].x, 8, 'closeIn を切ると1歩');
  });

  test('UT-P4-14 詰め寄り：詰め寄って隣に来た敵は、そのまま攻撃する（踏み込み）', () => {
    const s = withGear(makeState(['########', '#@..r..#', '########']));
    s.player.def = 0;
    const r = performAction(s, WAIT);
    assert.equal(s.monsters[0].x, 2, '2歩で隣');
    assert.ok(r.events.includes('closeIn'));
    assert.ok(r.details.some((d) => d.type === 'hurt'), '隣に来たターンに攻撃した');
    assert.ok(s.player.hp < 30);
  });

  test('UT-P4-15 No.26：未使用の定数 RAT_BASE_HP・RAT_BASE_ATK・RAT_BASE_DEF・REST_RATIO は無い。RULES は凍結', () => {
    for (const k of ['RAT_BASE_HP', 'RAT_BASE_ATK', 'RAT_BASE_DEF', 'REST_RATIO']) assert.equal(C[k], undefined, k);
    assert.ok(Object.isFrozen(C.RULES));
    assert.equal(C.RULES.restRatio, 0.18);
    assert.equal(C.RULES.closeIn, true);
  });

  test('UT-P4-17 rng.getState：その状態から作り直すと、同じ続きの列になる（詳細設計 7.2）', () => {
    const a = createRng(1234);
    for (let i = 0; i < 37; i++) a.next();
    const s = a.getState();
    assert.ok(Number.isInteger(s) && s >= 0 && s < 2 ** 32);
    const b = createRng(s);
    assert.equal(b.getState(), s);
    const ra = Array.from({ length: 20 }, () => a.next());
    const rb = Array.from({ length: 20 }, () => b.next());
    assert.deepEqual(rb, ra);
  });

  // ---- 連続移動の止まる条件（詳細設計 9.4、No.24） ----
  test('UT-P4-16 shouldContinue（No.24）：見えている敵が隣なら止める。待つの長押しは敵が近づく・灯が 30 以下で止める', () => {
    const ok = { acted: true };
    const s = withGear(makeState(['############', '#@.........#', '#.........r#', '############']));
    s.visible = new Uint8Array(s.visible.length).fill(1);
    s.batchStart = s.messageTotal = 0;
    const before = dangerSnapshot(s);
    assert.equal(shouldContinue(ok, s, before, 'right'), true, '遠くに見えている敵は止めない');
    s.monsters[0].x = 2;
    s.monsters[0].y = 1;
    assert.equal(shouldContinue(ok, s, before, 'right'), false, '見えている敵が隣にいたら止める（No.24）');
    s.visible = new Uint8Array(s.visible.length);
    s.visible[1 * 12 + 1] = 1;
    assert.equal(shouldContinue(ok, s, before, 'right'), true, '見えていない敵では止めない');
    s.visible.fill(1);
    s.monsters[0].x = 8;
    s.monsters[0].y = 2;
    assert.equal(shouldContinue(ok, s, before, 'wait'), false, '待つの長押しで敵が近づいたら止める');
    s.monsters[0].x = 10;
    assert.equal(shouldContinue(ok, s, before, 'wait'), true, '近づいていなければ続ける');
    s.player.lantern = C.LANTERN_LOW;
    assert.equal(shouldContinue(ok, s, before, 'wait'), false, '灯が 30 以下なら止める');
    assert.equal(shouldContinue(ok, s, before.ids, 'right'), true, 'ポイント3 の形（Set）も受け付ける');
  });
});

// ---- 画面の流れ（詳細設計 9章）。本物の index.html の body を使う ----
let bodyHtml = null;
async function mountApp(storage, seed = 31) {
  if (bodyHtml === null) {
    const html = await fetch(new URL('../../src/index.html', import.meta.url)).then((r) => r.text());
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script').forEach((s) => s.remove());
    bodyHtml = doc.body.innerHTML;
  }
  const box = document.createElement('div');
  box.innerHTML = bodyHtml;
  document.body.appendChild(box);
  const fakeWin = { addEventListener() {}, performance, requestAnimationFrame: () => 0, cancelAnimationFrame() {} };
  const app = createApp({ doc: document, win: fakeWin, fixedSeed: seed, newSeed: () => 1, audioFactory: () => null, storage });
  return { app, box, $: (id) => box.querySelector(`#${id}`) };
}

describe('point04-app', () => {
  test('UT-P4-20 App：はじめる→キャラ選択（鍵のかかったモッコは選べない）→ほのかで始める→中断データと記録を保存', async () => {
    const be = fakeBackend();
    const { app, box, $ } = await mountApp(createStorage(be));
    try {
      assert.equal(app.screen, 'title');
      assert.equal($('btn-continue').hidden, true, '中断データがなければ［つづきから］は出ない');
      app.handleCommand('newgame');
      assert.equal(app.screen, 'select');
      assert.equal(app.selected, 0);
      assert.includes($('char-card-1').textContent, 'ほのか');
      assert.includes($('char-card-2').textContent, '？？？');
      assert.includes($('char-card-2').textContent, '地下7階');
      app.handleCommand('right');
      assert.equal($('btn-go').disabled, true, '鍵のかかったキャラでは始められない');
      app.handleCommand('confirm');
      assert.equal(app.screen, 'select', '何もしない');
      app.handleCommand('cancel');
      assert.equal(app.screen, 'title', 'Esc でタイトルへ');
      app.handleCommand('newgame');
      app.handleCommand('char1');
      app.handleCommand('confirm');
      assert.equal(app.screen, 'playing');
      assert.equal(app.game.charId, 'honoka');
      assert.equal($('hud-lantern').textContent, '灯 100');
      assert.ok(be.getItem(RUN_KEY), '始めたら中断データがある');
      assert.equal(JSON.parse(be.getItem(META_KEY)).records.honoka.plays, 1);
    } finally {
      box.remove();
    }
  });

  test('UT-P4-21 App：持ち物の画面（I で開く、1 で使う、Esc で閉じる。開くだけではターンを使わない）', async () => {
    const { app, box, $ } = await mountApp(createStorage(fakeBackend()));
    try {
      app.handleCommand('newgame');
      app.handleCommand('confirm');
      const g = app.game;
      g.player.bag.push({ kind: 'lightDrop' }, { kind: 'starSand' });
      g.player.lantern = 20;
      const turn = g.turn;
      app.handleCommand('inventory');
      assert.equal(app.screen, 'inventory');
      assert.equal(g.turn, turn, '開くだけではターンを使わない');
      assert.equal($('inv-title').textContent, '持ち物 2/6');
      assert.includes($('inv-list').textContent, 'ひかりの雫');
      assert.equal($('inv-empty').hidden, true);
      app.handleCommand('item9');
      assert.equal(app.screen, 'inventory', '持っていない番号は何もしない');
      app.handleCommand('item1');
      assert.equal(app.screen, 'playing');
      assert.equal(g.turn, turn + 1, '使うと1ターン');
      assert.equal(g.player.lantern, 20 + 60 - (g.turn % 10 === 0 ? 1 : 0), '雫 50＋灯の心得 10');
      assert.deepEqual(g.player.bag.map((it) => it.kind), ['starSand']);
      app.handleCommand('inventory');
      app.handleCommand('cancel');
      assert.equal(app.screen, 'playing');
      g.player.bag.length = 0;
      app.handleCommand('inventory');
      assert.equal($('inv-empty').hidden, false, '何も持っていない');
      app.handleCommand('inventory');
      assert.equal(app.screen, 'playing', 'I でも閉じる');
    } finally {
      box.remove();
    }
  });

  test('UT-P4-22 App：ページを開き直すと［つづきから］で同じ続きを遊べる。倒れたら中断データは消える（F-31）', async () => {
    const be = fakeBackend();
    const first = await mountApp(createStorage(be));
    let snap;
    try {
      first.app.handleCommand('newgame');
      first.app.handleCommand('confirm');
      for (const c of ['right', 'right', 'down', 'wait', 'left', 'up', 'wait']) first.app.handleCommand(c);
      const g = first.app.game;
      snap = { turn: g.turn, x: g.player.x, y: g.player.y, hp: g.player.hp, lantern: g.player.lantern, seed: g.seed };
    } finally {
      first.box.remove();
    }
    const second = await mountApp(createStorage(be));
    try {
      const { app, $ } = second;
      assert.ok(app.resumable, '中断データを読めた');
      assert.equal($('btn-continue').hidden, false);
      assert.includes($('continue-info').textContent, 'ほのか');
      app.handleCommand('continue');
      assert.equal(app.screen, 'playing');
      const g = app.game;
      assert.deepEqual({ turn: g.turn, x: g.player.x, y: g.player.y, hp: g.player.hp, lantern: g.player.lantern, seed: g.seed }, snap);
      assert.includes(g.messages[g.messages.length - 1], 'つづきから');
      g.player.hp = 0;
      app.handleCommand('wait');
      assert.equal(app.screen, 'gameover');
      assert.equal(be.getItem(RUN_KEY), null, '倒れたら中断データは消える');
      assert.includes($('go-char').textContent, 'ほのか');
      app.handleCommand('choose');
      assert.equal(app.screen, 'select', '［キャラを選ぶ］');
    } finally {
      second.box.remove();
    }
  });

  test('UT-P4-23 App：［記録を消す］は2回押しで確定し、ほかの操作で取り消す。音の設定も初期値に戻る', async () => {
    const be = fakeBackend();
    const { app, box, $ } = await mountApp(createStorage(be));
    try {
      app.handleCommand('sound');
      assert.equal(JSON.parse(be.getItem(META_KEY)).sound, false, '音の設定を保存');
      app.handleCommand('newgame');
      app.handleCommand('confirm');
      app.handleCommand('wait');
      app.game.player.hp = 0;
      app.handleCommand('wait');
      assert.equal(app.screen, 'gameover');
    } finally {
      box.remove();
    }
    const again = await mountApp(createStorage(be));
    try {
      const { app: a, $: q } = again;
      assert.equal(a.audio.enabled, false, '開き直しても音は切のまま（F-30）');
      a.handleCommand('reset');
      assert.equal(q('btn-reset').textContent, 'もう一度押すと消えます');
      a.handleCommand('left');
      assert.equal(q('btn-reset').textContent, '記録を消す', 'ほかの操作で取り消す');
      assert.ok(be.getItem(META_KEY));
      a.handleCommand('reset');
      a.handleCommand('reset');
      assert.equal(be.getItem(META_KEY), null, '記録が消えた');
      assert.equal(a.meta.records.honoka.plays, 0);
      assert.equal(a.audio.enabled, true, '音は初期値（入）');
    } finally {
      again.box.remove();
    }
  });

  test('UT-P4-24 App：地下7階に着くとモッコを解放し、メッセージ・ゲームオーバー・キャラ選択（あたらしい仲間）で知らせる', async () => {
    const be = fakeBackend();
    const { app, box, $ } = await mountApp(createStorage(be));
    try {
      app.handleCommand('newgame');
      app.handleCommand('confirm');
      const g = app.game;
      g.floor = 6;
      g.map.tiles[g.player.y * g.map.width + g.player.x] = C.TILE_STAIRS;
      app.handleCommand('descend');
      assert.equal(app.game.floor, 7);
      assert.ok(isUnlocked(app.meta, 'mokko'));
      assert.ok(JSON.parse(be.getItem(META_KEY)).unlocked.includes('mokko'), '解放を保存');
      assert.includes(app.game.messages.join('\n'), '「モッコ」が仲間になった');
      app.game.player.hp = 0;
      app.handleCommand('wait');
      assert.equal($('go-unlock').hidden, false);
      assert.includes($('go-unlock').textContent, 'モッコ');
      assert.includes($('go-best').textContent, '地下7階');
      app.handleCommand('choose');
      assert.includes($('char-card-2').textContent, 'モッコ');
      assert.includes($('char-card-2').textContent, 'あたらしい仲間');
      app.handleCommand('char2');
      assert.equal($('btn-go').disabled, false);
      app.handleCommand('confirm');
      assert.equal(app.game.charId, 'mokko');
      assert.equal(app.game.player.maxHp, 40);
      assert.deepEqual(app.meta.newlyUnlocked, [], 'そのキャラで遊び始めたら「あたらしい」は消える');
      assert.equal(app.meta.lastChar, 'mokko');
    } finally {
      box.remove();
    }
  });

  test('UT-P4-25 App：保存できない環境でも遊べて、タイトルに注意を出す', async () => {
    const { app, box, $ } = await mountApp(createStorage(null));
    try {
      assert.includes($('save-note').textContent, '保存できません');
      app.handleCommand('newgame');
      app.handleCommand('confirm');
      app.handleCommand('wait');
      assert.equal(app.screen, 'playing');
      assert.equal(app.game.turn, 1);
    } finally {
      box.remove();
    }
  });

  test('UT-P4-26 main.js（No.6）：window.__dotLabyrinth は ?debug=1 のときだけ', async () => {
    const load = (query) => new Promise((resolve) => {
      const f = document.createElement('iframe');
      f.style.cssText = 'position:absolute;left:-9999px;width:400px;height:800px';
      f.src = new URL(`../../src/index.html${query}`, import.meta.url).href;
      f.onload = () => {
        const wait = (n) => {
          let has = null;
          try {
            has = typeof f.contentWindow.__dotLabyrinth;
          } catch (e) {
            has = `読めない：${e.message}`;
          }
          if (has === 'object' || n <= 0) {
            f.remove();
            resolve(has);
          } else setTimeout(() => wait(n - 1), 50);
        };
        wait(40);
      };
      document.body.appendChild(f);
    });
    assert.equal(await load('?debug=1&seed=3'), 'object', '?debug=1 なら公開');
    assert.equal(await load('?seed=3'), 'undefined', 'ふだんは公開しない');
  });
});
