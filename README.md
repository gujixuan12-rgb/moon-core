# 月核 · Moon Core

**没有视频生成模型，没有一帧手 K 动画，没有一张外部贴图。这部 47 秒的科幻短片，每一个像素都是代码算出来的。**

**No video-generation model. No hand-keyed animation. Not a single texture file. Every pixel of this 47-second sci-fi short is computed from code.**

<p align="center">
  <a href="docs/moon-core-720p.mp4"><img src="docs/hero.webp" width="720" alt="月核：月亮的岩壳裂开，绽放成金色机械莲花"></a>
</p>

> 月亮其实是一台机器。岩壳沿着纹路烧裂，绽开成一朵金色的机械莲花；三声咔嗒，曼陀罗套环一圈圈亮起；月核点火，镜头冲进竖井，穿过浑天仪；一道金光射出，落在地球的夜面上，城市一片片被点亮。
>
> The Moon is a machine. Its rocky shell cracks open into a golden mechanical lotus, rings of clockwork lock into place, the core ignites — and beams of gold fall on Earth's night side, lighting up its cities one by one.

- **看成片**：[720p 预览（docs/moon-core-720p.mp4，9 MB）](docs/moon-core-720p.mp4) ｜ **1080p60 原片在 [Releases](../../releases/latest) 下载**
- **Watch**: [720p preview](docs/moon-core-720p.mp4) ｜ full **1080p60** master in [Releases](../../releases/latest)

| | |
|---|---|
| ![曼陀罗机芯](docs/still_07_5.jpg) | ![月核室里的浑天仪](docs/still_22_5.jpg) |
| ![金光落在地球夜面](docs/still_31_5.jpg) | ![曼陀罗外环一层层打开](docs/still_42_5.jpg) |

---

## 它是怎么做出来的 / How it's made

