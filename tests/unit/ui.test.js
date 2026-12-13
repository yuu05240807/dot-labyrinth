import { describe, test, assert } from '../lib/runner.js';
import { keyToCommand, commandToAction } from '../../src/js/ui/input.js';
import {
  SPRITES, validateSprite, createSpriteCanvas, SPRITE_SIZE, CHAR_SIZE, CHARACTER_SPRITES, ITEM_SPRITES, spriteSize, spriteToSvg, faviconHref,
} from '../../src/js/ui/sprites.js';
import { computeCamera, createRenderer, VIEW_COLS, VIEW_ROWS, TILE_PX, spriteScale } from '../../src/js/ui/render.js';
import { formatFloor, hpColor, createHud, formatLevel, formatExp, formatRest, messageLines, VISIBLE_MESSAGES } from '../../src/js/ui/hud.js';
import { createApp, TITLE_ART, shouldContinue, visibleMonsterIds } from '../../src/js/ui/app.js';
import { MAX_LEVEL } from '../../src/js/core/constants.js';
import { createGame, performAction, addMessage } from '../../src/js/core/game.js';
import { resetRest } from '../../src/js/core/rest.js';
import { makeState } from '../lib/helpers.js';

function pixel(canvas, x, y) {
  const d = canvas.getContext('2d').getImageData(x, y, 1, 1).data;
  return [d[0], d[1], d[2], d[3]];
}

