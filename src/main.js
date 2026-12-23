import './ui/style.css';
import { Stage, QUALITY } from './scene/stage.js';
import { AudioPlayer } from './audio/player.js';
import { Game } from './game/game.js';
import { BeatMap, buildChart, chartLevel } from './game/chart.js';
import { HUD } from './ui/hud.js';
import { SONGS, songById, VENUE_NAME, MODES, DIFFS } from './data/songs.js';
import { DANCERS, dancerById, LOOK_PRICE } from './data/dancers.js';
import { save, commit, levelOf, bestKey, owns, ACHS, checkAch } from './core/store.js';

const S = save.settings;
const B = import.meta.env.BASE_URL;
const $ = (q, r = document) => r.querySelector(q);
const $$ = (q, r = document) => [...r.querySelectorAll(q)];
const h = (s) => {
  const t = document.createElement('template');
  t.innerHTML = s.trim();
  return t.content.firstElementChild;
};
const ui = $('#ui');
const touch = matchMedia('(pointer: coarse)').matches;
const q = new URLSearchParams(location.search);
const DEV = import.meta.env.DEV;

const stage = new Stage($('#gl'), S.quality);
const hud = new HUD($('#hud'));
let player = null;
let game = null;
let screen = 'boot';
let bgm = null; // { song, bm }
let token = 0;
const maps = new Map();

// ------------------------------------------------------------ 工具
const sfx = (n, v) => player && player.sfx(n, v);
const look = (id) => save.looks[id] || 0;
const portrait = (id, k = look(id)) => `${B}ui/${id}_${k}.webp`;
const cover = (id) => `${B}ui/cover_${id}.webp`;
const fmt = (n) => Math.round(n).toLocaleString('en-US');

function show(el, name) {
  screen = name;
  const old = ui.firstElementChild;
  if (old) {
    old.classList.add('leave');
    old.style.pointerEvents = 'none';
    setTimeout(() => old.remove(), 240);
  }
  ui.appendChild(el);
  hoverSfx(el);
  const f = $('[data-focus]', el);
  if (f) f.focus({ preventScroll: true });
}
function hoverSfx(el) {
  $$('button', el).forEach((b) => b.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && sfx('hover')));
}
function modal(html, cls = '') {
  const m = h(`<div class="modal"><div class="sheet ${cls}">${html}</div></div>`);
  ui.appendChild(m);
  hoverSfx(m);
  m.close = () => {
    m.classList.add('leave');
    setTimeout(() => m.remove(), 180);
  };
  m.addEventListener('pointerdown', (e) => {
    if (e.target === m && !m.dataset.lock) {
      sfx('back');
      m.close();
    }
  });
  return m;
}
function toast(html) {
  const t = h(`<div class="toast">${html}</div>`);
  $('#toasts').appendChild(t);
  setTimeout(() => t.classList.add('out'), 3200);
  setTimeout(() => t.remove(), 3700);
}
function wallet() {
  const l = levelOf(save.xp);
  return `<div class="wallet"><div class="lv"><b>${l.lv}</b><span>舞台等级</span><i><u style="width:${(l.cur / l.need) * 100}%"></u></i></div><div class="coin"><em></em><b>${fmt(save.coins)}</b></div></div>`;
}
function castFor(mainId = S.dancer) {
  return [mainId, ...DANCERS.map((d) => d.id).filter((x) => x !== mainId)].map((id) => ({ id, look: look(id) }));
}
async function ensurePlayer() {
  if (!player) {
    player = new AudioPlayer();
    player.setVolumes(S.master, S.music, S.sfx);
  }
  await player.resume();
}
function applySong(song) {
  stage.setVenue(song.venue);
  stage.setColors(...song.colors);
}
async function getMap(id) {
  if (!maps.has(id)) maps.set(id, fetch(`${B}songs/${id}.json`).then((r) => r.json()));
  return maps.get(id);
}

// 菜单音乐：循环播放第一段副歌
async function preview(song) {
  const my = ++token;
  await ensurePlayer();
  if (bgm && bgm.song.id === song.id && player.src) return;
  const { buffer, map } = await player.load(song.id);
  if (my !== token || game) return;
  const bm = new BeatMap(map);
  const c = map.sections.find((s) => s.type === 'chorus') || map.sections[1];
  const a = bm.time(c.beat);
  const b = bm.time(Math.min(bm.n - 1, c.beat + 32));
  player.fadeOut(0.3);
  player.play(buffer, a, 0.06, { loop: [a, b], fadeIn: 0.7 });
  bgm = { song, bm };
}

