// 谱面：由歌曲的真实鼓点/人声强度（每 1/4 拍）、逐字歌词和段落生成三种模式的谱面
export const OPP = [3, 2, 1, 0]; // 左 下 上 右 的反方向

function rng(seed) {
  let s = 0;
  for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class BeatMap {
  constructor(map) {
    this.map = map;
    this.b = map.beats;
    this.n = map.beats.length;
    this.spb = 60 / map.bpm;
  }

  time(beat) {
    const { b, n, spb } = this;
    if (beat <= 0) return b[0] + beat * spb;
    if (beat >= n - 1) return b[n - 1] + (beat - n + 1) * spb;
    const i = Math.floor(beat);
    return b[i] + (b[i + 1] - b[i]) * (beat - i);
  }

  beat(t) {
    const { b, n, spb } = this;
    if (t <= b[0]) return (t - b[0]) / spb;
    if (t >= b[n - 1]) return n - 1 + (t - b[n - 1]) / spb;
    let i = Math.min(n - 2, Math.max(0, Math.floor((t - b[0]) / spb)));
    while (i > 0 && b[i] > t) i--;
    while (i < n - 2 && b[i + 1] <= t) i++;
    return i + (t - b[i]) / (b[i + 1] - b[i]);
  }

  section(beat) {
    const S = this.map.sections;
    let k = 0;
    while (k < S.length - 1 && beat >= S[k + 1].beat) k++;
    return S[k];
  }

  energy(beat) {
    const E = this.map.energy;
    return (E[Math.max(0, Math.min(E.length - 1, Math.floor(beat)))] || 0) / 9;
  }
}

// 每个 1/4 拍的得分：鼓点 + 人声字头 + 节拍权重
function slots(bm) {
  const { map, n } = bm;
  const S = new Float32Array(n * 4);
  const voc = new Uint8Array(n * 4);
  for (let i = 0; i < n * 4; i++) {
    const lo = +map.grid[i * 3] || 0;
    const mi = +map.grid[i * 3 + 1] || 0;
    const hi = +map.grid[i * 3 + 2] || 0;
    const w = i % 4 === 0 ? 4.2 : i % 2 === 0 ? 2 : 0;
    S[i] = lo * 0.45 + mi * 0.62 + hi * 0.14 + w + (i % 16 === 0 ? 2.5 : 0);
  }
  for (const l of map.lyrics) {
    for (const t of l.t) {
      const k = Math.round(bm.beat(t + 0.02) * 4);
      if (k >= 0 && k < n * 4) {
        S[k] += 4;
        voc[k] = 1;
      }
    }
  }
  return { S, voc };
}

const RATE = { easy: 1.35, normal: 2.5, hard: 4.3 };
const GAP = { easy: 4, normal: 2, hard: 1 }; // 单位：1/4 拍

function pickSlots(bm, diff, scale = 1) {
  const { S, voc } = slots(bm);
  const end = bm.n - 3;
  const out = [];
  for (let bar = 1; bar * 4 < end; bar++) {
    const e = bm.energy(bar * 4 + 2);
    const sec = bm.section(bar * 4);
    const hot = sec.type === 'chorus' || sec.type === 'drop' ? 1.15 : sec.type === 'intro' || sec.type === 'outro' ? 0.7 : 0.95;
    const N = Math.max(1, Math.round(RATE[diff] * scale * bm.spb * 4 * (0.55 + 0.65 * e) * hot));
    const c = [];
    for (let k = 0; k < 16; k++) c.push([S[bar * 16 + k] || 0, bar * 16 + k]);
    c.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    const g = sec.type === 'chorus' && diff === 'easy' ? 2 : GAP[diff];
    const got = [];
    for (const [s, k] of c) {
      if (got.length >= N) break;
      if (diff === 'easy' && k % 2) continue;
      if (diff === 'normal' && k % 2 && !(s > 11 && voc[k])) continue;
      if (got.some((x) => Math.abs(x - k) < g)) continue;
      if (out.length && k - out[out.length - 1].k < g) continue;
      got.push(k);
    }
    got.sort((a, b) => a - b);
    for (const k of got) if (k / 4 < end) out.push({ k, beat: k / 4, voc: voc[k], str: S[k], sec });
  }
  return out;
}

// 长音：一个字拖到下一个字之前超过约一拍
function longVowels(bm) {
  const L = new Map();
  for (const l of bm.map.lyrics) {
    l.t.forEach((t, i) => {
      const nx = i + 1 < l.t.length ? l.t[i + 1] : l.e;
      const a = bm.beat(t + 0.02);
      const d = bm.beat(nx) - a;
      if (d >= 1.4) L.set(Math.round(a * 4), Math.min(4, Math.floor(d * 2) / 2));
    });
  }
  return L;
}

// ------------------------------------------------------------ 四键
export function buildLanes(song, bm, diff) {
  const base = pickSlots(bm, diff);
  const long = longVowels(bm);
  const notes = [];
  const busy = [-9, -9, -9, -9]; // 每轨占用到的拍
  let last = 1;
  let dir = 1;
  let barKey = '';
  let R = rng(song.id);
  const secCount = {};
  for (const s of base) {
    const bar = Math.floor(s.beat / 4);
    const key = s.sec.type + ':' + (bar - s.sec.beat / 4);
    if (key !== barKey) {
      // 同类段落的同一小节用同一颗种子：副歌重复时手感一致
      barKey = key;
      R = rng(song.id + diff + key);
      dir = R() < 0.5 ? 1 : -1;
      secCount[key] = 1;
    }
    const free = [0, 1, 2, 3].filter((l) => busy[l] < s.beat - 0.01);
    if (!free.length) continue;
    let lane;
    const r = R();
    if (r < 0.62) {
      lane = last + dir;
      if (lane < 0 || lane > 3) {
        dir = -dir;
        lane = last + dir;
      }
    } else if (r < 0.86) lane = (last + 2) % 4;
    else lane = Math.floor(R() * 4);
    if (!free.includes(lane) || (lane === last && notes.length && s.beat - notes[notes.length - 1].beat < 0.6)) lane = free.filter((l) => l !== last)[Math.floor(R() * Math.max(1, free.length - 1))] ?? free[0];
    const n = { beat: s.beat, lane, type: 'tap', sec: s.sec };
    const d = long.get(s.k);
    if (d && diff !== 'easy' ? d : d >= 2) {
      n.type = 'hold';
      n.end = s.beat + Math.min(d, diff === 'hard' ? 4 : 3) - 0.25;
      busy[lane] = n.end + 0.25;
    } else busy[lane] = s.beat + (diff === 'hard' ? 0.3 : 0.55);
    notes.push(n);
    last = lane;
    // 双押：强拍
    const strong = s.k % 16 === 0 || (s.k % 8 === 0 && s.str > 13);
    const hot = s.sec.type === 'chorus' || s.sec.type === 'drop';
    if (n.type === 'tap' && strong && ((diff === 'hard' && (hot || s.k % 16 === 0)) || (diff === 'normal' && hot && s.k % 16 === 0))) {
      const o = lane < 2 ? [3, 2] : [0, 1];
      const l2 = o.find((l) => busy[l] < s.beat - 0.01);
      if (l2 !== undefined) {
        notes.push({ beat: s.beat, lane: l2, type: 'tap', sec: s.sec, dbl: true });
        n.dbl = true;
        busy[l2] = s.beat + 0.3;
      }
    }
  }
  return finalize(notes, bm);
}

function finalize(notes, bm) {
  notes.sort((a, b) => a.beat - b.beat || a.lane - b.lane);
  notes.forEach((n, i) => {
    n.i = i;
    n.t = bm.time(n.beat);
    if (n.end) n.te = bm.time(n.end);
  });
  return { notes };
}

// ------------------------------------------------------------ 泡泡：屏幕上的光圈（坐标 0~1）
export function buildBubble(song, bm, diff) {
  const base = pickSlots(bm, diff, 0.62).filter((s, i, a) => !i || s.beat - a[i - 1].beat >= (diff === 'hard' ? 0.45 : 0.9));
  const long = longVowels(bm);
  const R = rng(song.id + diff + 'bubble');
  let a = R() * 6.28;
  let hue = 0;
  let num = 0;
  let phrase = -1;
  let until = -1;
  const notes = [];
  for (const s of base) {
    if (s.beat < until) continue;
    const ph = Math.floor(s.beat / 8);
    if (ph !== phrase) {
      phrase = ph;
      num = 0;
      hue++;
      a += 2 + R() * 1.6;
    }
    const gap = notes.length ? s.beat - notes[notes.length - 1].beat : 1;
    a += (R() < 0.8 ? 1 : -1) * (0.34 + 0.3 * Math.min(1.5, gap));
    // 椭圆环，避开正中间的舞者与底部歌词
    const rx = 0.27 + 0.10 * R();
    const ry = 0.20 + 0.07 * R();
    const n = { beat: s.beat, lane: hue % 4, num: ++num, type: 'tap', x: 0.5 + Math.cos(a) * rx, y: 0.50 + Math.sin(a) * ry, sec: s.sec };
    const d = long.get(s.k);
    if (d && d >= 1.5) {
      n.type = 'hold';
      n.end = s.beat + Math.min(3, d) - 0.25;
      until = n.end + 0.4;
    }
    notes.push(n);
  }
  return finalize(notes, bm);
}

// ------------------------------------------------------------ 经典：每回合一串箭头 + 空格踩第四拍
const CL = { easy: { min: 3, max: 6, rev: 0, R: 8 }, normal: { min: 4, max: 8, rev: 0.13, R: 8 }, hard: { min: 5, max: 10, rev: 0.3, R: 4 } };
export function buildClassic(song, bm, diff) {
  const D = CL[diff];
  const R = rng(song.id + diff + 'classic');
  // 慢歌标准难度也用 4 拍一回合会太赶，保持 8 拍；专家在慢歌里 4 拍也有足够时间
  const len = D.R;
  const rounds = [];
  const total = Math.floor((bm.n - 4) / len) * len;
  for (let s = len === 8 ? 8 : 8; s + len <= total; s += len) rounds.push({ start: s, hit: s + len - 1, len });
  const n = rounds.length;
  rounds.forEach((r, i) => {
    const e = bm.energy(r.hit);
    const p = i / Math.max(1, n - 1);
    let c = Math.round(D.min + (D.max - D.min) * (0.5 * p + 0.5 * e));
    r.finish = i === n - 1;
    if (r.finish) c = D.max;
    const avail = (len - 0.8) * bm.spb;
    c = Math.max(D.min - 1, Math.min(c, Math.floor(avail * (diff === 'hard' ? 4.4 : 3.2))));
    let last = -1;
    r.arrows = Array.from({ length: c }, () => {
      let d = Math.floor(R() * 4);
      if (d === last && R() < 0.55) d = (d + 1 + Math.floor(R() * 3)) % 4;
      last = d;
      return { dir: d, rev: R() < D.rev * (0.35 + p) };
    });
    r.level = c;
    r.sec = bm.section(r.start);
    r.t = bm.time(r.hit);
    r.progress = 0;
  });
  return { rounds };
}

export function buildChart(mode, song, bm, diff) {
  if (mode === 'classic') return buildClassic(song, bm, diff);
  return mode === 'bubble' ? buildBubble(song, bm, diff) : buildLanes(song, bm, diff);
}

// 1~15 的难度数字
export function chartLevel(mode, chart, bm) {
  const dur = bm.map.dur;
  if (mode === 'classic') {
    const k = chart.rounds.reduce((s, r) => s + r.arrows.length + 1 + r.arrows.filter((a) => a.rev).length * 0.8, 0) / dur;
    return Math.max(1, Math.min(15, Math.round(k * 3.3)));
  }
  const k = chart.notes.reduce((s, n) => s + 1 + (n.dbl ? 0.25 : 0) + (n.end ? 0.3 : 0), 0) / dur;
  return Math.max(1, Math.min(15, Math.round(mode === 'bubble' ? k * 4.4 + 1 : k * 2.7)));
}
