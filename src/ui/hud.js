// 演出 HUD（Canvas 2D）：海报式判定字、箭头序列、透视四轨、泡泡、排名、歌词
import { WIN } from '../game/game.js';
import { dancerById } from '../data/dancers.js';
import { MODES, DIFFS } from '../data/songs.js';

const INK = '#10122e';
const PAPER = '#fffdf3';
const SUN = '#ffe14d';
const LANES = ['#2fd6ff', '#ff5470', '#ffcf33', '#5df0a0'];
const ROT = [-Math.PI / 2, Math.PI, 0, Math.PI / 2];
const KEYS = ['D', 'F', 'J', 'K'];
const J = {
  perfect: ['PERFECT', '#ffe14d', '#ff4f7a'],
  great: ['GREAT', '#4fe3ff', '#2b4bff'],
  cool: ['COOL', '#7dffb2', '#0f8f7a'],
  bad: ['BAD', '#c9b8ff', '#5b3fb8'],
  miss: ['MISS', '#b9bccf', '#3b3e5c'],
  early: ['WAIT', '#ffffff', '#5a5d7a'],
};
const F = (w, px, it = false) => `${it ? 'italic ' : ''}${w} ${px}px "BeatSC","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif`;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const outBack = (t) => 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2);

function para(g, x, y, w, h, k) {
  g.beginPath();
  g.moveTo(x + k, y);
  g.lineTo(x + w + k, y);
  g.lineTo(x + w, y + h);
  g.lineTo(x, y + h);
  g.closePath();
}
function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}
function arrow(g, s) {
  g.beginPath();
  g.moveTo(0, -s * 0.5);
  g.lineTo(s * 0.47, 0);
  g.lineTo(s * 0.19, 0);
  g.lineTo(s * 0.19, s * 0.45);
  g.lineTo(-s * 0.19, s * 0.45);
  g.lineTo(-s * 0.19, 0);
  g.lineTo(-s * 0.47, 0);
  g.closePath();
}
function glow(color) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, '#fff');
  r.addColorStop(0.2, color);
  r.addColorStop(1, color + '00');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return c;
}

export class HUD {
  constructor(canvas) {
    this.c = canvas;
    this.g = canvas.getContext('2d');
    this.glows = LANES.map(glow);
    this.sun = glow('#ffd84a');
    this.rk = new Map();
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    this.dpr = Math.min(devicePixelRatio || 1, 1.75);
    this.W = innerWidth;
    this.H = innerHeight;
    this.c.width = this.W * this.dpr;
    this.c.height = this.H * this.dpr;
    this.u = clamp(Math.min(this.W / 1280, this.H / 720), 0.55, 1.6); // 界面缩放
    this.port = this.W < this.H * 0.85;
  }

  clear() {
    this.g.setTransform(1, 0, 0, 1, 0, 0);
    this.g.clearRect(0, 0, this.c.width, this.c.height);
  }

  // 描边 + 硬投影的海报字
  poster(t, x, y, px, fill, edge, { align = 'center', skew = -0.14, a = 1, sc = 1, stroke = 0.16 } = {}) {
    const g = this.g;
    g.save();
    g.globalAlpha = a;
    g.translate(x, y);
    g.transform(sc, 0, skew * sc, sc, 0, 0);
    g.font = F(900, px);
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.strokeStyle = edge;
    g.fillStyle = edge;
    g.lineWidth = px * stroke;
    g.strokeText(t, px * 0.05, px * 0.07);
    g.strokeStyle = INK;
    g.lineWidth = px * stroke * 0.7;
    g.strokeText(t, 0, 0);
    g.fillStyle = fill;
    g.fillText(t, 0, 0);
    g.restore();
  }

  draw(game, set) {
    this.clear();
    if (!game) return;
    const g = this.g;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.now = performance.now();
    this.set = set;
    if (game.mode === 'classic') this.classic(game);
    else if (game.mode === 'lanes') this.lanes(game);
    else this.bubble(game);
    this.top(game);
    if (set.lyrics) this.lyrics(game);
    this.judge(game);
    this.countIn(game);
    this.feverCut(game);
  }

