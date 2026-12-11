// キーボードと画面ボタンの入力（詳細設計 8.3）

const KEY_MAP = {
  ArrowUp: 'up', w: 'up', W: 'up',
  ArrowDown: 'down', s: 'down', S: 'down',
  ArrowLeft: 'left', a: 'left', A: 'left',
  ArrowRight: 'right', d: 'right', D: 'right',
  ' ': 'wait', '.': 'wait',
  '>': 'descend',
  Enter: 'confirm',
};

export function keyToCommand(key) {
  return Object.prototype.hasOwnProperty.call(KEY_MAP, key) ? KEY_MAP[key] : null;
}

export function commandToAction(command) {
  switch (command) {
    case 'up': return { type: 'move', dx: 0, dy: -1 };
    case 'down': return { type: 'move', dx: 0, dy: 1 };
    case 'left': return { type: 'move', dx: -1, dy: 0 };
    case 'right': return { type: 'move', dx: 1, dy: 0 };
    case 'wait': return { type: 'wait' };
    case 'descend':
    case 'confirm': return { type: 'descend' };
    default: return null;
  }
}

/**
 * キー入力と [data-cmd] ボタンを onCommand(command) につなぐ。
 */
export function bindInput(win, root, onCommand) {
  win.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const command = keyToCommand(e.key);
    if (!command) return;
    e.preventDefault();
    onCommand(command);
  });
  for (const button of root.querySelectorAll('[data-cmd]')) {
    // フォーカスを持たせない（Space キーでボタンが二重に押されるのを防ぐ）
    button.addEventListener('mousedown', (e) => e.preventDefault());
    button.addEventListener('click', (e) => {
      e.preventDefault();
      onCommand(button.dataset.cmd);
    });
  }
}
