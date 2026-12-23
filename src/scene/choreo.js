// 编舞：把动捕片段排成一整首歌的舞蹈，并负责每位舞者的姿态混合
import { Pose } from './motion.js';
import { rand } from './kit.js';

// 副歌用 64 拍完整编舞（sFM），主歌/过渡用 16 拍基础套路（sBM）
export function buildChoreo(lib, song, sections, totalBeats) {
  const R = rand(song.id.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0);
  const pool = (beats, lo, hi) => {
    const a = lib.list.filter((c) => song.dance.includes(c.genre) && c.beats === beats && c.energy >= lo && c.energy <= hi);
    return a.sort((x, y) => song.dance.indexOf(x.genre) - song.dance.indexOf(y.genre) || R() - 0.5);
  };
  const full = pool(64, 0, 9);
  const calm = pool(16, 0.7, 1.9);
  const mid = pool(16, 1.4, 2.9);
  const hot = pool(16, 2.0, 9);
  const rate = (c) => (song.bpm / c.bpm > 1.5 ? 0.5 : 1); // 慢歌动作用半速，避免抽搐
  const hook = full[0];
  const out = [];
  let ci = 0;
  let last = null;
  const push = (clip, start, len, from = 0) => {
    if (!clip || len <= 0) return;
    out.push({ clip, start, len, from, rate: rate(clip), mirror: false });
    last = clip;
  };
  const pick = (P) => {
    const a = P.length ? P : mid.length ? mid : calm;
    let c = a[ci++ % a.length];
    if (c === last && a.length > 1) c = a[ci++ % a.length];
    return c;
  };
  sections.forEach((s, si) => {
    const end = Math.min(totalBeats, si + 1 < sections.length ? sections[si + 1].beat : totalBeats);
    let b = s.beat;
    if (s.type === 'chorus' && hook) {
      const r = rate(hook);
      while (b < end) {
        const n = Math.min(end - b, 64 / r);
        push(hook, b, n);
        b += n;
      }
    } else if ((s.type === 'drop' || s.type === 'bridge') && full.length > 1) {
      const f = full[1 + (si % (full.length - 1))];
      let from = 0;
      while (b < end) {
        const n = Math.min(end - b, (64 - from) / rate(f));
        push(f, b, n, from);
        b += n;
        from = 0;
      }
    } else {
      const P = s.type === 'intro' || s.type === 'outro' ? calm : s.type === 'pre' ? hot : mid;
      while (b < end) {
        const c = pick(P);
        const n = Math.min(end - b, 16 / rate(c));
        push(c, b, n);
        b += n;
      }
    }
  });
  return out;
}

const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (x * 6 - 15) + 10));

export class DanceState {
  constructor(lib, dancer) {
    this.lib = lib;
    this.dancer = dancer;
    this.out = new Pose();
    this.from = new Pose();
    this.tmp = new Pose();
    this.blendT = 1;
    this.blendLen = 0.5;
    this.mode = 'loop';
    this.key = null;
    this.loop = null;
    this.sad = 0;
    this.sadTo = 0;
    this.lag = 0;
    this.poseAt = null;
    this.damp = 1;
  }

  cut(len) {
    this.from.copy(this.out);
    this.blendT = 0;
    this.blendLen = len;
  }

  // 循环一段动作（菜单、失误后的律动）
  setLoop(id, blend = 0.6, rate = 1, mirror = false) {
    const clip = typeof id === 'string' ? this.lib.get(id) : id;
    if (!clip) return;
    if (this.mode === 'loop' && this.loop && this.loop.clip === clip) return;
    this.mode = 'loop';
    this.loop = { clip, rate, mirror };
    this.key = null;
    this.cut(blend);
  }

  setChoreo(list) {
    this.choreo = list;
    this.mode = 'dance';
    this.key = null;
    this.cut(0.6);
  }

  // 定格造型：从片段某一拍截取
  setPose(id, beat, blend = 0.45, mirror = false) {
    this.mode = 'pose';
    this.poseAt = { clip: this.lib.get(id), beat, mirror };
    this.key = null;
    this.cut(blend);
  }

  update(dt, beat) {
    const T = this.tmp;
    let key;
    if (this.mode === 'dance') {
      const L = this.choreo;
      const b = beat - this.lag;
      let i = this.ci || 0;
      if (!L[i] || b < L[i].start) i = 0;
      while (i < L.length - 1 && b >= L[i + 1].start - 0.35) i++;
      this.ci = i;
      const s = L[i];
      const local = Math.max(0, b - s.start) * s.rate + s.from;
      this.lib.sample(s.clip, local, T, s.mirror !== !!this.mirror);
      key = i;
    } else if (this.mode === 'pose') {
      this.lib.sample(this.poseAt.clip, this.poseAt.beat, T, this.poseAt.mirror);
      key = 'pose';
    } else {
      const { clip, rate, mirror } = this.loop;
      const n = clip.beats;
      const t = (((beat * rate) % n) + n) % n;
      this.lib.sample(clip, t, T, mirror);
      key = Math.floor((beat * rate) / n);
    }
    if (this.key !== null && key !== this.key) this.cut(0.42);
    this.key = key;
    if (this.damp < 1) {
      T.h[0] *= this.damp;
      T.h[2] *= this.damp;
    }
    if (this.blendT < 1) {
      this.blendT = Math.min(1, this.blendT + dt / this.blendLen);
      this.out.copy(this.from).blend(T, smooth(this.blendT));
    } else this.out.copy(T);
    // 失误时垂头丧气：在动作之上叠加
    this.sad += (this.sadTo - this.sad) * (1 - Math.exp(-dt * 7));
    if (this.sad > 0.01) {
      const k = this.sad;
      this.bend(3, 0.16 * k);
      this.bend(6, 0.12 * k);
      this.bend(15, 0.32 * k);
    }
    return this.out;
  }

  bend(j, a) {
    const Q = this.out.q;
    const i = j * 4;
    const s = Math.sin(a / 2);
    const c = Math.cos(a / 2);
    const [x, y, z, w] = [Q[i], Q[i + 1], Q[i + 2], Q[i + 3]];
    Q[i] = c * x + s * w;
    Q[i + 1] = c * y - s * z;
    Q[i + 2] = c * z + s * y;
    Q[i + 3] = c * w - s * x;
  }
}
