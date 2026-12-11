# Needlefish Desk · 3D 书桌作品集复刻

本地复刻 [Raphael Alpert 的作品集](https://www.raphalpert.com/)。夜色里的一张书桌，桌上每件物品都是一个项目：场景由 Blender 脚本建模并分层烘焙灯光，网页用 three.js 绘制一个 GLB 文件。拖动可以绕桌观察，点台灯开关灯，点物件飞到它的特写，显示器里是一份可以翻看的作品集。

![书桌全景：左侧百叶窗和洞洞板，绿色切割垫上有机械键盘、计时器和马克杯，显示器与笔记本电脑亮着](preview.webp)

> 学习性质的复刻，与 Raphael Alpert 本人和原站无关。页面不让搜索引擎收录，联系方式是占位。

## 操作

- **鼠标**：按住左键拖动环绕，滚轮缩放。单击物件进入它的特写；Esc 回到全景，特写里右击也可以。
- **台灯与百叶**：点落地灯、架子灯、夜灯或屏幕挂灯开关灯，整个房间的光随之变化；点窗户拉起或放下百叶。
- **键盘**：进入特写后，在自己的键盘上打字，小屏幕会回应（试试 `HELLO`、`LIGHTS`、`NIGHT`）。旋钮调光，四个按键分别是调亮、调暗、按键音和电源。
- **物件**：票根从杯子里升起，徽章翻面（印着的按钮打开案例），漏印板落到卡片上，速写本翻页，计时器开始计时（长按回零），相机转身翻开屏幕，手机亮起，平板循环播放短片。
- **屏幕**：显示器里是作品集，笔记本里是一段可以提问的对话，软木板上的按钮打开预约表。
- **其他**：洞洞板上的照片可以拖动，位置会记住；鼠标沿吉他弦扫过可以拨弦；点猫它会打呼噜；桌上的鼠标跟着你的鼠标动。
- **触屏与键盘操作**：手指拖动、双指缩放，说明固定在屏幕底部，页面以全屏层打开；带陀螺仪的手机可以转动手机来看（iOS 上先点「Tilt to look」）。Tab 可以走遍所有按钮，Esc 关闭当前的面板。

## 启动网页

需要 Node.js（本次在 Node.js 26 上运行）。场景文件已经在仓库里，运行页面不需要 Blender。

```bash
npm ci                # 或 npm install
npm run serve         # http://127.0.0.1:4317/
```

页面要加载模块和一个 5 MB 的场景文件，必须通过 `http://` 打开，直接双击 `index.html` 是空白的；浏览器需要 WebGL 2。端口被占用时换一个：`node tools/serve.mjs 4318`。

静态托管时把 `site/` 整个目录（约 40 MB）放到任意静态服务器上即可，服务器端不需要任何程序。手机和平板加载的是同一个场景文件。

## 编辑场景

场景由脚本生成，需要 Blender 5.2（取 `$BLENDER`，或 macOS 上的 `/Applications/Blender.app`，或 PATH 里的 `blender`）。

```bash
npm run textures      # tools/textures.mjs   → site/models/tex/：木纹、纸张、键帽印字、夜景
npm run blender       # blender/build.py     → build/desk.blend：房间、书桌、125 个网格、4 盏灯、15 个相机、9 段动画
npm run bake          # blender/bake.py      → 18 张灯光贴图 + site/models/desk.glb
npm run stills        # blender/stills.py    → 列表封面、全景图、链接预览图、平板短片
npm run build         # tools/build.mjs      → WebP 贴图、清单、构建戳
npm run preview       # blender/preview.py   → build/preview/：按页面的灯光渲染场景相机
```

灯光分六层烘焙：窗户和屏幕是基础光，四盏灯各一层，再加上拉上百叶后的基础光。页面按权重叠加这六层，所以灯能开关和调光，百叶能拉上。有 GPU（macOS 上是 Metal）时，默认的 2048 px、512 采样约 26 分钟。改场景时先烘小一点的版本，定稿后再完整烘一次：

```bash
npm run bake -- --size 1024 --room 1024 --samples 96     # 约 2 分钟
npm run bake -- --reuse                                   # 保留已采样的贴图，只重新降噪、编码和导出
```

`--reuse` 适用于没有移动表面的改动（贴图、颜色、动画）。灯光贴图的排布由各部件图表的大小决定：去掉或加上一个面都可能让整张图重新排布，这时的旧贴图就对不上了，要重新完整烘焙。

## 页面结构

- `site/index.html`、`site/css/app.css`：页面与界面样式。
- `site/js/scene.js`：加载 GLB，按权重混合六层灯光贴图，加载全景图作反射。
- `site/js/view.js`：相机位置、飞行、拖动与缩放手势。
- `site/js/main.js`：把其余模块接起来：点到了什么、飞到哪里、屏幕上显示什么。
- `site/js/keyboard.js`、`toys.js`（百叶、猫、鼠标、吉他、洞洞板）、`screens.js`（计时器、日历、手机、平板、相机）。
- `site/js/live.js`：显示器里的页面和笔记本里的对话，用 CSS3D 叠在屏幕上。
- `site/js/sound.js`：所有声音都是合成的，没有音频文件。
- `site/js/ui.js`、`loader.js`、`card.js`、`controls.js`、`motion.js`：加载屏、开场的名字、列表、菜单、说明卡、手机的陀螺仪。
- `site/js/content.js`：全部文案（项目、标签、对话脚本、链接）。`site/portfolio/` 是显示器里的小站：列表、七个案例页、简历和预约表。
- `blender/` 是建模脚本，`tools/` 是贴图、启动和构建脚本。

## 原作与素材

设计与原站一致：布局、字体、颜色、时长，以及「每件物品是一个项目」的想法；桌上物品的位置按原站测量。页面的模块划分也对照原站，让两者行为一致。

为这个复刻新写的部分：Blender 场景与脚本、贴图、声音、页面脚本和样式、文案（项目名称、公司和年份是公开信息）、板上的照片、速写本和平板里的画面、窗外的夜景、显示器里的小站。没有使用原站的任何文件。逐行比对可以确认，页面源码里没有一行二十个字符以上的文字同时出现在原站源码里。样式表每行只是一个数值，这项比对对它不严格：它的规则带着原站的尺寸和颜色，因为复刻的就是这个样子；它的组织方式是本复刻自己的。早期草稿的页面脚本和样式里有过从原站源码照搬的行，定稿前已全部重写。

使用前请替换：`site/js/content.js` 里的 `EMAIL`（现在是 `hello@example.com`）、LinkedIn 和 Instagram 链接（现在只链到站点首页）、`CALENDAR.booking`（现在打开复刻自带的预约页），以及文案、封面和案例页。

与原站不同的地方：手机加载和桌面相同的场景文件，原站有轻量版；声音是近似的；平板短片、全景图和链接预览图是本场景的渲染。

字体 Inter、Syne、Space Mono 来自 Google Fonts（SIL Open Font License，许可见 `site/fonts/`）；three.js 与 Meshopt 解码器是 MIT 许可（`site/vendor/`）。

[原站](https://www.raphalpert.com/)
