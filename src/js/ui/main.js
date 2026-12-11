// 入口（詳細設計 8.6）
import { normalizeSeed } from '../core/rng.js';
import { createApp } from './app.js';

const params = new URLSearchParams(window.location.search);
const app = createApp({
  doc: document,
  win: window,
  fixedSeed: normalizeSeed(params.get('seed')),
  newSeed: () => Date.now() >>> 0,
});

// デバッグと総合テスト用
window.__dotLabyrinth = app;
