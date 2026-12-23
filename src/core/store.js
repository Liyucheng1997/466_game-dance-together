// 存档：设置、进度、金币、成就、最佳成绩
const KEY = 'beatstar2';
const DEF = {
  settings: { master: 0.9, music: 0.85, sfx: 0.6, offset: 0, speed: 1, quality: 'high', lyrics: true, song: 'starlight', mode: 'classic', diff: 'normal', dancer: 'seri' },
  looks: { seri: 0, kai: 0, yuzu: 0, luna: 0, hiya: 0 },
  owned: {},
  xp: 0,
  coins: 300,
  best: {},
  stats: { plays: 0, perfect: 0, fever: 0, maxCombo: 0, wins: 0, fc: 0, venues: {}, songs: {}, modes: {} },
  ach: {},
  seenHelp: {},
};
const clone = (o) => JSON.parse(JSON.stringify(o));
function deep(a, b) {
  for (const k in b) {
    if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object') deep(a[k], b[k]);
    else a[k] = b[k];
  }
  return a;
}
let data = clone(DEF);
try {
  const raw = localStorage.getItem(KEY);
  if (raw) data = deep(data, JSON.parse(raw));
} catch (e) { /* 存档损坏则用默认值 */ }

export const save = data;
export function commit() {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch (e) { /* 隐私模式下忽略 */ }
}
// 每级所需经验递增
export function levelOf(xp) {
  let lv = 1;
  let need = 200;
  while (xp >= need) {
    xp -= need;
    lv++;
    need = 200 + (lv - 1) * 90;
  }
  return { lv, cur: xp, need };
}
export const bestKey = (song, mode, diff) => `${song}.${mode}.${diff}`;
export const owns = (id, look) => look === 0 || !!save.owned[id + look];

export const ACHS = [
  { id: 'first', name: '初次登台', desc: '完成一场演出', coin: 100, ok: (s) => s.stats.plays >= 1 },
  { id: 'fever', name: '全场沸腾', desc: '累计触发 10 次 FEVER', coin: 150, ok: (s) => s.stats.fever >= 10 },
  { id: 'combo100', name: '百连不断', desc: '单场最高连击达到 100', coin: 200, ok: (s) => s.stats.maxCombo >= 100 },
  { id: 'fc', name: '零失误', desc: '达成一次全连', coin: 250, ok: (s) => s.stats.fc >= 1 },
  { id: 'win', name: '中心位', desc: '在团内排名中拿到第一', coin: 150, ok: (s) => s.stats.wins >= 1 },
  { id: 'win10', name: '不动的 C 位', desc: '累计 10 次团内第一', coin: 400, ok: (s) => s.stats.wins >= 10 },
  { id: 'tour', name: '巡回演出', desc: '在四个场馆都演出过', coin: 300, ok: (s) => Object.keys(s.stats.venues).length >= 4 },
  { id: 'album', name: '整张专辑', desc: '演出过全部 8 首歌', coin: 400, ok: (s) => Object.keys(s.stats.songs).length >= 8 },
  { id: 'modes', name: '全能舞者', desc: '三种模式都玩过', coin: 200, ok: (s) => Object.keys(s.stats.modes).length >= 3 },
  { id: 'sgrade', name: 'S 级舞台', desc: '拿到一次 S 或以上', coin: 250, ok: (s) => Object.values(s.best).some((b) => ['S', 'SS', 'SSS'].includes(b.grade)) },
  { id: 'hardS', name: '专家认证', desc: '专家难度拿到 A 或以上', coin: 400, ok: (s) => Object.entries(s.best).some(([k, b]) => k.endsWith('.hard') && ['A', 'S', 'SS', 'SSS'].includes(b.grade)) },
  { id: 'closet', name: '衣橱爆满', desc: '拥有 6 套额外造型', coin: 500, ok: (s) => Object.keys(s.owned).length >= 6 },
];
export function checkAch() {
  const got = [];
  for (const a of ACHS) {
    if (!save.ach[a.id] && a.ok(save)) {
      save.ach[a.id] = 1;
      save.coins += a.coin;
      got.push(a);
    }
  }
  if (got.length) commit();
  return got;
}
