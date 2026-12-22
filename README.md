# BEYOND

[访问个人主页](https://beyond-sola.github.io/homepage/)

我在这里展示重邮天协交互星图、Codex Wallpaper Engine 和 All-for-love。页面支持中英文，背景音乐默认关闭。

![冰原曙光](assets/horizon.jpg)

## 三幕背景

- **冰原曙光**。地表和云层以不同速度自转。阵风卷起山脊上的积雪，远处的雪雾映着晨光，近处的冰晶从镜头前掠过。
- **轨道之上**。镜头从地球上空后退，等地球缩成小球，再沿领航员空间站的中心柱上升，穿出圆环。镜头正对大圆停留 7 秒，居住环缓缓旋转，左侧扇区里能看到地球。
- **赤色荒原**。风沙沿山谷和路面翻卷，沙粒经过车灯时被照亮。

背景每 112 秒循环一次。从冰原出发，第 23 秒开始拉远地球，第 47 至 54 秒停在空间站正面。随后镜头沿原路反向穿环，掠过中心柱，向地球推进。第 78 秒回到地球上空，沿原有路线穿云，第 92 秒抵达赤色荒原，最后随风沙转入雪雾。

![轨道之上](assets/navigator.jpg)

## 浏览与播放

用滚轮、上下滑动或方向键在首页、项目和关于我之间切换。手机上每屏展示一个项目，点项目下方的编号也能切换。背景在所有分屏及项目详情中连续播放。

右下角可以暂停、恢复播放或切换第二幕的画质。切换画质时，镜头会停在当前位置，等新画面就绪后继续播放。

- **2K · 1440p** 使用 Blender Cycles 原生渲染的 2560 × 1440 画面。只有选中这档画质才会加载 2K 视频。设备无法解码或文件加载失败时，会尝试播放高画质版，下次打开网页时再试 2K。
- **高画质** 是默认选项，使用高码率 1080p 版本。
- **自动** 根据网络和缓冲情况在 540p、轻量 1080p 和高码率 1080p 之间切换。

浏览器会记住画质和播放位置，重新打开时接着播放。关闭本地存储时，每次打开均以高画质从冰原出发。系统开启“减少动态效果”时背景默认暂停。浏览器缺少 WebGL 2 支持时使用场景图和 CSS 转场。

点击右上角的音乐按钮开始加载并播放阿鲲的《开启新征程》。音乐独立循环，切换栏目或背景重新回到冰原时，音乐会继续播放。切到其他标签页时暂停，返回后继续。

## 本地预览与发布

从仓库根目录启动静态 HTTP 服务，例如运行 `python -m http.server 8080` 后访问 [本地预览](http://localhost:8080/)。浏览器直接加载 ES 模块，无需安装前端依赖或编译。

GitHub Pages 从 `main` 分支的根目录发布。`cinema.js` 管理播放时间和进度存储，`cycles.js` 按时间轴播放第二幕，`lighting.js` 合成星空、大气辉光和飞行镜头。`clouds.js` 负责体积云和贴地雾，`weather.js` 绘制风雪、沙粒和流星。`orbit.js` 控制第二幕的透视镜头和地球位置，`navigator.js` 构建空间站模型。`chapters.js` 负责分屏导航。中英文项目介绍在 `index.html` 和 `site.js` 中。

## 第二幕的光线追踪与合成

造型参考《流浪地球》美术师的[空间站改版图](https://utopieselective.artstation.com/projects/Qz96yd)和 [MENG MMS-002 装配图](https://www.modellversium.de/kit/artikel.php?id=13174)。根据公开图像估算部件比例，并为穿环镜头和左侧地球调整内环开口。地球和空间站分别在 Blender Cycles 中渲染。独立旋转的云层会在海洋和陆地上投下阴影，空间站的舱灯、太阳直射和冷色补光会在钛合金、光伏板和隔热层上留下不同的反射。

第二幕全长 55 秒，共 1,320 帧。四档 H.264 视频均为每秒 24 帧。拉远、停留和反向推进已在编码时连成一条影片。播放器在不同码率间切换时沿用同一条时间轴。缓冲期间会保留最近的 Cycles 画面并暂停镜头计时。首次打开时如果还没有解码出画面，会先使用 Cycles 静帧。设备无法播放高码率版本时会尝试同一镜头的轻量版。

| 视频 | 文件大小 | 每层遮罩的分辨率 |
| --- | ---: | ---: |
| 2K 版 `assets/orbit-2k.mp4` | 98.1 MB | 2560 × 1440 |
| 高码率原片 `assets/orbit-cycles.mp4` | 95.5 MB | 1920 × 1080 |
| 快速加载版 `assets/orbit-stream.mp4` | 11.4 MB | 960 × 540 |
| 弱网版 `assets/orbit-low.mp4` | 2.0 MB | 480 × 270 |

两层遮罩与彩色画面编码在同一帧内。以 2K 版为例，视频帧为 2560 × 2880，上半部分是彩色画面，下半部分是同分辨率的遮罩。画面下方的红、绿通道保存地球和空间站的整体轮廓，蓝通道单独保留站体轮廓。网页用遮罩把星空和流星放到地球和站体后方，并根据太阳被遮挡的程度调整镜头光晕。

### 重新渲染

安装 Node.js 22.7 或更新版本后，可用 `node --test tools/orbit.test.mjs` 检查出场次序、构图和总览时地球是否被遮挡。项目用 Blender 5.3 和 FFmpeg（含 libx264）生成网页视频。支持 OptiX 时使用 GPU，其他情况下使用 CPU。

在仓库旁新建 `cycles-orbit` 目录，放入下方来源的 `8k_earth_daymap.jpg`、`8k_earth_nightmap.jpg` 和 `8k_earth_clouds.jpg`。在仓库根目录运行以下命令，原始工程和 16 位 RGBA 序列需要约 25 GB 可用空间。

```sh
blender -b --factory-startup --python-exit-code 1 --python tools/build-navigator.py -- ../Navigator.blend
blender -b --factory-startup --python-exit-code 1 --python tools/cycles-film.py -- ../cycles-orbit earth render 0 661
blender -b ../Navigator.blend --python-exit-code 1 --python tools/cycles-film.py -- ../cycles-orbit station render 215 661
node tools/encode-film.mjs ../cycles-orbit
```

要单独生成 2K 版，在 `cycles-orbit` 下新建 `qhd` 目录，并将三张地球贴图放入其中。使用独立目录可以保留两个分辨率的源帧。2K 序列和临时文件建议预留 40 GB 空间。

```sh
blender -b --factory-startup --python-exit-code 1 --python tools/cycles-film.py -- ../cycles-orbit/qhd earth render 0 661 --qhd
blender -b ../Navigator.blend --python-exit-code 1 --python tools/cycles-film.py -- ../cycles-orbit/qhd station render 215 661 --qhd
node tools/encode-film.mjs ../cycles-orbit/qhd
```

帧号从 0 开始，最后一个参数为结束帧的下一帧。只需渲染到正面停留的中点，空间站从入画时开始渲染。编码脚本先合成彩色画面和遮罩，依次使用第 0 至 659 帧、第 660 至 1 帧，再从无损文件进行两遍编码。脚本根据源帧尺寸生成 2K 版或两个 1080p 版本。弱网版由高码率原片缩小后进行两遍编码。重复渲染时会跳过已经输出的帧。修改材质、灯光或镜头后，请改用新的输出目录。只需编辑动画工程时，可将 `render` 和后面的帧号替换为 `build`，生成 `earth.blend` 或 `station.blend`。

## 素材

- 冰原和荒原由 ImageGen 为本站生成。Codex Wallpaper Engine 项目封面由站主提供。轨道场景的静态备用图由 Cycles 渲染帧和本站星空合成。银河预览取自[重邮天协](https://beyond-sola.github.io/)的实时星图。
- 背景音乐为阿鲲《开启新征程》，文件为 `assets/journey.mp3`。
- 地表、夜景和云层贴图来自 [Solar System Scope](https://www.solarsystemscope.com/textures/) 的 Earth Day Map、Earth Night Map 和 Earth Clouds，遵循 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。原图经球面投影、通道分离、调色和光照渲染后用于影片和网页。
- Zalando Sans Expanded 字体使用 [SIL Open Font License](assets/OFL.txt)。
