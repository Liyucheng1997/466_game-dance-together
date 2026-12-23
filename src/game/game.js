// 演出核心：时钟、判定、计分、FEVER、团内排名、舞蹈反馈
import { BeatMap, buildChart, OPP } from './chart.js';

export const WIN = { perfect: 0.045, great: 0.09, cool: 0.13, bad: 0.17 };
export const ACC = { perfect: 1, great: 0.8, cool: 0.5, bad: 0.2, miss: 0 };
const FEVER_GAIN = { perfect: 1, great: 0.65, cool: 0.3, bad: 0, miss: -1.6 };
const LANE = { KeyD: 0, KeyF: 1, KeyJ: 2, KeyK: 3, ArrowLeft: 0, ArrowDown: 1, ArrowUp: 2, ArrowRight: 3, Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3 };
const DIR = { ArrowLeft: 0, ArrowDown: 1, ArrowUp: 2, ArrowRight: 3, KeyA: 0, KeyS: 1, KeyW: 2, KeyD: 3, Numpad4: 0, Numpad2: 1, Numpad8: 2, Numpad6: 3 };

const judge = (dt, k = 1) => {
  const a = Math.abs(dt);
  return a <= WIN.perfect * k ? 'perfect' : a <= WIN.great * k ? 'great' : a <= WIN.cool * k ? 'cool' : a <= WIN.bad * k ? 'bad' : null;
};
export function gradeOf(acc, allPerfect) {
  return allPerfect ? 'SSS' : acc >= 0.965 ? 'SS' : acc >= 0.92 ? 'S' : acc >= 0.84 ? 'A' : acc >= 0.7 ? 'B' : acc >= 0.52 ? 'C' : 'D';
}

export class Game {
  constructor({ player, stage, song, map, buffer, mode, diff, settings, rivals, onEnd, auto = false }) {
    Object.assign(this, { player, stage, song, map, buffer, mode, diff, settings, onEnd, auto });
    this.bm = new BeatMap(map);
    this.chart = buildChart(mode, song, this.bm, diff);
    this.stats = { perfect: 0, great: 0, cool: 0, bad: 0, miss: 0 };
    this.early = 0;
    this.late = 0;
    this.score = 0;
    this.shown = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.chain = 0;
    this.gauge = 0;
    this.fever = null;
    this.fevers = 0;
    this.fx = null;
    this.hits = []; // HUD 用的命中动画
    this.flash = [0, 0, 0, 0, 0];
    this.held = new Set();
    this.paused = false;
    this.ended = false;
    this.offset = (settings.offset || 0) / 1000;
    this.ri = 0;
    this.ni = 0;
    if (mode === 'classic') this.W = this.chart.rounds.reduce((s, r) => s + this.weight(r), 0);
    else this.W = this.chart.notes.reduce((s, n) => s + (n.end ? 2 : 1), 0);
    this.done = 0;
    this.accSum = 0;
    // 队友对手：各有实力与波动
    const base = { easy: 0.8, normal: 0.84, hard: 0.86 }[diff];
    this.rivals = rivals.map((r, i) => ({ ...r, score: 0, skill: base + [0.075, 0.03, -0.02, -0.075][i % 4] + (Math.random() - 0.5) * 0.03, ph: Math.random() * 6 }));
    this.endT = Math.min(map.dur - 0.05, this.bm.time(this.bm.n - 1) + 1.2);
    this.lead = 2.4;
  }

  weight(r) {
    return 4 + r.arrows.length + (r.finish ? 14 : 0);
  }

  now(perf) {
    return this.player.songTime(perf) - this.offset;
  }

  start() {
    this.player.play(this.buffer, 0, this.lead);
    this.t = -this.lead;
    this.beat = this.bm.beat(this.t);
    this.stage.buildChoreo(this.song, this.map);
  }

