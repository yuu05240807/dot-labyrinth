// 画面の切り替えと、入力・演出・効果音・ゲームのつなぎ
// （ポイント1 詳細設計 8.5、ポイント2 詳細設計 7.6、ポイント3 詳細設計 8.3）
import { createGame, performAction, batchMessages } from '../core/game.js';
import { createRenderer } from './render.js';
import { createHud, formatFloor } from './hud.js';
import { bindInput, commandToAction } from './input.js';
import { SPRITES, createSpriteCanvas } from './sprites.js';
import { createEffects, FX_MAX_MS } from './effects.js';
import { createAudio } from './audio.js';

/** タイトル画面に並べる絵と倍率 */
export const TITLE_ART = Object.freeze([['hero', 5], ['shadowRat', 4], ['lurkerCrab', 4], ['mossTurtle', 4]]);

/** 見えている敵の id（詳細設計 4.4） */
export function visibleMonsterIds(state) {
  const ids = new Set();
  if (!state || !state.visible) return ids;
  for (const m of state.monsters) {
    if (state.visible[m.y * state.map.width + m.x]) ids.add(m.id);
  }
  return ids;
}

/**
 * 連続移動を続けてよいか（詳細設計 4.4、M-4）。
 * 受け付けられなかった、ゲームが終わった、メッセージが出た、新しい敵が見えた、のどれかなら false。
 */
export function shouldContinue(result, state, seenBefore) {
  if (!result || !result.acted) return false;
  if (state.status !== 'playing') return false;
  if (batchMessages(state).length > 0) return false;
  for (const id of visibleMonsterIds(state)) {
    if (!seenBefore.has(id)) return false;
  }
  return true;
}

/**
 * @param {{doc:Document, win:Window, fixedSeed:(number|null), newSeed:()=>number, audioFactory?:()=>any}} options
 */
export function createApp({ doc, win, fixedSeed, newSeed, audioFactory }) {
  const $ = (id) => doc.getElementById(id);
  const screens = {
    title: $('screen-title'),
    game: $('screen-game'),
    gameover: $('screen-gameover'),
  };
  const renderer = createRenderer($('map'));
  const hud = createHud({
    floor: $('hud-floor'),
    hp: $('hud-hp'),
    hpBar: $('hud-hpbar'),
    messages: $('messages'),
    descend: $('btn-descend'),
    level: $('hud-level'),
    exp: $('hud-exp'),
    expBar: $('hud-expbar'),
    rest: $('hud-rest'),
  });
  const effects = createEffects();
  const audio = createAudio({ factory: audioFactory || null });
  const now = () => (win.performance ? win.performance.now() : Date.now());
  let raf = null;
  let endTimer = null;

  // タイトル画面の絵
  const art = $('title-art');
  if (art) {
    for (const [name, scale] of TITLE_ART) art.appendChild(createSpriteCanvas(doc, SPRITES[name], scale));
  }

  const app = {
    game: null,
    screen: 'title',
    nextSeed: null,
    audio,
    start,
    handleCommand,
    render,
    effectsActive: () => effects.active(now()),
  };

  function show(screen) {
    app.screen = screen;
    screens.title.hidden = screen !== 'title';
    screens.game.hidden = screen === 'title';
    screens.gameover.hidden = screen !== 'gameover';
  }

  function render() {
    if (!app.game) return;
    const t = now();
    renderer.draw(app.game, effects.active(t) ? effects.frame(t) : null);
    hud.update(app.game);
  }

  /** 演出の終わりに、演出なしで描き直す（requestAnimationFrame が動かない環境でも必ず消すため） */
  function finishEffects() {
    endTimer = null;
    if (!app.game || effects.active(now())) return;
    effects.clear();
    renderer.draw(app.game, null);
  }

  /** 演出が残っている間、requestAnimationFrame で描き続ける。終わりは setTimeout でも確かめる */
  function scheduleEffects() {
    if (win.setTimeout) {
      if (endTimer !== null && win.clearTimeout) win.clearTimeout(endTimer);
      endTimer = win.setTimeout(finishEffects, FX_MAX_MS + 20);
    }
    if (raf !== null || !win.requestAnimationFrame) return;
    raf = win.requestAnimationFrame(function tick() {
      raf = null;
      if (!app.game) return;
      const t = now();
      if (effects.active(t)) {
        renderer.draw(app.game, effects.frame(t));
        raf = win.requestAnimationFrame(tick);
      } else {
        effects.clear();
        renderer.draw(app.game, null);
      }
    });
  }

  function updateSoundButtons() {
    const on = audio.enabled;
    for (const [id, onText, offText] of [['btn-sound-title', '音：入', '音：切'], ['btn-sound-game', '♪入', '♪切']]) {
      const b = $(id);
      if (!b) continue;
      b.textContent = on ? onText : offText;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.setAttribute('aria-label', on ? '音を出す（押すと消す）' : '音を消している（押すと出す）');
    }
  }

  function pickSeed() {
    return fixedSeed !== null && fixedSeed !== undefined ? fixedSeed : newSeed();
  }

  /** タイトル画面に、次に始めるゲームのシードを出す（指摘 No.2） */
  function prepareTitle() {
    app.nextSeed = pickSeed();
    const el = $('title-seed');
    if (el) el.textContent = `シード ${app.nextSeed}`;
  }

  function start() {
    const seed = app.nextSeed !== null ? app.nextSeed : pickSeed();
    app.nextSeed = null;
    effects.clear();
    app.game = createGame(seed);
    show('playing');
    render();
    audio.play('start');
  }

  function showGameOver() {
    const g = app.game;
    $('go-floor').textContent = formatFloor(g.floor);
    $('go-level').textContent = `レベル ${g.player.level}`;
    $('go-kills').textContent = String(g.kills);
    $('go-turns').textContent = String(g.turn);
    $('go-seed').textContent = String(g.seed);
    show('gameover');
  }

  /**
   * コマンドを1回処理する。連続移動を続けてよければ true を返す（input.js の繰り返しが使う）。
   */
  function handleCommand(command) {
    audio.unlock();
    if (command === 'sound') {
      audio.toggle();
      updateSoundButtons();
      return false;
    }
    if (app.screen === 'title') {
      if (command === 'confirm' || command === 'wait') start();
      return false;
    }
    if (app.screen === 'gameover') {
      // 待つの連打でゲームオーバー画面を飛ばさないよう、confirm だけで始める
      if (command === 'confirm') start();
      return false;
    }
    const action = commandToAction(command);
    if (!action) return false;
    effects.clear(); // 前の演出はすぐ終える（M-5）
    const seen = visibleMonsterIds(app.game);
    const result = performAction(app.game, action);
    if (result.details.some((d) => d.type === 'descend')) effects.clear();
    else effects.start(result.details, now());
    audio.playFor(result.details);
    render();
    if (effects.active(now())) scheduleEffects();
    if (app.game.status === 'dead') {
      showGameOver();
      return false;
    }
    return shouldContinue(result, app.game, seen);
  }

  bindInput(win, doc.body, handleCommand);
  updateSoundButtons();
  prepareTitle();
  show('title');
  return app;
}
