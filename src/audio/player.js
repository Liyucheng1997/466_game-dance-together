// 音频：歌曲加载、高精度歌曲时钟、频谱分析、打击音效
export class AudioPlayer {
  constructor() {
    const C = window.AudioContext || window.webkitAudioContext;
    this.ctx = new C({ latencyHint: 'interactive' });
    const c = this.ctx;
    this.master = c.createGain();
    const lim = c.createDynamicsCompressor();
    lim.threshold.value = -3;
    lim.ratio.value = 12;
    lim.attack.value = 0.002;
    lim.release.value = 0.12;
    this.master.connect(lim);
    lim.connect(c.destination);
    this.music = c.createGain();
    this.filter = c.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 20000;
    this.music.connect(this.filter);
    this.filter.connect(this.master);
    this.an = c.createAnalyser();
    this.an.fftSize = 2048;
    this.an.smoothingTimeConstant = 0.72;
    this.music.connect(this.an);
    this.fft = new Uint8Array(this.an.frequencyBinCount);
    this.spec = new Float32Array(32);
    this.sfxG = c.createGain();
    this.sfxG.connect(this.master);
    this.cache = new Map();
    this.src = null;
    this.startAt = 0;
    this.bufs = this.makeSfx();
  }

  setVolumes(m, mu, s) {
    this.master.gain.value = m;
    this.vol = mu;
    this.music.gain.value = mu;
    this.sfxG.gain.value = s;
  }