// ------------------------------------------------------------ 标题
function title() {
  stage.setMode('title');
  const el = h(`<div class="scr title" role="button" tabindex="0" data-focus>
    <div class="logo"><div class="l1"><i>星</i><i>律</i><i>舞</i><i>团</i></div><div class="l2">BEATSTAR</div></div>
    <div class="press"><span>${touch ? '轻触屏幕' : '点击或按任意键'}</span><b>开始演出</b></div>
    <button class="cred" data-a="cred">素材与授权</button>
  </div>`);
  let gone = false;
  const go = async (e) => {
    if (gone || (e.target.closest && e.target.closest('.cred')) || $('.modal')) return;
    gone = true;
    removeEventListener('keydown', go);
    await ensurePlayer();
    sfx('start');
    stage.flash = 0.35;
    stage.punch = 1;
    lobby();
    preview(songById(S.song));
  };
  el.addEventListener('pointerup', go);
  addEventListener('keydown', go);
  $('.cred', el).onclick = (e) => {
    e.stopPropagation();
    credits();
  };
  show(el, 'title');
}

function credits() {
  const m = modal(`<h2>素材与授权</h2><div class="prose">
    <p><b>舞蹈动作</b> AIST++ Dance Motion Dataset（Google LLC），CC BY 4.0。R. Li, S. Yang, D. A. Ross, A. Kanazawa, <i>AI Choreographer</i>, ICCV 2021；原始舞蹈来自 AIST Dance Video Database。本作做了骨骼重定向、去抖、锁脚与按拍重采样。</p>
    <p><b>角色</b> 基于 VRoid Studio 的 CC0 样例模型改造，服装图案、发色、瞳色与发光纹路为本作重绘。</p>
    <p><b>音乐</b> 八首歌曲的词由本作创作，曲与演唱由本地运行的 ACE-Step 1.5（MIT）生成。</p>
    <p><b>字体</b> Noto Sans SC，SIL Open Font License 1.1。</p>
    <p><b>引擎</b> three.js、@pixiv/three-vrm，均为 MIT。</p></div>
    <button class="btn big" data-x>知道了</button>`);
  $('[data-x]', m).onclick = () => m.close();
}

// ------------------------------------------------------------ 大厅
function lobby() {
  stage.setMode('lobby');
  stage.applyForm('v');
  const D = dancerById(S.dancer);
  const el = h(`<div class="scr lobby">
    <header>${wallet()}</header>
    <div class="logo sm"><div class="l1"><i>星</i><i>律</i><i>舞</i><i>团</i></div></div>
    <nav>
      <button data-a="play" class="go" data-focus><b>开演</b><span>8 首原创歌曲，4 座场馆</span></button>
      <button data-a="cast"><b>舞者</b><span>${D.name} · ${D.tag}</span></button>
      <button data-a="ach"><b>成就</b><span>${Object.keys(save.ach).length} / ${ACHS.length}</span></button>
      <button data-a="help"><b>玩法</b><span>三种模式</span></button>
      <button data-a="set"><b>设置</b><span>音量、校准、画质</span></button>
    </nav>
    <div class="now"><i></i><div><small>正在播放</small><b></b></div></div>
  </div>`);
  const A = { play: songs, cast: dancers, ach: achievements, help: () => help(), set: settings };
  $$('[data-a]', el).forEach((b) => (b.onclick = () => {
    sfx('ui');
    A[b.dataset.a]();
  }));
  const s = songById(S.song);
  $('.now b', el).textContent = s.title;
  show(el, 'lobby');
  menuDance();
}
function menuDance() {
  stage.dancers.forEach((d) => {
    d.state.setLoop(dancerById(d.dancer.id).loop, 0.8);
    d.state.sadTo = 0;
    d.dancer.baseMood = 'smile';
    d.dancer.setHands('relax');
  });
}

