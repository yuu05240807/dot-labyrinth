// 画面の切り替えと、入力・演出・効果音・保存・ゲームのつなぎ
// （ポイント1 詳細設計 8.5、ポイント2 詳細設計 7.6、ポイント3 詳細設計 8.3、ポイント4 詳細設計 9章）
import { createGame, performAction, batchMessages, addMessage } from '../core/game.js';
import { LANTERN_LOW } from '../core/constants.js';
import {
  CHARACTERS, CHARACTER_ORDER, getCharacter, isUnlocked, recordStart, recordProgress,
} from '../core/characters.js';
import { ITEM_KINDS } from '../core/items.js';
import { createRenderer } from './render.js';
import { createHud, formatFloor } from './hud.js';
import { bindInput, commandToAction, itemIndex } from './input.js';
import { SPRITES, createSpriteCanvas } from './sprites.js';
import { createEffects, FX_MAX_MS } from './effects.js';
import { createAudio } from './audio.js';
import { createStorage } from './storage.js';

/** タイトル画面に並べる絵と倍率 */
export const TITLE_ART = Object.freeze([['hero', 5], ['shadowRat', 4], ['lurkerCrab', 4], ['mossTurtle', 4]]);
/** キャラ選択の絵の倍率と、まだ仲間でないキャラの暗さ */
export const SELECT_SCALE = 3;
export const LOCKED_DARK = 0.85;

/** 見えている敵の id（詳細設計 4.4） */
export function visibleMonsterIds(state) {
  const ids = new Set();
  if (!state || !state.visible) return ids;
  for (const m of state.monsters) {
    if (state.visible[m.y * state.map.width + m.x]) ids.add(m.id);
  }
  return ids;
}

/** 見えている敵の id と、主人公までの距離（上下左右の歩数で数えたマス目の差。ポイント4 詳細設計 9.4） */
export function dangerSnapshot(state) {
  const ids = visibleMonsterIds(state);
  const dist = new Map();
  if (state && state.player) {
    for (const m of state.monsters) {
      if (ids.has(m.id)) dist.set(m.id, Math.abs(m.x - state.player.x) + Math.abs(m.y - state.player.y));
    }
  }
  return { ids, dist };
}

/**
 * 連続移動を続けてよいか（ポイント3 詳細設計 4.4、ポイント4 詳細設計 9.4、M-4、F-41）。
 * 受け付けられなかった、ゲームが終わった、メッセージが出た、新しい敵が見えた、
 * 見えている敵が隣にいる、（待つの長押しでは）見えている敵が近づいた・ともしびが細い、のどれかなら false。
 * @param {Set|{ids:Set, dist:Map}} before 操作の前の dangerSnapshot（ポイント3 の形の Set も受け付ける）
 */
export function shouldContinue(result, state, before, command) {
  if (!result || !result.acted) return false;
  if (state.status !== 'playing') return false;
  if (batchMessages(state).length > 0) return false;
  const seenBefore = before instanceof Set ? before : before.ids;
  const now = dangerSnapshot(state);
  for (const id of now.ids) {
    if (!seenBefore.has(id)) return false;
    if (now.dist.get(id) <= 1) return false;
  }
  if (command === 'wait') {
    if (state.player.lantern !== undefined && state.player.lantern <= LANTERN_LOW) return false;
    if (!(before instanceof Set)) {
      for (const [id, d] of now.dist) {
        if (before.dist.has(id) && d < before.dist.get(id)) return false;
      }
    }
  }
  return true;
}

/**
 * @param {{doc:Document, win:Window, fixedSeed:(number|null), newSeed:()=>number, audioFactory?:()=>any, storage?:object}} options
 *   storage は ui/storage.js の createStorage の戻り値（省略すると保存しない）
 */
