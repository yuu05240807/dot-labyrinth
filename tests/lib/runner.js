// 小さなテストの仕組み。結果を1行1件で書き出す。
const tests = [];
let currentGroup = '';

export function describe(group, body) {
  const prev = currentGroup;
  currentGroup = group;
  body();
  currentGroup = prev;
}

export function test(name, fn) {
  tests.push({ group: currentGroup, name, fn });
}

class AssertionError extends Error {}

function show(v) {
  try { return JSON.stringify(v); } catch { return String(v); }
}

export const assert = {
  ok(value, message = '') {
    if (!value) throw new AssertionError(`ok 失敗 ${message}`);
  },
  equal(actual, expected, message = '') {
    if (actual !== expected) throw new AssertionError(`期待 ${show(expected)} 実際 ${show(actual)} ${message}`);
  },
  notEqual(actual, expected, message = '') {
    if (actual === expected) throw new AssertionError(`${show(actual)} と異なるはず ${message}`);
  },
  deepEqual(actual, expected, message = '') {
    const a = show(actual);
    const e = show(expected);
    if (a !== e) throw new AssertionError(`期待 ${e} 実際 ${a} ${message}`);
  },
  between(actual, lo, hi, message = '') {
    if (!(actual >= lo && actual <= hi)) throw new AssertionError(`${show(actual)} が ${lo}〜${hi} にない ${message}`);
  },
  includes(text, part, message = '') {
    if (!String(text).includes(part)) throw new AssertionError(`${show(text)} に ${show(part)} が含まれない ${message}`);
  },
  throws(fn, message = '') {
    try { fn(); } catch { return; }
    throw new AssertionError(`例外が出なかった ${message}`);
  },
};

/** 記録用の値（性能の測定値など）を結果に出す */
const notes = [];
export function note(text) {
  notes.push(text);
}

export function registerFailure(group, name, error) {
  tests.push({ group, name, fn: () => { throw error; } });
}

export async function run(out) {
  const lines = [];
  let pass = 0;
  let fail = 0;
  for (const t of tests) {
    try {
      await t.fn();
      pass++;
      lines.push(`PASS [${t.group}] ${t.name}`);
    } catch (e) {
      fail++;
      lines.push(`FAIL [${t.group}] ${t.name} :: ${e && e.message ? e.message : e}`);
    }
    out.textContent = `${lines.join('\n')}\nRUNNING`;
  }
  for (const n of notes) lines.push(`NOTE ${n}`);
  lines.push(`SUMMARY total=${pass + fail} pass=${pass} fail=${fail}`);
  out.textContent = lines.join('\n');
  document.title = fail === 0 ? 'ALL PASS' : `FAIL ${fail}`;
  return { pass, fail };
}
