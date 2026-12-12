// キーボードと画面ボタンの入力（ポイント1 詳細設計 8.3、ポイント3 詳細設計 4章）
// 押した瞬間に1回動き、押し続けると REPEAT_DELAY_MS 後から REPEAT_INTERVAL_MS ごとに繰り返す。
// OS のキーリピートは使わない。画面のボタンは指が触れたとき（pointerdown）に動く。

export const REPEAT_DELAY_MS = 180;
export const REPEAT_INTERVAL_MS = 100;
export const REPEATABLE = Object.freeze(new Set(['up', 'down', 'left', 'right', 'wait']));

const KEY_MAP = {
  ArrowUp: 'up', w: 'up', W: 'up',
  ArrowDown: 'down', s: 'down', S: 'down',
  ArrowLeft: 'left', a: 'left', A: 'left',
  ArrowRight: 'right', d: 'right', D: 'right',
  ' ': 'wait', '.': 'wait',
  '>': 'descend',
  Enter: 'confirm',
  m: 'sound', M: 'sound',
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
 * 押しっぱなしの繰り返し（詳細設計 4.2）。
 * onCommand(command) が false を返したら繰り返しを止め、離して押し直すまで再開しない。
 * @param {{onCommand:(c:string)=>boolean, setTimer:(f:Function, ms:number)=>any, clearTimer:(id:any)=>void}} deps
 */
export function createRepeater({ onCommand, setTimer, clearTimer }) {
  let held = null;
  let timer = null;

  function cancelTimer() {
    if (timer !== null) clearTimer(timer);
    timer = null;
  }

  function tick() {
    timer = null;
    if (!held) return;
    if (onCommand(held.command) !== false) timer = setTimer(tick, REPEAT_INTERVAL_MS);
  }

  return {
    press(source, command) {
      if (!REPEATABLE.has(command)) {
        onCommand(command);
        return;
      }
      cancelTimer();
      held = { source, command };
      if (onCommand(command) !== false && held && held.source === source) timer = setTimer(tick, REPEAT_DELAY_MS);
    },
    release(source) {
      if (held && held.source === source) {
        cancelTimer();
        held = null;
      }
    },
    stop() {
      cancelTimer();
      held = null;
    },
    isRepeating() {
      return timer !== null;
    },
    heldCommand() {
      return held ? held.command : null;
    },
  };
}

/**
 * キー入力と [data-cmd] ボタンを onCommand(command) につなぐ（詳細設計 4.3）。
 * @param {{setTimeout:Function, clearTimeout:Function}} [timers] 省略時は win のもの
 * @returns 繰り返しの仕組み（Repeater）
 */
export function bindInput(win, root, onCommand, timers) {
  const t = timers || win;
  const repeater = createRepeater({
    onCommand,
    setTimer: (f, ms) => t.setTimeout(f, ms),
    clearTimer: (id) => t.clearTimeout(id),
  });

  win.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const command = keyToCommand(e.key);
    if (!command) return;
    e.preventDefault();
    if (e.repeat) return; // OS のキーリピートは使わない（M-2）
    repeater.press(`key:${command}`, command);
  });
  win.addEventListener('keyup', (e) => {
    const command = keyToCommand(e.key);
    if (command && REPEATABLE.has(command)) repeater.release(`key:${command}`);
  });
  win.addEventListener('blur', () => repeater.stop());

  for (const button of root.querySelectorAll('[data-cmd]')) {
    const cmd = button.dataset.cmd;
    const source = `btn:${cmd}`;
    let pressedByPointer = false;
    // フォーカスを持たせない（Space キーでボタンが二重に押されるのを防ぐ）
    button.addEventListener('mousedown', (e) => e.preventDefault());
    button.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button > 0) return;
      e.preventDefault();
      pressedByPointer = true;
      repeater.press(source, cmd);
    });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
      button.addEventListener(type, () => repeater.release(source));
    }
    button.addEventListener('click', (e) => {
      e.preventDefault();
      if (pressedByPointer) {
        pressedByPointer = false; // pointerdown で処理済み
        return;
      }
      onCommand(cmd);
    });
    button.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  return repeater;
}