  // ------------------------------------------------------------ 顶部信息与排名
  top(game) {
    const g = this.g;
    const { W, H, u } = this;
    const p = clamp(game.t / game.endT);
    const m = 22 * u;
    // 进度线
    g.fillStyle = 'rgba(16,18,46,.55)';
    g.fillRect(0, 0, W, 5 * u);
    g.fillStyle = game.song.colors[0];
    g.fillRect(0, 0, W * p, 5 * u);
    for (const s of game.map.sections) if (s.type === 'chorus') {
      const x = W * clamp(game.bm.time(s.beat) / game.endT);
      g.fillStyle = SUN;
      g.fillRect(x - 1.5, 0, 3, 5 * u);
    }
    // 歌名贴纸
    const y = 20 * u;
    g.font = F(900, 23 * u);
    const tw = g.measureText(game.song.title).width;
    para(g, m, y, tw + 30 * u, 36 * u, 10 * u);
    g.fillStyle = PAPER;
    g.fill();
    g.fillStyle = INK;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(game.song.title, m + 19 * u, y + 19 * u);
    g.font = F(700, 12.5 * u);
    const sub = `${MODES[game.mode].name}  ${DIFFS[game.diff]}`;
    const sw = g.measureText(sub).width;
    para(g, m - 2 * u, y + 40 * u, sw + 24 * u, 21 * u, 6 * u);
    g.fillStyle = INK;
    g.fill();
    g.fillStyle = SUN;
    g.fillText(sub, m + 13 * u, y + 51 * u);

    // 分数
    const X = W - Math.max(m + 52 * u, 76);
    const s = String(Math.round(game.shown)).padStart(7, '0');
    this.poster(s, X, y + 18 * u, 38 * u, PAPER, game.fever ? '#ff4f7a' : INK, { align: 'right', skew: -0.12, stroke: 0.14 });
    const bw = 210 * u;
    const by = y + 45 * u;
    para(g, X - bw, by, bw, 9 * u, 4 * u);
    g.fillStyle = 'rgba(16,18,46,.72)';
    g.fill();
    const acc = game.done ? game.accSum / game.done : 1;
    const q = clamp(game.score / 1e6);
    g.save();
    para(g, X - bw, by, bw, 9 * u, 4 * u);
    g.clip();
    g.fillStyle = game.fever ? '#ff4f7a' : SUN;
    g.fillRect(X - bw - 4, by, bw * q + 6, 9 * u);
    g.restore();
    g.font = F(900, 11 * u);
    g.textAlign = 'center';
    for (const [k, v] of [['B', 0.68], ['A', 0.82], ['S', 0.91]]) {
      const x = X - bw + bw * v;
      g.fillStyle = q >= v ? INK : 'rgba(255,253,243,.8)';
      g.fillRect(x - 1, by, 2, 9 * u);
      g.fillStyle = q >= v ? SUN : 'rgba(255,253,243,.65)';
      g.fillText(k, x, by + 17 * u);
    }
    g.textAlign = 'right';
    g.fillStyle = PAPER;
    g.fillText((acc * 100).toFixed(1) + '%', X - bw - 8 * u, by + 5 * u);

    // 团内实时排名
    if (this.port || H < 420) return;
    const R = game.ranking();
    const rh = 33 * u;
    const y0 = H * 0.27;
    R.forEach((r, i) => {
      const key = r.me ? 'me' : r.id;
      const cur = this.rk.get(key) ?? i;
      const n = cur + (i - cur) * 0.14;
      this.rk.set(key, n);
      const D = dancerById(r.id);
      const yy = y0 + n * (rh + 5 * u);
      const w = (r.me ? 178 : 158) * u;
      para(g, -14 * u, yy, w, rh, 9 * u);
      g.fillStyle = r.me ? PAPER : 'rgba(16,18,46,.74)';
      g.fill();
      g.fillStyle = D.color;
      para(g, -14 * u, yy, 20 * u, rh, 9 * u);
      g.fill();
      g.textAlign = 'left';
      g.font = F(900, 17 * u, true);
      g.fillStyle = r.me ? INK : i === 0 ? SUN : 'rgba(255,253,243,.6)';
      g.fillText(i + 1, 20 * u, yy + rh / 2 + 1);
      g.font = F(900, 14 * u);
      g.fillStyle = r.me ? INK : PAPER;
      g.fillText(D.name, 40 * u, yy + rh / 2 + 1);
      g.font = F(700, 12 * u);
      g.textAlign = 'right';
      g.fillStyle = r.me ? INK : 'rgba(255,253,243,.75)';
      g.fillText(Math.round(r.score / 1000) + 'k', w - 12 * u, yy + rh / 2 + 1);
    });
  }

