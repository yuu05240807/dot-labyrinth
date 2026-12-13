// 入力（src/js/ui/input.js）の単体テスト。ポイント3 詳細設計 4章、10章。
// 実時間のタイマーは使わず、偽物のタイマーで時刻を手で進める。
import { describe, test, assert } from '../lib/runner.js';
import {
  REPEAT_DELAY_MS, REPEAT_INTERVAL_MS, REPEATABLE,
  keyToCommand, commandToAction, createRepeater, bindInput, UNLOCK_EVENTS, itemIndex,
} from '../../src/js/ui/input.js';
import { createAudio } from '../../src/js/ui/audio.js';

/** 偽物のタイマー。advance(ms) で時刻を進め、期限の来た関数を時刻の順に呼ぶ */
function fakeTimers() {
  let now = 0;
  let nextId = 1;
  const pending = new Map();
  const api = {
    get now() { return now; },
    set(f, ms) {
      const id = nextId++;
      pending.set(id, { f, at: now + ms, id });
      return id;
    },
    clear(id) {
      pending.delete(id);
    },
    count() {
      return pending.size;
    },
    advance(ms) {
      const end = now + ms;
      for (;;) {
        let next = null;
        for (const p of pending.values()) {
          if (p.at <= end && (!next || p.at < next.at || (p.at === next.at && p.id < next.id))) next = p;
        }
        if (!next) break;
        pending.delete(next.id);
        now = next.at;
        next.f();
      }
      now = end;
    },
  };
  api.setTimeout = (f, ms) => api.set(f, ms);
  api.clearTimeout = (id) => api.clear(id);
  return api;
}

/** onCommand の記録係。result は返す値（関数なら呼んで決める） */
function recorder(result = true) {
  const calls = [];
  const fn = (c) => {
    calls.push(c);
    return typeof result === 'function' ? result(c, calls.length) : result;
  };
  return { calls, fn };
}

function makeRepeater(result = true) {
  const timers = fakeTimers();
  const rec = recorder(result);
  const rep = createRepeater({ onCommand: rec.fn, setTimer: (f, ms) => timers.set(f, ms), clearTimer: (id) => timers.clear(id) });
  return { timers, rec, rep };
}

// ---- bindInput 用の道具 ----

function keyEvent(type, key, init = {}) {
  return new KeyboardEvent(type, { key, bubbles: true, cancelable: true, ...init });
}

function pointerEvent(type, init = {}) {
  const opts = { bubbles: true, cancelable: true, button: 0, pointerId: 1, pointerType: 'touch', ...init };
  if (typeof PointerEvent === 'function') return new PointerEvent(type, opts);
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, 'button', { value: opts.button });
  return e;
}

function clickEvent() {
  return new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
}

/** 偽の win（EventTarget）と、[data-cmd] ボタンの入った root を作って bindInput する */
function setup(result = true) {
  const win = new EventTarget();
  const root = document.createElement('div');
  for (const cmd of ['up', 'down', 'left', 'right', 'wait', 'descend', 'sound']) {
    const b = document.createElement('button');
    b.dataset.cmd = cmd;
    b.textContent = cmd;
    root.appendChild(b);
  }
  const timers = fakeTimers();
  const rec = recorder(result);
  const rep = bindInput(win, root, rec.fn, { setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout });
  const btn = (cmd) => root.querySelector(`[data-cmd="${cmd}"]`);
  return { win, root, timers, rec, rep, btn };
}