export function createApp({ doc, win, fixedSeed, newSeed, audioFactory, storage }) {
  const $ = (id) => doc.getElementById(id);
  const store = storage || createStorage(null);
  const screens = {
    title: $('screen-title'),
    select: $('screen-select'),
    game: $('screen-game'),
    inventory: $('screen-inventory'),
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
    lantern: $('hud-lantern'),
    lanternBar: $('hud-lanternbar'),
    lanternWord: $('hud-lantern-word'),
    skill: $('btn-skill'),
    bag: $('btn-bag'),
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
    storage: store,
    meta: store.loadMeta(),
    resumable: null,
    selected: 0,
    resetArmed: false,
    unlockedThisRun: [],
    start,
    continueGame,
    handleCommand,
    render,
    saveNow,
    effectsActive: () => effects.active(now()),
  };
  audio.setEnabled(app.meta.sound);
  app.resumable = store.loadRun();

  function show(screen) {
    app.screen = screen;
    screens.title.hidden = screen !== 'title';
    if (screens.select) screens.select.hidden = screen !== 'select';
    screens.game.hidden = !['playing', 'inventory', 'gameover'].includes(screen);
    if (screens.inventory) screens.inventory.hidden = screen !== 'inventory';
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

  function saveMeta() {
    store.saveMeta(app.meta);
  }

  /** 遊んでいる途中のゲームを保存する（毎回の操作のあと、ページを隠すとき。F-31） */
  function saveNow() {
    if (app.game && app.game.status === 'playing' && ['playing', 'inventory'].includes(app.screen)) store.saveRun(app.game);
  }

  /** タイトル画面：次に始めるゲームのシード（指摘 No.2）と［つづきから］ */
  function prepareTitle() {
    app.nextSeed = pickSeed();
    const el = $('title-seed');
    if (el) el.textContent = `シード ${app.nextSeed}`;
    app.resetArmed = false;
    renderTitle();
  }

  function renderTitle() {
    const r = app.resumable;
    const btn = $('btn-continue');
    const info = $('continue-info');
    if (btn) btn.hidden = !r;
    if (info) {
      info.hidden = !r;
      if (r) info.textContent = `${getCharacter(r.charId).name}・${formatFloor(r.floor)}・Lv ${r.player.level}`;
    }
    const reset = $('btn-reset');
    if (reset) {
      reset.textContent = app.resetArmed ? 'もう一度押すと消えます' : '記録を消す';
      reset.classList.toggle('confirm', app.resetArmed);
    }
    const note = $('save-note');
    if (note && !store.available) note.textContent = 'この環境では保存できません（遊ぶことはできます）';
  }

  function charLine(label, text) {
    const div = doc.createElement('div');
    div.className = 'c-line';
    const b = doc.createElement('b');
    b.textContent = `${label}　`;
    div.append(b, text);
    return div;
  }

  function renderSelect() {
    CHARACTER_ORDER.forEach((id, i) => {
      const card = $(`char-card-${i + 1}`);
      if (!card) return;
      const c = CHARACTERS[id];
      const open = isUnlocked(app.meta, id);
      card.textContent = '';
      card.classList.toggle('selected', i === app.selected);
      card.classList.toggle('locked', !open);
      card.setAttribute('aria-pressed', i === app.selected ? 'true' : 'false');
      card.appendChild(createSpriteCanvas(doc, SPRITES[c.sprite], SELECT_SCALE, open ? 0 : LOCKED_DARK));
      const name = doc.createElement('div');
      name.className = 'c-name';
      name.textContent = open ? `${c.name}（${c.title}）` : `？？？（${c.title}）`;
      if (open && app.meta.newlyUnlocked.includes(id)) {
        const nw = doc.createElement('span');
        nw.className = 'c-new';
        nw.textContent = 'あたらしい仲間';
        name.appendChild(nw);
      }
      card.appendChild(name);
      if (open) {
        card.appendChild(charLine('特性', `${c.trait.name}：${c.trait.desc}`));
        card.appendChild(charLine('特技', `${c.skill.name}：${c.skill.desc}（1つの階で${c.skill.perFloor}回）`));
        const r = app.meta.records[id];
        const rec = doc.createElement('div');
        rec.className = 'c-rec';
        rec.textContent = r.plays > 0 ? `最高 ${formatFloor(r.bestFloor)}・Lv ${r.bestLevel}・遊んだ回数 ${r.plays}` : 'まだ遊んでいない';
        card.appendChild(rec);
      } else {
        card.appendChild(charLine('鍵', `まだ仲間になっていない。解放の条件：${c.unlock.text}`));
      }
    });
    const go = $('btn-go');
    if (go) go.disabled = !isUnlocked(app.meta, CHARACTER_ORDER[app.selected]);
    const warn = $('select-warn');
    if (warn) warn.hidden = !app.resumable;
  }

  function openSelect() {
    const last = CHARACTER_ORDER.indexOf(app.meta.lastChar);
    app.selected = last >= 0 && isUnlocked(app.meta, app.meta.lastChar) ? last : 0;
    renderSelect();
    show('select');
  }

  function start(charId) {
    const id = charId && isUnlocked(app.meta, charId) ? charId : (isUnlocked(app.meta, app.meta.lastChar) ? app.meta.lastChar : CHARACTER_ORDER[0]);
    const seed = app.nextSeed !== null ? app.nextSeed : pickSeed();
    app.nextSeed = null;
    effects.clear();
    app.game = createGame(seed, { charId: id });
    app.meta = recordStart(app.meta, id);
    app.meta.newlyUnlocked = app.meta.newlyUnlocked.filter((x) => x !== id);
    app.unlockedThisRun = [];
    saveMeta();
    app.resumable = null;
    show('playing');
    store.saveRun(app.game);
    render();
    audio.play('start');
  }

  /** ［つづきから］：中断データから続きを遊ぶ（F-31） */
  function continueGame() {
    if (!app.resumable) return;
    effects.clear();
    app.game = app.resumable;
    app.resumable = null;
    app.unlockedThisRun = [];
    addMessage(app.game, `つづきから。${formatFloor(app.game.floor)}。`);
    show('playing');
    render();
    audio.play('start');
  }

  function showGameOver() {
    const g = app.game;
    const c = getCharacter(g.charId);
    const r = app.meta.records[g.charId];
    const setText = (id, text) => { const el = $(id); if (el) el.textContent = text; };
    setText('go-char', c.name);
    $('go-floor').textContent = formatFloor(g.floor);
    $('go-level').textContent = `レベル ${g.player.level}`;
    $('go-kills').textContent = String(g.kills);
    $('go-turns').textContent = String(g.turn);
    if ($('go-best')) $('go-best').textContent = `${formatFloor(r.bestFloor)}・Lv ${r.bestLevel}（${r.plays}回目）`;
    $('go-seed').textContent = String(g.seed);
    const un = $('go-unlock');
    if (un) {
      un.hidden = app.unlockedThisRun.length === 0;
      un.textContent = app.unlockedThisRun.map((id) => `「${CHARACTERS[id].name}」が仲間になった！ キャラを選ぶ画面で選べる`).join('\n');
    }
    show('gameover');
  }

  function renderInventory() {
    const p = app.game.player;
    $('inv-title').textContent = `持ち物 ${p.bag.length}/${p.bagSize}`;
    const rows = $('inv-list').querySelectorAll('li');
    rows.forEach((li, i) => {
      const it = p.bag[i];
      li.hidden = !it;
      const b = li.querySelector('button');
      b.textContent = '';
      if (!it) return;
      const def = ITEM_KINDS[it.kind];
      const no = doc.createElement('span');
      no.className = 'i-no';
      no.textContent = String(i + 1);
      const name = doc.createElement('span');
      name.className = 'i-name';
      name.textContent = def.name;
      const desc = doc.createElement('span');
      desc.className = 'i-desc';
      desc.textContent = def.desc;
      b.append(no, createSpriteCanvas(doc, SPRITES[def.sprite], 2), name, desc);
      b.setAttribute('aria-label', `${i + 1} ${def.name}を使う。${def.desc}`);
    });
    $('inv-empty').hidden = p.bag.length > 0;
  }

  /** 1回の行動を進め、演出・音・保存・記録を行う。連続移動を続けてよければ true */
  function act(action, command) {
    effects.clear(); // 前の演出はすぐ終える（M-5）
    const before = dangerSnapshot(app.game);
    const result = performAction(app.game, action);
    if (result.details.some((d) => d.type === 'descend')) effects.clear();
    else effects.start(result.details, now());
    const g = app.game;
    if (result.details.some((d) => d.type === 'descend' || d.type === 'levelup' || d.type === 'dead')) {
      const { meta, unlocked } = recordProgress(app.meta, g.charId, g.floor, g.player.level);
      app.meta = meta;
      for (const id of unlocked) {
        app.unlockedThisRun.push(id);
        if (g.status === 'playing') addMessage(g, `「${CHARACTERS[id].name}」が仲間になった！ 次の冒険から選べる。`);
      }
      saveMeta();
    }
    audio.playFor(result.details);
    if (g.status === 'dead') {
      store.clearRun(); // 倒れたら中断データは消える（F-31）
      render();
      showGameOver();
      return false;
    }
    if (result.acted) store.saveRun(g);
    render();
    if (effects.active(now())) scheduleEffects();
    return shouldContinue(result, g, before, command);
  }

  /**
   * コマンドを1回処理する。連続移動を続けてよければ true を返す（input.js の繰り返しが使う）。
   */
  function handleCommand(command) {
    audio.unlock();
    if (command === 'sound') {
      audio.toggle();
      app.meta.sound = audio.enabled;
      saveMeta();
      updateSoundButtons();
      return false;
    }
    if (app.screen === 'title') {
      if (command !== 'reset' && app.resetArmed) {
        app.resetArmed = false;
        renderTitle();
      }
      if (command === 'continue' || ((command === 'confirm' || command === 'wait') && app.resumable)) continueGame();
      else if (command === 'newgame' || command === 'confirm' || command === 'wait') openSelect();
      else if (command === 'reset') {
        if (app.resetArmed) {
          app.meta = store.clearAll();
          app.resumable = null;
          app.resetArmed = false;
          audio.setEnabled(app.meta.sound);
          updateSoundButtons();
        } else {
          app.resetArmed = true;
        }
        renderTitle();
      }
      return false;
    }
    if (app.screen === 'select') {
      const n = CHARACTER_ORDER.length;
      if (command === 'left' || command === 'up') app.selected = (app.selected + n - 1) % n;
      else if (command === 'right' || command === 'down') app.selected = (app.selected + 1) % n;
      else if (/^char[1-9]$/.test(command)) app.selected = Math.min(n - 1, Number(command.slice(4)) - 1);
      else if (command === 'cancel') {
        prepareTitle();
        show('title');
        return false;
      } else if (command === 'confirm' || command === 'wait') {
        const id = CHARACTER_ORDER[app.selected];
        if (isUnlocked(app.meta, id)) start(id);
        return false;
      }
      renderSelect();
      return false;
    }
    if (app.screen === 'gameover') {
      // 待つの連打でゲームオーバー画面を飛ばさないよう、confirm と choose だけ受け付ける
      if (command === 'confirm') {
        app.nextSeed = pickSeed();
        start(app.game.charId);
      } else if (command === 'choose') {
        prepareTitle();
        openSelect();
      }
      return false;
    }
    if (app.screen === 'inventory') {
      const index = itemIndex(command);
      if (index >= 0) {
        if (index >= app.game.player.bag.length) return false;
        show('playing');
        act({ type: 'useItem', index }, command);
        return false;
      }
      if (command === 'cancel' || command === 'inventory') {
        show('playing');
        render();
      }
      return false;
    }
    // playing
    if (command === 'inventory') {
      renderInventory();
      show('inventory');
      return false;
    }
    const action = commandToAction(command);
    if (!action) return false;
    return act(action, command);
  }

  bindInput(win, doc.body, handleCommand, undefined, () => audio.unlock());
  // ページを閉じる・隠すときにも保存する（iPhone の Safari は unload が来ないことがあるため pagehide と visibilitychange を使う）
  win.addEventListener('pagehide', saveNow);
  doc.addEventListener('visibilitychange', () => {
    if (doc.visibilityState === 'hidden') saveNow();
    else audio.unlock(); // 画面に戻ったときの再開（操作の中でないため、失敗したら次の操作で再開する）
  });
  updateSoundButtons();
  prepareTitle();
  show('title');
  return app;
}