// ------------------------------------------------------------ 选歌
function songs() {
  stage.setMode('songs');
  menuDance();
  const el = h(`<div class="scr songs">
    <header><button class="back">返回</button><h1>选择曲目</h1>${wallet()}</header>
    <div class="list" role="listbox" aria-label="歌曲"></div>
    <section class="card">
      <div class="cov"><img alt=""><div class="ln"></div></div>
      <div class="inf"><h2></h2><p class="en"></p><ul class="tags"></ul></div>
      <div class="pick modes"></div>
      <div class="pick diffs"></div>
      <div class="best"></div>
      <button class="btn go big" data-go>开演</button>
    </section></div>`);
  const list = $('.list', el);
  SONGS.forEach((s, i) => {
    const b = h(`<button role="option" style="--a:${s.colors[0]};--b:${s.colors[1]};--i:${i}"><img src="${cover(s.id)}" alt="" loading="lazy"><span><b>${s.title}</b><small>${s.style} · ${s.bpm} BPM</small></span><em></em></button>`);
    b.dataset.id = s.id;
    b.onclick = () => {
      if (S.song === s.id) return;
      sfx('key');
      choose(s.id);
    };
    list.appendChild(b);
  });
  const pick = (box, obj, key, fn) => {
    box.innerHTML = '';
    for (const [k, v] of Object.entries(obj)) {
      const b = h(`<button data-v="${k}">${fn(k, v)}</button>`);
      b.onclick = () => {
        if (S[key] === k) return;
        sfx('key');
        S[key] = k;
        commit();
        refresh();
      };
      box.appendChild(b);
    }
  };
  pick($('.modes', el), MODES, 'mode', (k, v) => `<b>${v.name}</b><small>${v.desc}</small>`);
  pick($('.diffs', el), DIFFS, 'diff', (k, v) => `<b>${v}</b><i></i>`);
  async function refresh() {
    const s = songById(S.song);
    $$('.list button', el).forEach((b) => {
      const on = b.dataset.id === s.id;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on);
      const r = save.best[bestKey(b.dataset.id, S.mode, S.diff)];
      $('em', b).textContent = r ? r.grade : '';
      $('em', b).className = r ? 'g-' + r.grade[0] : '';
      if (on) b.scrollIntoView({ block: 'nearest' });
    });
    for (const [c, k] of [['.modes', 'mode'], ['.diffs', 'diff']]) $$(c + ' button', el).forEach((b) => b.classList.toggle('on', b.dataset.v === S[k]));
    const card = $('.card', el);
    card.style.setProperty('--a', s.colors[0]);
    card.style.setProperty('--b', s.colors[1]);
    const im = $('.cov img', el);
    if (!im.src.endsWith(cover(s.id))) {
      im.src = cover(s.id);
      card.classList.remove('swap');
      void card.offsetWidth;
      card.classList.add('swap');
    }
    $('.ln', el).textContent = s.line;
    $('h2', el).textContent = s.title;
    $('.en', el).textContent = s.en;
    $('.tags', el).innerHTML = [VENUE_NAME[s.venue], s.style, s.bpm + ' BPM'].map((x) => `<li>${x}</li>`).join('');
    const r = save.best[bestKey(s.id, S.mode, S.diff)];
    $('.best', el).innerHTML = r ? `<span>最佳</span><b>${fmt(r.score)}</b><em class="g-${r.grade[0]}">${r.grade}</em>${r.full ? '<i>全连</i>' : ''}` : '<span>还没有演出记录</span>';
    const map = await getMap(s.id);
    if (songById(S.song) !== s) return;
    const bm = new BeatMap(map);
    $$('.diffs button', el).forEach((b) => ($('i', b).textContent = chartLevel(S.mode, buildChart(S.mode, s, bm, b.dataset.v), bm)));
  }
  let tm;
  function choose(id) {
    S.song = id;
    commit();
    refresh();
    clearTimeout(tm);
    tm = setTimeout(async () => {
      const s = songById(id);
      if (stage.vname !== s.venue) {
        stage.fadeTo = 1;
        await new Promise((r) => setTimeout(r, 260));
        applySong(s);
        stage.fadeTo = 0;
      } else applySong(s);
      preview(s);
    }, 160);
  }
  el.onkey = (e) => {
    const i = SONGS.findIndex((s) => s.id === S.song);
    if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
      sfx('key');
      choose(SONGS[(i + (e.code === 'ArrowDown' ? 1 : SONGS.length - 1)) % SONGS.length].id);
      e.preventDefault();
    } else if (e.code === 'Enter' && document.activeElement?.tagName !== 'BUTTON') play();
  };
  $('.back', el).onclick = () => {
    sfx('back');
    lobby();
  };
  $('[data-go]', el).onclick = () => play();
  show(el, 'songs');
  refresh();
  applySong(songById(S.song));
  preview(songById(S.song));
}

