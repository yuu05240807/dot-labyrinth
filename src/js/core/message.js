// メッセージの追加（詳細設計 7章 addMessage）
import { MAX_MESSAGES } from './constants.js';

export function addMessage(state, text) {
  state.messages.push(text);
  if (state.messages.length > MAX_MESSAGES) {
    state.messages.splice(0, state.messages.length - MAX_MESSAGES);
  }
}
