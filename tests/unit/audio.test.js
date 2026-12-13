// 効果音（src/js/ui/audio.js）の単体テスト。ポイント3 詳細設計 6章、10章。
// 本物の音は鳴らさない。偽物の AudioContext で、作られたノードと呼ばれた関数を記録する。
import { describe, test, assert } from '../lib/runner.js';
import { SOUNDS, SOUND_PRIORITY, MAX_SOUNDS_PER_ACTION, MASTER_VOLUME, soundsFor, createAudio } from '../../src/js/ui/audio.js';

/** 偽物の AudioContext */
function fakeContext({ state = 'running', sampleRate = 8000 } = {}) {
  const log = { oscillators: [], sources: [], gains: [], buffers: [], resumed: 0 };
  function param(value = 0) {
    const p = { value, calls: [] };
    for (const m of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime']) {
      p[m] = (v, t) => { p.calls.push([m, v, t]); };
    }
    return p;
  }
  function node(extra) {
    return { connected: [], connect(n) { this.connected.push(n); }, ...extra };
  }
  const ctx = {
    state,
    sampleRate,
    currentTime: 1,
    destination: node({ name: 'destination' }),
    resume() { log.resumed++; ctx.state = 'running'; return Promise.resolve(); },
    createGain() { const g = node({ gain: param(1) }); log.gains.push(g); return g; },
    createOscillator() {
      const o = node({ type: 'sine', frequency: param(440), started: null, stopped: null });
      o.start = (t) => { o.started = t; };
      o.stop = (t) => { o.stopped = t; };
      log.oscillators.push(o);
      return o;
    },
    createBuffer(ch, len, rate) {
      const data = new Float32Array(len);
      const b = { ch, len, rate, data, getChannelData: () => data };
      log.buffers.push(b);
      return b;
    },
    createBufferSource() {
      const s = node({ buffer: null, started: null, stopped: null });
      s.start = (t) => { s.started = t; };
      s.stop = (t) => { s.stopped = t; };
      log.sources.push(s);
      return s;
    },
  };
  return { ctx, log };
}

function ready(opts) {
  const f = fakeContext(opts);
  const audio = createAudio({ factory: () => f.ctx });
  audio.unlock();
  // ポイント4：解除のときに鳴らす無音の音（iPhone 向け）の記録は、ここで消しておく
  f.log.buffers.length = 0;
  f.log.sources.length = 0;
  return { audio, ...f };
}