// ------------------------------------------------------------ 舞者与衣橱
function dancers() {
  let id = S.dancer;
  stage.setMode('dress');
  stage.zoom = false;
  const el = h(`<div class="scr cast">
    <header><button class="back">返回</button><h1>舞者</h1>${wallet()}</header>
    <div class="faces" role="tablist"></div>
    <section class="bio"></section>
    <div class="cam"><button data-z>特写</button></div></div>`);
  const faces = $('.faces', el);
  for (const d of DANCERS) {
    const b = h(`<button role="tab" style="--c:${d.color}"><img alt="${d.name}" src="${portrait(d.id)}"><span>${d.name}</span></button>`);
    b.dataset.id = d.id;
    b.onclick = () => {
      if (id === d.id) return;
      sfx('key');
      id = d.id;
      swap();
    };
    faces.appendChild(b);
  }
  let trying = look(id);
  async function swap() {
    trying = look(id);
    render();
    await stage.setCast(castFor(id));
    if (screen !== 'cast') return;
    stage.applyForm(stage.form);
    act();
  }
  function act() {
    const M = stage.main;
    M.state.blendT = 1;
    M.state.loop = null;
    M.state.setLoop(dancerById(id).loop, 0.5);
    M.dancer.setMood('happy', 2);
  }
  async function wear(k) {
    trying = k;
    render();
    await stage.main.dancer.setLook(k);
    stage.effect('great');
  }
  function render() {
    const D = dancerById(id);
    $$('button', faces).forEach((b) => {
      b.classList.toggle('on', b.dataset.id === id);
      b.classList.toggle('main', b.dataset.id === S.dancer);
    });
    const L = stage_looks(id);
    const box = $('.bio', el);
    box.style.setProperty('--c', D.color);
    const own = owns(id, trying);
    const isOn = S.dancer === id && look(id) === trying;
    box.innerHTML = `<div class="nm"><h2>${D.name}</h2><span>${D.en}</span><em>${D.tag}</em></div><p>${D.bio}</p><ul class="tags">${D.styles.map((s) => `<li>${s}</li>`).join('')}</ul>
      <h3>造型</h3><div class="looks">${L.map((l, k) => `<button data-k="${k}" class="${k === trying ? 'on' : ''}"><img alt="" src="${portrait(id, k)}"><b>${l.name}</b><small>${owns(id, k) ? (look(id) === k ? '穿着中' : '已拥有') : `<em></em>${LOOK_PRICE[k]}`}</small></button>`).join('')}</div>
      <button class="btn go big" ${isOn ? 'disabled' : ''} data-ok>${!own ? `购买 ${LOOK_PRICE[trying]} 星币` : isOn ? '已是主舞' : S.dancer === id ? '换上这套' : '设为主舞'}</button>`;
    $$('.looks button', box).forEach((b) => (b.onclick = () => {
      sfx('key');
      wear(+b.dataset.k);
    }));
    $('[data-ok]', box).onclick = () => {
      if (!own) {
        const c = LOOK_PRICE[trying];
        if (save.coins < c) {
          sfx('wrong');
          toast(`星币不够，还差 <b>${c - save.coins}</b>。去演出赚一点吧`);
          return;
        }
        save.coins -= c;
        save.owned[id + trying] = 1;
        sfx('coin');
        stage.effect('confetti');
        toast(`获得造型 <b>${L[trying].name}</b>`);
      } else {
        sfx('ui');
        S.dancer = id;
        stage.effect('perfect');
      }
      save.looks[id] = trying;
      commit();
      $('.wallet', el).replaceWith(h(wallet()));
      notifyAch();
      const im = $(`[data-id=${id}] img`, faces);
      im.src = portrait(id);
      render();
    };
    hoverSfx(box);
  }
  $('[data-z]', el).onclick = (e) => {
    sfx('key');
    stage.zoom = !stage.zoom;
    e.target.textContent = stage.zoom ? '全身' : '特写';
  };
  $('.back', el).onclick = async () => {
    sfx('back');
    stage.zoom = false;
    // 未购买的试穿还原
    await stage.setCast(castFor());
    lobby();
  };
  show(el, 'cast');
  render();
  swap();
}
let lookIndex = null;
const stage_looks = (id) => lookIndex[id].looks;

// ------------------------------------------------------------ 演出
async function play() {
  if (screen === 'load') return;
  const song = songById(S.song);
  if (!save.seenHelp[S.mode]) {
    save.seenHelp[S.mode] = 1;
    commit();
    return help(S.mode, play);
  }
  token++;
  sfx('start');
  if (player) player.fadeOut(0.5);
  bgm = null;
  stage.fadeTo = 1;
  const el = h(`<div class="scr load" style="--a:${song.colors[0]};--b:${song.colors[1]}"><img src="${cover(song.id)}" alt=""><div><small>${VENUE_NAME[song.venue]}</small><h1>${song.title}</h1><p>${song.en}</p><div class="bar"><i></i></div><span>${MODES[S.mode].name} · ${DIFFS[S.diff]}</span></div></div>`);
  show(el, 'load');
  const bar = $('.bar i', el);
  try {
    await ensurePlayer();
    const [res] = await Promise.all([player.load(song.id, (p) => (bar.style.width = p * 100 + '%')), stage.setCast(castFor()), new Promise((r) => setTimeout(r, 1100))]);
    bar.style.width = '100%';
    applySong(song);
    hud.rk.clear();
    game = new Game({ player, stage, song, map: res.map, buffer: res.buffer, mode: S.mode, diff: S.diff, settings: S, rivals: castFor().slice(1).map((c) => ({ id: c.id })), onEnd: (r) => results(song, r), auto: DEV && q.has('auto') });
    stage.uiShift = S.mode === 'lanes' ? 0.13 : S.mode === 'bubble' ? 0.02 : 0.085;
    stage.setMode('game');
    stage.fadeTo = 0;
    show(gameUi(), 'game');
    game.start();
  } catch (e) {
    console.error(e);
    game = null;
    stage.fadeTo = 0;
    toast('歌曲加载失败，请检查网络后重试');
    songs();
  }
}

function gameUi() {
  const el = h(`<div class="scr game ${S.mode}"><button class="pause" aria-label="暂停"></button></div>`);
  $('.pause', el).onclick = () => pause();
  hud.pad = S.mode === 'classic' && (touch || (DEV && q.has('touch')));
  if (hud.pad) {
    const pad = h('<div class="pad"><div class="dp"><button data-d="0"></button><button data-d="1"></button><button data-d="2"></button><button data-d="3"></button></div><button class="sp">SPACE</button></div>');
    const press = (b, fn) => b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!game || game.paused) return;
      fn(game.now(e.timeStamp));
    });
    $$('[data-d]', pad).forEach((b) => press(b, (t) => game.arrow(+b.dataset.d, t)));
    press($('.sp', pad), (t) => game.space(t));
    el.appendChild(pad);
  }
  return el;
}

