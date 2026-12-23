// 曲库：全部为本项目原创词曲（本地 ACE-Step 1.5 生成）。dance 为优先使用的舞种
export const SONGS = [
  { id: 'starlight', title: '星光跃动', en: 'STARLIGHT JUMP', style: '流行舞曲', bpm: 124, venue: 'arena', mood: 'happy', dance: ['LH', 'JS', 'MH'], colors: ['#45d4ff', '#ff4f9a', '#ffe14d'], line: '把黑夜跳成彩虹' },
  { id: 'neon', title: '霓虹心跳', en: 'NEON HEARTBEAT', style: '城市流行', bpm: 106, venue: 'rooftop', mood: 'smile', dance: ['LO', 'WA', 'LH'], colors: ['#37e4ff', '#ff3f8e', '#ffcf4a'], line: '整个城市陪我失控' },
  { id: 'soda', title: '海盐汽水', en: 'SEA SALT SODA', style: '热带浩室', bpm: 118, venue: 'beach', mood: 'happy', dance: ['HO', 'LO', 'LH'], colors: ['#22d8c4', '#ff6a7a', '#ffe08a'], line: '快乐在舌尖上跳' },
  { id: 'moon', title: '月下惊鸿', en: 'MOONLIT SWAN', style: '国风电子', bpm: 100, venue: 'moon', mood: 'cool', dance: ['JS', 'JB', 'WA'], colors: ['#8fc4ff', '#ff6f8f', '#ffd27a'], line: '舞一场人间梦' },
  { id: 'alarm', title: '低音警报', en: 'BASS ALERT', style: '嘻哈陷阱', bpm: 95, venue: 'rooftop', mood: 'cool', dance: ['KR', 'MH', 'PO'], colors: ['#ff4a3d', '#7a5cff', '#f4ff4a'], line: '今晚我说了算' },
  { id: 'pixel', title: '像素银河', en: 'PIXEL GALAXY', style: '电子偶像', bpm: 128, venue: 'arena', mood: 'happy', dance: ['PO', 'LH', 'JS'], colors: ['#7af0a0', '#b06bff', '#ff8ad0'], line: '哔哔啵啵登录宇宙' },
  { id: 'sunset', title: '日落迪斯科', en: 'SUNSET DISCO', style: '放克迪斯科', bpm: 118, venue: 'beach', mood: 'smile', dance: ['WA', 'LO', 'HO'], colors: ['#ffb03a', '#ff4f6d', '#fff0b0'], line: '影子拉长跳到夜晚' },
  { id: 'firework', title: '不眠烟火', en: 'SLEEPLESS FIREWORKS', style: '电音节圣歌', bpm: 132, venue: 'arena', mood: 'happy', dance: ['MH', 'JS', 'LH'], colors: ['#ff9a3d', '#5a7bff', '#fff2a0'], line: '烧亮了整个银河' },
];
export const songById = (id) => SONGS.find((s) => s.id === id) || SONGS[0];
export const VENUE_NAME = { arena: '星穹巨蛋', rooftop: '午夜天台', beach: '落日海岸', moon: '月下云阙' };
export const MODES = {
  classic: { name: '经典', desc: '按顺序输入箭头，第四拍敲空格' },
  lanes: { name: '四键', desc: 'D F J K 四轨下落，长按与双押' },
  bubble: { name: '泡泡', desc: '鼠标或手指，光圈合拢时点击' },
};
export const DIFFS = { easy: '轻松', normal: '标准', hard: '专家' };
