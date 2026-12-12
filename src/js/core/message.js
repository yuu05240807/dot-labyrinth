// メッセージの追加（ポイント1 詳細設計 7章 addMessage、ポイント3 詳細設計 3.3）
import { MAX_MESSAGES } from './constants.js';

/** メッセージを加える。messageTotal（今までに出した総数）を1増やす */
export function addMessage(state, text) {
  state.messages.push(text);
  state.messageTotal = (state.messageTotal || 0) + 1;
  if (state.messages.length > MAX_MESSAGES) {
    state.messages.splice(0, state.messages.length - MAX_MESSAGES);
  }
}

/** いちばん新しい操作で出たメッセージ（古い順）。操作の前に出たものは含まない */
export function batchMessages(state) {
  const total = state.messageTotal || state.messages.length;
  const start = state.batchStart === undefined ? total - 1 : state.batchStart;
  const n = Math.max(0, Math.min(state.messages.length, total - start));
  return state.messages.slice(state.messages.length - n);
}