// 倒数三下再继续，给手指归位的时间
async function resumeCount(m) {
  m.close();
  m.id = '';
  const g = game;
  const el = h('<div class="count"></div>');
  ui.appendChild(el);
  for (const n of [3, 2, 1]) {
    el.innerHTML = `<b>${n}</b>`;
    await new Promise((r) => setTimeout(r, 480));
  }
  el.remove();
  if (game === g && g.paused && !$('.modal')) await g.resume();
}

function pause() {
  if (!game || game.paused || game.ended) return;
  game.pause();
  const m = modal(`<h2>暂停</h2><div class="col"><button class="btn go big" data-a="go">继续演出</button><button class="btn" data-a="re">重新开始</button><button class="btn" data-a="set">设置</button><button class="btn" data-a="out">退出到选歌</button></div>`, 'narrow');
  m.dataset.lock = 1;
  m.id = 'pause';
  const A = {
    go: () => resumeCount(m),
    async re() {
      m.close();
      game.quit();
      game = null;
      await player.resume();
      play();
    },
    set: () => settings(true),
    async out() {
      m.close();
      game.quit();
      game = null;
      hud.clear();
      await player.resume();
      songs();
    },
  };
  $$('[data-a]', m).forEach((b) => (b.onclick = () => {
    sfx('ui');
    A[b.dataset.a]();
  }));
}

// ------------------------------------------------------------ 结算
function results(song, r) {
  const g = game;
  game = null;
  hud.clear();
  player.fadeOut(1);
  const st = save.stats;
  const key = bestKey(song.id, g.mode, g.diff);
  const old = save.best[key];
  const nb = r.score > (old ? old.score : 0);
  if (nb) save.best[key] = { score: r.score, grade: r.grade, combo: r.maxCombo, full: r.full || !!old?.full };
  st.plays++;
  st.perfect += r.stats.perfect;
  st.fever += r.fevers;
  st.maxCombo = Math.max(st.maxCombo, r.maxCombo);
  if (r.rank === 1) st.wins++;
  if (r.full) st.fc++;
  st.venues[song.venue] = st.songs[song.id] = st.modes[g.mode] = 1;
  const k = { easy: 0.8, normal: 1, hard: 1.3 }[g.diff];
  const coins = Math.round((60 + r.acc * 160 + (r.full ? 60 : 0) + [90, 55, 30, 12, 0][r.rank - 1]) * k);
  const xp = Math.round((50 + r.acc * 130) * k);
  const l0 = levelOf(save.xp).lv;
  save.xp += xp;
  const l1 = levelOf(save.xp).lv;
  save.coins += coins + (l1 - l0) * 100;
  commit();

  const good = 'SAB'.includes(r.grade[0]);
  stage.setMode('result');
  stage.dancers.forEach((d) => {
    const D = dancerById(d.dancer.id);
    d.state.sadTo = good || !d.main ? 0 : 0.7;
    if (good && d.main) d.state.setPose(D.pose[0], D.pose[1], 0.5);
    else d.state.setLoop(D.loop, 0.6);
    d.dancer.baseMood = d.main ? (good ? 'happy' : 'sad') : 'smile';
    d.dancer.setMood(d.main && !good ? 'sad' : 'happy', 3);
  });
  if (good) stage.effect('finish');
  const J = [['perfect', 'PERFECT'], ['great', 'GREAT'], ['cool', 'COOL'], ['bad', 'BAD'], ['miss', 'MISS']];
  const el = h(`<div class="scr res" style="--a:${song.colors[0]};--b:${song.colors[1]}">
    <section>
      <div class="hd"><h2>${song.title}</h2><span>${MODES[g.mode].name} · ${DIFFS[g.diff]}</span></div>
      <div class="gr g-${r.grade[0]}"><b>${r.grade}</b>${r.full ? '<i>全连</i>' : ''}${nb ? '<i class="nb">新纪录</i>' : ''}</div>
      <div class="sc">0</div>
      <div class="js">${J.map(([a, b]) => `<div class="j-${a}"><span>${b}</span><u><s style="--w:${(r.stats[a] / Math.max(1, r.total)) * 100}%"></s></u><b>${r.stats[a]}</b></div>`).join('')}</div>
      <div class="kv"><div><span>准确率</span><b>${(r.acc * 100).toFixed(2)}%</b></div><div><span>最高连击</span><b>${r.maxCombo}</b></div><div><span>偏早 / 偏晚</span><b>${r.early} / ${r.late}</b></div></div>
      <div class="rw"><span><em></em>+${coins}</span><span>经验 +${xp}</span>${l1 > l0 ? `<span class="up">升到 ${l1} 级，奖励 ${(l1 - l0) * 100}</span>` : ''}</div>
      <div class="act"><button class="btn go big" data-a="next" data-focus>选歌</button><button class="btn" data-a="re">再来一次</button></div>
    </section>
    <aside><h3>团内排名</h3>${r.ranking.map((x, i) => `<div class="${x.me ? 'me' : ''}" style="--i:${i};--c:${dancerById(x.id).color}"><em>${i + 1}</em><img alt="" src="${portrait(x.id)}"><b>${dancerById(x.id).name}</b><span>${fmt(x.score)}</span></div>`).join('')}</aside>
  </div>`);
  $$('[data-a]', el).forEach((b) => (b.onclick = () => {
    sfx('ui');
    stage.dancers.forEach((d) => (d.dancer.moodT = 0));
    b.dataset.a === 're' ? play() : songs();
  }));
  show(el, 'res');
  sfx('grade', good ? 1 : 0.6);
  const sc = $('.sc', el);
  const t0 = performance.now();
  const tick = () => {
    const p = Math.min(1, (performance.now() - t0) / 1100);
    sc.textContent = fmt(r.score * (1 - Math.pow(1 - p, 3)));
    if (p < 1 && screen === 'res') requestAnimationFrame(tick);
  };
  tick();
  setTimeout(() => {
    sfx('coin');
    notifyAch();
  }, 1100);
  setTimeout(() => screen === 'res' && preview(song), 1700);
}
function notifyAch() {
  for (const a of checkAch()) {
    toast(`成就达成 <b>${a.name}</b> <span class="c"><em></em>+${a.coin}</span>`);
    sfx('coin');
  }
}

