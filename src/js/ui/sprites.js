// ドット絵のデータ（詳細設計 8.1）。すべてこのプロジェクトのオリジナル。
// rows は 8 文字 × 8 行。'.' は透明。

export const SPRITE_SIZE = 8;

const FLOOR_PALETTE = { f: '#34343f', g: '#40404e' };

export const SPRITES = {
  // 旅人：緑のフードとマント、短い剣
  hero: {
    palette: {
      h: '#3fa34d', // フード
      s: '#f2c79a', // 肌
      e: '#1b1b22', // 目
      c: '#2c5d63', // マント
      w: '#dfe6ee', // 剣
      g: '#e8b84a', // つば
      b: '#6b4a2e', // 靴
    },
    rows: [
      '..hhhh..',
      '.hhhhhhw',
      '.hessehw',
      '.hsssshw',
      '..cccc.g',
      '.cccccsg',
      '.cccccc.',
      '..b..b..',
    ],
  },
  // 影ネズミ：紫の体、赤い目、長いしっぽ
  shadowRat: {
    palette: {
      p: '#c98bb9', // 耳
      k: '#4b3470', // 体
      r: '#ff4d4d', // 目
      d: '#241a38', // 足
      t: '#7a63a0', // しっぽ
    },
    rows: [
      '........',
      '.pp.....',
      'pkkk....',
      'krkkkk..',
      'kkkkkkk.',
      '.kkkkkkt',
      '..d..d.t',
      '.....tt.',
    ],
  },
  // ひそみガニ：岩のような灰色の甲羅、右だけ大きい橙のハサミ、柄の先の黄色い目（ポイント2）
  lurkerCrab: {
    palette: {
      g: '#8f8a80', // 甲羅
      d: '#5e5a54', // 甲羅の影
      o: '#e0782a', // ハサミ
      y: '#ffd84a', // 目
      k: '#2a2622', // 柄と脚
    },
    rows: [
      '.y..y...',
      '.k..k.oo',
      'ogggg.oo',
      'oggdggoo',
      '.gdggdo.',
      '.ddddd..',
      'k.k.k.k.',
      '........',
    ],
  },
  // 苔がめ：茶色の甲羅に黄緑の苔、灰色がかった頭と脚。右向きで低く横に広い（ポイント2）
  mossTurtle: {
    palette: {
      m: '#a3c83c', // 苔
      s: '#7a5530', // 甲羅
      d: '#4e3520', // 甲羅の暗い部分
      h: '#8e9a86', // 頭と脚
      e: '#141414', // 目
    },
    rows: [
      '........',
      '..mmm...',
      '.mmsmm..',
      'msdssmhh',
      'sdssdshe',
      'dddddd..',
      '.h...h..',
      '........',
    ],
  },
  floor: {
    palette: FLOOR_PALETTE,
    rows: [
      'ffffffff',
      'ffffgfff',
      'ffffffff',
      'fgffffff',
      'ffffffff',
      'fffffgff',
      'ffffffff',
      'ffgfffff',
    ],
  },
  wall: {
    palette: { l: '#9a8064', a: '#7a634c', m: '#2b2420' },
    rows: [
      'lllmllll',
      'aaamaaaa',
      'aaamaaaa',
      'mmmmmmmm',
      'llllllml',
      'aaaaaama',
      'aaaaaama',
      'mmmmmmmm',
    ],
  },
  stairs: {
    palette: { ...FLOOR_PALETTE, s: '#d6c4a4', e: '#8c7a62', d: '#101016' },
    rows: [
      'ffffffff',
      'fssssssf',
      'fseeeesf',
      'fseddesf',
      'fseddesf',
      'fseeeesf',
      'fssssssf',
      'ffffffff',
    ],
  },
};

/**
 * スプライトのデータが正しい形かを調べる。
 * @returns {string[]} 問題の一覧（空なら正しい）
 */
export function validateSprite(sprite) {
  const problems = [];
  if (!sprite || !Array.isArray(sprite.rows)) return ['rows がない'];
  if (sprite.rows.length !== SPRITE_SIZE) problems.push(`行数が ${sprite.rows.length}`);
  sprite.rows.forEach((row, y) => {
    if (row.length !== SPRITE_SIZE) problems.push(`${y}行目の長さが ${row.length}`);
    for (const ch of row) {
      if (ch !== '.' && !(ch in sprite.palette)) problems.push(`${y}行目の文字 ${ch} がパレットにない`);
    }
  });
  return problems;
}

/**
 * スプライトを Canvas に描いて返す。
 * @param {Document} doc
 * @param {number} scale 1ドットの大きさ（px）
 * @param {number} darkAlpha 0より大きければ黒を重ねて暗くする
 */
export function createSpriteCanvas(doc, sprite, scale, darkAlpha = 0) {
  const canvas = doc.createElement('canvas');
  canvas.width = SPRITE_SIZE * scale;
  canvas.height = SPRITE_SIZE * scale;
  const ctx = canvas.getContext('2d');
  sprite.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      ctx.fillStyle = sprite.palette[ch];
      ctx.fillRect(x * scale, y * scale, scale, scale);
    }
  });
  if (darkAlpha > 0) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = `rgba(0,0,0,${darkAlpha})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  return canvas;
}
