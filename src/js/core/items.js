// アイテムと持ち物（ポイント4 基本設計 4章、詳細設計 4章）
// アイテムのデータは「種類（kind）→ 名前・説明・効果（effect）」の表で持つ。
// ポイント5のボスのドロップ品は、この表に行を足し、effect の type を増やすだけで加えられる。
import { TILE_FLOOR, RULES } from './constants.js';
import { getTile } from './dungeon.js';
import { addMessage } from './message.js';
import { changeLantern } from './lantern.js';
import { getCharacter } from './characters.js';

export const ITEM_KINDS = Object.freeze({
  lightDrop: Object.freeze({
    kind: 'lightDrop', name: 'ひかりの雫', sprite: 'lightDrop',
    desc: 'ランタンに注ぐと、ともしびが 50 戻る',
    effect: Object.freeze({ type: 'lantern', amount: 50 }),
  }),
  sunBerry: Object.freeze({
    kind: 'sunBerry', name: 'ひだまりの実', sprite: 'sunBerry',
    desc: '食べると、HP が最大HPの4分の1（8以上）戻る',
    effect: Object.freeze({ type: 'heal', ratio: 0.25, min: 8 }),
  }),
  starSand: Object.freeze({
    kind: 'starSand', name: '星見の砂', sprite: 'starSand',
    desc: 'まくと、この階の地図と階段の場所がすべて分かる',
    effect: Object.freeze({ type: 'reveal' }),
  }),
});
export const ITEM_ORDER = Object.freeze(['lightDrop', 'sunBerry', 'starSand']);

export function itemName(kind) {
  return ITEM_KINDS[kind] ? ITEM_KINDS[kind].name : '？';
}

/**
 * 1つの階のアイテムを置く（基本設計 4.2、詳細設計 4.2）。rng は地形・敵とは別の派生シードの乱数（ITEM_SEED_BASE＋階）。
 * 置く場所は部屋の床（階段・開始位置・ほかのアイテムと重ならない）。敵とは重なってよい。
 * @returns {{kind:string, x:number, y:number}[]}
 */
export function placeItems(map, rng, floor, rules = RULES) {
  const kinds = [];
  const [base, extra] = rules.dropLight;
  for (let i = 0; i < base; i++) kinds.push('lightDrop');
  if (rng.chance(extra)) kinds.push('lightDrop');
  if (rng.chance(rules.dropBerry)) kinds.push('sunBerry');
  if (rng.chance(rules.dropSand)) kinds.push('starSand');
  const items = [];
  for (const kind of kinds) {
    for (let tryNo = 0; tryNo < 50; tryNo++) {
      const r = rng.pick(map.rooms);
      const x = rng.int(r.x, r.x + r.w - 1);
      const y = rng.int(r.y, r.y + r.h - 1);
      if (getTile(map, x, y) !== TILE_FLOOR) continue;
      if (map.start && x === map.start.x && y === map.start.y) continue;
      if (items.some((it) => it.x === x && it.y === y)) continue;
      items.push({ kind, x, y });
      break;
    }
  }
  return items;
}

export function itemAt(state, x, y) {
  return (state.items || []).find((it) => it.x === x && it.y === y) || null;
}

/**
 * 主人公の足もとのアイテムを拾う（ターンは使わない。動いたときに自動で行う）。
 * 持ち物がいっぱいなら拾わずに置いたままにし、知らせる。
 * @returns {object|null} 出来事 {type:'pickup'|'bagFull', kind}
 */
export function pickUp(state) {
  const p = state.player;
  const item = itemAt(state, p.x, p.y);
  if (!item || !p.bag) return null;
  const name = itemName(item.kind);
  if (p.bag.length >= p.bagSize) {
    addMessage(state, `${name}がある。持ち物がいっぱいで拾えない。`);
    return { type: 'bagFull', kind: item.kind, at: { x: p.x, y: p.y } };
  }
  state.items = state.items.filter((it) => it !== item);
  p.bag.push({ kind: item.kind });
  addMessage(state, `${name}を拾った。（持ち物 ${p.bag.length}/${p.bagSize}）`);
  return { type: 'pickup', kind: item.kind, at: { x: p.x, y: p.y } };
}

/**
 * 持ち物の index 番目を使う（3.3）。使えなければ null（ターンを使わない）。
 * @returns {object[]|null} 出来事の詳細
 */
export function applyItem(state, index) {
  const p = state.player;
  if (!p.bag || !Number.isInteger(index) || index < 0 || index >= p.bag.length) return null;
  const entry = p.bag[index];
  const def = ITEM_KINDS[entry.kind];
  if (!def) return null;
  p.bag.splice(index, 1);
  const details = [{ type: 'useItem', kind: entry.kind, at: { x: p.x, y: p.y } }];
  const e = def.effect;
  if (e.type === 'lantern') {
    const wasDark = p.lantern <= 0;
    const before = p.lantern;
    const amount = e.amount + (getCharacter(state.charId).lightBonus || 0);
    changeLantern(state, amount);
    addMessage(state, `${def.name}をランタンに注いだ。ともしびが ${p.lantern - before} 戻った。${wasDark && p.lantern > 0 ? '灯がともった！' : ''}`);
  } else if (e.type === 'heal') {
    const amount = Math.min(p.maxHp - p.hp, Math.max(e.min, Math.floor(p.maxHp * e.ratio)));
    p.hp += amount;
    addMessage(state, `${def.name}を食べた。HP が ${amount} 戻った。`);
  } else if (e.type === 'reveal') {
    const { width, height, tiles } = state.map;
    // 床と、床に接する壁（8方向）を「見たことがある」にする
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (tiles[y * width + x] === 0) continue;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < width && ny < height) state.explored[ny * width + nx] = 1;
          }
        }
      }
    }
    state.revealed = true;
    addMessage(state, `${def.name}をまいた。この階の地図が浮かび上がった。`);
  }
  return details;
}
