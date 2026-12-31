# 本地开发

## 运行检查

按 README 安装项目环境。运行 `pixi run check` 执行单元测试、TypeScript、Deno lint、ESLint 和格式检查。`pixi run verify` 重新生成三个发行目录或文件、模型展示页和对照版，并校验模型、清单、脚本及旧版导航数据。工作流使用 `pixi run package` 另查高清压缩包。无需访问其他仓库。

首次使用 Playwright 前运行 `pixi run browser`。在完成构建和校验后运行以下任务。

- `pixi run test-world` 在本地服务器和断网的浏览器里测试新版，包含桌面和模拟触屏。
- `pixi run test-ui` 对照 4210 的离线菜单、输入、地图和画质。设置 `UI_SHOTS` 可导出截图。
- `pixi run benchmark-world` 对比原版、按区加载版和高清离线版。按[性能复测](performance.md)选择画幅。测量时不要同时运行其他浏览器测试。

## 运行时

`frontend/app/page.tsx` 定义画布、加载页和常驻控件。Next.js 导出后，`scripts/build_game.py` 提取 game-shell 与有序样式表。`frontend/bundle.mjs` 分开构建启动脚本和游戏模块。`scripts/build_world.py` 封装正式产物。不要分发 `frontend/out/` 或整个 `dist/`。

新版源码在 `frontend/src/world/`。

- `boot.ts` 并行准备运行时、全景和首个区域。三种构建共用经过 DEFLATE 压缩的运行时，校验后在浏览器解压。`source.ts` 对文件长度和 SHA-256 作校验，网页按内容指纹缓存，复访可直接读取校验过的解压脚本，便携版读取内联数据，高清版读取相邻脚本。`main.ts` 将物理初始化与场景准备并行调度，利用人物和界面初始化时间预编译室外着色器，完成首次绘制后标记就绪。`stream.ts` 管理近景、运动前向预取、区域卸载和缩略模型替换。在线省流量或 3G 及以下仅加载首选近景，设备内存提示不超过 4 GiB 时最多保留两个候选区域。指定取景按镜头需求加载。邻区连续两次命中后才开始预取。模型来源及同步步骤见[资源与模型](assets.md)。
- `game.ts` 管理场景切换、输入与帧循环。地图、地标和分享分别见 `atlas.ts`、`directory.ts` 和 `district-stops.ts`。Three.js 更新相机、动态角色和[环境](scenery.md)，[广场水洼](puddles.md)独立控制反射预算。Rapier 负责[地形、移动和碰撞](physics.md)。浏览器验收通过 `window.roam()` 读取快照。
- `dialogs.tsx` 只在面板打开或交互时更新 React。面板打开后，Tab 与 Shift+Tab 在面板内循环，Esc 返回上一级，关闭时焦点回到画布。`frontend/app/base.css` 引入 Astryx 和 StyleX，`src/world/` 下的 CSS 调整地图、触控和安全边距。双语文案按页面语言显示。
- `conditions.ts` 管理季节、时间、天气和画质。模型决定场景层级，特效控制光影、植被和分辨率。暂停或切到后台后不累加帧间隔。音频默认关闭，每次访问需主动开启。地标到访记录和路线进度只在当前游戏中保留。

Stone 主题与主页共享源文件和生成样式，跟随系统或同源的 campus-theme 偏好。Astryx Doctor 的 `themes` 与 `theme-unmigrated-copies` 提醒 CLI 缺少托管主题描述文件。请在主页生成后同步两份文件。联调逐字比较文件，并检查明暗模式的计算样式。

## 导览互通

主页维护四个稳定互通 ID 和双语名称。`frontend/scripts/export-tour.mjs` 从主页导出 `src/game/tour-v1.json` 所需内容。用于搜索的完整版地标另行同步，新增图志不会自动开放新的主页游戏入口。

- `/game/?lang=zh#landmark=entrance` 从中心广场以第一人称出发。其余三站为南明门 `nanming`、图书馆 `library` 和丫丫湖 `lake`。通用入口从一号门外以第三人称出发，不记录出发地。
- 在地标图志搜索春华秋实或逸群楼沙盘。选择「隔桥望方亭」时门洞内可见亭顶，苾园月门和书院被挡住。选择「楼前望书院」可同时看到方亭和书院一角。两个机位为实景照片对位的近似值，镜头窄于普通步行。移动或按 G 收起，完整场景链接保留取景和转头角度。
- 点击地点牌，或从暂停菜单、地图标题栏打开校园导览。地图支持鼠标单击传送，触屏先选中再传送。当前位置有歧义、在室内或离开校区时显示候选列表。移动和传送不覆盖出发地。关闭面板可继续游玩。离线版隐藏在线导览和分享。
- 修改或清空地标片段按新地址初始化，清空时恢复默认落点。前进后退遵循浏览器历史，重载时按地址初始化。分享链接使用 `place` 表示地点，可附加 `scene` 等字段记录镜头、时间、季节和天气，打开后由访客主动恢复自动变化。链接不保存游戏进度。
- 游戏和主页部署在同源固定路径。网页支持清单 v2 在 `dist/online/game-support.json`，其中 `bytes` 与 `sha256` 对应启动 HTML，`startupBytes` 是各入口的冷启动文件字节之和。缓存命中、传输编码和后续分区下载都会影响实际网络流量。
- 更换构建环境或游戏产物后，按主页 `frontend/src/scenes/SPEC.md` 固定新版摘要并验证两个方向。使用整套 `dist/` 供跨仓测试定位网页和单文件。在生产环境先更新游戏，再更新主页清单。两个项目各自构建。

## 旧版对照

`frontend/src/runtime/` 与 `src/game/` 保留旧引擎回归路径。地图点与动作编号见 `model.ts` 和 `tour.ts`。校验任务使用真实的 WASM 和导航数据。独立模型展示页的 vendor.js 与 main.js 共用闭包，原始模块边界无法完整恢复。旧游戏不进入新版发布和部署目录。