  // FEVER 能量条（放在操作区上沿）
  gauge(game, x, y, w) {
    const g = this.g;
    const u = this.u;
    const h = 10 * u;
    para(g, x, y, w, h, 6 * u);
    g.fillStyle = 'rgba(16,18,46,.8)';
    g.fill();
    g.save();
    para(g, x, y, w, h, 6 * u);
    g.clip();
    const v = game.gauge;
    const f = !!game.fever;
    g.fillStyle = f ? '#ff4f7a' : v >= 1 ? SUN : game.song.colors[0];
    g.fillRect(x - 4, y, (w + 12) * v, h);
    if (f || v >= 1) {
      g.fillStyle = 'rgba(255,255,255,.5)';
      const o = (this.now / 9) % 40;
      for (let k = -40; k < w + 40; k += 40) {
        para(g, x + k + o, y, 14, h, 6 * u);
        g.fill();
      }
    }
    g.restore();
    g.font = F(900, 13 * u, true);
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.lineWidth = 4 * u;
    g.lineJoin = 'round';
    g.strokeStyle = INK;
    const t = f ? 'FEVER!!' : 'FEVER';
    g.strokeText(t, x + 8 * u, y - 4 * u);
    g.fillStyle = f || v >= 1 ? SUN : PAPER;
    g.fillText(t, x + 8 * u, y - 4 * u);
    g.textBaseline = 'middle';
  }

  // ------------------------------------------------------------ 歌词（逐字填充）
  lyrics(game) {
    const L = game.map.lyrics;
    const t = game.t;
    let l = null;
    for (const x of L) if (t >= x.t[0] - 0.55 && t < x.e + 0.35) l = x;
    if (!l) return;
    const g = this.g;
    const { W, H, u } = this;
    const px = (this.port ? 22 : 27) * u;
    const y = this.port ? H * 0.115 : 44 * u;
    const a = clamp(Math.min((t - l.t[0] + 0.55) / 0.25, (l.e + 0.35 - t) / 0.25));
    g.save();
    g.globalAlpha = a;
    g.font = F(900, px);
    g.textAlign = 'left';
    g.lineJoin = 'round';
    const ch = [...l.s];
    const ws = ch.map((c) => g.measureText(c).width + px * 0.05);
    let x = W / 2 - ws.reduce((s, w) => s + w, 0) / 2;
    let k = 0;
    ch.forEach((c, i) => {
      const han = /[\u4e00-\u9fff]/.test(c);
      let f = 0;
      if (han) {
        const t0 = l.t[k];
        const t1 = l.t[k + 1] ?? l.e;
        f = clamp((t - t0) / Math.max(0.06, Math.min(t1 - t0, 0.4)));
        k++;
      }
      const pop = f > 0 && f < 1 ? Math.sin(f * Math.PI) * 5 * u : 0;
      g.lineWidth = 6 * u;
      g.strokeStyle = INK;
      g.strokeText(c, x, y - pop);
      g.fillStyle = PAPER;
      g.fillText(c, x, y - pop);
      if (f > 0) {
        g.save();
        g.beginPath();
        g.rect(x, y - px, ws[i] * f, px * 2);
        g.clip();
        g.fillStyle = SUN;
        g.fillText(c, x, y - pop);
        g.restore();
      }
      x += ws[i];
    });
    g.restore();
  }

  // ------------------------------------------------------------ 判定字与连击
  judge(game) {
    const fx = game.fx;
    if (!fx) return;
    const age = (this.now - fx.at) / 1000;
    const { W, H, u } = this;
    const x = this.port ? W * 0.5 : game.mode === 'bubble' ? W * 0.5 : W * 0.785;
    const y = this.port ? H * 0.2 : game.mode === 'bubble' ? H * 0.17 : H * 0.44;
    if (age < 0.85) {
      const st = J[fx.judge];
      const pop = age < 0.13 ? lerp(1.75, 1, outBack(age / 0.13)) : 1;
      const a = age < 0.6 ? 1 : 1 - (age - 0.6) / 0.25;
      const dy = fx.judge === 'miss' ? age * 26 : -Math.max(0, age - 0.5) * 40;
      const big = fx.finish ? 1.35 : fx.judge === 'perfect' ? 1.08 : 0.92;
      this.poster(st[0], x, y + dy, 50 * u * big, st[1], st[2], { a, sc: pop });
      if (fx.finish) this.poster('终结舞步!', x, y - 58 * u + dy, 34 * u, PAPER, '#ff4f7a', { a, sc: pop });
      if (fx.dt && fx.judge !== 'perfect' && fx.judge !== 'miss' && fx.judge !== 'early') {
        const g = this.g;
        g.globalAlpha = a;
        g.font = F(900, 13 * u);
        g.textAlign = 'center';
        g.lineWidth = 4 * u;
        g.strokeStyle = INK;
        const s = fx.dt < 0 ? '偏早' : '偏晚';
        g.strokeText(s, x, y - 36 * u);
        g.fillStyle = fx.dt < 0 ? '#7fe6ff' : '#ffa07a';
        g.fillText(s, x, y - 36 * u);
        g.globalAlpha = 1;
      }
    }
    if (game.combo > 1) {
      const k = age < 0.12 ? 1 + 0.22 * (1 - age / 0.12) : 1;
      const hot = game.combo >= 100 ? '#ff7a9c' : game.combo >= 50 ? SUN : PAPER;
      const cy = y + 62 * u;
      this.poster(String(game.combo), x, cy, 58 * u, hot, INK, { sc: k, stroke: 0.13 });
      const g = this.g;
      g.font = F(900, 14 * u, true);
      g.textAlign = 'center';
      g.lineWidth = 4 * u;
      g.strokeStyle = INK;
      g.strokeText('COMBO', x, cy + 38 * u);
      g.fillStyle = PAPER;
      g.fillText('COMBO', x, cy + 38 * u);
    }
  }

