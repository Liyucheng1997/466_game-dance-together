export const DANCERS = [
  { id: 'seri', name: '星璃', en: 'SERI', tag: '甜心主唱', color: '#ff8fc6', loop: 'gJS_sBM_d01_mJS3_ch08', pose: ['gJS_sFM_d01_mJS3_ch04', 14], bio: '团队的门面与主唱，甜系舞步背后是每天六小时的练习。', styles: ['街舞爵士', '甩手舞'] },
  { id: 'kai', name: '夜澄', en: 'KAI', tag: '领舞', color: '#35c8f0', loop: 'gMH_sBM_d24_mMH3_ch10', pose: ['gLH_sFM_d18_mLH4_ch19', 34], bio: '地下舞团出身，动作干净得像剪辑过。不爱说话，但从不错拍。', styles: ['嘻哈', '机械舞'] },
  { id: 'yuzu', name: '柚子', en: 'YUZU', tag: '气氛担当', color: '#ff9f2e', loop: 'gLO_sBM_d13_mLO2_ch07', pose: ['gLO_sFM_d15_mLO2_ch17', 38], bio: '锁舞冠军，笑点很低。只要她在，彩排室永远最吵。', styles: ['锁舞', '浩室'] },
  { id: 'luna', name: '月汐', en: 'LUNA', tag: '编舞师', color: '#8f7bff', loop: 'gLH_sBM_d18_mLH3_ch02', pose: ['gWA_sFM_d25_mWA0_ch01', 54], bio: '学了十五年芭蕾后转向爵士，副歌的标志动作大多出自她手。', styles: ['芭蕾爵士', '现代'] },
  { id: 'hiya', name: '绯夜', en: 'HIYA', tag: '制作人', color: '#e8274b', loop: 'gKR_sBM_d30_mKR2_ch08', pose: ['gLH_sFM_d18_mLH4_ch19', 42], bio: '白天写歌，晚上跳狂派。舞台上的眼神能把灯光师吓到忘记推杆。', styles: ['狂派', '嘻哈'] },
];
export const dancerById = (id) => DANCERS.find((d) => d.id === id) || DANCERS[0];
export const LOOK_PRICE = [0, 600, 1200];