describe('ui', () => {
  test('UT-UI-01 キーと操作名の対応（矢印、WASD、Space、.、>、Enter）', () => {
    const table = {
      ArrowUp: 'up', w: 'up', W: 'up', ArrowDown: 'down', s: 'down', S: 'down',
      ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right',
      ' ': 'wait', '.': 'wait', '>': 'descend', Enter: 'confirm',
    };
    for (const [k, v] of Object.entries(table)) assert.equal(keyToCommand(k), v, k);
    for (const k of ['x', 'Tab', 'toString', '']) assert.equal(keyToCommand(k), null, k);
  });

  test('UT-UI-02 操作名から Action への変換', () => {
    assert.deepEqual(commandToAction('up'), { type: 'move', dx: 0, dy: -1 });
    assert.deepEqual(commandToAction('down'), { type: 'move', dx: 0, dy: 1 });
    assert.deepEqual(commandToAction('left'), { type: 'move', dx: -1, dy: 0 });
    assert.deepEqual(commandToAction('right'), { type: 'move', dx: 1, dy: 0 });
    assert.deepEqual(commandToAction('wait'), { type: 'wait' });
    assert.deepEqual(commandToAction('descend'), { type: 'descend' });
    assert.deepEqual(commandToAction('confirm'), { type: 'descend' });
    assert.equal(commandToAction('jump'), null);
  });

  test('UT-UI-03 ドット絵データは11種類（ポイント4 で2人目とアイテム3つを追加）あり、キャラとアイテムは 16×16・床と壁と階段は 8×8、色はパレットにあり8色以内', () => {
    assert.deepEqual(Object.keys(SPRITES).sort(), ['floor', 'hero', 'lightDrop', 'lurkerCrab', 'mokko', 'mossTurtle', 'shadowRat', 'stairs', 'starSand', 'sunBerry', 'wall']);
    for (const [name, sp] of Object.entries(SPRITES)) {
      assert.deepEqual(validateSprite(sp), [], name);
      for (const c of Object.values(sp.palette)) assert.ok(/^#[0-9a-f]{6}$/i.test(c), `${name} ${c}`);
      assert.equal(spriteSize(sp), CHARACTER_SPRITES.includes(name) || ITEM_SPRITES.includes(name) ? CHAR_SIZE : SPRITE_SIZE, `${name} の大きさ`);
      assert.ok(Object.keys(sp.palette).length <= 8, `${name} は8色以内`);
    }
    assert.ok(validateSprite({ palette: {}, rows: ['x'] }).length > 0, '壊れたデータを検出できる');
  });

  test('UT-UI-04 スプライトの Canvas 化：色が描かれ、透明部分は透明、暗い版は暗い', () => {
    const c = createSpriteCanvas(document, SPRITES.hero, 2);
    assert.equal(c.width, CHAR_SIZE * 2);
    // hero の (5,2) は 'h'＝#e8b13c（帽子）、(0,0) は透明
    assert.deepEqual(pixel(c, 5 * 2, 2 * 2), [0xe8, 0xb1, 0x3c, 255]);
    assert.equal(pixel(c, 0, 0)[3], 0);
    const dark = createSpriteCanvas(document, SPRITES.hero, 2, 0.6);
    const p = pixel(dark, 5 * 2, 2 * 2);
    assert.ok(p[0] < 0xe8 * 0.6, `暗い版の赤 ${p[0]}`);
    assert.equal(pixel(dark, 0, 0)[3], 0, '暗い版でも透明部分は透明');
  });

  test('UT-UI-05 カメラは主人公を中心にし、マップの端では内側に寄せる', () => {
    assert.deepEqual(computeCamera(20, 15, 40, 30), { x0: 13, y0: 10 });
    assert.deepEqual(computeCamera(1, 1, 40, 30), { x0: 0, y0: 0 });
    assert.deepEqual(computeCamera(39, 29, 40, 30), { x0: 40 - VIEW_COLS, y0: 30 - VIEW_ROWS });
  });

  test('UT-UI-06 階数の表記と HP の色', () => {
    assert.equal(formatFloor(1), '地下1階');
    assert.equal(formatFloor(12), '地下12階');
    assert.equal(hpColor(30, 30), '#4cc36a');
    assert.equal(hpColor(15, 30), '#e6c440');
    assert.equal(hpColor(8, 30), '#e6c440');
    assert.equal(hpColor(7, 30), '#e5484d');
    assert.equal(hpColor(0, 30), '#e5484d');
  });

  test('UT-UI-07 描画：主人公のマスに主人公、見ていないマスは黒、見たマスは暗く描く', () => {
    const rows = ['#########################', '#@......................#', '#########################'];
    const s = makeState(rows);
    const canvas = document.createElement('canvas');
    const r = createRenderer(canvas);
    assert.equal(canvas.width, VIEW_COLS * TILE_PX);
    assert.equal(canvas.height, VIEW_ROWS * TILE_PX);
    r.draw(s);
    // カメラは (0,0)。主人公 (1,1) の hero (5,2)＝帽子のからし色（16×16 を等倍で描く）
    assert.deepEqual(pixel(canvas, 1 * TILE_PX + 5, 1 * TILE_PX + 2), [0xe8, 0xb1, 0x3c, 255]);
    // 見ていないマス (14,1) は黒
    assert.deepEqual(pixel(canvas, 14 * TILE_PX + 8, 1 * TILE_PX + 8), [0, 0, 0, 255]);
    // 見えている床 (7,1)（視界の端）の左上ドット
    assert.equal(s.visible[1 * s.map.width + 7], 1);
    const lit = pixel(canvas, 7 * TILE_PX, 1 * TILE_PX);
    assert.deepEqual(lit, [0x34, 0x34, 0x3f, 255]);
    // 主人公を右へ動かし、(7,1) を「見たが今は見えない」にする（表示範囲の中に残る位置）
    s.player.x = 13;
    s.visible = new Uint8Array(s.visible.length);
    s.visible[1 * s.map.width + 13] = 1;
    r.draw(s);
    const cam = computeCamera(13, 1, s.map.width, s.map.height);
    assert.ok(7 - cam.x0 >= 0, 'テストの前提：(7,1) が表示範囲の中');
    const dim = pixel(canvas, (7 - cam.x0) * TILE_PX, (1 - cam.y0) * TILE_PX);
    assert.ok(dim[0] < lit[0] && dim[0] > 0, `暗い床 ${dim}`);
  });

  test('UT-UI-08 描画：見えない場所の敵は描かず、見える場所の敵は描く', () => {
    const s = makeState(['#########', '#@..r...#', '#########']);
    const canvas = document.createElement('canvas');
    const r = createRenderer(canvas);
    const ratPx = () => pixel(canvas, 4 * TILE_PX + 8, 1 * TILE_PX + 8); // shadowRat (8,8)＝'p'（体の紫）
    r.draw(s);
    assert.deepEqual(ratPx(), [0xa2, 0x7a, 0xd6, 255]);
    s.visible[1 * s.map.width + 4] = 0;
    r.draw(s);
    assert.notEqual(ratPx().join(), [0xa2, 0x7a, 0xd6, 255].join());
  });

  test('UT-UI-09 HUD：階数、HP、バー、直近4件のメッセージ、降りるボタンの強調', () => {
    const box = document.createElement('div');
    box.innerHTML = '<span id="f"></span><span id="h"></span><div id="b"></div><ul id="m"></ul><button id="d"></button>';
    document.body.appendChild(box);
    const q = (id) => box.querySelector(`#${id}`);
    const hud = createHud({ floor: q('f'), hp: q('h'), hpBar: q('b'), messages: q('m'), descend: q('d') });
    const s = makeState(['#####', '#@>.#', '#####'], { floor: 3 });
    s.player.hp = 12;
    s.messages = ['1', '2', '3', '4', '5', '6'];
    hud.update(s);
    assert.equal(q('f').textContent, '地下3階');
    assert.equal(q('h').textContent, 'HP 12/30');
    assert.equal(q('b').style.width, '40%');
    assert.deepEqual([...q('m').children].map((li) => li.textContent), ['3', '4', '5', '6']);
    assert.equal(q('d').classList.contains('ready'), false);
    s.player.x = 2;
    hud.update(s);
    assert.equal(q('d').classList.contains('ready'), true);
    box.remove();
  });

  test('UT-UI-10 実際の階（createGame）を例外なく描け、主人公が画面内に描かれる', () => {
    const g = createGame(42);
    const canvas = document.createElement('canvas');
    const r = createRenderer(canvas);
    r.draw(g);
    const cam = computeCamera(g.player.x, g.player.y, g.map.width, g.map.height);
    const p = pixel(canvas, (g.player.x - cam.x0) * TILE_PX + 5, (g.player.y - cam.y0) * TILE_PX + 2);
    assert.deepEqual(p, [0xe8, 0xb1, 0x3c, 255]);
  });

  // ---- ポイント2（詳細設計 7章） ----
  test('UT-UI-11 敵のドット絵（16×16）：ひそみガニ（灰の甲羅・橙のハサミ・黄色い目）と苔がめ（茶の甲羅・黄緑の苔）が描ける', () => {
    const crab = createSpriteCanvas(document, SPRITES.lurkerCrab, 1);
    assert.deepEqual(pixel(crab, 8, 8), [0xac, 0xa6, 0x9c, 255], '甲羅');
    assert.deepEqual(pixel(crab, 12, 5), [0xf0, 0x88, 0x3a, 255], 'ハサミ');
    assert.deepEqual(pixel(crab, 1, 1), [0xff, 0xd8, 0x4a, 255], '目');
    const turtle = createSpriteCanvas(document, SPRITES.mossTurtle, 1);
    assert.deepEqual(pixel(turtle, 5, 10), [0xa8, 0x74, 0x3f, 255], '甲羅');
    assert.deepEqual(pixel(turtle, 3, 4), [0xa8, 0xd0, 0x40, 255], '苔');
    assert.equal(pixel(turtle, 0, 0)[3], 0, '透明');
  });

  test('UT-UI-12 主人公と3種類の敵は、目の光の白（画風の決まり）のほかに同じ色を使っていない（見分けがつく）', () => {
    const names = ['hero', 'shadowRat', 'lurkerCrab', 'mossTurtle'];
    const colors = names.map((n) => new Set(Object.values(SPRITES[n].palette).map((c) => c.toLowerCase())));
    for (let i = 0; i < names.length; i++) {
      for (let j = i + 1; j < names.length; j++) {
        const shared = [...colors[i]].filter((c) => c !== '#ffffff' && colors[j].has(c));
        assert.deepEqual(shared, [], `${names[i]} と ${names[j]}`);
      }
    }
  });

  test('UT-UI-13 レベルと経験値の表記', () => {
    assert.equal(formatLevel(3), 'Lv 3');
    assert.equal(formatExp({ level: 1, exp: 0 }), 'EXP 0（あと 10）');
    assert.equal(formatExp({ level: 3, exp: 37 }), 'EXP 37（あと 13）');
    assert.equal(formatExp({ level: MAX_LEVEL, exp: 9999 }), 'EXP 9999（最大）');
  });

  test('UT-UI-14 HUD：レベル、経験値、経験値バー。メッセージの li は old/now、最後に latest', () => {
    const box = document.createElement('div');
    box.innerHTML = '<span id="f"></span><span id="h"></span><div id="b"></div><ul id="m"></ul><button id="d"></button><span id="lv"></span><span id="ex"></span><div id="eb"></div>';
    document.body.appendChild(box);
    const q = (id) => box.querySelector(`#${id}`);
    const hud = createHud({ floor: q('f'), hp: q('h'), hpBar: q('b'), messages: q('m'), descend: q('d'), level: q('lv'), exp: q('ex'), expBar: q('eb') });
    const s = makeState(['#####', '#@>.#', '#####']);
    s.player.level = 2;
    s.player.exp = 15;
    s.messages = ['a', 'b', 'c'];
    hud.update(s);
    assert.equal(q('lv').textContent, 'Lv 2');
    assert.equal(q('ex').textContent, 'EXP 15（あと 11）');
    assert.equal(q('eb').style.width, '31%');
    const lis = [...q('m').children];
    assert.deepEqual(lis.map((li) => li.className), ['old', 'old', 'now latest']);
    box.remove();
  });

  test('UT-UI-15 描画：ひそみガニと苔がめは、それぞれの絵で描かれる', () => {
    const s = makeState(['#########', '#@.c.k..#', '#########'], { floor: 4 });
    const canvas = document.createElement('canvas');
    createRenderer(canvas).draw(s);
    // 1ドット＝1px。ひそみガニ (8,8)＝甲羅、苔がめ (5,10)＝甲羅
    assert.deepEqual(pixel(canvas, 3 * TILE_PX + 8, 1 * TILE_PX + 8), [0xac, 0xa6, 0x9c, 255]);
    assert.deepEqual(pixel(canvas, 5 * TILE_PX + 5, 1 * TILE_PX + 10), [0xa8, 0x74, 0x3f, 255]);
  });

  test('UT-UI-16 App：タイトルにシードを出し、そのシードで始まる。ゲームオーバーに到達レベルを出す（No.2、F-17）', () => {
    const box = document.createElement('div');
    box.innerHTML = `
      <section id="screen-title"><div id="title-art"></div><p id="title-seed"></p></section>
      <section id="screen-game" hidden>
        <span id="hud-floor"></span><span id="hud-hp"></span><div id="hud-hpbar"></div>
        <span id="hud-level"></span><span id="hud-exp"></span><div id="hud-expbar"></div>
        <canvas id="map"></canvas><ul id="messages"></ul><button id="btn-descend" data-cmd="descend"></button>
        <div id="screen-gameover" hidden><dd id="go-floor"></dd><dd id="go-level"></dd><dd id="go-kills"></dd><dd id="go-turns"></dd><dd id="go-seed"></dd></div>
      </section>`;
    document.body.appendChild(box);
    let n = 776;
    const fakeWin = { addEventListener() {} };
    const app = createApp({ doc: document, win: fakeWin, fixedSeed: null, newSeed: () => ++n });
    try {
      assert.equal(app.screen, 'title');
      assert.equal(app.nextSeed, 777);
      assert.equal(document.getElementById('title-seed').textContent, 'シード 777');
      assert.equal(document.getElementById('title-art').children.length, TITLE_ART.length);
      app.handleCommand('confirm');
      assert.equal(app.screen, 'select', 'ポイント4：タイトルの次はキャラ選択');
      app.handleCommand('confirm');
      assert.equal(app.game.seed, 777, '表示したシードで始まる');
      assert.equal(app.nextSeed, null);
      assert.equal(document.getElementById('hud-level').textContent, 'Lv 1');
      assert.equal(document.getElementById('hud-exp').textContent, 'EXP 0（あと 10）');
      app.game.player.level = 3;
      app.game.player.hp = 0;
      app.handleCommand('wait');
      assert.equal(app.screen, 'gameover');
      assert.equal(document.getElementById('go-level').textContent, 'レベル 3');
      app.handleCommand('confirm');
      assert.equal(app.game.seed, 778, 'やり直しは新しいシード（?seed= がないとき）');
      assert.equal(app.game.player.level, 1, 'やり直しでレベル1');
    } finally {
      box.remove();
    }
  });

  // ---- ポイント3（詳細設計 4.4、5.4、7章、8章） ----
  test('UT-UI-17 キャラの絵は 16×16（CHARACTER_SPRITES）で、1マス16px に等倍、床などは2倍。検査は大きさと色数の誤りを見つける', () => {
    assert.deepEqual([...CHARACTER_SPRITES], ['hero', 'shadowRat', 'lurkerCrab', 'mossTurtle', 'mokko']);
    assert.equal(TILE_PX, 16);
    for (const n of CHARACTER_SPRITES) assert.equal(spriteScale(SPRITES[n]), 1, n);
    for (const n of ['floor', 'wall', 'stairs']) assert.equal(spriteScale(SPRITES[n]), 2, n);
    for (const n of CHARACTER_SPRITES) assert.equal(pixel(createSpriteCanvas(document, SPRITES[n], 1), 0, 0)[3], 0, `${n} の左上は透明`);
    const rows12 = Array.from({ length: 12 }, () => 'a'.repeat(12));
    assert.ok(validateSprite({ palette: { a: '#000000' }, rows: rows12 }).some((p) => p.includes('8 か 16')), '12×12 は誤り');
    const pal9 = Object.fromEntries('abcdefghi'.split('').map((k) => [k, '#123456']));
    assert.ok(validateSprite({ palette: pal9, rows: Array.from({ length: 8 }, () => 'abcdefgh') }).some((p) => p.includes('8 色以内')), '9色は誤り');
    assert.ok(validateSprite({ palette: { a: 'red' }, rows: Array.from({ length: 8 }, () => 'aaaaaaaa') }).length > 0, '#rrggbb でない色は誤り');
  });

  test('UT-UI-18 favicon：主人公の絵から作った SVG で、点の数と色が絵と一致し、index.html の link と同じ', async () => {
    const svg = spriteToSvg(SPRITES.hero);
    assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"'));
    let dots = 0;
    for (const m of svg.matchAll(/h(\d+)v1/g)) dots += Number(m[1]);
    const expected = SPRITES.hero.rows.join('').replace(/\./g, '').length;
    assert.equal(dots, expected, 'SVG の点の数＝絵の点の数');
    const fills = [...svg.matchAll(/fill="(#[0-9a-f]{6})"/gi)].map((m) => m[1]);
    assert.deepEqual(fills, Object.values(SPRITES.hero.palette), '色ごとに1つの path');
    assert.equal(spriteToSvg(SPRITES.hero), svg, '同じ入力なら同じ文字列');
    const href = faviconHref();
    assert.ok(href.startsWith('data:image/svg+xml,'));
    assert.equal(decodeURIComponent(href.slice('data:image/svg+xml,'.length)), svg);
    const html = await fetch(new URL('../../src/index.html', import.meta.url)).then((r) => r.text());
    const m = html.match(/<link rel="icon" href="([^"]+)">/);
    assert.ok(m, 'index.html に link rel="icon" がある');
    assert.equal(m[1], href, 'index.html の favicon は faviconHref() と同じ');
  });

  test('UT-UI-19 メッセージ：その操作の文は件数が多くても全部（now）、少なければ前の文（old）で4行まで埋める', () => {
    const s = makeState(['#####', '#@..#', '#####']);
    resetRest(s);
    for (const t of ['a', 'b', 'c', 'd', 'e']) addMessage(s, t);
    s.batchStart = s.messageTotal;
    for (const t of ['1', '2', '3', '4', '5', '6']) addMessage(s, t);
    const lines = messageLines(s);
    assert.equal(VISIBLE_MESSAGES, 4);
    assert.deepEqual(lines.map((l) => l.text), ['1', '2', '3', '4', '5', '6'], '6件すべて');
    assert.ok(lines.every((l) => l.now));
    s.batchStart = s.messageTotal - 1;
    assert.deepEqual(messageLines(s).map((l) => `${l.now ? 'N' : 'O'}${l.text}`), ['O3', 'O4', 'O5', 'N6']);
    s.batchStart = s.messageTotal;
    assert.deepEqual(messageLines(s).map((l) => l.text), ['3', '4', '5', '6'], '文が出ない操作は直前の4件');
    assert.ok(messageLines(s).every((l) => !l.now));
    // 50件を超えて古い文が消えても、その操作の文は正しく選ぶ
    for (let i = 0; i < 60; i++) addMessage(s, `x${i}`);
    s.batchStart = s.messageTotal - 2;
    assert.deepEqual(messageLines(s).map((l) => l.text), ['x56', 'x57', 'x58', 'x59']);
    assert.deepEqual(messageLines(s).map((l) => l.now), [false, false, true, true]);
  });

  test('UT-UI-20 HUD：休める量「休 N」（0 で empty）。li は old/now、最後だけ latest', () => {
    assert.equal(formatRest(6), '休 6');
    assert.equal(formatRest(0), '休 0');
    assert.equal(formatRest(undefined), '休 0');
    const box = document.createElement('div');
    box.innerHTML = '<span id="f"></span><span id="h"></span><div id="b"></div><ul id="m"></ul><button id="d"></button><span id="r"></span>';
    document.body.appendChild(box);
    const q = (id) => box.querySelector(`#${id}`);
    const hud = createHud({ floor: q('f'), hp: q('h'), hpBar: q('b'), messages: q('m'), descend: q('d'), rest: q('r') });
    const s = makeState(['#####', '#@..#', '#####']);
    resetRest(s);
    addMessage(s, 'old1');
    s.batchStart = s.messageTotal;
    for (const t of ['n1', 'n2', 'n3', 'n4', 'n5']) addMessage(s, t);
    hud.update(s);
    assert.equal(q('r').textContent, '休 5', 'ポイント4：30×0.18');
    assert.equal(q('r').classList.contains('empty'), false);
    const lis = [...q('m').children];
    assert.deepEqual(lis.map((li) => li.textContent), ['n1', 'n2', 'n3', 'n4', 'n5'], '5件すべて出る');
    assert.deepEqual(lis.map((li) => li.className), ['now', 'now', 'now', 'now', 'now latest']);
    s.restLeft = 0;
    hud.update(s);
    assert.equal(q('r').textContent, '休 0');
    assert.equal(q('r').classList.contains('empty'), true);
    box.remove();
  });

  test('UT-UI-21 shouldContinue と visibleMonsterIds：受け付けない・終わった・文が出た・新しい敵が見えた、なら止める', () => {
    const s = makeState(['############', '#@.........#', '############']);
    resetRest(s);
    assert.equal(visibleMonsterIds(s).size, 0);
    let seen = visibleMonsterIds(s);
    let r = performAction(s, { type: 'move', dx: 1, dy: 0 });
    assert.equal(shouldContinue(r, s, seen), true, '何も起きない移動は続ける');
    assert.equal(shouldContinue({ acted: false, events: ['blocked'], details: [] }, s, seen), false, '受け付けなかった');
    assert.equal(shouldContinue(null, s, seen), false);
    r = performAction(s, { type: 'move', dx: 1, dy: 0 });
    addMessage(s, '何かが起きた');
    assert.equal(shouldContinue(r, s, seen), false, 'その操作で文が出た');
    s.batchStart = s.messageTotal;
    s.status = 'dead';
    assert.equal(shouldContinue(r, s, seen), false, 'ゲームが終わった');
    s.status = 'playing';
    // 見える位置に敵を置く：操作の前に見えていなければ止まる、見えていれば続ける
    const t = makeState(['############', '#@...r.....#', '############']);
    resetRest(t);
    const ids = visibleMonsterIds(t);
    assert.deepEqual([...ids], [t.monsters[0].id]);
    t.batchStart = t.messageTotal;
    const ok = { acted: true, events: ['move'], details: [] };
    assert.equal(shouldContinue(ok, t, new Set()), false, '新しく見えた敵');
    assert.equal(shouldContinue(ok, t, ids), true, '前から見えていた敵だけなら続ける');
  });

  test('UT-UI-22 描画の演出：マスの光、ずれ（体当たり）、ダメージの数字、消える演出', () => {
    const s = makeState(['#########', '#@......#', '#########']);
    const canvas = document.createElement('canvas');
    const r = createRenderer(canvas);
    r.draw(s);
    const base = pixel(canvas, 3 * TILE_PX + 1, 1 * TILE_PX + 14);
    const none = { offsets: {}, flashes: [], numbers: [], poofs: [] };
    r.draw(s, { ...none, flashes: [{ x: 3, y: 1, color: '#ffffff', alpha: 0.7 }] });
    const lit = pixel(canvas, 3 * TILE_PX + 1, 1 * TILE_PX + 14);
    assert.ok(lit[0] > base[0] + 100, `光ったマスは明るい ${base} → ${lit}`);
    r.draw(s, { ...none, offsets: { 0: { dx: 4, dy: 0 } } });
    assert.deepEqual(pixel(canvas, 1 * TILE_PX + 5 + 4, 1 * TILE_PX + 2), [0xe8, 0xb1, 0x3c, 255], '主人公が4px 右にずれる');
    r.draw(s, { ...none, numbers: [{ x: 4, y: 1, text: '7', color: '#ffe14a', shift: 0, rise: 0, alpha: 1 }] });
    // 「7」の1行目（###）：左端 = 4*16+8 − 3 = 69、上端 = 16 − 4 = 12。DIGIT_DOT 2px
    assert.deepEqual(pixel(canvas, 69, 12), [0xff, 0xe1, 0x4a, 255], '黄色の数字');
    assert.deepEqual(pixel(canvas, 68, 12), [0, 0, 0, 255], '数字の黒いふち');
    r.draw(s, { ...none, poofs: [{ x: 5, y: 1, kind: 'shadowRat', progress: 0 }] });
    assert.deepEqual(pixel(canvas, 5 * TILE_PX + 8, 1 * TILE_PX + 8), [0xa2, 0x7a, 0xd6, 255], '消え始めは敵の絵が見える');
    r.draw(s, null);
    assert.deepEqual(pixel(canvas, 5 * TILE_PX + 8, 1 * TILE_PX + 8), pixel(canvas, 6 * TILE_PX + 8, 1 * TILE_PX + 8), '演出なしなら床だけ');
  });

  test('UT-UI-23 App：音の切り替え（M キー・ボタン）で表示と aria-pressed が変わる。handleCommand は続けてよいかを返す', () => {
    const box = document.createElement('div');
    box.innerHTML = `
      <section id="screen-title"><div id="title-art"></div><p id="title-seed"></p><button id="btn-sound-title" data-cmd="sound"></button></section>
      <section id="screen-game" hidden>
        <span id="hud-floor"></span><span id="hud-hp"></span><div id="hud-hpbar"></div><span id="hud-rest"></span>
        <span id="hud-level"></span><span id="hud-exp"></span><div id="hud-expbar"></div><button id="btn-sound-game" data-cmd="sound"></button>
        <canvas id="map"></canvas><ul id="messages"></ul><button id="btn-descend" data-cmd="descend"></button>
        <div id="screen-gameover" hidden><dd id="go-floor"></dd><dd id="go-level"></dd><dd id="go-kills"></dd><dd id="go-turns"></dd><dd id="go-seed"></dd></div>
      </section>`;
    document.body.appendChild(box);
    const fakeWin = { addEventListener() {}, performance };
    const app = createApp({ doc: document, win: fakeWin, fixedSeed: 5, newSeed: () => 1, audioFactory: () => null });
    const $ = (id) => document.getElementById(id);
    try {
      assert.equal($('btn-sound-title').textContent, '音：入');
      assert.equal($('btn-sound-game').textContent, '♪入');
      assert.equal($('btn-sound-game').getAttribute('aria-pressed'), 'true');
      assert.equal(app.handleCommand('sound'), false);
      assert.equal(app.audio.enabled, false);
      assert.equal($('btn-sound-title').textContent, '音：切');
      assert.equal($('btn-sound-game').textContent, '♪切');
      assert.equal($('btn-sound-game').getAttribute('aria-pressed'), 'false');
      app.handleCommand('sound');
      assert.equal(app.audio.enabled, true);
      assert.equal(app.audio.available, false, 'AudioContext を作れない環境でも止まらない');
      assert.equal(app.handleCommand('confirm'), false, 'タイトルからキャラ選択へ');
      assert.equal(app.handleCommand('confirm'), false, 'キャラ選択から始める');
      assert.equal(app.screen, 'playing');
      assert.equal($('hud-rest').textContent, '休 5');
      // 何もない部屋に置き換えて、続けてよいか（true）・壁（false）・攻撃の演出を確かめる
      app.game = makeState(['#########', '#@.....r#', '#########'], { seed: 5 });
      resetRest(app.game);
      app.game.monsters[0].x = 7;
      app.game.visible = new Uint8Array(app.game.visible.length);
      app.game.visible[1 * 9 + 1] = 1;
      assert.equal(app.handleCommand('up'), false, '壁にぶつかったら止める');
      assert.equal(app.audio.lastPlayed.join(), 'bump', '壁の音（鳴らそうとした名前）');
      const s2 = makeState(['#########', '#@......#', '#########'], { seed: 5 });
      resetRest(s2);
      app.game = s2;
      assert.equal(app.handleCommand('right'), true, '何も起きない移動は続ける');
      const s3 = makeState(['#########', '#@r.....#', '#########'], { seed: 5 });
      resetRest(s3);
      s3.monsters[0].hp = 99;
      app.game = s3;
      assert.equal(app.handleCommand('right'), false, '攻撃したら止める（文が出る）');
      assert.ok(app.effectsActive(), '攻撃の演出が始まる');
      assert.deepEqual(app.audio.lastPlayed, ['hurt', 'hit']);
    } finally {
      box.remove();
    }
  });
});
// 描画の速さは仮想時間の影響を受けないよう tests/perf.html で測る