  // ------------------------------------------------------------ 输入
  keydown(e) {
    if (this.paused || this.ended || e.repeat) return false;
    const t = this.now(e.timeStamp);
    if (this.mode === 'classic') {
      if (e.code === 'Space') return this.space(t), true;
      const d = DIR[e.code];
      if (d === undefined) return false;
      this.arrow(d, t);
      return true;
    }
    if (this.mode === 'lanes') {
      const l = LANE[e.code];
      if (l === undefined) return false;
      this.press(l, t);
      return true;
    }
    if (['KeyZ', 'KeyX', 'Space'].includes(e.code) && this.mouse) {
      this.pointer(this.mouse.x, this.mouse.y, t, 'key');
      return true;
    }
    return false;
  }

  keyup(e) {
    if (this.ended) return;
    const t = this.now(e.timeStamp);
    if (this.mode === 'lanes' && LANE[e.code] !== undefined) this.release(LANE[e.code], t);
    if (this.mode === 'bubble') this.releaseBubble('key', t);
  }

  space(t) {
    this.flash[4] = performance.now();
    const r = this.chart.rounds[this.ri];
    if (!r || r.done) return;
    const dt = t - r.t;
    let j = judge(dt);
    if (!j) {
      if (dt < 0 && dt > -this.bm.spb * 1.4) this.fx = { judge: 'early', at: performance.now() };
      return;
    }
    if (r.progress < r.arrows.length) j = 'miss';
    this.resolve(r, j, dt);
  }

  arrow(d) {
    this.flash[d] = performance.now();
    const r = this.chart.rounds[this.ri];
    if (!r || r.done || !this.visible(this.ri) || r.progress >= r.arrows.length) return;
    const a = r.arrows[r.progress];
    if (d === (a.rev ? OPP[a.dir] : a.dir)) {
      a.at = performance.now();
      r.progress++;
      if (r.progress === r.arrows.length) this.player.sfx('ready');
      else this.player.sfx('key', 1, 1 + r.progress * 0.035);
    } else {
      r.progress = 0;
      r.shake = performance.now();
      this.player.sfx('wrong');
    }
  }

  visible(i) {
    const r = this.chart.rounds[i];
    return r && (this.beat >= r.start - (i ? 0.6 : 2) || (i > 0 && this.chart.rounds[i - 1].done));
  }

  resolve(r, j, dt = 0) {
    r.done = true;
    r.result = j;
    this.ri++;
    this.apply(j, dt, this.weight(r));
    if (r.finish) {
      this.finish = j;
      if (j !== 'miss' && j !== 'bad') {
        this.fx.finish = true;
        this.stage.effect('finish');
        this.player.sfx('fever');
      }
    }
  }

  press(l, t) {
    this.flash[l] = performance.now();
    this.held.add(l);
    const N = this.chart.notes;
    for (let i = this.ni; i < N.length; i++) {
      const n = N[i];
      if (n.t - t > WIN.bad) break;
      if (n.lane !== l || n.done || n.holding) continue;
      const dt = t - n.t;
      const j = judge(dt);
      if (j) return this.hit(n, j, dt);
    }
    this.player.sfx('tap', 0.7);
  }

  hit(n, j, dt) {
    this.hits.push({ n, j, at: performance.now() });
    if (n.end) {
      n.holding = true;
      n.tick = Math.ceil(this.beat * 2) / 2;
    } else n.done = true;
    n.result = j;
    this.apply(j, dt, 1);
  }

  release(l, t) {
    this.held.delete(l);
    for (let i = this.ni; i < this.chart.notes.length; i++) {
      const n = this.chart.notes[i];
      if (n.t > t + 0.5) break;
      if (n.holding && n.lane === l) this.endHold(n, t);
    }
  }

  endHold(n, t) {
    n.holding = false;
    n.done = true;
    const left = n.te - t;
    const j = left <= 0.16 ? 'perfect' : left <= 0.3 ? 'great' : 'miss';
    if (j !== 'miss') this.hits.push({ n, j, at: performance.now() });
    this.apply(j, 0, 1, j === 'perfect');
  }

