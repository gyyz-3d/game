# 漫游贵阳一中

[在线游玩](https://gyyz-3d.github.io/game/) · [版本下载](https://github.com/gyyz-3d/game/releases) · [更新记录](CHANGELOG.md)

在贵阳一中观山湖校区步行、骑车、驾车或飞行。从逸群楼前看方亭和正本书院，沿丫丫湖散步，也可以到校外探索观山湖区。

## 开发版

新版在浏览器中用 Three.js 绘图，Rapier 处理碰撞和行走。按 M 打开地图，K 搜索中英文地标，Esc 打开菜单。在「设置」里可分别选择模型精度和特效。网页按区域加载资源，便携单文件最高支持中档模型。高清版请解压完整目录，双击其中的 `index.html`，保留相邻的 `assets/`。离线版无需启动服务器。

## 本地构建

安装 Pixi 和 Node.js，在仓库根目录运行 `pixi install --locked`、`pixi run setup`。开发和构建只需要本仓库。使用支持 WebGL 2 的浏览器查看。

| 任务 | 可用产物 |
| --- | --- |
| `pixi run build` | 网页目录 `dist/online/`、便携版 `dist/offline.html` 和高清目录 `dist/desktop/` |
| `pixi run verify` | 构建并校验上述版本，另生成模型展示页 `dist/model/index.html` 和旧引擎对照页 `dist/classic/index.html` |
| `pixi run package` | 完成校验，打包并核对 `dist/gyyz-high.zip` |

网页开发时可运行 `pixi run python -m http.server 8080 -d dist/online`，打开 [本地预览](http://localhost:8080/)。校验双向跳转时，使用主页仓库的跨仓测试将游戏挂在同源的 `/game/` 下。

[开发指南](docs/development.md) · [资源与模型](docs/assets.md) · [性能复测](docs/performance.md) · [发布流程](docs/release.md)
