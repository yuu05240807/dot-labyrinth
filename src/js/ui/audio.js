// 効果音（ポイント3 詳細設計 6章）。Web Audio API で、音のデータからコードで合成する。
// 音の素材ファイルは使わない（N-07）。既存のゲームの音もまねない。すべてこのプロジェクトで作った音。
// AudioContext は、ユーザーの操作の中で呼ばれる unlock() で作る（ブラウザの自動再生の制限）。

/** 音のデータ。wave、f＝[始まり, 終わり] Hz、t＝始まる時刻（秒）、d＝長さ（秒）、v＝音量 */
export const SOUNDS = Object.freeze({
  hit: [
    { wave: 'square', f: [660, 330], t: 0, d: 0.06, v: 0.16 },
    { wave: 'noise', t: 0, d: 0.03, v: 0.1 },
  ],
  kill: [
    { wave: 'square', f: [523, 523], t: 0, d: 0.05, v: 0.14 },
    { wave: 'square', f: [784, 1046], t: 0.05, d: 0.09, v: 0.14 },
  ],
  hurt: [
    { wave: 'sawtooth', f: [220, 110], t: 0, d: 0.12, v: 0.18 },
    { wave: 'noise', t: 0, d: 0.08, v: 0.14 },
  ],
  levelup: [
    { wave: 'triangle', f: [523, 523], t: 0, d: 0.08, v: 0.22 },
    { wave: 'triangle', f: [659, 659], t: 0.08, d: 0.08, v: 0.22 },
    { wave: 'triangle', f: [784, 784], t: 0.16, d: 0.16, v: 0.22 },
  ],
  descend: [{ wave: 'triangle', f: [600, 200], t: 0, d: 0.25, v: 0.2 }],
  dead: [{ wave: 'triangle', f: [400, 80], t: 0, d: 0.6, v: 0.22 }],
  wake: [
    { wave: 'square', f: [1200, 1200], t: 0, d: 0.04, v: 0.1 },
    { wave: 'square', f: [1500, 1500], t: 0.07, d: 0.05, v: 0.1 },
  ],
  bump: [{ wave: 'triangle', f: [150, 120], t: 0, d: 0.04, v: 0.08 }],
  start: [
    { wave: 'square', f: [523, 523], t: 0, d: 0.07, v: 0.12 },
    { wave: 'square', f: [784, 784], t: 0.08, d: 0.12, v: 0.12 },
  ],
  restLimit: [
    { wave: 'triangle', f: [300, 300], t: 0, d: 0.1, v: 0.14 },
    { wave: 'triangle', f: [240, 240], t: 0.12, d: 0.14, v: 0.14 },
  ],
  // ポイント4：拾う、使う、特技、ともしびの知らせ
  pickup: [
    { wave: 'triangle', f: [880, 880], t: 0, d: 0.05, v: 0.14 },
    { wave: 'triangle', f: [1320, 1320], t: 0.05, d: 0.07, v: 0.14 },
  ],
  useItem: [{ wave: 'sine', f: [440, 880], t: 0, d: 0.18, v: 0.2 }],
  skill: [
    { wave: 'triangle', f: [392, 392], t: 0, d: 0.06, v: 0.18 },
    { wave: 'triangle', f: [587, 784], t: 0.06, d: 0.14, v: 0.18 },
  ],
  lantern: [
    { wave: 'sine', f: [520, 390], t: 0, d: 0.16, v: 0.16 },
    { wave: 'sine', f: [390, 260], t: 0.18, d: 0.2, v: 0.16 },
  ],
});

export const SOUND_PRIORITY = Object.freeze(['dead', 'levelup', 'kill', 'hurt', 'hit', 'wake', 'lantern', 'skill', 'useItem', 'pickup', 'descend', 'restLimit', 'bump']);
export const MAX_SOUNDS_PER_ACTION = 3;
export const MASTER_VOLUME = 0.5;
const NOISE_SECONDS = 0.2;

/** 出来事の詳細から、鳴らす音の名前を決める（6.3） */
export function soundsFor(details) {
  const names = new Set();
  for (const d of details || []) {
    if (d.type === 'hit' && !d.killed) names.add('hit');
    else if (d.type === 'kill') names.add('kill');
    else if (d.type === 'hurt') names.add('hurt');
    else if (d.type === 'levelup') names.add('levelup');
    else if (d.type === 'wake') names.add('wake');
    else if (d.type === 'descend') names.add('descend');
    else if (d.type === 'restLimit') names.add('restLimit');
    else if (d.type === 'blocked') names.add('bump');
    else if (d.type === 'dead') names.add('dead');
    else if (d.type === 'pickup') names.add('pickup');
    else if (d.type === 'useItem') names.add('useItem');
    else if (d.type === 'skill') names.add('skill');
    else if (d.type === 'lantern') names.add('lantern');
  }
  return SOUND_PRIORITY.filter((n) => names.has(n)).slice(0, MAX_SOUNDS_PER_ACTION);
}