  // 泡泡模式：屏幕归一化坐标
  pointer(x, y, t, id) {
    if (this.paused || this.ended) return;
    const asp = innerWidth / innerHeight;
    const rad = this.bubbleR || 0.075;
    let best = null;
    for (let i = this.ni; i < this.chart.notes.length; i++) {
      const n = this.chart.notes[i];
      if (n.t - t > WIN.bad * 1.25) break;
      if (n.done || n.holding) continue;
      if (Math.hypot((n.x - x) * asp, n.y - y) < rad * 1.35) {
        best = n;
        break;
      }
    }
    if (!best) return;
    const dt = t - best.t;
    const j = judge(dt, 1.25);
    if (!j) return;
    best.by = id;
    this.hit(best, j, dt);
  }

  releaseBubble(id, t) {
    for (const n of this.chart.notes) if (n.holding && n.by === id) this.endHold(n, t);
  }

  // ------------------------------------------------------------ 判定结算
  apply(j, dt, w, silent = false) {
    this.stats[j]++;
    this.done += w;
    this.accSum += w * ACC[j];
    if (j === 'miss') this.combo = 0;
    else this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.chain = j === 'perfect' ? this.chain + 1 : 0;
    if (dt && j !== 'perfect' && j !== 'miss') dt < 0 ? this.early++ : this.late++;
    const unit = (900000 * w) / this.W;
    const cb = (100000 * w) / this.W;
    this.score += (unit * ACC[j] + cb * Math.min(1, this.combo / 30) * (j === 'miss' ? 0 : 1)) * (this.fever ? 1.3 : 1);
    if (!this.fever) this.gauge = Math.max(0, Math.min(1, this.gauge + (FEVER_GAIN[j] * w) / (this.W * 0.16)));
    this.fx = { judge: j, at: performance.now(), dt, combo: this.combo, chain: this.chain };
    if (!silent) this.player.sfx(j);
    this.stage.effect(this.mode === 'classic' ? j : j === 'perfect' ? (this.chain % 8 === 0 ? 'perfect' : 'tap') : j === 'great' ? 'tap' : '');
    if (this.combo && this.combo % 50 === 0) this.stage.effect('confetti');
    const M = this.stage.main;
    if (!M) return;
    if (j === 'miss') {
      this.missRun = (this.missRun || 0) + 1;
      M.dancer.setMood('sad', 1.4);
      // 经典模式漏一回合、或连续漏 4 个音，主舞停下
      if (this.mode === 'classic' || this.missRun >= 4) {
        M.state.sadTo = 1;
        M.state.setLoop('gLH_sBM_d17_mLH4_ch10', 0.5);
        this.off = true;
      }
    } else {
      this.missRun = 0;
      if (j === 'perfect' && this.song.mood !== 'cool' && (this.mode === 'classic' ? this.chain % 3 === 0 : this.combo % 24 === 0)) M.dancer.setMood('happy', 1.2);
      if (this.off) {
        this.off = false;
        M.state.sadTo = 0;
        M.state.setChoreo(M.state.choreo);
      }
    }
  }

  update(dt) {
    if (this.paused) return;
    const t = (this.t = this.now());
    const beat = (this.beat = this.bm.beat(t));
    this.shown += (this.score - this.shown) * Math.min(1, dt * 10);
    const sec = this.bm.section(beat);
    if (sec !== this.sec) {
      this.sec = sec;
      if (beat > 1 && (sec.type === 'chorus' || sec.type === 'drop')) this.stage.effect('drop');
    }
    // FEVER：能量满后在下一个小节线点燃，持续 8 小节
    if (!this.fever && this.gauge >= 1 && beat > 0) {
      if (this.armed === undefined) this.armed = Math.ceil((beat + 0.2) / 4) * 4;
      if (beat >= this.armed) {
        this.fever = { from: beat, to: this.armed + 32 };
        this.armed = undefined;
        this.fevers++;
        this.stage.effect('fever');
        this.stage.feverTo = 1;
        this.player.sfx('fever');
        this.feverAt = performance.now();
      }
    }
    if (this.fever) {
      this.gauge = Math.max(0, (this.fever.to - beat) / (this.fever.to - this.fever.from));
      if (beat >= this.fever.to) {
        this.fever = null;
        this.gauge = 0;
        this.stage.feverTo = 0;
      }
    }
    if (this.mode === 'classic') {
      const r = this.chart.rounds[this.ri];
      if (r && t > r.t + WIN.bad) this.resolve(r, 'miss');
    } else {
      const N = this.chart.notes;
      while (this.ni < N.length && N[this.ni].done) this.ni++;
      for (let i = this.ni; i < N.length; i++) {
        const n = N[i];
        if (n.t > t) break;
        if (n.holding) {
          if (t >= n.te) this.endHold(n, n.te);
          continue;
        }
        if (!n.done && t > n.t + WIN.bad * (this.mode === 'bubble' ? 1.25 : 1)) {
          n.done = true;
          n.result = 'miss';
          this.apply('miss', 0, n.end ? 2 : 1);
        }
      }
    }
    if (this.auto) this.autoplay(t);
    // 对手得分
    const p = this.done / this.W;
    for (const r of this.rivals) {
      const a = Math.min(0.995, r.skill + 0.03 * Math.sin(p * 9 + r.ph));
      const to = 1e6 * p * a * 1.035;
      r.score += (Math.max(r.score, to) - r.score) * Math.min(1, dt * 4);
    }
    if (t > this.endT) this.end();
  }

