// ゲーム全体の定数（詳細設計 1章）

export const MAP_WIDTH = 40;
export const MAP_HEIGHT = 30;

export const TILE_WALL = 0;
export const TILE_FLOOR = 1;
export const TILE_STAIRS = 2;

export const ROOM_MIN_W = 4;
export const ROOM_MAX_W = 9;
export const ROOM_MIN_H = 3;
export const ROOM_MAX_H = 6;
export const MAX_ROOMS = 9;
export const MIN_ROOMS = 4;
export const ROOM_ATTEMPTS = 80;
export const MAX_GEN_RETRY = 20;

export const FOV_RADIUS = 6;

export const PLAYER_MAX_HP = 30;
export const PLAYER_ATK = 3;
export const PLAYER_DEF = 1;
export const REGEN_INTERVAL = 10;

export const DAMAGE_VARIANCE = 2;

export const RAT_NAME = '影ネズミ';

export const MONSTERS_BASE = 3;
export const MONSTERS_MAX = 10;
export const CHASE_DISTANCE = 8;
export const WANDER_CHANCE = 0.5;

export const MAX_MESSAGES = 50;

// 上、下、左、右の順（敵の移動先を調べる順番でもある）
export const DIRS = Object.freeze([
  Object.freeze({ dx: 0, dy: -1 }),
  Object.freeze({ dx: 0, dy: 1 }),
  Object.freeze({ dx: -1, dy: 0 }),
  Object.freeze({ dx: 1, dy: 0 }),
]);

// ---- ポイント2：成長（詳細設計 1章・2章） ----
export const HP_PER_LEVEL = 6;
export const ATK_PER_LEVEL = 1;
export const DEF_LEVEL_STEP = 2;
export const MAX_LEVEL = 30;
export const EXP_BASE = 5;

// ---- ポイント2：新しい敵（詳細設計 1章・4章） ----
export const CRAB_NAME = 'ひそみガニ';
export const TURTLE_NAME = '苔がめ';
export const CRAB_WAKE_DISTANCE = 5;
export const CRAB_STEPS = 2;

// ---- ポイント3：休める量とひと息（詳細設計 1章・3章） ----
export const REST_LIMIT_MESSAGE = 'この階では、もう体を休められない。先へ進もう。';
/** 階段を降りて新しい階に着いたときに戻る HP（最大HPに対する割合） */
export const DESCEND_HEAL_RATIO = 0.1;

// ---- ポイント4：ともしび（詳細設計 2章） ----
/** 灯が消えたときに見える範囲の半径 */
export const FOV_DARK_RADIUS = 2;
/** ともしびの状態の境目（この値以下で「細い」「消えそう」） */
export const LANTERN_LOW = 30;
export const LANTERN_CRITICAL = 10;

/**
 * 釣り合いの決まり（ポイント4 詳細設計 1.1）。createGame の options.rules で一部を上書きできる
 * （自動プレイで、調整の前後を比べるため。ゲーム本体は常にこの値で動く）。
 */
export const RULES = Object.freeze({
  /** このターン数ごとに、ともしびが 1 減る（歩いていても） */
  burnInterval: 10,
  /** 待つと、さらに減るともしび */
  waitCost: 1,
  /** 自然回復の間隔（ターン）。ともしびが残っているときだけ回復する */
  regenInterval: 10,
  /** 1つの階で自然回復で戻せる HP の上限（その階に着いたときの最大HPに対する割合。ポイント3 の休める量） */
  restRatio: 0.18,
  /** 自然回復で HP が 1 戻るたびに使うともしび */
  regenCost: 0,
  /** 灯が消えているとき、このターン数ごとに HP が 1 減る */
  darkDamageInterval: 5,
  /** 詰め寄り：その場で1ターン使ったとき（待つ・アイテム・特技）、追ってくる敵がもう1歩進む */
  closeIn: true,
  /** 階ごとのアイテムの出方（items.js の placeItems） */
  dropLight: [1, 0.5],
  dropBerry: 0.08,
  dropSand: 0.2,
});

/** 持ち物を置く派生シードの番号（地形と敵の乱数と分ける） */
export const ITEM_SEED_BASE = 10000;
