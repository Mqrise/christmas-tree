// WebAudio 程序化音效：铃音、开盒、生长琶音、铃音旋律、爆散、雪夜环境声
const STORAGE_KEY = 'xmas-muted';
// 音效模式：default = 默认音效（程序化合成）；accent = 点缀音效（背景音乐）
// 每次进入页面固定从「点缀音效」开始，不持久化模式选择

// 音阶（C 大调五声 + 高音区），用于球饰与生长琶音
const SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98, 1760.0];

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.sfx = null;
    this.noiseBuffer = null;
    this.ambient = null;
    this.muted = localStorage.getItem(STORAGE_KEY) === '1';
    this.mode = 'accent';
    try {
      // 清理旧版本持久化的音效模式，避免残留
      localStorage.removeItem('xmas-sound-mode');
    } catch (e) {
      // 忽略
    }
    this.unlocked = false;
    // 点缀音效（背景音乐）：优先 WebAudio 解码缓冲播放（起播无流式缓冲等待），失败时回退原生 <audio>
    this.musicUrl = null;
    this.musicData = null;
    this.musicBuffer = null;
    this.musicGain = null;
    this.musicSource = null;
    this._decoding = false;
    this._decodeFailed = false;
    this._fetchTried = 0;
    this._audioEl = null;
    this._fallbackActive = false;
    this._fallbackTimer = 0;
    this._musicShouldPlay = false;
    this._musicWanted = false;
    this._musicWasPlaying = false;
    this.onRunning = null;
    this._applyAudioSession();
  }

  // iOS 16.4+：声明为播放类型，静音键拨到静音时 WebAudio 仍可发声
  _applyAudioSession() {
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
    } catch (e) {
      // 浏览器不支持则忽略
    }
  }

  _notifyRunning() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    this._tryDecodeMusic();
    if (this.onRunning) this.onRunning();
  }

  // 必须在用户手势中调用；可重复调用（会尝试恢复被挂起的 AudioContext）
  unlock() {
    this._applyAudioSession();
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.85;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 6;
      // 合成音效总线：切到「点缀音效」模式时静音，两种音效互斥
      this.sfx = this.ctx.createGain();
      this.sfx.gain.value = this.mode === 'default' ? 1 : 0;
      this.sfx.connect(this.master);
      // 背景音乐总线
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.9;
      this.musicGain.connect(this.master);
      this.master.connect(comp);
      comp.connect(this.ctx.destination);
      this.noiseBuffer = this._makeNoise();
      this.ctx.onstatechange = () => this._notifyRunning();
    }
    if (this.ctx.state === 'suspended') {
      const p = this.ctx.resume();
      if (p && p.then) p.then(() => this._notifyRunning()).catch(() => {});
    } else {
      this._notifyRunning();
    }
    this.unlocked = true;
    // 点缀音效应播放但尚未响时（被拦截/解码中/上下文被挂起），在下一次用户手势里重试
    if (this.mode === 'accent' && this._musicShouldPlay && !this._isPlaying()) {
      const el = this._audioEl;
      const stalled = el && this._fallbackActive && el.paused && !el.ended;
      if (this._musicWanted || stalled) {
        this._musicWanted = false;
        this.startMusic();
      }
    }
  }

  // 立即开始下载背景音乐（异步，不阻塞首屏），供解码为 AudioBuffer 后即时起播
  preloadMusic(url) {
    this.musicUrl = url;
    this._fetchMusic();
  }

  _fetchMusic() {
    if (!this.musicUrl || this.musicData || this.musicBuffer) return;
    const attempt = () => {
      fetch(this.musicUrl)
        .then((r) => {
          if (!r.ok) throw new Error('fetch failed');
          return r.arrayBuffer();
        })
        .then((buf) => {
          this.musicData = buf;
          this._tryDecodeMusic();
        })
        .catch(() => {
          if (this._fetchTried < 1) {
            this._fetchTried += 1;
            setTimeout(attempt, 1200);
          }
        });
    };
    attempt();
  }

  _tryDecodeMusic() {
    if (this._decodeFailed || !this.ctx || !this.musicData || this.musicBuffer || this._decoding) return;
    // 等 AudioContext 恢复运行后再解码，避免 iOS 在 suspended 状态解码失败
    if (this.ctx.state !== 'running') return;
    this._decoding = true;
    const onFail = () => {
      this._decoding = false;
      this._decodeFailed = true;
      if (this._musicShouldPlay && this.mode === 'accent') this._startFallbackPlay();
    };
    try {
      this.ctx.decodeAudioData(
        this.musicData.slice(0),
        (buf) => {
          this.musicBuffer = buf;
          this.musicData = null;
          this._decoding = false;
          if (this._musicShouldPlay && this.mode === 'accent' && !this._fallbackActive) {
            this._playBuffer();
          }
        },
        onFail
      );
    } catch (e) {
      onFail();
    }
  }

  _ensureAudioEl() {
    if (this._audioEl || !this.musicUrl) return this._audioEl;
    const el = new Audio();
    el.src = this.musicUrl;
    el.preload = 'auto';
    el.loop = false;
    el.playsInline = true;
    el.setAttribute('playsinline', '');
    el.volume = 0.9;
    el.muted = this.muted;
    this._audioEl = el;
    return el;
  }

  _isPlaying() {
    if (this.musicSource && this.ctx && this.ctx.state === 'running') return true;
    if (this._fallbackActive && this._audioEl && !this._audioEl.paused && !this._audioEl.ended) return true;
    return false;
  }

  _stopBuffer() {
    if (!this.musicSource) return;
    const src = this.musicSource;
    this.musicSource = null;
    try {
      src.stop();
    } catch (e) {
      // 已停止则忽略
    }
  }

  _pauseFallback() {
    if (!this._audioEl || this._audioEl.paused) return;
    try {
      this._audioEl.pause();
    } catch (e) {
      // 忽略
    }
  }

  // 用已解码的 AudioBuffer 立即起播（不循环）
  _playBuffer() {
    if (!this.ctx || !this.musicBuffer || !this.musicGain) return false;
    try {
      if (this.ctx.state === 'suspended') {
        const p = this.ctx.resume();
        if (p && p.then) p.then(() => this._notifyRunning()).catch(() => {});
      }
      this._stopBuffer();
      this._pauseFallback();
      this._fallbackActive = false;
      clearTimeout(this._fallbackTimer);
      const src = this.ctx.createBufferSource();
      src.buffer = this.musicBuffer;
      src.loop = false;
      src.connect(this.musicGain);
      src.onended = () => {
        if (this.musicSource === src) this.musicSource = null;
      };
      this.musicSource = src;
      src.start(0);
      this._musicWanted = this.ctx.state !== 'running';
      return true;
    } catch (e) {
      return false;
    }
  }

  // 原生 <audio> 流式回退（不循环）
  _startFallbackPlay() {
    if (this.mode !== 'accent' || !this.musicUrl) return;
    const el = this._ensureAudioEl();
    if (!el) return;
    this._stopBuffer();
    this._fallbackActive = true;
    clearTimeout(this._fallbackTimer);
    el.muted = this.muted;
    // 仅在已有元数据时归零，避免未加载完成时设置 currentTime 导致部分移动端播放失败
    if (el.readyState > 0) {
      try {
        el.currentTime = 0;
      } catch (e) {
        // 忽略
      }
    }
    const p = el.play();
    if (p && p.catch) {
      p.catch(() => {
        // 被浏览器拦截时记录，等下一次用户手势再重试
        this._musicWanted = true;
      });
    } else {
      this._musicWanted = false;
    }
  }

  // 切换音效模式：二选一，互斥播放
  setMode(mode) {
    const next = mode === 'accent' ? 'accent' : 'default';
    this.mode = next;
    if (this.sfx) {
      const t = this.ctx.currentTime;
      this.sfx.gain.cancelScheduledValues(t);
      this.sfx.gain.setTargetAtTime(next === 'default' ? 1 : 0, t, 0.05);
    }
    if (next === 'accent') {
      this._applyAudioSession();
      if (this.ctx && this.ctx.state === 'suspended') {
        const p = this.ctx.resume();
        if (p && p.then) p.then(() => this._notifyRunning()).catch(() => {});
      }
      this.startMusic();
    } else {
      this.stopMusic();
    }
  }

  // 从头播放背景音乐（仅「点缀音效」模式生效，不循环）
  startMusic() {
    if (this.mode !== 'accent') return;
    this._musicShouldPlay = true;
    this._applyAudioSession();
    // 1) 已解码好缓冲：WebAudio 立即起播，无流式缓冲等待
    if (this.musicBuffer && this.ctx) {
      if (this._playBuffer()) return;
    }
    // 2) 尚未解码失败：等待解码完成后自动起播（通常几十毫秒）
    if (!this._decodeFailed) {
      if (!this.ctx) {
        // 浏览器不支持 WebAudio：直接走原生 audio
        this._startFallbackPlay();
        return;
      }
      this._musicWanted = true;
      if (!this.musicData) this._fetchMusic();
      if (this.ctx) {
        if (this.ctx.state === 'suspended') {
          const p = this.ctx.resume();
          if (p && p.then) p.then(() => this._notifyRunning()).catch(() => {});
        }
        this._tryDecodeMusic();
      }
      // 兜底：若 1.2 秒后仍拿不到解码缓冲（网络过慢/解码失败），改用原生 audio 流式播放
      clearTimeout(this._fallbackTimer);
      this._fallbackTimer = setTimeout(() => {
        if (this.mode !== 'accent' || !this._musicShouldPlay || this.musicBuffer) return;
        this._startFallbackPlay();
      }, 1200);
      return;
    }
    // 3) 解码失败：直接原生 audio 回退
    this._startFallbackPlay();
  }

  stopMusic() {
    this._musicShouldPlay = false;
    this._musicWanted = false;
    this._fallbackActive = false;
    clearTimeout(this._fallbackTimer);
    this._stopBuffer();
    this._pauseFallback();
  }

  setMuted(muted) {
    this.muted = muted;
    localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
    if (this.master) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(muted ? 0 : 0.85, t, 0.05);
    }
    if (this._audioEl) this._audioEl.muted = muted;
  }

  suspend() {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend();
    if (this._audioEl && !this._audioEl.paused) {
      this._audioEl.pause();
      this._musicWasPlaying = true;
    }
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended' && this.unlocked) {
      const p = this.ctx.resume();
      if (p && p.then) p.then(() => this._notifyRunning()).catch(() => {});
    }
    if (this._musicWasPlaying && this._audioEl && this.mode === 'accent') {
      this._musicWasPlaying = false;
      const p = this._audioEl.play();
      if (p && p.catch) p.catch(() => {});
    }
  }

  _makeNoise() {
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  _now(delay = 0) {
    return this.ctx.currentTime + delay;
  }

  // 铃音：多泛音叠加 + 指数衰减
  bell(freq, delay = 0, dur = 1.4, vol = 0.16) {
    if (!this.ctx) return;
    const t0 = this._now(delay);
    const partials = [
      [1.0, 1.0],
      [2.0, 0.45],
      [2.76, 0.32],
      [5.4, 0.14],
    ];
    for (const [mul, amp] of partials) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq * mul;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol * amp, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * (1.0 - (mul - 1) * 0.12));
      osc.connect(g);
      g.connect(this.sfx);
      osc.start(t0);
      osc.stop(t0 + dur + 0.05);
    }
  }

  // 噪声：带通滤波扫频，用于开盒、气流、爆散
  noiseSweep({ delay = 0, dur = 0.6, from = 300, to = 2400, q = 1.2, vol = 0.2, type = 'bandpass' } = {}) {
    if (!this.ctx) return;
    const t0 = this._now(delay);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + dur * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfx);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  // 滑音
  glide({ delay = 0, dur = 0.5, from = 220, to = 880, vol = 0.14, type = 'sine' } = {}) {
    if (!this.ctx) return;
    const t0 = this._now(delay);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t0);
    osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.sfx);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  giftLand() {
    this.glide({ dur: 0.28, from: 150, to: 70, vol: 0.22 });
    this.noiseSweep({ dur: 0.22, from: 500, to: 120, vol: 0.1, type: 'lowpass' });
  }

  openBox() {
    this.noiseSweep({ dur: 0.7, from: 260, to: 3200, q: 1.0, vol: 0.22 });
    this.glide({ dur: 0.55, from: 240, to: 960, vol: 0.12 });
    this.bell(1046.5, 0.18, 1.5, 0.2);
    this.bell(1318.51, 0.34, 1.4, 0.12);
  }

  streamRise() {
    this.noiseSweep({ dur: 2.8, from: 320, to: 1600, q: 0.8, vol: 0.07 });
    const notes = [523.25, 659.25, 783.99, 880.0, 1046.5, 1318.51];
    notes.forEach((f, i) => this.bell(f, 0.25 + i * 0.4, 1.3, 0.11));
  }

  scatterFall() {
    this.noiseSweep({ dur: 0.9, from: 2400, to: 300, q: 0.9, vol: 0.12 });
    [1046.5, 880.0, 783.99, 659.25].forEach((f, i) => this.bell(f, 0.08 + i * 0.12, 1.0, 0.07));
  }

  // 生长：上行琶音
  growStart(regrow = false) {
    const notes = [392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
    notes.forEach((f, i) => this.bell(f, (regrow ? 0.05 : 0.15) + i * 0.42, 1.5, 0.085));
    this.noiseSweep({ dur: 4.2, from: 180, to: 900, q: 0.7, vol: 0.045 });
  }

  ornamentBell(index) {
    const f = SCALE[index % SCALE.length];
    this.bell(f, 0, 1.0, 0.1);
  }

  starIgnite() {
    this.bell(1567.98, 0, 2.2, 0.2);
    this.bell(2093.0, 0.06, 2.0, 0.1);
    this.glide({ dur: 0.5, from: 880, to: 1760, vol: 0.06 });
  }

  // 简短铃音旋律（Jingle Bells 开头动机）
  melody() {
    const E5 = 659.25;
    const G5 = 783.99;
    const C5 = 523.25;
    const D5 = 587.33;
    const seq = [
      [E5, 0.0], [E5, 0.24], [E5, 0.48],
      [E5, 0.96], [E5, 1.2], [E5, 1.44],
      [E5, 1.92], [G5, 2.16], [C5, 2.46], [D5, 2.76], [E5, 3.06],
    ];
    for (const [f, d] of seq) this.bell(f, d, 1.1, 0.11);
  }

  burst() {
    this.glide({ dur: 0.7, from: 180, to: 42, vol: 0.26, type: 'triangle' });
    this.noiseSweep({ dur: 0.8, from: 3600, to: 180, q: 0.7, vol: 0.24, type: 'lowpass' });
    this.noiseSweep({ dur: 0.35, from: 1800, to: 4200, q: 1.0, vol: 0.12 });
    const scatter = [1046.5, 880.0, 1318.51, 783.99, 1567.98, 659.25];
    scatter.forEach((f, i) => this.bell(f, 0.05 + i * 0.055, 1.1, 0.06));
  }

  // 心跳：两下低频搏动（咚—咚）
  heartbeat(strong = 1) {
    if (!this.ctx) return;
    const t0 = this._now(0);
    for (const [delay, freq, vol] of [[0, 62, 0.34], [0.17, 48, 0.2]]) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * 1.4, t0 + delay);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.72, t0 + delay + 0.16);
      g.gain.setValueAtTime(0.0001, t0 + delay);
      g.gain.exponentialRampToValueAtTime(vol * strong, t0 + delay + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + delay + 0.22);
      osc.connect(g);
      g.connect(this.sfx);
      osc.start(t0 + delay);
      osc.stop(t0 + delay + 0.3);
    }
  }

  // 爱心升起：柔和气流 + 上行铃音
  heartRise() {
    this.noiseSweep({ dur: 2.4, from: 260, to: 1500, q: 0.8, vol: 0.06 });
    [392.0, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.bell(f, 0.3 + i * 0.34, 1.6, 0.09));
  }

  // 表白情话浮现：柔和上行铃音
  confessionChime() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.bell(f, i * 0.24, 2.2, 0.1));
    this.noiseSweep({ dur: 1.6, from: 900, to: 2600, q: 0.7, vol: 0.04 });
  }

  ambientStart() {
    if (!this.ctx || this.ambient) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.4;
    const g = this.ctx.createGain();
    g.gain.value = 0.0001;
    g.gain.setTargetAtTime(0.05, this.ctx.currentTime, 1.2);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfx);
    src.start();
    this.ambient = { src, g };
  }

  ambientStop() {
    if (!this.ambient) return;
    const { src, g } = this.ambient;
    const t = this.ctx.currentTime;
    g.gain.setTargetAtTime(0.0001, t, 0.15);
    setTimeout(() => {
      try {
        src.stop();
      } catch (e) {
        // 已停止则忽略
      }
    }, 600);
    this.ambient = null;
  }
}