  autoplay(t) {
    if (this.mode === 'classic') {
      const r = this.chart.rounds[this.ri];
      if (!r || !this.visible(this.ri)) return;
      const k = Math.floor(((this.beat - r.start + 0.4) / (r.len - 1.6)) * r.arrows.length);
      while (r.progress < Math.min(k, r.arrows.length)) {
        const a = r.arrows[r.progress];
        this.arrow(a.rev ? OPP[a.dir] : a.dir);
      }
      if (t >= r.t - 0.004) this.space(t);
    } else {
      for (let i = this.ni; i < this.chart.notes.length; i++) {
        const n = this.chart.notes[i];
        if (n.t > t + 0.004) break;
        if (!n.done && !n.holding) {
          this.flash[n.lane] = performance.now();
          this.hit(n, 'perfect', 0);
        }
      }
    }
  }

  ranking() {
    const me = { me: true, id: this.settings.dancer, score: this.score };
    return [me, ...this.rivals].sort((a, b) => b.score - a.score);
  }

  mouth() {
    const M = this.map.mouth;
    const t = this.t + 0.05;
    let i = this.mi || 0;
    if (M[i] && M[i][0] > t) i = 0;
    while (i < M.length - 1 && M[i + 1][0] <= t) i++;
    this.mi = i;
    const m = M[i];
    if (!m || m[1] < 0 || m[0] > t) return null;
    const nx = M[i + 1] ? M[i + 1][0] : m[0] + 0.4;
    const a = t - m[0];
    const amp = Math.min(1, a / 0.05) * Math.max(0.18, Math.min(1, (nx - t) / 0.07)) * Math.exp(-Math.max(0, a - 0.35) * 0.8);
    return { [['aa', 'ih', 'ou', 'ee', 'oh'][m[1]]]: amp };
  }

  results() {
    const s = this.stats;
    const total = s.perfect + s.great + s.cool + s.bad + s.miss;
    const acc = this.done ? this.accSum / this.done : 0;
    const rank = this.ranking().findIndex((r) => r.me) + 1;
    return { stats: { ...s }, total, acc, grade: gradeOf(acc, total > 0 && s.perfect === total), score: Math.round(this.score), maxCombo: this.maxCombo, full: s.miss === 0 && total > 0, fevers: this.fevers, rank, ranking: this.ranking().map((r) => ({ ...r, score: Math.round(r.score) })), early: this.early, late: this.late, finish: this.finish };
  }

  end() {
    if (this.ended) return;
    this.ended = true;
    this.stage.feverTo = 0;
    this.onEnd(this.results());
  }

  async pause() {
    this.paused = true;
    await this.player.ctx.suspend();
  }

  async resume() {
    await this.player.resume();
    this.paused = false;
  }

  quit() {
    this.ended = true;
    this.stage.feverTo = 0;
    this.player.stop();
  }
}