整部片是一个网页：[three.js](https://threejs.org) 搭场景，月面、地球、天空、光束和后期全是手写 GLSL 着色器，约 1,850 行 JavaScript。一个无头 Chromium 逐帧打开这个页面，把时间拨到第 *t* 秒、截图、送进 ffmpeg 编码；配乐另用 Python 混音，最后合成 mp4。

The whole film is a web page: three.js for the scene, hand-written GLSL for the moon, Earth, sky, beams and post-processing, ~1,850 lines of JavaScript. A headless Chromium seeks the page to time *t*, screenshots it, and pipes each frame into ffmpeg. The soundtrack is mixed in Python and muxed at the end.

```
src/film.js      时间线：灯光、物件、镜头、特效，全由 t 决定        timeline — everything is a function of t
src/lib/moon.js  月表烘焙 + 12 片岩瓣 + 12 片金内瓣 + 星形顶盖     baked lunar surface, rock & gold petals
src/lib/mech.js  曼陀罗套环 / 莲蓬柱 / 竖井 / 浑天仪               clockwork mandala, shaft, armillary sphere
src/lib/earth.js 程序化大陆、城市灯、大气边缘                      procedural continents, city lights, atmosphere
src/lib/fx.js    光束、冲击波、碎块、光柱、外环                      beams, shockwave, debris, halo rings
src/lib/sky.js   程序化银河与星点                                   procedural Milky Way and stars
src/lib/post.js  HDR + 辉光 + ACES 保色调色                         HDR, bloom, hue-preserving ACES
src/lib/rig.js   镜头关键帧 + 导演融合                              camera rig and shot director
tools/render.js  无头浏览器逐帧渲染                                 frame-by-frame headless renderer
tools/audio.py   混音：配乐 + 代码合成的音效                         mix: score + procedurally synthesized SFX
tools/build.sh   一键出片                                           one-command build
```

### 1. 画面只由时间 t 决定 / A pure function of time

页面只暴露一个接口 `window.FILM.seek(t)`。没有 `requestAnimationFrame`、没有累加的物理状态，随机数全部用固定种子。所以任意一帧都能单独渲染、反复渲染结果一致；渲染慢也不会掉帧——1080p60 每帧在虚拟机里要将近半秒，但成片依然是丝滑的 60 帧。

The page exposes one function, `FILM.seek(t)`. No `requestAnimationFrame`, no accumulated simulation state, all randomness seeded. Any frame can be rendered in isolation and is bit-for-bit reproducible, and slow rendering never drops a frame.

### 2. 先有音乐，再有画面 / Cut to the beat

配乐是 ElevenLabs 生成的巴西放克（808 + 牛铃）。我们先用 `tools/analysis/` 里的小脚本测出每一下底鼓的真实时刻，拟合出节拍网格：

```js
export const B = k => 1.05 + k * 1.0017;   // 第 k 拍（秒）
```

然后整条时间线都写成「第几拍」：第 0 拍岩壳开裂，第 8 拍核心点火，第 16 拍落鼓冲进竖井，第 24 拍开火，此后每一下底鼓落下一道金光，第 39–42 拍曼陀罗外环分四步打开。音效（开裂、棘轮咔嗒、金属锁定、呼啸、低频轰鸣、金光嘶声）不是采样，而是 `audio.py` 用 numpy 现场合成，放在同一张节拍网格上（`music/cues.json`）。

We measured the real kick-drum onsets in the generated track, fitted a beat grid, and wrote the entire timeline in beats. Every sound effect — the crack, ratchet clicks, metal clunks, whooshes, the boom — is synthesized with numpy, not sampled, and placed on the same grid.

### 3. 月表：烘焙一次，用一整片 / A baked lunar surface

几层程序化陨坑（碗、坑沿、射纹）加 fbm 噪声，在着色器里算一次，烘焙进一张 1536² 的立方体贴图（高度 + 反照率）。之后月球、12 片岩瓣、碎块都从这张图取样并就地求法线做凹凸——镜头怼到花瓣断面上也不会穿帮，而且每帧不用重算陨坑。

Procedural craters (bowl, rim, rays) plus fbm are evaluated once into a 1536² cube map of height and albedo. The moon, its petals and debris all sample it and derive bump normals on the fly.

### 4. 永远不会变成「大白板」的光束 / Beams that never blow up

光束是一段线段扩成的屏幕朝向四边形（billboard）。难点在于镜头会冲进光束里：端点跑到镜头背后时，透视除法会把它拉成一块铺满屏幕的白板。解决办法是**先在视空间把线段裁到镜头前方，再按该处深度换算宽度**，同时限定最小像素宽度（远处细而不断）、正对镜头的光束按屏幕长度淡出（不会缩成一团光斑）。

Each beam is a camera-facing quad. Before widening, the segment is clipped against the near plane *in view space*, so a beam whose end is behind the camera doesn't explode into a full-screen slab. Width is clamped to a minimum pixel size, and beams pointing straight at the lens fade out by their projected length.

### 5. HDR、辉光与「金色不发白」 / HDR bloom and gold that stays gold

场景渲染到半浮点 MSAA 缓冲；辉光走 7 级下采样（Karis 平均防闪点、软阈值）+ 帐篷滤波上采样累加；最后 ACES 映射。但标准 ACES 会把很亮的金色推向白色，所以合成时再按亮度做一份不偏色的映射，和 ACES 各取一半——高光依旧是金的。

Half-float MSAA buffer → 7-level bloom chain (Karis average, soft knee, tent upsampling) → ACES. Because ACES desaturates bright gold toward white, we blend it with a luminance-only, hue-preserving curve.

### 6. 一镜到底的镜头导演 / A one-shot camera director

- **Rig**：前半段用「焦点 + 距离 + 俯仰 + 方位 + 视场 + 滚转」描述镜头，距离在对数空间插值（从 50 倍月径推到贴脸也匀速）。
- 每个通道用**单调三次 Hermite（Fritsch–Carlson）插值**：穿过关键帧时不过冲、不来回晃。
- **Path**：后半段直接写位置 / 注视点 / 上方向，走 Catmull-Rom 曲线，用于贴着地球夜面低飞追光。
- **Director**：几段镜头在时间上互相重叠，位置线性插值、朝向四元数球面插值，接成一条不断的长镜头；每个大卡点再叠一个迅速衰减的冲击抖动。

The camera is a rig of independent channels (focus, log-distance, tilt, spin, FOV, roll) interpolated with monotone cubic Hermite splines — no overshoot. Later shots use explicit Catmull-Rom paths. A Director cross-blends overlapping segments (lerp + slerp) into one continuous take.

### 7. 被一圈圈点亮的地球 / Cities lit by rings of light

每道金光落在地球上，记下落点方向和落下时刻；地球着色器里以落点为圆心、匀速向外扩的圆波去「点亮」程序化城市（一团团有轮廓、带街区纹理的光，远看成网、近看成城）。

Each beam's landing point and time are passed to the Earth shader; a ring expanding at constant speed from each hit switches on the procedural cities.

---

## 做这部片学到的 / Lessons learned

- **光束要 `DoubleSide`，而且要在视空间先裁剪再定宽。** 否则镜头一转，光束要么整条消失（背面被剔除），要么变成一面大白板。
- **凹凸别贪。** 月面法线扰动系数稍大一点，太阳光的明暗就整个「失效」，月亮看起来像被平光照着。成片里这个系数只有 0.0042。
- **小角度别用 `acos`。** 星点用 `acos(dot(a, b))` 算角距离，角度很小时精度不够，星星变成毛球；改用弦长 `length(a - b)` 就干净了。
- **金色在强白光下会发白。** 解法是压低太阳、改用中性色大面积柔光做反射环境，再加上面那个保色调色。
- **镜头关键帧一定要逐段检查穿模。** 低飞、甩镜很容易穿过地球、花瓣或浑天仪；第一版就栽在这里。
- **别指望音乐模型听你的时间点。** 在提示词里写「第 8 秒第二声 808」，模型基本不听。更好的办法是多生成几版，挑结构最合适的一版，然后**让画面去对音乐**。
- **一审一改。** 另开一个审片代理，站在「甲方」角度挑刺。第一轮结论是「不能发」：穿模、色调发棕、地球夜面太空。全部改完才有了现在的成片。

---

- **Beams need `DoubleSide` and view-space clipping** before widening, or they vanish or turn into giant white slabs.
- **Go easy on bump.** A slightly too-strong normal perturbation makes the sun's shading disappear.
- **Don't use `acos` for tiny angles.** Use chord length — otherwise stars turn into fuzzballs.
- **Gold washes out under strong white light.** Dim the sun, use neutral soft studio lights, and tone-map with hue preservation.
- **Check every camera key for clipping** through the Earth, petals or the armillary sphere.
- **Music models ignore timestamps in prompts.** Generate several takes, pick the best structure, and cut the picture to the music.
- **Review, then revise.** A separate "client" reviewer agent's first verdict was "not shippable" (clipping, brownish grade, empty night side). Fixing all of it produced this cut.

---

## 自己出片 / Render it yourself

### 依赖 / Requirements

| | 版本 / Version | 说明 / Notes |
|---|---|---|
| Node.js | ≥ 18（测试于 24） | `npm ci` 安装 three.js 和 Playwright |
| Chromium | Playwright 自带 | `npx playwright install chromium`；也可用本机 Chrome：`MOON_BROWSER=chrome` |
| ffmpeg | 需带 libx264 | 编码视频、解码配乐 |
| Python 3 | + numpy | 混音：`pip install -r requirements.txt` |
| GPU | 支持 WebGL2 浮点渲染目标 | macOS 走 Metal；没有 GPU 时会退回 SwiftShader 软件渲染，能出片但慢很多 |

Windows 用户请在 WSL 或 Git Bash 里运行 `tools/build.sh`。/ On Windows, run the build script from WSL or Git Bash.

### 命令 / Commands

```bash
git clone https://github.com/gujixuan12-rgb/moon-core.git
cd moon-core
npm ci
npx playwright install chromium
pip install -r requirements.txt

npm run build:lo   # 快速预览 960×540 30fps → out/prev.mp4
npm run build      # 正式版 1920×1080 60fps → out/moon_core.mp4
```

参考耗时（Apple 虚拟机 GPU）：正式版 2832 帧约 23 分钟（每帧约 0.49 秒）；预览版 1416 帧约 3.5 分钟（每帧约 0.15 秒）。

Reference timings on an Apple virtualized GPU: full 1080p60 (2,832 frames) ≈ 23 min; 960×540 30fps preview ≈ 3.5 min.

### 只看某几帧 / Render single frames

```bash
node tools/render.js src/moon.html out/frames --frames 9,26,42.5 --size 1920x1080   # 出 PNG（加 --jpg 出 JPEG）
node tools/render.js src/moon.html out/clip.mp4 --from 24 --to 30 --size 960x540 --fps 30   # 只渲一段（无声）
npm run gpu-check   # 看看无头浏览器拿到的是哪块 GPU、是否支持浮点渲染目标
```

`render.js` 参数：`--frames 秒,秒`、`--from / --to`、`--size WxH`、`--fps`、`--crf`、`--jpg`、`--browser chromium|chrome|msedge`、`--q "查询串"`（传给页面，如 `noshadow=1` 关阴影、`msaa=0` 关抗锯齿以提速）。

### 配乐 / Music

`music/score.mp3` 是 ElevenLabs 用 `music/prompt.txt` 生成的原曲（约 116 秒）。`audio.py` 把它后移 1 秒、截到 46.13 秒的乐句边界淡出，开头加一段倒放的「吸气」接到第一声 808，再叠上代码合成的音效，最后 `loudnorm` 到 -14 LUFS。想自己生成新配乐：`ELEVENLABS_API_KEY=... tools/music_prompt.sh music/prompt.txt out/new.mp3 116000`。

测节拍用的小脚本在 `tools/analysis/`（输入单声道 wav：`ffmpeg -i music/score.mp3 -ac 1 -ar 22050 out/score_mono.wav`）。

---

## 许可 / License

- **代码**（`src/`、`tools/` 等）：[MIT](LICENSE) © gujixuan12-rgb
- **配乐和影片**（`music/score.mp3`、`docs/` 下的图片视频、Release 里的成片）：**仅供欣赏，不授权再利用（All rights reserved）**。配乐由 ElevenLabs 生成。详见 [LICENSE-media.md](LICENSE-media.md)。

Code is MIT. The soundtrack (generated with ElevenLabs) and all film media are **all rights reserved — for viewing only**.

---

## 关于 / About

这部片由 **Claude**（Anthropic 的 AI）在「糯米小克」工作室主理人的指导下完成：分镜、建模与着色器、镜头、特效、配乐挑选与对拍、音效合成、混音出片，全部代码都由 Claude 编写。这是「一个人 + AI」工作室的作品之一。

Made by **Claude** (Anthropic's AI) under the direction of the founder of the Nuomi Xiaoke studio — storyboard, modeling and shaders, camera, effects, beat-matching, sound design and the build pipeline were all written by Claude. One person + an AI, running a studio.

- 网站 / Website: **[nuomii.top](https://nuomii.top)**
- 抖音「**糯米小克**」（抖音号 `nuomii.top`）
