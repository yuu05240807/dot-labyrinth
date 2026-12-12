// 画面の切り替えと、入力からゲームへの受け渡し（ポイント1 詳細設計 8.5、ポイント2 詳細設計 7.6）
import { createGame, performAction } from '../core/game.js';
import { createRenderer } from './render.js';
import { createHud, formatFloor } from './hud.js';
import { bindInput, commandToAction } from './input.js';
import { SPRITES, createSpriteCanvas } from './sprites.js';

/** タイトル画面に並べる絵 */
export const TITLE_ART = Object.freeze(['hero', 'shadowRat', 'lurkerCrab', 'mossTurtle']);

/**
 * @param {{doc:Document, win:Window, fixedSeed:(number|null), newSeed:()=>number}} options
 */
export function createApp({ doc, win, fixedSeed, newSeed }) {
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
  });

  // タイトル画面の絵
  const art = $('title-art');
  if (art) {
    for (const name of TITLE_ART) art.appendChild(createSpriteCanvas(doc, SPRITES[name], 8));
  }

  const app = {
    game: null,
    screen: 'title',
    nextSeed: null,
    start,
    handleCommand,
    render,
  };

  function show(screen) {
    app.screen = screen;
    screens.title.hidden = screen !== 'title';
    screens.game.hidden = screen === 'title';
    screens.gameover.hidden = screen !== 'gameover';
  }

  function render() {
    if (!app.game) return;
    renderer.draw(app.game);
    hud.update(app.game);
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
    app.game = createGame(seed);
    show('playing');
    render();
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

  function handleCommand(command) {
    if (app.screen === 'title') {
      if (command === 'confirm' || command === 'wait') start();
      return;
    }
    if (app.screen === 'gameover') {
      // 待つの連打でゲームオーバー画面を飛ばさないよう、confirm だけで始める
      if (command === 'confirm') start();
      return;
    }
    const action = commandToAction(command);
    if (!action) return;
    performAction(app.game, action);
    render();
    if (app.game.status === 'dead') showGameOver();
  }

  bindInput(win, doc.body, handleCommand);
  prepareTitle();
  show('title');
  return app;
}
