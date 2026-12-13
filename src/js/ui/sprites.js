// ドット絵のデータ（詳細設計 8.1）。
// 絵はすべてこのプロジェクトのために描いたオリジナルで、既存の作品のキャラクターの
// 見た目・配色・特徴的な部品の組み合わせは持ち込んでいない。
// キャラクターは基本設計 9章「画風の決まり」に従って描く：
//   16×16 ドット、約2頭身で丸いかたまり、足は短く2〜3ドット、
//   大きな目（たて2〜3ドット）に白い光の点1ドット、黒目は真っ黒でなく濃い色、
//   輪郭は体の色を暗くした色で1ドット（角は1ドット削る）、1体8色以内、明るい面と影の2段階、
//   正面かやや右向き。
// 床・壁・階段は 8×8 ドット。
// rows は1行ずつの文字列で、'.' は透明。palette は 文字 → '#rrggbb'。

export const SPRITE_SIZE = 8;
export const CHAR_SIZE = 16;

const FLOOR_PALETTE = { f: '#34343f', g: '#40404e' };

export const SPRITES = {
  // 主人公「灯り持ちの子」：からし色の丸い毛糸の帽子（小さなつば）、帽子からのぞく茶色の髪、
  // 大きな目とうすい赤みのほお、青緑のえりまき、生成り色の短い上着、
  // 右手に提げた小さなランタン（黄色の灯り）、茶色の短い靴。正面向き。
  hero: {
    palette: {
      o: '#3e2a36', // 輪郭と黒目（こげ茶がかった紫）
      h: '#e8b13c', // 帽子（からし色）とランタンの灯り
      b: '#9a5d33', // 髪・靴・帽子の影・ランタンの取っ手
      s: '#f8d5b6', // 肌
      w: '#f8f1de', // 上着（生成り）、目の光、灯りの芯
      k: '#c8b48e', // 上着の影
      t: '#35a39b', // えりまき（青緑）
      c: '#f0968a', // ほお
    },
    rows: [
      '......owwo......',
      '....oohhhhoo....',
      '...ohhwhhhhbo...',
      '..ohhhhhhhhhbo..',
      '.ohbhbhbhbhbhbo.',
      '..obbbbbbbbbbo..',
      '..obsbssssbsbo..',
      '..obswosswosbo..',
      '..obsoossoosbo..',
      '..obcsssbsscbo..',
      '...osssssssso...',
      '..otttttttttto..',
      '..otwwwwwwwksbb.',
      '..otwwwwwwkkowho',
      '..okwwwwwkkkohho',
      '...obb..bbo..oo.',
    ],
  },
  // 影ネズミ：丸い紫の体（おなかは明るい紫）、先が少しとがった小さめの耳（内側は桃色）、
  // 青白く光る大きな目（白い光の点つき）、右へとがった鼻先と桃色の小さな鼻（口はなし）、桃色の足。
  // 背中に黒紫の影のもや。しっぽは巻かずに左（後ろ）へまっすぐ伸び、先が影のもやになって消える。
  // やや右向き（鼻先を右に向けた斜め横向き）。
  shadowRat: {
    palette: {
      o: '#3b2552', // 輪郭
      p: '#a27ad6', // 体
      d: '#6f4ca8', // 体の影としっぽ
      m: '#4a2f72', // 影のもや（黒紫）
      l: '#d2b6f0', // おなか
      k: '#f3a7c9', // 耳の内側・鼻・足
      b: '#8fe3ff', // 目（青白く光る）
      w: '#ffffff', // 目の光
    },
    rows: [
      '................',
      '................',
      '...........o.o..',
      '..........okoko.',
      '......ooooppppo.',
      '...m.odmmpppwbo.',
      '..m.odmddpppbbpo',
      '...odddpppppbbpo',
      '...oddpppppppppk',
      '...oddplllllppo.',
      '...oddpllllllo..',
      'm..odpllllllpo..',
      '.mdddoddllllpo..',
      'm.....odddddo...',
      '......okko.okko.',
      '.......oo...oo..',
    ],
  },
  // ひそみガニ：でこぼこの濃い点がある丸い灰色の岩の甲羅、
  // 柄の先の大きな黄色い目2つ（光の点つき）、振り上げた右だけ大きい橙色のハサミ、短い脚。
  lurkerCrab: {
    palette: {
      o: '#3d3a40', // 輪郭と目の柄
      g: '#aca69c', // 甲羅
      d: '#76716a', // 甲羅の影とでこぼこ
      y: '#ffd84a', // 目
      e: '#2a1f3d', // 黒目
      w: '#ffffff', // 目と甲羅の光
      r: '#f0883a', // ハサミ
      R: '#b5561f', // ハサミの影と脚
    },
    rows: [
      '.ooo..ooo.......',
      'oyyyooyyyo......',
      'oyweooyweo......',
      'oyeeooyeeo.oo.oo',
      '.ooo..ooo..ororo',
      '..o....o...orrro',
      '..ooooooo..oyrRo',
      '.ogwggggdo.orrRo',
      'oggdgggdgo.Rooo.',
      'ogdgggggddoR....',
      'ogggdgggddo.....',
      'odggggdddo......',
      '.odddddddo......',
      '..ooooooo.......',
      '..R.R...R.R.....',
      '.R.R.....R.R....',
    ],
  },
  // 苔がめ：黄緑の苔のかたまり（小さな白い花つき）をのせた丸い茶色の甲羅、
  // 右を向いた大きな灰緑の頭、眠そうな半月の目、小さな口、短い脚。低く横に広い。
  mossTurtle: {
    palette: {
      o: '#3a2a1c', // 輪郭と目
      s: '#a8743f', // 甲羅
      S: '#6e4a2a', // 甲羅の影と模様
      m: '#a8d040', // 苔
      M: '#6f9a2a', // 苔の影と花の茎
      h: '#a3b892', // 頭と脚（灰緑）
      H: '#71866a', // 頭の影とまぶた
      w: '#ffffff', // 花と目の光
    },
    rows: [
      '................',
      '................',
      '....w...........',
      '...oMooo........',
      '..ommmmmo.......',
      '.ommwmmMmo......',
      'omMmmmmwMmoooo..',
      'oMmmMmMmmMohhho.',
      'osMsssMsMohhhhho',
      'osSsssSssohHHHho',
      'ossSsssSsohwooho',
      'osSsssSsSohhohho',
      'oSSSSSSSSoHhhhoo',
      '.oooooooooooooo.',
      '.ohho..ohho.....',
      '.oooo..oooo.....',
    ],
  },
  // 2人目のキャラ「モッコ」：「器が大きい」がっしりした子。体より大きい編んだ背負いかご
  // （上が広く下がすぼまる形。黄土色の太い縁と、黄土色・こげ茶の市松の編み目）を背負い、
  // かごの縁が頭の後ろ（上）と左右からのぞく。さび赤のバンダナ（右下はこげ茶の影）、
  // 大きな目（光の点つき）と小さな口、苔の緑のポンチョ（右側は濃い緑の影、こげ茶の背負いひも2本、
  // すそにさび赤の縁どり）、太めの短い足と茶色の長靴。正面向き。
  mokko: {
    palette: {
      o: '#2b2340', // 輪郭と黒目（濃い藍）
      s: '#f3c49a', // 肌
      w: '#ffffff', // 目の光
      r: '#b8442e', // バンダナとポンチョの縁どり（さび赤）
      n: '#5f8f4e', // ポンチョ（苔の緑。赤と青の組み合わせを避けた）
      N: '#43683a', // ポンチョの影
      y: '#cf9a45', // かご（黄土色）
      B: '#7b4a28', // かごの編み目・長靴・バンダナの影（こげ茶）
    },
    rows: [
      '................',
      '..oooooooooooo..',
      '.oyyyyyyyyyyyyo.',
      'oyByooooooooByBo',
      'oByorrrrrrrroByo',
      'oyBorrrrrrrBoyBo',
      'oByossssssssoByo',
      'oyBoswosswosoyBo',
      'oByosoossoosoByo',
      'oyBosssoosssoyBo',
      '.oyBossssssoyBo.',
      '..onBnnnnnNBNo..',
      '.onnBnnnnnNBNNo.',
      '..ornrnrnrNrNo..',
      '...oBBBooBBBo...',
      '....ooo..ooo....',
    ],
  },
  // アイテム「ひかりの雫」：ランタンに注ぐ光のしずく。上がとがり下が丸いしずく形で、
  // 中心が白、そのまわりが淡い金、外側がやわらかい黄色、右下に少し濃い黄の影、輪郭は暗めの琥珀色。
  // 右上に十字のきらめき、左に小さな光の点。中央に 10×11 ドットくらいで、周りは透明。
  lightDrop: {
    palette: {
      o: '#a8641c', // 輪郭（暗めの琥珀色）
      y: '#ffd95e', // 外側（やわらかい黄色）
      a: '#f2b13e', // 外側の影
      g: '#fff0a8', // 内側（淡い金）ときらめきの外側
      w: '#ffffff', // 中心ときらめきの芯
    },
    rows: [
      '................',
      '................',
      '.......oo.......',
      '......oyyo..g...',
      '......oyyo.gwg..',
      '..w..oyyyyo.g...',
      '....oyyggyyo....',
      '...oyggggggyo...',
      '...oyggwwggyo...',
      '...oygwwwwgao...',
      '...oyggwwggao...',
      '....oyaggaao....',
      '.....oooooo.....',
      '................',
      '................',
      '................',
    ],
  },
  // アイテム「ひだまりの実」：HP が戻る木の実。丸いだいだい〜朱色の実（右下は濃い朱の影）、
  // 左上に明るい面とつやの白い点、上に短い茶色の枝と緑の葉1枚（ふちは濃い緑）。周りは透明。
  sunBerry: {
    palette: {
      o: '#7a2c1c', // 実の輪郭
      R: '#f57a32', // 実（だいだい〜朱色）
      D: '#cf4a26', // 実の影
      L: '#ffb07a', // 実の明るい面
      w: '#ffffff', // つや
      G: '#58b05a', // 葉
      g: '#2f7a3c', // 葉のふちと影
      b: '#7a5030', // 枝
    },
    rows: [
      '................',
      '......b...ggg...',
      '.......bgGGGGg..',
      '.......bgggg....',
      '.....oobooo.....',
      '....oRLRRRRo....',
      '...oRLwLRRRRo...',
      '...oRLLRRRRDo...',
      '...oRRRRRRRDo...',
      '...oRRRRRRDDo...',
      '...oDRRRRDDDo...',
      '....oDDRDDDo....',
      '.....oooooo.....',
      '................',
      '................',
      '................',
    ],
  },
  // アイテム「星見の砂」：その階の地図が分かる砂。コルクの栓をした小さなガラスの小びん
  // （左に縦の光の筋、上のほうは空の水色のガラス）に、青紫の砂（右下は藍の影）と
  // 白い星のような点が3つ。周りは透明。
  starSand: {
    palette: {
      o: '#4a5878', // びんの輪郭（青みの灰色）
      c: '#e2f2fa', // ガラスの光の筋
      e: '#a8c4dc', // 空のガラス
      C: '#d0a06a', // コルク
      K: '#8a6440', // コルクの輪郭と影
      s: '#6a62d4', // 砂（青紫）
      S: '#3c3a92', // 砂の影（藍）
      w: '#ffffff', // 星の点
    },
    rows: [
      '................',
      '................',
      '......KCCK......',
      '......KCKK......',
      '.....oooooo.....',
      '......oceo......',
      '.....oceeeo.....',
      '....oceeeeeo....',
      '....ocswssSo....',
      '....ocsssSwo....',
      '....ocswsSSo....',
      '.....osSSSo.....',
      '......oooo......',
      '................',
      '................',
      '................',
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

/** キャラクター（16×16 ドット）の絵の名前 */
export const CHARACTER_SPRITES = Object.freeze(['hero', 'shadowRat', 'lurkerCrab', 'mossTurtle', 'mokko']);

/** アイテム（16×16 ドット。絵は中央に小さく描き、周りは透明）の絵の名前 */
export const ITEM_SPRITES = Object.freeze(['lightDrop', 'sunBerry', 'starSand']);

/** 絵の大きさ（ドット数。正方形なので rows の行数） */
export function spriteSize(sprite) {
  return sprite.rows.length;
}

/**
 * スプライトのデータが正しい形かを調べる。
 * @returns {string[]} 問題の一覧（空なら正しい）
 */
export function validateSprite(sprite) {
  if (!sprite || !Array.isArray(sprite.rows)) return ['rows がない'];
  const problems = [];
  const palette = sprite.palette && typeof sprite.palette === 'object' ? sprite.palette : null;
  if (!palette) problems.push('palette がない');
  const size = sprite.rows.length;
  if (size !== SPRITE_SIZE && size !== CHAR_SIZE) problems.push(`大きさが ${size}（8 か 16 にする）`);
  sprite.rows.forEach((row, y) => {
    if (typeof row !== 'string') {
      problems.push(`${y}行目が文字列でない`);
      return;
    }
    if (row.length !== size) problems.push(`${y}行目の長さが ${row.length}（${size} にする）`);
    for (const ch of row) {
      if (ch !== '.' && !(palette && Object.prototype.hasOwnProperty.call(palette, ch))) {
        problems.push(`${y}行目の文字 ${ch} がパレットにない`);
      }
    }
  });
  if (palette) {
    const keys = Object.keys(palette);
    for (const key of keys) {
      if (!/^#[0-9a-fA-F]{6}$/.test(palette[key])) problems.push(`パレットの ${key} の色 ${palette[key]} が #rrggbb の形でない`);
    }
    if (keys.length > 8) problems.push(`パレットの色が ${keys.length} 色（8 色以内にする）`);
  }
  return problems;
}

/**
 * スプライトを Canvas に描いて返す。
 * @param {Document} doc
 * @param {number} scale 1ドットの大きさ（px）
 * @param {number} darkAlpha 0より大きければ黒を重ねて暗くする
 */
export function createSpriteCanvas(doc, sprite, scale, darkAlpha = 0) {
  const size = spriteSize(sprite);
  const canvas = doc.createElement('canvas');
  canvas.width = size * scale;
  canvas.height = size * scale;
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

/**
 * 絵を SVG の文字列にする（1色ごとに1つの path）。同じ入力なら必ず同じ文字列になる。
 * path は palette のキーの順で、使われていない色は出さない。
 * d は行ごとに左から見て、横に続く同じ色のドットを M{x} {y}h{長さ}v1h-{長さ}z にまとめる。
 */
export function spriteToSvg(sprite) {
  const size = spriteSize(sprite);
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">`;
  for (const key of Object.keys(sprite.palette)) {
    let d = '';
    sprite.rows.forEach((row, y) => {
      let x = 0;
      while (x < row.length) {
        if (row[x] !== key) {
          x++;
          continue;
        }
        const start = x;
        while (x < row.length && row[x] === key) x++;
        const len = x - start;
        d += `M${start} ${y}h${len}v1h-${len}z`;
      }
    });
    if (d) svg += `<path fill="${sprite.palette[key]}" d="${d}"/>`;
  }
  return `${svg}</svg>`;
}

/** favicon 用の data: URI（既定は主人公の絵） */
export function faviconHref(sprite = SPRITES.hero) {
  return 'data:image/svg+xml,' + encodeURIComponent(spriteToSvg(sprite));
}