  async resume() {
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  // 返回 { buffer, map }；带进度
  load(id, onProgress) {
    if (!this.cache.has(id)) {
      const base = import.meta.env.BASE_URL + 'songs/' + id;
      const job = (async () => {
        const [map, res] = await Promise.all([fetch(base + '.json').then((r) => r.json()), fetch(base + '.m4a')]);
        if (!res.ok) throw new Error('歌曲加载失败 ' + res.status);
        const total = +res.headers.get('content-length') || 2.4e6;
        const rd = res.body.getReader();
        const parts = [];
        let n = 0;
        for (;;) {
          const { done, value } = await rd.read();
          if (done) break;
          parts.push(value);
          n += value.length;
          job.p = Math.min(1, n / total);
          job.cb && job.cb(job.p * 0.9);
        }
        const buffer = await this.ctx.decodeAudioData(await new Blob(parts).arrayBuffer());
        return { buffer, map };
      })();
      job.catch(() => this.cache.delete(id));
      this.cache.set(id, job);
      // 只缓存最近 4 首，控制内存
      if (this.cache.size > 4) this.cache.delete(this.cache.keys().next().value);
    }
    const j = this.cache.get(id);
    j.cb = onProgress;
    return j;
  }

  play(buffer, offset = 0, delay = 0.1, { loop = null, fadeIn = 0 } = {}) {
    this.stop();
    const c = this.ctx;
    const s = c.createBufferSource();
    s.buffer = buffer;
    const g = c.createGain();
    s.connect(g);
    g.connect(this.music);
    const when = c.currentTime + delay;
    if (fadeIn) {
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(1, when + fadeIn);
    }
    if (loop) {
      s.loop = true;
      [s.loopStart, s.loopEnd] = loop;
    }
    this.loop = loop;
    s.start(when, offset);
    this.src = s;
    this.g = g;
    this.startAt = when - offset;
  }

  fadeOut(sec = 0.5) {
    if (!this.src) return;
    const t = this.ctx.currentTime;
    const { src, g } = this;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.linearRampToValueAtTime(0, t + sec);
    src.stop(t + sec + 0.05);
    this.src = null;
  }

  stop() {
    if (!this.src) return;
    try { this.src.stop(); } catch (e) { /* 已停止 */ }
    this.src.disconnect();
    this.src = null;
  }

  muffle(on) {
    const f = this.filter.frequency;
    f.cancelScheduledValues(this.ctx.currentTime);
    f.setTargetAtTime(on ? 620 : 20000, this.ctx.currentTime, on ? 0.12 : 0.2);
  }

  // 正在听到的歌曲时间（秒）
  songTime(perf = performance.now()) {
    const c = this.ctx;
    let t;
    const ts = c.state === 'running' && c.getOutputTimestamp ? c.getOutputTimestamp() : null;
    if (ts && ts.performanceTime) t = ts.contextTime + (perf - ts.performanceTime) / 1000 - this.startAt;
    else t = c.currentTime - this.startAt - (c.outputLatency || 0);
    if (this.loop && t > this.loop[1]) t = this.loop[0] + ((t - this.loop[0]) % (this.loop[1] - this.loop[0]));
    return t;
  }

  spectrum() {
    this.an.getByteFrequencyData(this.fft);
    const n = this.fft.length;
    for (let i = 0; i < 32; i++) {
      const a = Math.floor(2 * Math.pow(n * 0.42, i / 32));
      const b = Math.max(a + 1, Math.floor(2 * Math.pow(n * 0.42, (i + 1) / 32)));
      let m = 0;
      for (let k = a; k < b && k < n; k++) m = Math.max(m, this.fft[k]);
      this.spec[i] = Math.max(0, m - 60) * 1.3 * (0.72 + i * 0.012);
    }
    return this.spec;
  }

  // ------------------------------------------------------------ 音效：预渲染到缓冲，触发零延迟
  makeSfx() {
    const sr = this.ctx.sampleRate;
    const mk = (sec, fn, stereo = false) => {
      const n = Math.floor(sec * sr);
      const b = this.ctx.createBuffer(stereo ? 2 : 1, n, sr);
      for (let ch = 0; ch < b.numberOfChannels; ch++) {
        const d = b.getChannelData(ch);
        const st = { lp: 0, hp: 0, bp: 0, ch };
        for (let i = 0; i < n; i++) d[i] = fn(i / sr, st) * Math.min(1, (n - i) / (0.004 * sr));
      }
      return b;
    };
    const N = () => Math.random() * 2 - 1;
    const S = (f, t) => Math.sin(6.28318 * f * t);
    const E = (t, k) => Math.exp(-t * k);
    const hp = (st, x, a) => {
      st.lp += a * (x - st.lp);
      return x - st.lp;
    };
    const bell = (f, t, k) => (S(f, t) + 0.5 * S(f * 2.01, t) * E(t, k) + 0.28 * S(f * 3.98, t) * E(t, k * 2)) * E(t, k);
    const clap = (t, st, br = 0.35) => {
      const x = hp(st, N(), br);
      const e = t < 0.03 ? [0, 0.011, 0.021].reduce((s, o) => s + (t >= o ? E(t - o, 320) : 0), 0) : E(t - 0.03, 24);
      return x * e * 0.6;
    };
    return {
      perfect: mk(0.42, (t, st) => clap(t, st) * 0.75 + 0.13 * bell(1568, t, 13) + 0.10 * (t > 0.02 ? bell(2349, t - 0.02, 14) : 0) + 0.32 * S(150 * E(t, 18) + 52, t) * E(t, 26), true),
      great: mk(0.3, (t, st) => clap(t, st) * 0.72 + 0.12 * bell(1175, t, 16)),
      cool: mk(0.22, (t, st) => clap(t, st, 0.25) * 0.62),
      bad: mk(0.16, (t, st) => clap(t, st, 0.12) * 0.4 + 0.12 * S(190, t) * E(t, 28)),
      miss: mk(0.26, (t) => 0.30 * S(170 * E(t, 5) + 40, t) * E(t, 15) + 0.05 * N() * E(t, 40)),
      key: mk(0.07, (t, st) => 0.32 * hp(st, N(), 0.5) * E(t, 260) + 0.20 * S(1250, t) * E(t, 90)),
      ready: mk(0.2, (t) => 0.13 * bell(1760, t, 20) + (t > 0.045 ? 0.13 * bell(2637, t - 0.045, 20) : 0)),
      wrong: mk(0.2, (t) => 0.20 * Math.sign(S(196, t)) * E(t, 18) + 0.12 * Math.sign(S(185, t)) * E(t, 18)),
      tap: mk(0.05, (t, st) => 0.24 * hp(st, N(), 0.6) * E(t, 180)),
      hover: mk(0.05, (t) => 0.05 * S(1900, t) * E(t, 110)),
      ui: mk(0.22, (t, st) => 0.16 * hp(st, N(), 0.4) * E(t, 120) + 0.11 * bell(880, t, 24) + (t > 0.05 ? 0.11 * bell(1320, t - 0.05, 22) : 0)),
      back: mk(0.18, (t) => 0.11 * bell(990, t, 26) + (t > 0.045 ? 0.11 * bell(660, t - 0.045, 24) : 0)),
      start: mk(1.1, (t, st) => {
        st.bp += 0.02 + 0.3 * Math.min(1, t * 2.4) * (N() - st.bp) * 0.5;
        const w = t < 0.42 ? N() * Math.pow(t / 0.42, 3) * 0.13 : 0;
        const h = t > 0.42 ? 0.5 * S(110 * E(t - 0.42, 16) + 44, t - 0.42) * E(t - 0.42, 6) + 0.10 * bell(1046, t - 0.42, 5) + 0.09 * bell(1568, t - 0.42, 5) + 0.12 * N() * E(t - 0.42, 14) : 0;
        return w + h;
      }, true),
      fever: mk(1.5, (t) => {
        const n = [784, 988, 1175, 1568, 1976, 2349];
        let x = 0;
        n.forEach((f, i) => (x += t > i * 0.05 ? 0.075 * bell(f, t - i * 0.05, 4.5) : 0));
        return x + 0.46 * S(130 * E(t, 14) + 42, t) * E(t, 5) + 0.10 * N() * E(t, 5);
      }, true),
      count: mk(0.14, (t) => 0.2 * bell(1046, t, 30)),
      coin: mk(0.35, (t) => 0.10 * bell(1976, t, 18) + (t > 0.07 ? 0.12 * bell(2637, t - 0.07, 11) : 0)),
      grade: mk(1.8, (t) => {
        let x = 0.55 * S(120 * E(t, 13) + 40, t) * E(t, 4) + 0.18 * N() * E(t, 7);
        [523, 659, 784, 1046, 1318].forEach((f) => (x += 0.055 * bell(f, t, 2.6)));
        return x;
      }, true),
    };
  }

  sfx(name, vol = 1, rate = 1) {
    const b = this.bufs[name];
    if (!b || this.ctx.state !== 'running') return;
    const s = this.ctx.createBufferSource();
    s.buffer = b;
    s.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    s.connect(g);
    g.connect(this.sfxG);
    s.start();
  }
}