/** 白色雑音の値（xorshift32。Math.random は使わない） */
function noiseSamples(length) {
  const out = new Float32Array(length);
  let x = 0x2f6b9d31;
  for (let i = 0; i < length; i++) {
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    out[i] = (x / 4294967296) * 2 - 1;
  }
  return out;
}

/**
 * @param {{factory:()=>(AudioContext|null)}} options factory は AudioContext を作る関数（テストでは偽物）
 */
export function createAudio({ factory } = {}) {
  let ctx = null;
  let master = null;
  let noise = null;
  let failed = false;
  let primed = false;
  const audio = {
    enabled: true,
    lastPlayed: [],
    get available() {
      return !failed;
    },
    get context() {
      return ctx;
    },
    /** 解除を呼んだ回数（テスト用） */
    unlockCalls: 0,
    /**
     * ユーザーの操作の中で呼ぶ（ポイント4 詳細設計 10.2、指摘 No.23）。AudioContext を作り、止まっていれば resume する。
     * iPhone の Safari 向けに、作ったときと、まだ running でないあいだは呼ばれるたびに、無音の短い音（1サンプル）を鳴らす
     * （ユーザーの操作の処理の中で鳴らすと、以後の音が出るようになる）。
     * 'suspended' だけでなく 'interrupted'（iPhone で電話や別のアプリのあと）でも resume する。何度呼んでもよい。
     */
    unlock() {
      audio.unlockCalls += 1;
      if (failed) return;
      try {
        if (!ctx) {
          ctx = factory ? factory() : null;
          if (!ctx) {
            failed = true;
            return;
          }
          master = ctx.createGain();
          master.gain.value = MASTER_VOLUME;
          master.connect(ctx.destination);
        }
        if (ctx.state !== 'running' && ctx.state !== 'closed' && typeof ctx.resume === 'function') {
          const p = ctx.resume();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }
        if (!primed || ctx.state !== 'running') {
          primed = true;
          try {
            const buf = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
            const src = ctx.createBufferSource();
            src.buffer = buf;
            src.connect(ctx.destination);
            src.start(0);
          } catch {
            // 無音の音が鳴らせなくても、効果音は試す
          }
        }
      } catch {
        failed = true;
        ctx = null;
      }
    },
    setEnabled(on) {
      audio.enabled = !!on;
    },
    toggle() {
      audio.enabled = !audio.enabled;
      return audio.enabled;
    },
    /** 1つの音を鳴らす。鳴らしたら true */
    play(name) {
      const tones = SOUNDS[name];
      if (!audio.enabled || !ctx || failed || !tones) return false;
      try {
        const t0 = ctx.currentTime + 0.005;
        for (const tone of tones) {
          const start = t0 + tone.t;
          const end = start + tone.d;
          let src;
          if (tone.wave === 'noise') {
            if (!noise) {
              const len = Math.max(1, Math.floor(ctx.sampleRate * NOISE_SECONDS));
              noise = ctx.createBuffer(1, len, ctx.sampleRate);
              noise.getChannelData(0).set(noiseSamples(len));
            }
            src = ctx.createBufferSource();
            src.buffer = noise;
          } else {
            src = ctx.createOscillator();
            src.type = tone.wave;
            src.frequency.setValueAtTime(tone.f[0], start);
            if (tone.f[1] !== tone.f[0]) src.frequency.exponentialRampToValueAtTime(tone.f[1], end);
          }
          const gain = ctx.createGain();
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.linearRampToValueAtTime(tone.v, start + 0.005);
          gain.gain.exponentialRampToValueAtTime(0.0001, end);
          src.connect(gain);
          gain.connect(master);
          src.start(start);
          src.stop(end + 0.02);
        }
        return true;
      } catch {
        return false;
      }
    },
    /** 出来事の詳細に合う音を鳴らす。鳴らそうとした名前を返す */
    playFor(details) {
      const names = soundsFor(details);
      audio.lastPlayed = names;
      for (const n of names) audio.play(n);
      return names;
    },
  };
  return audio;
}