  countIn(game) {
    const { W, H, u } = this;
    const b = game.beat;
    const first = game.mode === 'classic' ? game.chart.rounds[0].start - 1 : game.chart.notes[0].beat;
    const left = first - b;
    if (left > 8 || left < -0.6) {
      if (left > 8) {
        const a = clamp((game.t + game.lead) / 0.4);
        this.poster(game.song.title, W / 2, H * 0.4, 76 * u, PAPER, game.song.colors[1], { a, sc: lerp(1.2, 1, a) });
      }
      return;
    }
    const n = Math.ceil(left);
    if (n > 4) {
      this.poster(game.song.title, W / 2, H * 0.4, 76 * u, PAPER, game.song.colors[1], { a: clamp(left - 4) });
      return;
    }
    const f = 1 - (left - Math.floor(left));
    const t = n > 1 ? String(n - 1) : 'GO!';
    if (n < 1 && left < -0.4) return;
    this.poster(t, W / 2, H * 0.4, (n > 1 ? 110 : 130) * u, n > 1 ? PAPER : SUN, game.song.colors[n > 1 ? 0 : 1], { sc: lerp(1.35, 1, clamp(f * 4)), a: clamp(3 - f * 2.6) });
  }

  // FEVER 开场横幅
  feverCut(game) {
    if (!game.feverAt) return;
    const a = (this.now - game.feverAt) / 1000;
    if (a > 1.25) return;
    const g = this.g;
    const { W, H, u } = this;
    const k = a < 0.16 ? a / 0.16 : a > 0.95 ? 1 - (a - 0.95) / 0.3 : 1;
    const h = 128 * u * k;
    const y = H * 0.4;
    g.save();
    g.translate(0, y);
    g.transform(1, -0.055, 0, 1, 0, W * 0.0275);
    g.fillStyle = '#ff4f7a';
    g.fillRect(0, -h / 2 - 9 * u * k, W, h + 18 * u * k);
    g.fillStyle = SUN;
    g.fillRect(0, -h / 2, W, h);
    g.beginPath();
    g.rect(0, -h / 2, W, h);
    g.clip();
    g.font = F(900, 118 * u);
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillStyle = INK;
    const w = g.measureText('FEVER TIME  ').width;
    let x = -((a * 520 * u) % w);
    for (; x < W; x += w) g.fillText('FEVER TIME  ', x, 6 * u);
    g.restore();
  }

