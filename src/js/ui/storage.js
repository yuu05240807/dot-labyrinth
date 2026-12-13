// 端末のブラウザへの保存（ポイント4 基本設計 5章、詳細設計 8章）。
// localStorage に触るのはこのファイルだけ。保存できない環境（プライベートモード、容量不足、使用禁止）や
// 壊れたデータでも、例外を外に出さずに動く（F-32）。データは端末の中だけに置き、外へ送らない（N-09）。
import { normalizeMeta, createMeta } from '../core/characters.js';
import { serializeGame, deserializeGame } from '../core/save.js';

export const META_KEY = 'dotLabyrinth.meta';
export const RUN_KEY = 'dotLabyrinth.run';

/** window から localStorage を取り出す。使えなければ null（アクセスするだけで例外になる環境がある） */
export function getBackend(win) {
  try {
    const s = win.localStorage;
    const probe = '__dotLabyrinth_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

/**
 * @param {Storage|null} backend localStorage と同じ形のもの（テストでは偽物）。null なら保存しない
 */
export function createStorage(backend) {
  let lastError = null;
  function read(key) {
    if (!backend) return null;
    try {
      const text = backend.getItem(key);
      return text ? JSON.parse(text) : null;
    } catch (e) {
      lastError = e;
      return null;
    }
  }
  function write(key, value) {
    if (!backend) return false;
    try {
      backend.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      lastError = e;
      return false;
    }
  }
  function remove(key) {
    if (!backend) return;
    try {
      backend.removeItem(key);
    } catch (e) {
      lastError = e;
    }
  }
  return {
    get available() {
      return !!backend;
    },
    get lastError() {
      return lastError;
    },
    /** 記録と設定。読めなければ初期値 */
    loadMeta() {
      return normalizeMeta(read(META_KEY));
    },
    saveMeta(meta) {
      return write(META_KEY, meta);
    },
    /** 中断データからゲームを作る。なければ・読めなければ null（読めないデータは消す） */
    loadRun() {
      const data = read(RUN_KEY);
      if (data === null) {
        // 壊れた JSON は read が null を返すので、残っていれば消す
        if (backend) {
          try {
            if (backend.getItem(RUN_KEY) !== null) remove(RUN_KEY);
          } catch (e) {
            lastError = e;
          }
        }
        return null;
      }
      const state = deserializeGame(data);
      if (!state) remove(RUN_KEY);
      return state;
    },
    saveRun(state) {
      if (!backend) return false;
      if (!state || state.status !== 'playing') {
        remove(RUN_KEY);
        return false;
      }
      let data;
      try {
        data = serializeGame(state);
      } catch (e) {
        // 保存に失敗しても、ゲームは止めない（F-32）
        lastError = e;
        return false;
      }
      return write(RUN_KEY, data);
    },
    clearRun() {
      remove(RUN_KEY);
    },
    /** 記録・設定・中断データをすべて消す */
    clearAll() {
      remove(RUN_KEY);
      remove(META_KEY);
      return createMeta();
    },
    /** 保存しているデータの大きさ（文字数。N-09 の確認用） */
    size() {
      if (!backend) return 0;
      let n = 0;
      for (const k of [META_KEY, RUN_KEY]) {
        try {
          const t = backend.getItem(k);
          if (t) n += t.length + k.length;
        } catch {
          /* 読めなければ数えない */
        }
      }
      return n;
    },
  };
}