describe('input', () => {
  // ---------------- 定数・キーの対応 ----------------

  test('UT-INP-01 定数：REPEAT_DELAY_MS 180、REPEAT_INTERVAL_MS 100、REPEATABLE は up/down/left/right/wait', () => {
    assert.equal(REPEAT_DELAY_MS, 180);
    assert.equal(REPEAT_INTERVAL_MS, 100);
    assert.deepEqual([...REPEATABLE].sort(), ['down', 'left', 'right', 'up', 'wait']);
    for (const c of ['descend', 'confirm', 'sound']) assert.ok(!REPEATABLE.has(c), `${c} は繰り返さない`);
  });

  test('UT-INP-02 KEY_MAP の既存の対応（ポイント1）が変わっていない', () => {
    const table = {
      ArrowUp: 'up', w: 'up', W: 'up',
      ArrowDown: 'down', s: 'down', S: 'down',
      ArrowLeft: 'left', a: 'left', A: 'left',
      ArrowRight: 'right', d: 'right', D: 'right',
      ' ': 'wait', '.': 'wait',
      '>': 'descend',
      Enter: 'confirm',
    };
    for (const [k, v] of Object.entries(table)) assert.equal(keyToCommand(k), v, `キー ${JSON.stringify(k)}`);
    for (const k of ['x', 'Tab', 'toString', 'constructor', '', '0']) assert.equal(keyToCommand(k), null, `キー ${JSON.stringify(k)}`);
    assert.deepEqual(commandToAction('up'), { type: 'move', dx: 0, dy: -1 });
    assert.deepEqual(commandToAction('down'), { type: 'move', dx: 0, dy: 1 });
    assert.deepEqual(commandToAction('left'), { type: 'move', dx: -1, dy: 0 });
    assert.deepEqual(commandToAction('right'), { type: 'move', dx: 1, dy: 0 });
    assert.deepEqual(commandToAction('wait'), { type: 'wait' });
    assert.deepEqual(commandToAction('descend'), { type: 'descend' });
    assert.deepEqual(commandToAction('confirm'), { type: 'descend' });
  });

  test('UT-INP-03 M キー：m/M → \'sound\'、commandToAction(\'sound\') は null', () => {
    assert.equal(keyToCommand('m'), 'sound');
    assert.equal(keyToCommand('M'), 'sound');
    assert.equal(commandToAction('sound'), null);
  });

  // ---------------- Repeater ----------------

  test('UT-INP-04 Repeater：押した瞬間に1回だけ動く（タイマーを進めるまで2回目はない）', () => {
    const { rec, rep } = makeRepeater();
    rep.press('key:up', 'up');
    assert.deepEqual(rec.calls, ['up']);
    assert.ok(rep.isRepeating(), '繰り返しの予約がある');
  });

  test('UT-INP-05 Repeater：180 ms 後に2回目、そのあと 100 ms ごと', () => {
    const { timers, rec, rep } = makeRepeater();
    rep.press('key:right', 'right');
    timers.advance(179);
    assert.equal(rec.calls.length, 1, '179 ms ではまだ1回');
    timers.advance(1);
    assert.equal(rec.calls.length, 2, '180 ms で2回目');
    timers.advance(99);
    assert.equal(rec.calls.length, 2, '279 ms ではまだ2回');
    timers.advance(1);
    assert.equal(rec.calls.length, 3, '280 ms で3回目');
    timers.advance(100);
    assert.equal(rec.calls.length, 4, '380 ms で4回目');
    timers.advance(300);
    assert.equal(rec.calls.length, 7, '680 ms で7回目');
    assert.ok(rec.calls.every((c) => c === 'right'), 'すべて right');
  });

  test('UT-INP-06 Repeater：離すと止まる（ほかの source の release では止まらない）', () => {
    const { timers, rec, rep } = makeRepeater();
    rep.press('key:up', 'up');
    timers.advance(180);
    assert.equal(rec.calls.length, 2);
    rep.release('btn:up');
    timers.advance(100);
    assert.equal(rec.calls.length, 3, '別の source の release では止まらない');
    rep.release('key:up');
    assert.ok(!rep.isRepeating(), '離したら予約なし');
    assert.equal(timers.count(), 0, 'タイマーが残っていない');
    timers.advance(1000);
    assert.equal(rec.calls.length, 3, '離したあとは動かない');
    // 押す前に離しても何も起きない
    const r2 = makeRepeater();
    r2.rep.release('key:up');
    assert.equal(r2.rec.calls.length, 0);
  });

  test('UT-INP-07 Repeater：onCommand が最初に false を返すと繰り返さない（離して押し直すと再開）', () => {
    let answer = false;
    const { timers, rec, rep } = makeRepeater(() => answer);
    rep.press('key:up', 'up');
    assert.equal(rec.calls.length, 1);
    assert.ok(!rep.isRepeating(), 'false なら予約しない');
    assert.equal(rep.heldCommand(), 'up', 'held は残す');
    timers.advance(1000);
    assert.equal(rec.calls.length, 1, '押したままでも再開しない');
    rep.release('key:up');
    answer = true;
    rep.press('key:up', 'up');
    timers.advance(180);
    assert.equal(rec.calls.length, 3, '押し直すと再開');
  });

  test('UT-INP-08 Repeater：繰り返しの途中で onCommand が false を返すとそこで止まる', () => {
    // 3回目（2回目の繰り返し）で false
    const { timers, rec, rep } = makeRepeater((c, n) => n < 3);
    rep.press('key:left', 'left');
    timers.advance(180);
    assert.equal(rec.calls.length, 2);
    timers.advance(100);
    assert.equal(rec.calls.length, 3, '3回目は呼ばれる');
    assert.ok(!rep.isRepeating(), 'false のあとは予約しない');
    timers.advance(1000);
    assert.equal(rec.calls.length, 3, 'そのあとは動かない');
  });

  test('UT-INP-09 Repeater：繰り返さないコマンドは1回だけ（held は変えない）', () => {
    const { timers, rec, rep } = makeRepeater();
    for (const c of ['descend', 'confirm', 'sound']) {
      rep.press(`key:${c}`, c);
    }
    assert.deepEqual(rec.calls, ['descend', 'confirm', 'sound']);
    assert.ok(!rep.isRepeating(), '予約しない');
    timers.advance(1000);
    assert.equal(rec.calls.length, 3, '押したままでも1回だけ');
    // 方向キーを押しっぱなしの間に押しても、held は変わらず、繰り返しは続く
    rep.press('key:up', 'up');
    rep.press('key:descend', 'descend');
    assert.equal(rep.heldCommand(), 'up', 'held は up のまま');
    timers.advance(180);
    assert.deepEqual(rec.calls.slice(3), ['up', 'descend', 'up']);
  });

  test('UT-INP-10 Repeater：別の方向を押すと前の繰り返しをやめて新しい方向に切り替わる、stop() で止まる', () => {
    const { timers, rec, rep } = makeRepeater();
    rep.press('key:up', 'up');
    timers.advance(100);
    rep.press('key:left', 'left');
    assert.equal(timers.count(), 1, '予約は1つだけ');
    timers.advance(180);
    assert.deepEqual(rec.calls, ['up', 'left', 'left'], '180 ms 後は left だけ');
    rep.stop();
    assert.ok(!rep.isRepeating());
    assert.equal(rep.heldCommand(), null);
    timers.advance(1000);
    assert.equal(rec.calls.length, 3, 'stop のあとは動かない');
  });

  // ---------------- bindInput：キー ----------------

  test('UT-INP-11 bindInput：keydown で1回動き、preventDefault する', () => {
    const { win, rec, rep } = setup();
    const e = keyEvent('keydown', 'ArrowUp');
    win.dispatchEvent(e);
    assert.deepEqual(rec.calls, ['up']);
    assert.ok(e.defaultPrevented, 'preventDefault された');
    assert.ok(rep && typeof rep.press === 'function', 'Repeater を返す');
  });

  test('UT-INP-12 bindInput：OS のキーリピート（e.repeat が true）は無視する', () => {
    const { win, timers, rec } = setup();
    win.dispatchEvent(keyEvent('keydown', 'ArrowDown'));
    for (let i = 0; i < 5; i++) {
      const e = keyEvent('keydown', 'ArrowDown', { repeat: true });
      win.dispatchEvent(e);
      assert.ok(e.defaultPrevented, 'リピートでも preventDefault はする');
    }
    assert.equal(rec.calls.length, 1, 'リピートのイベントでは動かない');
    timers.advance(179);
    assert.equal(rec.calls.length, 1, '自前の繰り返しの時刻まで動かない');
    timers.advance(1);
    assert.equal(rec.calls.length, 2, '180 ms で自前の繰り返し');
  });

  test('UT-INP-13 bindInput：押しっぱなしで繰り返し、keyup で止まる', () => {
    const { win, timers, rec } = setup();
    win.dispatchEvent(keyEvent('keydown', 'd'));
    timers.advance(380);
    assert.deepEqual(rec.calls, ['right', 'right', 'right', 'right']);
    win.dispatchEvent(keyEvent('keyup', 'd'));
    timers.advance(1000);
    assert.equal(rec.calls.length, 4, 'keyup のあとは動かない');
    // 同じコマンドの別のキー（ArrowRight と d）の keyup でも止まる（source は 'key:'＋command）
    win.dispatchEvent(keyEvent('keydown', 'ArrowRight'));
    win.dispatchEvent(keyEvent('keyup', 'D'));
    timers.advance(1000);
    assert.equal(rec.calls.length, 5);
  });

  test('UT-INP-14 bindInput：win の blur で止まる', () => {
    const { win, timers, rec } = setup();
    win.dispatchEvent(keyEvent('keydown', ' '));
    timers.advance(180);
    assert.equal(rec.calls.length, 2);
    win.dispatchEvent(new Event('blur'));
    timers.advance(1000);
    assert.equal(rec.calls.length, 2, 'blur のあとは動かない');
    assert.equal(timers.count(), 0);
  });

  test('UT-INP-15 bindInput：Ctrl・Alt・Meta つきと、対応のないキーは無視（preventDefault もしない）', () => {
    const { win, rec } = setup();
    for (const mod of ['ctrlKey', 'altKey', 'metaKey']) {
      const e = keyEvent('keydown', 'w', { [mod]: true });
      win.dispatchEvent(e);
      assert.ok(!e.defaultPrevented, `${mod} つきは preventDefault しない`);
    }
    const e2 = keyEvent('keydown', 'x');
    win.dispatchEvent(e2);
    assert.ok(!e2.defaultPrevented, '対応のないキーは preventDefault しない');
    assert.equal(rec.calls.length, 0);
  });

  test('UT-INP-16 bindInput：M キーで \'sound\' が1回（押しっぱなしでも繰り返さない）', () => {
    const { win, timers, rec } = setup();
    const e = keyEvent('keydown', 'm');
    win.dispatchEvent(e);
    assert.ok(e.defaultPrevented);
    timers.advance(1000);
    win.dispatchEvent(keyEvent('keyup', 'm'));
    win.dispatchEvent(keyEvent('keydown', 'M'));
    timers.advance(1000);
    assert.deepEqual(rec.calls, ['sound', 'sound']);
  });

  // ---------------- bindInput：画面のボタン ----------------

  test('UT-INP-17 bindInput：ボタンは pointerdown で動き（preventDefault）、押しっぱなしで繰り返し、pointerup で止まる', () => {
    const { timers, rec, btn } = setup();
    const e = pointerEvent('pointerdown');
    btn('left').dispatchEvent(e);
    assert.deepEqual(rec.calls, ['left'], 'pointerdown の瞬間に1回');
    assert.ok(e.defaultPrevented, 'pointerdown を preventDefault');
    timers.advance(280);
    assert.equal(rec.calls.length, 3, '180 ms、280 ms で繰り返し');
    btn('left').dispatchEvent(pointerEvent('pointerup'));
    timers.advance(1000);
    assert.equal(rec.calls.length, 3, 'pointerup のあとは動かない');
  });

  test('UT-INP-18 bindInput：pointercancel・pointerleave でも止まる', () => {
    for (const type of ['pointercancel', 'pointerleave']) {
      const { timers, rec, btn } = setup();
      btn('up').dispatchEvent(pointerEvent('pointerdown'));
      timers.advance(180);
      btn('up').dispatchEvent(pointerEvent(type));
      timers.advance(1000);
      assert.equal(rec.calls.length, 2, `${type} で止まる`);
    }
  });

  test('UT-INP-19 bindInput：pointerdown のあとの click は二重に処理しない', () => {
    const { rec, btn } = setup();
    btn('wait').dispatchEvent(pointerEvent('pointerdown'));
    btn('wait').dispatchEvent(pointerEvent('pointerup'));
    const c = clickEvent();
    btn('wait').dispatchEvent(c);
    assert.deepEqual(rec.calls, ['wait'], 'pointerdown の1回だけ');
    // 繰り返さないコマンドのボタンでも同じ
    btn('descend').dispatchEvent(pointerEvent('pointerdown'));
    btn('descend').dispatchEvent(pointerEvent('pointerup'));
    btn('descend').dispatchEvent(clickEvent());
    assert.deepEqual(rec.calls, ['wait', 'descend']);
    // 印は click で消えるので、そのあとの pointer なしの click は1回動く
    btn('descend').dispatchEvent(clickEvent());
    assert.deepEqual(rec.calls, ['wait', 'descend', 'descend']);
  });

  test('UT-INP-20 bindInput：pointer なしの click（キーボード操作・プログラム）は1回ずつ動く', () => {
    const { timers, rec, btn } = setup();
    btn('up').dispatchEvent(clickEvent());
    assert.deepEqual(rec.calls, ['up']);
    timers.advance(1000);
    assert.equal(rec.calls.length, 1, 'click では繰り返さない');
    btn('up').dispatchEvent(clickEvent());
    btn('sound').dispatchEvent(clickEvent());
    assert.deepEqual(rec.calls, ['up', 'up', 'sound']);
  });

  test('UT-INP-21 bindInput：contextmenu を止める（defaultPrevented）、mousedown も止める', () => {
    const { rec, btn } = setup();
    const cm = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    btn('up').dispatchEvent(cm);
    assert.ok(cm.defaultPrevented, 'contextmenu が止められた');
    const md = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    btn('up').dispatchEvent(md);
    assert.ok(md.defaultPrevented, 'mousedown が止められた');
    assert.equal(rec.calls.length, 0, 'どちらでも動かない');
  });

  test('UT-INP-22 bindInput：timers を省略すると win の setTimeout/clearTimeout を使う', () => {
    const timers = fakeTimers();
    const target = new EventTarget();
    const win = {
      addEventListener: (...a) => target.addEventListener(...a),
      setTimeout: timers.setTimeout,
      clearTimeout: timers.clearTimeout,
    };
    const root = document.createElement('div');
    const rec = recorder(true);
    bindInput(win, root, rec.fn);
    target.dispatchEvent(keyEvent('keydown', 'ArrowUp'));
    assert.equal(timers.count(), 1, 'win の setTimeout で予約された');
    timers.advance(180);
    assert.equal(rec.calls.length, 2);
    target.dispatchEvent(keyEvent('keyup', 'ArrowUp'));
    assert.equal(timers.count(), 0, 'win の clearTimeout で消された');
  });
});

