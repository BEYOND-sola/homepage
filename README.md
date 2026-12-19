# BEYOND

[访问个人主页](https://beyond-sola.github.io/homepage/)

我在这里展示重邮天协交互星图、Codex Wallpaper Engine 和 All-for-love。页面支持中英文，环境音默认关闭。

![冰原曙光](assets/horizon.jpg)

## 三幕背景

- **冰原曙光**。按原图中的行星轮廓计算球面，地表和云层以不同速度自转。日出方向决定云影、海面反光和大气边缘的亮度。
- **轨道之上**。云层从观测站桁架下方掠过，天线信标与金属反光随时间变化。
- **赤色荒原**。风带动远近两层沙尘，天光穿过云隙，在车灯前形成光束。

背景每 66 秒循环一次。镜头从冰原缓缓升起，沿行星弧面进入观测站，再从桁架下方穿过云层，降落到赤色荒原。风沙逐渐变成雪雾，镜头回到冰原。

## 浏览与播放

用滚轮、上下滑动或方向键在首页、项目和关于我之间切换。手机上每屏展示一个项目，点项目下方的编号也能切换。背景在所有分屏及项目详情中连续播放。

右下角可以暂停或恢复播放。页面离开前会把播放秒数保存在当前浏览器的本地存储，重新打开时从上次的位置继续。关闭本地存储时，每次打开均从冰原出发。系统开启“减少动态效果”时背景默认暂停。浏览器缺少 WebGL 2 支持时使用场景图和 CSS 转场。

## 本地预览与发布

从仓库根目录启动静态 HTTP 服务，例如运行 `python -m http.server 8080` 后访问 [本地预览](http://localhost:8080/)。浏览器直接加载 ES 模块，无需安装前端依赖或编译。

GitHub Pages 从 `main` 分支的根目录发布。`cinema.js` 管理播放时间和进度存储，`lighting.js` 绘制星球、光照和飞行镜头，`clouds.js` 用体积渲染表现穿云过程。`chapters.js` 负责分屏导航。中英文项目介绍在 `index.html` 和 `site.js` 中。

## 素材

- 三幅背景使用 ImageGen 为本站生成。银河预览取自[重邮天协](https://beyond-sola.github.io/)的实时星图。
- 地表和云层贴图来自 [Solar System Scope](https://www.solarsystemscope.com/textures/) 的 Earth Day Map 和 Earth Clouds，遵循 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。原图在浏览器中实时投影、调色和渲染。
- Zalando Sans Expanded 字体使用 [SIL Open Font License](assets/OFL.txt)。
