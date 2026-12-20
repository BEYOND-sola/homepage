# BEYOND

[访问个人主页](https://beyond-sola.github.io/homepage/)

我在这里展示重邮天协交互星图、Codex Wallpaper Engine 和 All-for-love。页面支持中英文，背景音乐默认关闭。

![冰原曙光](assets/horizon.jpg)

## 三幕背景

- **冰原曙光**。地表和云层以不同速度自转。阵风卷起山脊上的积雪，远处的雪雾映着晨光，近处的冰晶从镜头前掠过。
- **轨道之上**。空间站以《流浪地球》的领航员国际空间站为原型，用 WebGL 实时绘制。居住环绕中轴缓缓自转，桁架的阴影扫过舱壁，流星从环后划过。
- **赤色荒原**。风沙沿山谷和路面翻卷，沙粒经过车灯时被照亮。

背景每 66 秒循环一次。镜头从冰原缓缓升起，沿行星弧面接近空间站，再从桁架下方穿过云层，降落到赤色荒原。风沙逐渐变成雪雾，镜头回到冰原。

![轨道之上](assets/navigator.jpg)

## 浏览与播放

用滚轮、上下滑动或方向键在首页、项目和关于我之间切换。手机上每屏展示一个项目，点项目下方的编号也能切换。背景在所有分屏及项目详情中连续播放。

右下角可以暂停或恢复播放。页面离开前会把播放秒数保存在当前浏览器的本地存储，重新打开时从上次的位置继续。关闭本地存储时，每次打开均从冰原出发。系统开启“减少动态效果”时背景默认暂停。浏览器缺少 WebGL 2 支持时使用场景图和 CSS 转场。

点击右上角的音乐按钮开始加载并播放阿鲲的《开启新征程》。音乐独立循环，切换栏目或背景重新回到冰原时，音乐会继续播放。切到其他标签页时暂停，返回后继续。

## 本地预览与发布

从仓库根目录启动静态 HTTP 服务，例如运行 `python -m http.server 8080` 后访问 [本地预览](http://localhost:8080/)。浏览器直接加载 ES 模块，无需安装前端依赖或编译。

GitHub Pages 从 `main` 分支的根目录发布。`cinema.js` 管理播放时间和进度存储，`lighting.js` 绘制星球、光照和飞行镜头。`clouds.js` 负责体积云和贴地雾，`weather.js` 绘制风雪、沙粒和流星。`navigator.js` 构建空间站几何模型，`station.js` 渲染舱体、动态阴影和灯光。`chapters.js` 负责分屏导航。中英文项目介绍在 `index.html` 和 `site.js` 中。

## 素材

- 冰原、荒原和壁纸项目封面由 ImageGen 为本站生成。轨道场景的静态备用图截自本站 WebGL 画面。银河预览取自[重邮天协](https://beyond-sola.github.io/)的实时星图。
- 背景音乐为阿鲲《开启新征程》，文件为 `assets/journey.mp3`。
- 地表和云层贴图来自 [Solar System Scope](https://www.solarsystemscope.com/textures/) 的 Earth Day Map 和 Earth Clouds，遵循 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。原图在浏览器中实时投影、调色和渲染。
- Zalando Sans Expanded 字体使用 [SIL Open Font License](assets/OFL.txt)。
