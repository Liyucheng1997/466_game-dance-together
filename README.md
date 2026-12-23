# 星律舞团 BeatStar

**在线试玩：https://liyucheng1997.github.io/466_game-dance-together/**

浏览器里的 3D 节奏舞蹈游戏。八首原创歌曲、四座场馆、五位舞者，跳的是专业舞者的真实动作。

## 运行

```bash
npm install
npm run dev      # 开发，打开终端里显示的地址
npm run build    # 打包到 dist/，可放到任意静态服务器
```

需要支持 WebGL2 的浏览器。画质分高、中、低三档，掉帧时会自动降低分辨率。

## 玩法

| 模式 | 操作 |
| --- | --- |
| 经典 | 方向键 / WASD 依次输入箭头，第四拍按空格。红色箭头按反方向 |
| 四键 | D F J K 或方向键，四轨下落，有长按和双押 |
| 泡泡 | 鼠标、触屏点击，或鼠标移过去按 Z / X，光圈合拢时命中 |

- 判定窗口：PERFECT ±45ms，GREAT ±90ms，COOL ±130ms，BAD ±170ms（泡泡放宽到 1.25 倍）
- 连续命中积攒能量，满后自动进入 FEVER，8 小节内得分 1.3 倍
- 另外四位舞者是同场对手，左侧实时排名
- 演出获得经验和星币，星币可以换造型；共 12 个成就
- Esc 暂停；设置里有延迟校准

## 结构

```
src/scene/   stage.js 总导演（渲染、灯光、运镜、特效）  choreo.js 编舞  dancer.js 舞者
             motion.js 动作解码与混合  kit.js 舞台构件  venues/ 四座场馆
src/game/    chart.js 三种谱面生成  game.js 判定与计分
src/audio/   player.js 播放、歌曲时钟、频谱、音效
src/ui/      hud.js 演出界面  style.css  fonts/
src/data/    歌曲与舞者资料
public/      songs/ 音频与节拍数据  dancers/ 角色与造型贴图  motion/ 动作库  ui/ 头像与封面
tools/       素材流水线（见下）
```

## 素材流水线

原始素材不在仓库里，`public/` 下是处理后的成品。要重做时：

| 脚本 | 作用 |
| --- | --- |
| `build_motions.py` | AIST++ 动捕重定向到 VRM 骨骼，去抖、锁脚，按拍重采样 |
| `pick_motions.py` | 按舞种、能量、位移、滑步程度挑选片段 |
| `build_dancers.py` | 重绘服装、发色、瞳色和发光纹路，裁剪并压缩模型 |
| `songs_spec.py` | 八首歌的曲风设定与歌词 |
| `build_songs.py` | 节拍图、段落、谱面素材、逐字歌词、口型 |
| `capture/` | 用游戏引擎拍头像和封面：先跑 `node tools/capture/save.mjs`，再打开 `/tools/capture/capture.html`，控制台执行 `portraits()`、`cover('starlight')` |
| `build_fonts.py` | 按实际用字裁剪字体（改了界面文案后要重跑） |

### 加一首歌

1. 在 `tools/songs_spec.py` 写曲风和歌词，用 ACE-Step 1.5 生成音频
2. 跑 `build_songs.py`，得到 `public/songs/{id}.m4a` 和 `{id}.json`
3. 在 `src/data/songs.js` 加一条，选好场馆、舞种和三个主题色

## 授权与署名

见 [THIRD_PARTY.md](THIRD_PARTY.md)。游戏内标题界面右下角「素材与授权」也有同样内容。