// ------------------------------------------------------------ 弹窗
function achievements() {
  const m = modal(`<h2>成就</h2><div class="ach">${ACHS.map((a) => `<div class="${save.ach[a.id] ? 'on' : ''}"><b>${a.name}</b><p>${a.desc}</p><span><em></em>${a.coin}</span></div>`).join('')}</div>
    <div class="kv"><div><span>演出场次</span><b>${save.stats.plays}</b></div><div><span>累计 PERFECT</span><b>${fmt(save.stats.perfect)}</b></div><div><span>团内第一</span><b>${save.stats.wins}</b></div></div><button class="btn big" data-x>关闭</button>`, 'wide');
  $('[data-x]', m).onclick = () => {
    sfx('back');
    m.close();
  };
}

const HELP = {
  classic: `<h3>经典</h3><ol><li>每回合出现一串箭头，用<kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd>或<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>依次输入。</li><li>输完后，在标记碰到黄圈的瞬间按<kbd>空格</kbd>。</li><li><b class="red">红色箭头</b>要按相反方向，按错会从头再来。</li></ol>`,
  lanes: `<h3>四键</h3><ol><li>音符沿四条轨道落下，到白线时按<kbd>D</kbd><kbd>F</kbd><kbd>J</kbd><kbd>K</kbd>，方向键也可以。</li><li>带尾巴的要按住，直到尾巴走完再松手。</li><li>黄色连线的两个音要同时按。</li></ol>`,
  bubble: `<h3>泡泡</h3><ol><li>外圈缩到和泡泡重合时，用鼠标或手指点它。</li><li>也可以鼠标移过去，用<kbd>Z</kbd><kbd>X</kbd>敲。</li><li>写着「长」的泡泡要按住，直到黄圈转满。</li></ol>`,
};
function help(one, next) {
  const m = modal(`<h2>${one ? '这一模式怎么玩' : '玩法'}</h2><div class="help ${one ? 'one' : ''}">${one ? HELP[one] : Object.values(HELP).map((x) => `<div>${x}</div>`).join('')}</div>
    <p class="note">连续命中会积攒能量，能量满后自动进入 <b>FEVER</b>，8 小节内得分 1.3 倍。听着对不上节拍时，去设置里做一次延迟校准。</p>
    <button class="btn go big" data-x>${next ? '开始' : '明白了'}</button>`, one ? '' : 'wide');
  if (next) m.dataset.lock = 1;
  $('[data-x]', m).onclick = () => {
    sfx('ui');
    m.close();
    if (next) next();
  };
}