  // ------------------------------------------------------------ 经典模式
  classic(game) {
    const g = this.g;
    const { W, H, u, now } = this;
    const R = game.chart.rounds;
    const i = Math.min(game.ri, R.length - 1);
    const r = R[i];
    const live = game.ri < R.length && game.visible(game.ri);
    const pw = Math.min(860 * u, this.pad && !this.port ? W - 390 : W - 30);
    const x0 = (W - pw) / 2;
    const by = this.pad && this.port ? H - 196 : H - 74 * u;
    // 底板
    const top = by - 104 * u;
    para(g, x0 - 16 * u, top, pw + 24 * u, 150 * u, 16 * u);
    g.fillStyle = 'rgba(16,18,46,.78)';
    g.fill();
    para(g, x0 - 16 * u, top, 9 * u, 150 * u, 16 * u);
    g.fillStyle = r.finish ? '#ff4f7a' : game.song.colors[0];
    g.fill();
    this.gauge(game, x0 + 14 * u, top - 15 * u, 260 * u);

    // 节拍条
    const bw = pw - 150 * u;
    const bx = x0 + 76 * u;
    const h = 20 * u;
    const f = (game.beat - (r.hit - r.len + 0.5)) / r.len;
    const fh = (r.len - 0.5) / r.len;
    para(g, bx, by, bw, h, 7 * u);
    g.fillStyle = 'rgba(255,253,243,.14)';
    g.fill();
    g.save();
    para(g, bx, by, bw, h, 7 * u);
    g.clip();
    if (live) {
      g.fillStyle = r.progress >= r.arrows.length ? SUN : game.song.colors[0];
      g.fillRect(bx - 4, by, bw * clamp(f) + 4, h);
    }
    g.restore();
    for (let k = 0; k < r.len - 1; k++) {
      const x = bx + (bw * (k + 0.5)) / r.len;
      const n = Math.exp(-Math.abs(game.beat - (r.hit - r.len + 1 + k)) * 5);
      g.fillStyle = `rgba(255,253,243,${0.4 + n * 0.6})`;
      para(g, x - 2 * u, by + (5 - n * 5) * u, 4 * u, h - (10 - n * 10) * u, 2 * u);
      g.fill();
    }
    const hx = bx + bw * fh + 3 * u;
    const near = Math.exp(-Math.abs(game.beat - r.hit) * 4);
    const cy = by + h / 2;
    g.beginPath();
    g.arc(hx, cy, (21 + near * 5) * u, 0, 7);
    g.fillStyle = INK;
    g.fill();
    g.lineWidth = 5 * u;
    g.strokeStyle = SUN;
    g.stroke();
    g.font = F(900, 9.5 * u);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = PAPER;
    g.fillText('SPACE', hx, cy + 0.5);
    if (live && f > -0.05 && f < 1.1) {
      const x = bx + bw * f + 3 * u;
      para(g, x - 4 * u, by - 9 * u, 8 * u, h + 18 * u, 5 * u);
      g.fillStyle = PAPER;
      g.fill();
      g.lineWidth = 2.5 * u;
      g.strokeStyle = INK;
      g.stroke();
    }
    g.textAlign = 'left';
    g.font = F(900, 24 * u, true);
    g.fillStyle = SUN;
    g.fillText('Lv' + r.level, x0 + 8 * u, by + h / 2);
    g.textAlign = 'right';
    g.font = F(700, 12 * u);
    g.fillStyle = 'rgba(255,253,243,.6)';
    g.fillText(`${Math.min(game.ri + 1, R.length)}/${R.length}`, x0 + pw - 4 * u, by + h / 2);

    if (!live) return;
    const n = r.arrows.length;
    const s = Math.min(56 * u, (pw - 30 * u) / n - 7 * u);
    const gap = s + 8 * u;
    r.born = r.born || now;
    const born = (now - r.born) / 1000;
    const sh = (now - (r.shake || -1e9)) / 1000;
    const sx = sh < 0.3 ? Math.sin(sh * 85) * 11 * u * (1 - sh / 0.3) : 0;
    const ay = by - 51 * u;
    for (let k = 0; k < n; k++) {
      const a = r.arrows[k];
      const done = k < r.progress;
      const cur = k === r.progress;
      const inT = clamp((born - k * 0.022) / 0.15);
      const x = W / 2 + (k - (n - 1) / 2) * gap + sx;
      const hit = done && a.at ? clamp((now - a.at) / 160) : 1;
      const z = (cur ? 1.1 : 1) * (done ? 1 + 0.3 * (1 - hit) : 1) * (0.6 + 0.4 * outBack(inT));
      g.save();
      g.globalAlpha = inT;
      g.translate(x, ay);
      g.scale(z, z);
      g.transform(1, 0, -0.1, 1, 0, 0);
      rr(g, -s / 2 + 3 * u, -s / 2 + 5 * u, s, s, s * 0.2);
      g.fillStyle = INK;
      g.fill();
      rr(g, -s / 2, -s / 2, s, s, s * 0.2);
      g.fillStyle = sh < 0.25 ? '#ff4f7a' : done ? SUN : a.rev ? '#ff4060' : PAPER;
      g.fill();
      if (cur) {
        g.lineWidth = 4 * u;
        g.strokeStyle = game.song.colors[0];
        g.stroke();
      }
      g.transform(1, 0, 0.1, 1, 0, 0);
      g.rotate(ROT[a.dir]);
      arrow(g, s * 0.66);
      g.fillStyle = done ? '#a86a00' : a.rev ? PAPER : INK;
      g.fill();
      g.restore();
    }
    if (r.finish) this.poster('终结回合', x0 + pw - 60 * u, top - 14 * u, 25 * u, SUN, '#ff4f7a');
    else if (r.arrows.some((a) => a.rev)) {
      g.textAlign = 'right';
      g.font = F(700, 12 * u);
      g.lineWidth = 4 * u;
      g.strokeStyle = INK;
      g.strokeText('红色箭头按反方向', x0 + pw, top - 9 * u);
      g.fillStyle = '#ff9aa8';
      g.fillText('红色箭头按反方向', x0 + pw, top - 9 * u);
    }
  }