// ---- ポイント4：新しいキー、持ち物の番号、音の解除（指摘 No.23、F-42。詳細設計 8章・10章） ----

/** ユーザーの操作（user activation）のときだけ resume が効く、偽物の AudioContext（Chrome・Safari の自動再生の制限のまね） */
function strictContext(gate) {
  const ctx = {
    state: 'suspended',
    sampleRate: 8000,
    currentTime: 0,
    destination: { connect() {} },
    resumeCalls: [],
    primed: 0,
    resume() {
      ctx.resumeCalls.push(gate.current);
      if (gate.activation) ctx.state = 'running';
      return Promise.resolve();
    },
    createGain() { return { gain: { value: 1 }, connect() {} }; },
    createBuffer() { return { getChannelData: () => new Float32Array(1) }; },
    createBufferSource() { return { connect() {}, start() { ctx.primed++; } }; },
  };
  return ctx;
}

/** EventTarget を使った偽物の window と、ボタン1つの root。dispatch は「今どのイベントの処理中か」を gate に入れる */
function unlockSetup(cmd = 'confirm') {
  const timers = fakeTimers();
  const target = new EventTarget();
  const win = {
    addEventListener: (...a) => target.addEventListener(...a),
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
  };
  const root = document.createElement('div');
  const button = document.createElement('button');
  button.dataset.cmd = cmd;
  root.appendChild(button);
  const gate = { current: null, activation: false };
  const ctx = strictContext(gate);
  const audio = createAudio({ factory: () => ctx });
  const unlockedIn = [];
  const order = [];
  const onCommand = (c) => {
    order.push(`command:${c}:${audio.unlockCalls}`);
    return false;
  };
  bindInput(win, root, onCommand, timers, () => {
    unlockedIn.push(gate.current);
    audio.unlock();
  });
  // ボタンのイベントは本物の DOM のように、window の捕捉 → ボタン の順に届ける
  function fire(type, init = {}, onButton = true) {
    const activationTypes = ['pointerup', 'touchend', 'click', 'keydown'];
    gate.current = type;
    gate.activation = activationTypes.includes(type);
    const Ctor = type.startsWith('key') ? KeyboardEvent : (type.startsWith('pointer') ? PointerEvent : (type === 'touchend' ? Event : MouseEvent));
    const e = new Ctor(type, { bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(e);
    if (onButton) button.dispatchEvent(new Ctor(type, { bubbles: false, cancelable: true, ...init }));
    gate.current = null;
    gate.activation = false;
  }
  return { win, target, root, button, gate, ctx, audio, unlockedIn, order, fire, timers };
}

describe('input（ポイント4）', () => {
  test('UT-INP-23 新しいキー：I＝持ち物、Q＝特技、Escape＝閉じる、1〜9＝持ち物の番号。itemIndex', () => {
    const table = { i: 'inventory', I: 'inventory', q: 'skill', Q: 'skill', Escape: 'cancel', 1: 'item1', 5: 'item5', 9: 'item9' };
    for (const [k, v] of Object.entries(table)) assert.equal(keyToCommand(k), v, k);
    assert.equal(keyToCommand('0'), null);
    assert.deepEqual(['item1', 'item9', 'item0', 'item10', 'skill', null].map(itemIndex), [0, 8, -1, -1, -1, -1]);
    assert.deepEqual(commandToAction('skill'), { type: 'skill' });
    assert.equal(commandToAction('inventory'), null, '持ち物を開くのは行動ではない（ターンを使わない）');
    assert.equal(commandToAction('item1'), null, '持ち物を使うのは app が持ち物の画面で行う');
  });

  test('UT-INP-24 UNLOCK_EVENTS は pointerdown・pointerup・touchend・click・keydown', () => {
    assert.deepEqual(UNLOCK_EVENTS, ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']);
  });

  test('UT-INP-25 各イベント（pointerdown・pointerup・touchend・click・keydown）の処理の中で解除が呼ばれる', () => {
    for (const type of UNLOCK_EVENTS) {
      const s = unlockSetup();
      s.fire(type, type === 'keydown' ? { key: 'x' } : {}, false);
      assert.deepEqual(s.unlockedIn, [type], `${type} の処理の中で1回`);
    }
  });

  test('UT-INP-26 タップ（pointerdown → pointerup → touchend → click）：pointerdown では動かせなくても、指を離したときに running になる', () => {
    const s = unlockSetup();
    s.fire('pointerdown', { pointerType: 'touch', button: 0 });
    assert.equal(s.ctx.state, 'suspended', 'タッチの pointerdown はユーザーの操作にならない');
    assert.ok(s.order[0].startsWith('command:confirm:1'), 'ボタンの処理より先に解除が呼ばれている');
    s.fire('pointerup', { pointerType: 'touch', button: 0 });
    assert.equal(s.ctx.state, 'running', '最初のタップの指を離したところで running');
    s.fire('touchend');
    s.fire('click');
    assert.deepEqual(s.unlockedIn, ['pointerdown', 'pointerup', 'touchend', 'click']);
    assert.deepEqual(s.ctx.resumeCalls, ['pointerdown', 'pointerup'], 'running になったら resume しない');
    assert.equal(s.order.length, 1, 'ボタンのコマンドは1回だけ（click は二重に処理しない）');
  });

  test('UT-INP-27 キー入力：最初の keydown の処理の中で running になる。iPhone 向けの無音の音を鳴らす', () => {
    const s = unlockSetup();
    s.fire('keydown', { key: 'Enter' }, false);
    assert.equal(s.ctx.state, 'running');
    assert.ok(s.ctx.primed >= 1, '無音の音を鳴らした');
  });

  test('UT-INP-28 click だけ（pointer のない環境）でも running になる', () => {
    const s = unlockSetup();
    s.fire('click');
    assert.equal(s.ctx.state, 'running');
    assert.deepEqual(s.order, ['command:confirm:1']);
  });

  test('UT-INP-29 onUnlock を渡さなければ、解除のリスナーは付けない（ポイント3 までと同じ）', () => {
    const timers = fakeTimers();
    const types = [];
    const win = { addEventListener: (t) => types.push(t), setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout };
    bindInput(win, document.createElement('div'), () => true, timers);
    assert.deepEqual(types.sort(), ['blur', 'keydown', 'keyup']);
  });
});