function settings(inGame) {
  const R = [['master', '总音量', 0, 1, 0.01], ['music', '音乐', 0, 1, 0.01], ['sfx', '打击音效', 0, 1, 0.01], ['speed', '音符速度', 0.6, 1.8, 0.05], ['offset', '判定偏移', -250, 250, 1]];
  const m = modal(`<h2>设置</h2><div class="set">${R.map(([k, n, a, b, s]) => `<label><span>${n}</span><input type="range" min="${a}" max="${b}" step="${s}" data-k="${k}"><output></output></label>`).join('')}
    <label class="row"><span>滚动歌词</span><button class="sw" role="switch" data-ly aria-checked="${S.lyrics}"></button></label>
    ${inGame ? '' : `<div class="row"><span>画质</span><div class="seg">${[['high', '高'], ['medium', '中'], ['low', '低']].map(([k, n]) => `<button data-q="${k}" class="${S.quality === k ? 'on' : ''}">${n}</button>`).join('')}</div></div>`}</div>
    <p class="note">觉得判定总是偏早或偏晚，用「延迟校准」自动测一次。蓝牙耳机一般需要 100 到 200 毫秒。</p>
    <div class="act">${inGame ? '' : '<button class="btn" data-cal>延迟校准</button>'}<button class="btn go" data-x>完成</button></div>`);
  $$('input', m).forEach((i) => {
    const k = i.dataset.k;
    const o = i.nextElementSibling;
    i.value = S[k];
    const f = () => {
      o.textContent = k === 'offset' ? `${S[k] > 0 ? '+' : ''}${S[k]} ms` : k === 'speed' ? `${(+S[k]).toFixed(2)}x` : `${Math.round(S[k] * 100)}%`;
      i.style.setProperty('--p', `${((S[k] - i.min) / (i.max - i.min)) * 100}%`);
    };
    f();
    i.oninput = () => {
      S[k] = +i.value;
      f();
      player && player.setVolumes(S.master, S.music, S.sfx);
      if (game) game.offset = S.offset / 1000;
      commit();
    };
    i.onchange = () => k === 'sfx' && sfx('perfect');
  });
  const ly = $('[data-ly]', m);
  ly.onclick = () => {
    S.lyrics = !S.lyrics;
    ly.setAttribute('aria-checked', S.lyrics);
    sfx('key');
    commit();
  };
  $$('[data-q]', m).forEach((b) => (b.onclick = () => {
    if (S.quality === b.dataset.q) return;
    S.quality = b.dataset.q;
    commit();
    location.reload();
  }));
  $('[data-x]', m).onclick = () => {
    sfx('ui');
    m.close();
  };
  const c = $('[data-cal]', m);
  if (c) c.onclick = () => {
    m.close();
    calibrate();
  };
}

async function calibrate() {
  await ensurePlayer();
  token++;
  player.fadeOut(0.3);
  bgm = null;
  const N = 16;
  const m = modal(`<h2>延迟校准</h2><p>听到每一声「嘀」时${touch ? '轻触圆点区域' : '按空格'}，共 ${N} 下。跟着耳朵走，不用看画面。</p><div class="dots">${'<i></i>'.repeat(N)}</div><p class="calr">准备好了吗</p><button class="btn go big" data-x>停止</button>`);
  m.dataset.lock = 1;
  const gap = 0.55;
  const t0 = player.ctx.currentTime + 1.3;
  player.startAt = t0;
  player.loop = null;
  const nodes = [];
  for (let i = 0; i < N; i++) {
    const s = player.ctx.createBufferSource();
    s.buffer = player.bufs.count;
    const g = player.ctx.createGain();
    g.gain.value = 2.2;
    s.playbackRate.value = i % 4 ? 1 : 1.5;
    s.connect(g);
    g.connect(player.master);
    s.start(t0 + i * gap);
    nodes.push(s);
  }
  const d = [];
  const dots = $$('.dots i', m);
  const tap = (ts) => {
    const t = player.songTime(ts);
    const k = Math.round((t - 0.05) / gap);
    if (k < 0 || k >= N) return;
    d.push(t - k * gap);
    dots[k].classList.add('on');
  };
  const key = (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) tap(e.timeStamp);
    }
  };
  addEventListener('keydown', key, true);
  $('.dots', m).addEventListener('pointerdown', (e) => tap(e.timeStamp));
  const out = $('.calr', m);
  let done = false;
  const fin = () => {
    if (done) return;
    done = true;
    removeEventListener('keydown', key, true);
    nodes.forEach((n) => { try { n.stop(); } catch (e) { /* 已结束 */ } });
    const a = d.slice(2).sort((x, y) => x - y);
    if (a.length < 6) out.textContent = '有效敲击太少，偏移没有改动';
    else {
      S.offset = Math.max(-250, Math.min(250, Math.round(a[a.length >> 1] * 1000)));
      commit();
      out.innerHTML = `已把判定偏移设为 <b>${S.offset} ms</b>`;
    }
    $('[data-x]', m).textContent = '完成';
    preview(songById(S.song));
  };
  $('[data-x]', m).onclick = () => {
    sfx('ui');
    if (!done) fin();
    else m.close();
  };
  setTimeout(() => (out.textContent = '开始'), 1100);
  setTimeout(fin, (1.3 + N * gap + 0.4) * 1000);
}

