// ダンジョン生成（詳細設計 3章）
import {
  MAP_WIDTH, MAP_HEIGHT, TILE_WALL, TILE_FLOOR, TILE_STAIRS,
  ROOM_MIN_W, ROOM_MAX_W, ROOM_MIN_H, ROOM_MAX_H,
  MAX_ROOMS, MIN_ROOMS, ROOM_ATTEMPTS, MAX_GEN_RETRY,
} from './constants.js';

export function roomCenter(room) {
  return { x: room.x + Math.floor(room.w / 2), y: room.y + Math.floor(room.h / 2) };
}

export function inBounds(map, x, y) {
  return x >= 0 && y >= 0 && x < map.width && y < map.height;
}

export function getTile(map, x, y) {
  if (!inBounds(map, x, y)) return TILE_WALL;
  return map.tiles[y * map.width + x];
}

export function isWalkableTile(tile) {
  return tile !== TILE_WALL;
}

function overlaps(a, b) {
  // b を1マス広げた範囲と a が重なるか
  return a.x <= b.x + b.w && a.x + a.w >= b.x &&
    a.y <= b.y + b.h && a.y + a.h >= b.y;
}

function placeRooms(rng, tiles, width, height) {
  const rooms = [];
  for (let i = 0; i < ROOM_ATTEMPTS && rooms.length < MAX_ROOMS; i++) {
    const w = rng.int(ROOM_MIN_W, ROOM_MAX_W);
    const h = rng.int(ROOM_MIN_H, ROOM_MAX_H);
    const x = rng.int(1, width - w - 1);
    const y = rng.int(1, height - h - 1);
    const room = { x, y, w, h };
    if (rooms.some((r) => overlaps(room, r))) continue;
    for (let yy = y; yy < y + h; yy++) {
      for (let xx = x; xx < x + w; xx++) tiles[yy * width + xx] = TILE_FLOOR;
    }
    rooms.push(room);
  }
  return rooms;
}

function carveH(tiles, width, x1, x2, y) {
  for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) tiles[y * width + x] = TILE_FLOOR;
}

function carveV(tiles, width, y1, y2, x) {
  for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) tiles[y * width + x] = TILE_FLOOR;
}

/**
 * 部屋と通路からなる1階分のマップを作る。
 * @returns {{width:number,height:number,tiles:Uint8Array,rooms:Array,start:{x:number,y:number},stairs:{x:number,y:number}}}
 */
export function generateDungeon(rng) {
  const width = MAP_WIDTH;
  const height = MAP_HEIGHT;
  let tiles;
  let rooms = [];
  for (let attempt = 0; attempt <= MAX_GEN_RETRY; attempt++) {
    tiles = new Uint8Array(width * height).fill(TILE_WALL);
    rooms = placeRooms(rng, tiles, width, height);
    if (rooms.length >= MIN_ROOMS) break;
  }
  if (rooms.length < MIN_ROOMS) throw new Error('ダンジョンの生成に失敗しました');

  for (let i = 1; i < rooms.length; i++) {
    const a = roomCenter(rooms[i - 1]);
    const b = roomCenter(rooms[i]);
    if (rng.chance(0.5)) {
      carveH(tiles, width, a.x, b.x, a.y);
      carveV(tiles, width, a.y, b.y, b.x);
    } else {
      carveV(tiles, width, a.y, b.y, a.x);
      carveH(tiles, width, a.x, b.x, b.y);
    }
  }

  const start = roomCenter(rooms[0]);
  let farIndex = 1;
  let farDist = -1;
  for (let i = 1; i < rooms.length; i++) {
    const c = roomCenter(rooms[i]);
    const d = Math.abs(c.x - start.x) + Math.abs(c.y - start.y);
    if (d > farDist) { farDist = d; farIndex = i; }
  }
  const sr = rooms[farIndex];
  const stairs = { x: rng.int(sr.x, sr.x + sr.w - 1), y: rng.int(sr.y, sr.y + sr.h - 1) };
  tiles[stairs.y * width + stairs.x] = TILE_STAIRS;

  return { width, height, tiles, rooms, start, stairs };
}