describe('audio', () => {
  test('UT-AUD-01 音の一覧は設計の14種類（ポイント4 で pickup・useItem・skill・lantern を追加）で、データの形が正しい', () => {
    assert.deepEqual(Object.keys(SOUNDS).sort(),
      ['bump', 'dead', 'descend', 'hit', 'hurt', 'kill', 'lantern', 'levelup', 'pickup', 'restLimit', 'skill', 'start', 'useItem', 'wake']);
    for (const [name, tones] of Object.entries(SOUNDS)) {
      assert.ok(tones.length >= 1, name);
      for (const t of tones) {
        assert.ok(['square', 'sawtooth', 'triangle', 'sine', 'noise'].includes(t.wave), `${name} の wave`);
        if (t.wave !== 'noise') assert.ok(t.f.length === 2 && t.f[0] > 0 && t.f[1] > 0, `${name} の高さ`);
        assert.ok(t.t >= 0 && t.d > 0 && t.v > 0 && t.v <= 0.3, `${name} の時刻・長さ・音量`);
      }
    }
    assert.deepEqual(SOUND_PRIORITY, ['dead', 'levelup', 'kill', 'hurt', 'hit', 'wake', 'lantern', 'skill', 'useItem', 'pickup', 'descend', 'restLimit', 'bump']);
    assert.equal(MAX_SOUNDS_PER_ACTION, 3);
    assert.equal(MASTER_VOLUME, 0.5);
  });

  test('UT-AUD-02 soundsFor：出来事と音の対応（hit は killed のときは鳴らさない）', () => {
    const one = (d) => soundsFor([d]);
    assert.deepEqual(one({ type: 'hit', killed: false }), ['hit']);
    assert.deepEqual(one({ type: 'hit', killed: true }), []);
    assert.deepEqual(one({ type: 'kill' }), ['kill']);
    assert.deepEqual(one({ type: 'hurt' }), ['hurt']);
    assert.deepEqual(one({ type: 'levelup' }), ['levelup']);
    assert.deepEqual(one({ type: 'wake' }), ['wake']);
    assert.deepEqual(one({ type: 'descend' }), ['descend']);
    assert.deepEqual(one({ type: 'restLimit' }), ['restLimit']);
    assert.deepEqual(one({ type: 'blocked' }), ['bump']);
    assert.deepEqual(one({ type: 'dead' }), ['dead']);
    for (const type of ['move', 'wait', 'stairs']) assert.deepEqual(one({ type }), [], type);
    assert.deepEqual(soundsFor([]), []);
    assert.deepEqual(soundsFor(undefined), []);
  });

  test('UT-AUD-03 soundsFor：同じ音は1つ、優先の順に並べ、最大3つ', () => {
    assert.deepEqual(soundsFor([{ type: 'hurt' }, { type: 'hurt' }, { type: 'hurt' }]), ['hurt']);
    assert.deepEqual(soundsFor([{ type: 'blocked' }, { type: 'hit', killed: false }, { type: 'hurt' }]), ['hurt', 'hit', 'bump']);
    assert.deepEqual(soundsFor([
      { type: 'restLimit' }, { type: 'hit', killed: true }, { type: 'kill' }, { type: 'levelup' }, { type: 'hurt' }, { type: 'dead' },
    ]), ['dead', 'levelup', 'kill']);
  });

  test('UT-AUD-04 unlock で AudioContext を作り、全体の音量 0.5 で destination につなぐ', () => {
    const f = fakeContext();
    let made = 0;
    const audio = createAudio({ factory: () => { made++; return f.ctx; } });
    assert.equal(audio.context, null, '最初の操作までは作らない');
    assert.ok(audio.available, '作る前は使えるとみなす');
    assert.ok(!audio.play('hit'), 'unlock 前は鳴らない');
    audio.unlock();
    audio.unlock();
    assert.equal(made, 1, '2回目の unlock では作り直さない');
    assert.equal(audio.context, f.ctx);
    assert.equal(f.log.gains.length, 1);
    assert.equal(f.log.gains[0].gain.value, 0.5);
    assert.ok(f.log.gains[0].connected.includes(f.ctx.destination));
  });

  test('UT-AUD-05 unlock：止まっている（suspended）context に resume を呼ぶ。動いていれば呼ばない', () => {
    const s = ready({ state: 'suspended' });
    assert.equal(s.log.resumed, 1);
    s.audio.unlock();
    assert.equal(s.log.resumed, 1, '動き出したら呼ばない');
    const r = ready({ state: 'running' });
    assert.equal(r.log.resumed, 0);
    // resume が失敗（reject）しても例外にならない
    const f = fakeContext({ state: 'suspended' });
    f.ctx.resume = () => Promise.reject(new Error('NotAllowed'));
    const a = createAudio({ factory: () => f.ctx });
    a.unlock();
    assert.ok(a.available);
  });

  test('UT-AUD-06 play：音のデータどおりにノードを作り、start と stop を予約する', () => {
    const { audio, log, ctx } = ready();
    assert.ok(audio.play('levelup'));
    assert.equal(log.oscillators.length, 3, 'levelup は3音');
    const master = log.gains[0];
    log.oscillators.forEach((o, i) => {
      const tone = SOUNDS.levelup[i];
      assert.equal(o.type, 'triangle');
      assert.deepEqual(o.frequency.calls[0].slice(0, 2), ['setValueAtTime', tone.f[0]]);
      assert.ok(near(o.started, ctx.currentTime + 0.005 + tone.t), `${i} の始まり`);
      assert.ok(near(o.stopped, o.started + tone.d + 0.02), `${i} の終わり`);
      const g = o.connected[0];
      assert.ok(g.connected.includes(master), '音ごとの音量 → 全体の音量');
      const env = g.gain.calls.map((c) => c[0]);
      assert.deepEqual(env, ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime']);
      assert.equal(g.gain.calls[1][1], tone.v);
    });
    // 高さが変わる音は指数で変える
    audio.play('descend');
    const d = log.oscillators[3];
    assert.deepEqual(d.frequency.calls.map((c) => [c[0], c[1]]), [['setValueAtTime', 600], ['exponentialRampToValueAtTime', 200]]);
  });

  test('UT-AUD-07 play：雑音は 0.2 秒のバッファを1回だけ作って使い回す', () => {
    const { audio, log } = ready({ sampleRate: 8000 });
    assert.ok(audio.play('hit'));
    assert.ok(audio.play('hurt'));
    assert.equal(log.buffers.length, 1, 'バッファは1つ');
    assert.equal(log.buffers[0].len, 1600, '8000Hz × 0.2 秒');
    assert.equal(log.sources.length, 2);
    assert.ok(log.sources.every((s) => s.buffer === log.buffers[0] && s.started !== null));
    const data = log.buffers[0].data;
    let min = 1; let max = -1; let sum = 0;
    for (const v of data) { min = Math.min(min, v); max = Math.max(max, v); sum += v; }
    assert.ok(min >= -1 && max < 1, '値は −1〜1');
    assert.ok(max - min > 1.5, '幅広く散らばる');
    assert.ok(Math.abs(sum / data.length) < 0.1, '平均はほぼ0');
  });

  test('UT-AUD-08 雑音は乱数の状態に頼らず、毎回同じ値になる（Math.random を使わない）', () => {
    const a = ready({ sampleRate: 8000 });
    a.audio.play('hit');
    const b = ready({ sampleRate: 8000 });
    b.audio.play('hit');
    assert.deepEqual(Array.from(a.log.buffers[0].data.slice(0, 50)), Array.from(b.log.buffers[0].data.slice(0, 50)));
    // Math.random を一時的に例外を出す関数に替えても鳴らせる
    const orig = Math.random;
    Math.random = () => { throw new Error('Math.random は使わない'); };
    try {
      const c = ready({ sampleRate: 8000 });
      assert.ok(c.audio.play('hurt'), 'Math.random なしで鳴らせた');
    } finally {
      Math.random = orig;
    }
  });

  test('UT-AUD-09 すべての音を鳴らせる。不明な名前は false', () => {
    const { audio } = ready();
    for (const name of Object.keys(SOUNDS)) assert.ok(audio.play(name), name);
    assert.ok(!audio.play('nothing'));
    assert.ok(!audio.play('toString'));
  });

  test('UT-AUD-10 切（setEnabled(false)・toggle）では鳴らさない。入に戻すと鳴る', () => {
    const { audio, log } = ready();
    assert.equal(audio.enabled, true, '最初は入');
    audio.setEnabled(false);
    assert.ok(!audio.play('hit'));
    assert.deepEqual(audio.playFor([{ type: 'hurt' }]), ['hurt'], 'playFor は名前を返す');
    assert.equal(log.oscillators.length + log.sources.length, 0, '何も作らない');
    assert.equal(audio.toggle(), true);
    assert.ok(audio.play('hit'));
    assert.equal(audio.toggle(), false);
    assert.equal(audio.enabled, false);
  });

  test('UT-AUD-11 playFor：soundsFor の順に鳴らし、lastPlayed に記録する', () => {
    const { audio, log } = ready();
    const names = audio.playFor([{ type: 'blocked' }, { type: 'hurt' }]);
    assert.deepEqual(names, ['hurt', 'bump']);
    assert.deepEqual(audio.lastPlayed, ['hurt', 'bump']);
    assert.equal(log.oscillators[0].type, 'sawtooth', '先に hurt');
    assert.equal(log.oscillators[1].type, 'triangle', '次に bump');
    audio.playFor([]);
    assert.deepEqual(audio.lastPlayed, []);
  });

  test('UT-AUD-12 音を出せない環境：factory なし・null・例外でも止まらず、available が false', () => {
    for (const factory of [null, () => null, () => { throw new Error('no audio'); }]) {
      const audio = createAudio({ factory });
      audio.unlock();
      assert.ok(!audio.available);
      assert.ok(!audio.play('hit'));
      assert.deepEqual(audio.playFor([{ type: 'hit', killed: false }]), ['hit']);
      audio.unlock();
      assert.ok(!audio.available);
    }
    const audio = createAudio();
    audio.unlock();
    assert.ok(!audio.available, '引数なしでも止まらない');
    // 鳴らす途中でノードの作成が失敗しても false を返す
    const f = fakeContext();
    const a = createAudio({ factory: () => f.ctx });
    a.unlock();
    f.ctx.createOscillator = () => { throw new Error('broken'); };
    assert.ok(!a.play('descend'));
  });
});

function near(a, b, eps = 1e-9) {
  return Math.abs(a - b) < eps;
}

describe('audio（ポイント4）', () => {
  test('UT-AUD-13 unlock：suspended のあいだは呼ばれるたびに resume と無音の音。running になったら resume しない', () => {
    const f = fakeContext({ state: 'suspended' });
    f.ctx.resume = () => { f.log.resumed++; return Promise.resolve(); }; // まだ動かない
    const audio = createAudio({ factory: () => f.ctx });
    audio.unlock();
    audio.unlock();
    assert.equal(f.log.resumed, 2);
    assert.equal(f.log.sources.length, 2, '無音の音を2回');
    assert.equal(f.log.buffers[0].len, 1, '1サンプルの無音');
    f.ctx.state = 'running';
    audio.unlock();
    assert.equal(f.log.resumed, 2, 'running なら resume しない');
    assert.equal(f.log.sources.length, 2, 'running なら無音の音も鳴らさない');
    assert.equal(audio.unlockCalls, 3);
  });

  test('UT-AUD-14 unlock：iPhone の interrupted（電話のあとなど）でも resume する。closed では呼ばない', () => {
    const f = fakeContext({ state: 'running' });
    const audio = createAudio({ factory: () => f.ctx });
    audio.unlock();
    f.ctx.state = 'interrupted';
    audio.unlock();
    assert.equal(f.log.resumed, 1);
    f.ctx.state = 'closed';
    f.ctx.resume = () => { throw new Error('closed'); };
    audio.unlock();
    assert.ok(audio.available, 'closed でも止まらない');
  });

  test('UT-AUD-15 無音の音を作れない環境でも、効果音は鳴らせる', () => {
    const f = fakeContext({ state: 'running' });
    const real = f.ctx.createBufferSource;
    f.ctx.createBufferSource = () => { throw new Error('no'); };
    const audio = createAudio({ factory: () => f.ctx });
    audio.unlock();
    f.ctx.createBufferSource = real;
    assert.ok(audio.available);
    assert.ok(audio.play('pickup'));
  });

  test('UT-AUD-16 soundsFor：拾う・使う・特技・ともしびの知らせの音', () => {
    assert.deepEqual(soundsFor([{ type: 'pickup' }]), ['pickup']);
    assert.deepEqual(soundsFor([{ type: 'useItem' }]), ['useItem']);
    assert.deepEqual(soundsFor([{ type: 'skill' }]), ['skill']);
    assert.deepEqual(soundsFor([{ type: 'lantern', level: 1 }]), ['lantern']);
    assert.deepEqual(soundsFor([{ type: 'dark' }]), [], '暗闇の冷え（5ターンごと）は鳴らさない');
    assert.deepEqual(soundsFor([{ type: 'pickup' }, { type: 'hurt' }]), ['hurt', 'pickup']);
  });
});