// ------------------------------------------------------------ 输入
addEventListener('keydown', (e) => {
  const m = $$('.modal').pop();
  if (e.code === 'Escape') {
    if (m && m.id === 'pause') {
      resumeCount(m);
    } else if (m && !m.dataset.lock) m.close();
    else if (game && !m && !game.paused) pause();
    else if (!m && !game) $('.back', ui)?.click();
    return;
  }
  if (game && !game.paused) {
    if (game.keydown(e) || ['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  } else if (!m && screen === 'songs') $('.songs')?.onkey(e);
});
addEventListener('keyup', (e) => game && game.keyup(e));
const laneAt = (x, y) => {
  const L = hud.lane;
  if (!L || y < innerHeight * 0.5) return -1;
  const k = Math.floor(((x - L.cx) / L.wB + 1) * 2);
  return k >= 0 && k < 4 ? k : -1;
};
const ptr = new Map();
addEventListener('pointerdown', (e) => {
  if (!game || game.paused || e.target.closest('button,.modal')) return;
  const t = game.now(e.timeStamp);
  if (game.mode === 'lanes') {
    const l = laneAt(e.clientX, e.clientY);
    if (l >= 0) {
      ptr.set(e.pointerId, l);
      game.press(l, t);
    }
  } else if (game.mode === 'bubble') game.pointer(e.clientX / innerWidth, e.clientY / innerHeight, t, e.pointerId);
});
const up = (e) => {
  if (!game) return;
  const t = game.now(e.timeStamp);
  if (game.mode === 'lanes' && ptr.has(e.pointerId)) {
    game.release(ptr.get(e.pointerId), t);
    ptr.delete(e.pointerId);
  }
  if (game.mode === 'bubble') game.releaseBubble(e.pointerId, t);
};
addEventListener('pointerup', up);
addEventListener('pointercancel', up);
addEventListener('pointermove', (e) => game && (game.mouse = { x: e.clientX / innerWidth, y: e.clientY / innerHeight }));
addEventListener('blur', () => !q.has('auto') && pause());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (game) pause();
    else player && player.ctx.suspend();
  } else if (!game && player) player.ctx.resume();
});
addEventListener('contextmenu', (e) => game && e.preventDefault());

// ------------------------------------------------------------ 主循环
let last = performance.now();
let fc = 0;
let fa = 0;
let pat = 0;
let patBeat = -99;
function state(now) {
  if (game) {
    const sec = game.bm.section(game.beat);
    const hot = sec.type === 'chorus' || sec.type === 'drop';
    const e = Math.max(game.bm.energy(game.beat), hot ? 0.9 : 0.2);
    if (game.beat > patBeat + 16 || game.beat < patBeat) {
      patBeat = Math.floor(game.beat / 16) * 16;
      pat = (hot ? [1, 3, 6, 2, 4] : [0, 5, 7, 4])[Math.floor(Math.random() * (hot ? 5 : 4))];
    }
    const l = game.map.lyrics.find((x) => game.t >= x.t[0] - 0.15 && game.t < x.e + 0.3);
    stage.setText(l ? l.s : '', !!l && hot);
    return { beat: game.beat, energy: e, section: sec, spectrum: player.spectrum(), pattern: pat, mouth: game.mouth() };
  }
  if (bgm && player.src) {
    const b = bgm.bm.beat(player.songTime());
    return { beat: b, energy: 0.62, spectrum: player.spectrum(), pattern: [0, 2, 7, 1][Math.floor(b / 16) % 4] ?? 0 };
  }
  return { beat: now / 520, energy: 0.45, pattern: 2 };
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (game) game.update(dt);
  stage.update(game?.paused ? 0 : dt, state(now));
  stage.render(dt);
  if (game && !game.ended) hud.draw(game, S);
  fc++;
  fa += dt;
  if (fa > 1.5) {
    window.__fps = fc / fa;
    if (!document.hidden && !game?.paused) stage.adapt(fc / fa);
    fc = fa = 0;
  }
  const nw = screen === 'lobby' && bgm && $('.now i');
  if (nw) nw.style.setProperty('--v', (player.spec[2] / 255).toFixed(2));
}

(async () => {
  const bar = $('#boot i');
  const step = (p) => (bar.style.width = p * 100 + '%');
  try {
    step(0.08);
    document.fonts.load('900 20px BeatSC', '星');
    await stage.init();
    step(0.35);
    lookIndex = await fetch(B + 'dancers/dancers.json').then((r) => r.json());
    let n = 0;
    const cast = castFor().slice(0, QUALITY[stage.qname].dancers);
    await Promise.all(cast.map((c) => stage.getDancer(c.id).then((d) => d.setLook(c.look)).then(() => step(0.35 + (++n / cast.length) * 0.5))));
    applySong(songById(S.song));
    await stage.setCast(castFor());
    menuDance();
    step(1);
    stage.setMode('title');
    stage.update(0.016, state(0));
    // 预编译着色器，避免首次切换卡顿
    if (stage.renderer.compileAsync) await stage.renderer.compileAsync(stage.scene, stage.camera);
    title();
    requestAnimationFrame(frame);
    stage.fade = 1;
    stage.fadeTo = 0;
    $('#boot').classList.add('out');
    setTimeout(() => $('#boot').remove(), 600);
  } catch (e) {
    console.error(e);
    $('#boot p').textContent = '加载失败：' + (e.message || e) + '。请刷新重试，或换用支持 WebGL2 的浏览器。';
  }
})();
if (DEV) window.__app = { stage, hud, S, save, play, songs, lobby, dancers, results, get game() { return game; }, get player() { return player; }, get screen() { return screen; } };