  // ------------------------------------------------------------ 四键：透视轨道
  lanes(game) {
    const g = this.g;
    const { W, H, u, now, port } = this;
    const lead = 1.05 / this.set.speed;
    const t = game.t;
    const cx = W / 2;
    const yT = H * (port ? 0.42 : 0.47);
    const yJ = H * (port ? 0.8 : 0.885);
    const wB = Math.min(port ? W * 0.49 : 300 * u, W * 0.49);
    const wT = wB * 0.24;
    const K = 3.4;
    const e1 = 1 / (1 + K);
    const S = (p) => (1 / (1 + K * p) - e1) / (1 - e1); // p: 1 远 → 0 判定线
    const Y = (s) => yT + (yJ - yT) * s;
    const X = (l, s) => cx + (l / 2 - 1) * lerp(wT, wB, s);
    this.lane = { cx, yJ, wB };
    // 轨道底
    const sE = (H - yT) / (yJ - yT);
    const bg = g.createLinearGradient(0, yT, 0, H);
    bg.addColorStop(0, 'rgba(16,18,46,0)');
    bg.addColorStop(0.3, 'rgba(16,18,46,.62)');
    bg.addColorStop(1, 'rgba(16,18,46,.9)');
    g.beginPath();
    g.moveTo(X(0, 0), yT);
    g.lineTo(X(4, 0), yT);
    g.lineTo(X(4, sE), Y(sE));
    g.lineTo(X(0, sE), Y(sE));
    g.closePath();
    g.fillStyle = bg;
    g.fill();
    // 按下时整轨亮起
    for (let l = 0; l < 4; l++) {
      const fl = game.held.has(l) ? 0.8 : Math.exp(-(now - game.flash[l]) / 110);
      if (fl < 0.03) continue;
      const lg = g.createLinearGradient(0, yT, 0, yJ);
      lg.addColorStop(0, LANES[l] + '00');
      lg.addColorStop(1, LANES[l]);
      g.globalAlpha = fl * 0.45;
      g.fillStyle = lg;
      g.beginPath();
      g.moveTo(X(l, 0), yT);
      g.lineTo(X(l + 1, 0), yT);
      g.lineTo(X(l + 1, 1), yJ);
      g.lineTo(X(l, 1), yJ);
      g.fill();
      g.globalAlpha = 1;
    }
    const ln = g.createLinearGradient(0, yT, 0, yJ);
    ln.addColorStop(0, 'rgba(255,253,243,0)');
    ln.addColorStop(1, 'rgba(255,253,243,.55)');
    for (let l = 0; l <= 4; l++) {
      g.strokeStyle = l % 4 === 0 ? (game.fever ? '#ff4f7a' : game.song.colors[0]) : ln;
      g.lineWidth = (l % 4 === 0 ? 4 : 1.5) * u;
      g.beginPath();
      g.moveTo(X(l, 0), yT);
      g.lineTo(X(l, sE), Y(sE));
      g.stroke();
    }
    // 小节线
    for (let b = Math.max(0, Math.ceil(game.beat / 4) * 4); ; b += 4) {
      const p = (game.bm.time(b) - t) / lead;
      if (p > 1 || b > game.bm.n) break;
      const s = S(p);
      g.fillStyle = `rgba(255,253,243,${0.12 + 0.3 * s})`;
      g.fillRect(X(0, s), Y(s) - 1, X(4, s) - X(0, s), 1 + 2 * s);
    }
    // 判定线
    const beat = Math.exp(-(((game.beat % 1) + 1) % 1) * 5);
    g.fillStyle = INK;
    g.fillRect(cx - wB - 6 * u, yJ - 6 * u, wB * 2 + 12 * u, 12 * u);
    g.fillStyle = PAPER;
    g.fillRect(cx - wB - 6 * u, yJ - 2.5 * u - beat * 1.5 * u, wB * 2 + 12 * u, 5 * u + beat * 3 * u);
    // 音符
    const N = game.chart.notes;
    const vis = [];
    for (let i = game.ni; i < N.length; i++) {
      const n = N[i];
      if ((n.t - t) / lead > 1) break;
      if (n.done && n.result !== 'miss') continue;
      vis.push(n);
    }
    for (let q = vis.length - 1; q >= 0; q--) {
      const n = vis[q];
      const l = n.lane;
      let p = (n.t - t) / lead;
      const miss = n.result === 'miss';
      if (p < -0.16) continue;
      if (n.end) {
        const a = n.holding ? 0 : Math.max(p, -0.14);
        const b = Math.min(1, (n.te - t) / lead);
        if (b > a) {
          const s0 = S(a);
          const s1 = S(b);
          g.globalAlpha = miss ? 0.25 : n.holding ? 0.95 : 0.7;
          g.fillStyle = LANES[l];
          g.beginPath();
          const pad = 0.17;
          g.moveTo(X(l + pad, s0), Y(s0));
          g.lineTo(X(l + 1 - pad, s0), Y(s0));
          g.lineTo(X(l + 1 - pad, s1), Y(s1));
          g.lineTo(X(l + pad, s1), Y(s1));
          g.fill();
          g.globalAlpha = 1;
        }
        if (n.holding) p = 0;
      }
      const s = S(p);
      const y = Y(s);
      const xa = X(l + 0.07, s);
      const xb = X(l + 0.93, s);
      const h = Math.max(3, 23 * u * (0.25 + 0.75 * s));
      g.globalAlpha = miss ? 0.3 : clamp((1 - p) * 6);
      if (n.dbl) {
        const m = vis.find((o) => o !== n && o.beat === n.beat);
        if (m && m.lane > l) {
          g.fillStyle = SUN;
          g.fillRect(xb, y - h * 0.13, X(m.lane + 0.07, s) - xb, h * 0.26);
        }
      }
      rr(g, xa, y - h / 2 + h * 0.16, xb - xa, h, h * 0.4);
      g.fillStyle = INK;
      g.fill();
      rr(g, xa, y - h / 2, xb - xa, h, h * 0.4);
      g.fillStyle = n.dbl ? SUN : LANES[l];
      g.fill();
      rr(g, xa + (xb - xa) * 0.14, y - h * 0.15, (xb - xa) * 0.72, h * 0.3, h * 0.15);
      g.fillStyle = PAPER;
      g.fill();
      g.globalAlpha = 1;
    }
    this.hitFx(game, (n) => [X(n.lane + 0.5, 1), yJ], 150 * u);
    for (const n of N.slice(game.ni, game.ni + 8)) if (n.holding) {
      const r = (110 + 26 * Math.sin(now / 40)) * u;
      g.globalCompositeOperation = 'lighter';
      g.drawImage(this.glows[n.lane], X(n.lane + 0.5, 1) - r / 2, yJ - r / 2, r, r);
      g.globalCompositeOperation = 'source-over';
    }
    // 键帽
    const ky = Math.min(H - 20 * u, yJ + 36 * u);
    for (let l = 0; l < 4; l++) {
      const dn = game.held.has(l) || now - game.flash[l] < 90;
      const x = X(l + 0.5, 1.06);
      para(g, x - 25 * u, ky - 15 * u + (dn ? 3 * u : 0), 46 * u, 30 * u, 5 * u);
      g.fillStyle = dn ? LANES[l] : 'rgba(255,253,243,.14)';
      g.fill();
      g.font = F(900, 17 * u);
      g.textAlign = 'center';
      g.fillStyle = dn ? INK : PAPER;
      g.fillText(KEYS[l], x, ky + 1 + (dn ? 3 * u : 0));
    }
    this.gauge(game, cx - wB - 6 * u - (port ? 0 : 250 * u), port ? yT - 26 * u : yJ - 2 * u, 220 * u);
  }

