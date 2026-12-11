// 画面の切り替えと、入力からゲームへの受け渡し（詳細設計 8.5）
import { createGame, performAction } from '../core/game.js';
import { createRenderer } from './render.js';
import { createHud, formatFloor } from './hud.js';
import { bindInput, commandToAction } from './input.js';
import { SPRITES, createSpriteCanvas } from './sprites.js';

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
  });

  // タイトル画面の絵
  const art = $('title-art');
  if (art) {
    art.appendChild(createSpriteCanvas(doc, SPRITES.hero, 8));
    art.appendChild(createSpriteCanvas(doc, SPRITES.shadowRat, 8));
  }

  const app = {
    game: null,
    screen: 'title',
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

  function start() {
    const seed = fixedSeed !== null && fixedSeed !== undefined ? fixedSeed : newSeed();
    app.game = createGame(seed);
    show('playing');
    render();
  }

  function showGameOver() {
    const g = app.game;
    $('go-floor').textContent = formatFloor(g.floor);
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
  show('title');
  return app;
}
