# BEYOND

[访问个人主页](https://beyond-sola.github.io/homepage/)

我在这里展示重邮天协交互星图、Codex Wallpaper Engine 和 All-for-love。页面支持中英文，背景音乐默认关闭。

![冰原曙光](assets/horizon.jpg)

## 三幕背景

- **冰原曙光**。地表和云层以不同速度自转。阵风卷起山脊上的积雪，远处的雪雾映着晨光，近处的冰晶从镜头前掠过。
- **轨道之上**。镜头从地球上空后退，等地球缩成小球，再沿领航员空间站的中心柱上升，穿出圆环。镜头正对大圆停留 7 秒，居住环缓缓旋转，左侧扇区里能看到地球。
- **赤色荒原**。风沙沿山谷和路面翻卷，沙粒经过车灯时被照亮。

背景每 95 秒循环一次。从冰原出发，第 23 秒开始拉远地球，第 47 至 54 秒停在空间站正面。随后镜头越过外环，穿过云层降落到赤色荒原，最后随风沙转入雪雾。

![轨道之上](assets/navigator.jpg)

## 浏览与播放

用滚轮、上下滑动或方向键在首页、项目和关于我之间切换。手机上每屏展示一个项目，点项目下方的编号也能切换。背景在所有分屏及项目详情中连续播放。

右下角可以暂停或恢复播放。页面离开前会把播放秒数保存在当前浏览器的本地存储，重新打开时从上次的位置继续。关闭本地存储时，每次打开均从冰原出发。系统开启“减少动态效果”时背景默认暂停。浏览器缺少 WebGL 2 支持时使用场景图和 CSS 转场。

点击右上角的音乐按钮开始加载并播放阿鲲的《开启新征程》。音乐独立循环，切换栏目或背景重新回到冰原时，音乐会继续播放。切到其他标签页时暂停，返回后继续。

## 本地预览与发布

从仓库根目录启动静态 HTTP 服务，例如运行 `python -m http.server 8080` 后访问 [本地预览](http://localhost:8080/)。浏览器直接加载 ES 模块，无需安装前端依赖或编译。

GitHub Pages 从 `main` 分支的根目录发布。`cinema.js` 管理播放时间和进度存储，`lighting.js` 绘制星球、光照和飞行镜头。`clouds.js` 负责体积云和贴地雾，`weather.js` 绘制风雪、沙粒和流星。`orbit.js` 控制第二幕的透视镜头和地球位置，`navigator.js` 构建空间站模型，`station.js` 用 WebGL 2 实时绘制金属反射、太阳投影和舱灯。`chapters.js` 负责分屏导航。中英文项目介绍在 `index.html` 和 `site.js` 中。

## 空间站模型

造型参考《流浪地球》美术师的[空间站改版图](https://utopieselective.artstation.com/projects/Qz96yd)和 [MENG MMS-002 装配图](https://www.modellversium.de/kit/artikel.php?id=13174)。根据公开图像估算部件比例，并为穿环镜头和左侧地球调整内环开口。网页用微表面反射和动态阴影模拟光照。

安装 Node.js 22.7 或更新版本后，可用 `node --test tools/orbit.test.mjs` 检查出场次序、构图和总览时地球是否被遮挡。用 Blender 5 和同一份几何数据可以生成可编辑的总览场景，内含分组网格、旋转控制、贴图和 Cycles 灯光。

```sh
blender -b --factory-startup --python tools/build-navigator.py -- ../Navigator.blend
```

## 素材

- 冰原、荒原和壁纸项目封面由 ImageGen 为本站生成。轨道场景的静态备用图截自本站 WebGL 画面。银河预览取自[重邮天协](https://beyond-sola.github.io/)的实时星图。
- 背景音乐为阿鲲《开启新征程》，文件为 `assets/journey.mp3`。
- 地表和云层贴图来自 [Solar System Scope](https://www.solarsystemscope.com/textures/) 的 Earth Day Map 和 Earth Clouds，遵循 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。原图在浏览器中实时投影、调色和渲染。
- Zalando Sans Expanded 字体使用 [SIL Open Font License](assets/OFL.txt)。