  hitFx(game, pos, size) {
    const g = this.g;
    const now = this.now;
    g.globalCompositeOperation = 'lighter';
    for (let i = game.hits.length - 1; i >= 0; i--) {
      const h = game.hits[i];
      const a = (now - h.at) / 300;
      if (a > 1) {
        game.hits.splice(i, 1);
        continue;
      }
      const [x, y] = pos(h.n);
      const r = size * (0.5 + a * 0.9) * (h.j === 'perfect' ? 1.15 : 0.85);
      g.globalAlpha = (1 - a) * 0.95;
      g.drawImage(h.j === 'perfect' ? this.sun : this.glows[h.n.lane], x - r / 2, y - r / 2, r, r);
      g.lineWidth = 5 * this.u * (1 - a);
      g.strokeStyle = h.j === 'perfect' ? SUN : LANES[h.n.lane];
      g.beginPath();
      g.arc(x, y, size * (0.16 + a * 0.4), 0, 7);
      g.stroke();
      for (let k = 0; k < 6; k++) {
        const an = k * 1.047 + h.n.i;
        const d0 = size * (0.2 + a * 0.45);
        g.beginPath();
        g.moveTo(x + Math.cos(an) * d0, y + Math.sin(an) * d0);
        g.lineTo(x + Math.cos(an) * (d0 + size * 0.13 * (1 - a)), y + Math.sin(an) * (d0 + size * 0.13 * (1 - a)));
        g.stroke();
      }
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  // ------------------------------------------------------------ 泡泡模式
  bubble(game) {
    const g = this.g;
    const { W, H, u, now } = this;
    const lead = 1.15 / this.set.speed;
    const r = Math.min(W, H) * (this.port ? 0.105 : 0.075);
    game.bubbleR = r / H;
    const N = game.chart.notes;
    const vis = [];
    for (let i = game.ni; i < N.length; i++) {
      const n = N[i];
      if (n.t - game.t > lead) break;
      if (n.done && n.result !== 'miss') continue;
      vis.push(n);
    }
    // 连线：引导下一个落点
    for (let i = 0; i < vis.length - 1; i++) {
      const a = vis[i];
      const b = vis[i + 1];
      if (a.lane !== b.lane || a.done) continue;
      const dx = (b.x - a.x) * W;
      const dy = (b.y - a.y) * H;
      const d = Math.hypot(dx, dy) || 1;
      if (d < r * 2.3) continue;
      g.strokeStyle = 'rgba(255,253,243,.55)';
      g.lineWidth = 3 * u;
      g.setLineDash([3 * u, 9 * u]);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(a.x * W + (dx / d) * r * 1.15, a.y * H + (dy / d) * r * 1.15);
      g.lineTo(b.x * W - (dx / d) * r * 1.15, b.y * H - (dy / d) * r * 1.15);
      g.stroke();
      g.setLineDash([]);
      g.lineCap = 'butt';
    }
    for (let q = vis.length - 1; q >= 0; q--) {
      const n = vis[q];
      const p = (n.t - game.t) / lead;
      const x = n.x * W;
      const y = n.y * H;
      const miss = n.result === 'miss';
      const a = miss ? clamp(1 - (game.t - n.t - WIN.bad) * 5) * 0.4 : clamp((1 - p) * 4.5);
      if (a <= 0) continue;
      const z = 0.7 + 0.3 * outBack(clamp((1 - p) * 4));
      const c = LANES[n.lane];
      g.globalAlpha = a;
      g.beginPath();
      g.arc(x + 3 * u, y + 5 * u, r * z, 0, 7);
      g.fillStyle = 'rgba(16,18,46,.65)';
      g.fill();
      g.beginPath();
      g.arc(x, y, r * z, 0, 7);
      g.fillStyle = c;
      g.fill();
      g.lineWidth = 5 * u;
      g.strokeStyle = PAPER;
      g.stroke();
      g.beginPath();
      g.arc(x, y, r * z * 0.66, 0, 7);
      g.fillStyle = INK;
      g.fill();
      if (n.end) {
        g.beginPath();
        g.lineWidth = 9 * u;
        g.strokeStyle = 'rgba(255,253,243,.3)';
        g.arc(x, y, r * 1.28, 0, 7);
        g.stroke();
        if (n.holding) {
          g.beginPath();
          g.strokeStyle = SUN;
          g.arc(x, y, r * 1.28, -Math.PI / 2, -Math.PI / 2 + 6.283 * clamp((game.t - n.t) / (n.te - n.t)));
          g.stroke();
        }
      }
      g.font = F(900, r * 0.72);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = PAPER;
      g.fillText(n.end ? (n.holding ? '按住' : '长') : n.num, x, y + r * 0.03);
      if (!n.holding && !miss) {
        const k = 1 + Math.max(0, p) * 2.1;
        g.lineWidth = (3 + 3 * (1 - clamp(p))) * u;
        g.strokeStyle = Math.abs(n.t - game.t) < WIN.perfect ? SUN : c;
        g.beginPath();
        g.arc(x, y, r * k + 2 * u, 0, 7);
        g.stroke();
      }
      g.globalAlpha = 1;
    }
    this.hitFx(game, (n) => [n.x * W, n.y * H], r * 3.4);
    this.gauge(game, W / 2 - 170 * u, H - 34 * u, 340 * u);
  }
}
