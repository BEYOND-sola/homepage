# BEYOND

[访问个人主页](https://beyond-sola.github.io/homepage/)

我在这里展示重邮天协交互星图、Codex Wallpaper Engine 和 All-for-love。页面支持中英文，环境音默认关闭。

![冰原曙光](assets/horizon.jpg)

## 三幕背景

- **冰原曙光**。按原图中的行星轮廓计算球面，地表和云层以不同速度自转。日出方向决定云影、海面反光和大气边缘的亮度。
- **轨道之上**。云层从观测站桁架下方掠过，天线信标与金属反光随时间变化。
- **赤色荒原**。风带动远近两层沙尘，天光穿过云隙，在车灯前形成光束。

每幕停留约 15 秒。2.4 秒的转场使用五次缓动曲线，结合镜头推进、焦点变化和叠化。可以使用右下角的按钮、触屏横滑，或在切换控件获得焦点后按左右方向键。开启系统的“减少动态效果”时，背景默认暂停。浏览器缺少 WebGL 2 支持时使用静态场景图和 CSS 转场。

## 本地预览与发布

从仓库根目录启动静态 HTTP 服务，例如运行 `python -m http.server 8080` 后访问 [本地预览](http://localhost:8080/)。浏览器直接加载 ES 模块，无需安装前端依赖或编译。

GitHub Pages 从 `main` 分支的根目录发布。场景时长和播放控制位于 `cinema.js`，球面投影、光照和转场着色器位于 `lighting.js`。中英文项目介绍分别在 `index.html` 和 `site.js` 中。

## 素材

- 三幅背景使用 ImageGen 为本站生成。银河预览取自[重邮天协](https://beyond-sola.github.io/)的实时星图。
- 地表和云层贴图来自 [Solar System Scope](https://www.solarsystemscope.com/textures/) 的 Earth Day Map 和 Earth Clouds，遵循 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。原图在浏览器中实时投影、调色和渲染。
- Zalando Sans Expanded 字体使用 [SIL Open Font License](assets/OFL.txt)。
