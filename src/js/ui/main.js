// 入口（ポイント1 詳細設計 8.6、ポイント3 詳細設計 8.4）
import { normalizeSeed } from '../core/rng.js';
import { createApp } from './app.js';

const params = new URLSearchParams(window.location.search);
const app = createApp({
  doc: document,
  win: window,
  fixedSeed: normalizeSeed(params.get('seed')),
  newSeed: () => Date.now() >>> 0,
  // 効果音の AudioContext は、最初の操作のときに作る（ブラウザの自動再生の制限）
  audioFactory: () => {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    return AudioCtx ? new AudioCtx() : null;
  },
});

// デバッグと総合テスト用
window.__dotLabyrinth = app;
