# 同场景性能测试

[world-performance.mjs](../frontend/tests/world-performance.mjs) 在同一 Chromium 实例中依次打开三份构建。每份使用独立的浏览器上下文和空缓存。

| 测试名 | 构建产物 | 打开方式 |
| --- | --- | --- |
| `classic` | `dist/classic/index.html` | 原版单文件，禁用网络 |
| `online` | `dist/online/` | 通过本机 HTTP 读取网页和按需加载的资源 |
| `desktop` | `dist/desktop/index.html` | 高清离线目录，禁用网络，从同目录加载资源 |

## 运行

从仓库根目录运行。先按 README 安装依赖，首次运行 Playwright 时用 `pixi run browser` 安装 Chromium。

```sh
pixi run verify
WORLD_REPORT=/tmp/gyyz-desktop.json pixi run benchmark-world
WORLD_MOBILE=1 WORLD_REPORT=/tmp/gyyz-touch.json pixi run benchmark-world
```

也可从 `frontend/` 运行 `deno run -A tests/world-performance.mjs /path/to/dist`，指定已保存的完整构建目录。两次测量使用同一份产物，并关闭其他性能测试以减少资源争用。

默认视口为 1280 × 720，`WORLD_MOBILE=1` 改为 375 × 812，设备像素比均为 1。模拟触屏使用电脑的处理器和图形设备，手机实测需另行进行。报告包含浏览器版本、游戏构建号、图形后端、实际绘图像素和各阶段末尾的画质等级。不同版本沿用各自的默认画质，画质编号只在各版本内部比较。

## 采样顺序

三份构建都使用中文入口 `?lang=zh#landmark=entrance`，核对中心广场的第一人称位置。每个采样窗口持续约 3 秒。

1. `settled` 在进入游戏并预热 3 秒后原地观察。
2. `walk` 按住 W 步行。
3. `turn` 松开 W，按住左方向键原地转向。
4. `returned` 使用实际地图控件依次前往丫丫湖、图书馆、南明门、丫丫湖、中心广场，检查每次落点，回到广场 1.5 秒后采样。

模拟触屏模式在地图上轻触两次，首次显示地标说明，第二次传送。为保持输入时长一致，步行和转向都用键盘。两代引擎的步速、转向速度和坐标系有所不同，记录中保留实际平面位移 `walked` 和起止朝向最小夹角 `headingChange`（弧度）。

## 指标

- `readyMs` 从文档导航开始计时，到页面首次报告 `data-ready=yes`。它涵盖初始化、资源读取和首帧准备。主页确认、跨站跳转和真实公网耗时应另测。
- `fps` 统计包含 WebGL 绘制调用的动画帧，每次采样以第一帧为起点。原版可能跳过部分动画回调。帧间隔以毫秒计，`p50`、`p95`、`p99` 取排序后的最近秩分位数，`over50` 为超过 50 毫秒的间隔数。短窗口的尾部统计容易受偶发卡顿影响，比较时应复测。
- `draws`、`triangles` 为每帧提交的绘制调用和三角形数量中位数，包含额外的渲染通道。实例化三角形按实例数展开。接近刷新率上限时，绘制工作减少的倍数不能直接换算为帧率提升。
- `jsMiB` 与 `backingMiB` 在各阶段末尾主动回收垃圾后，通过 CDP `Runtime.getHeapUsage` 读取。前者统计 JS 堆，后者统计数组缓冲区和外部字符串的底层存储，可能包含 WebAssembly 内存。
- `textureMiB` 和 `bufferMiB` 为 **WebGL 逻辑分配估算**。按纹理格式、宽高、数组层和显式 mip 层累计，自动生成的 mip 链按基础层的 4/3 估算。顶点、索引和统一缓冲区按 `bufferData` 的大小统计。重新分配替换原值，显式删除扣除相应分配。`untracked` 记录已拦截但未能计量的调用次数。
- 这些估值不涵盖驱动开销、压缩和对齐差异、默认帧缓冲、多重采样、独立渲染缓冲区、着色器等，也无法观测驱动实际回收时间。**不能据此报告硬件显存实测值**，也不能和 JS 堆、外部存储或进程 RSS 直接相加。

设置 `WORLD_REPORT` 后，JSON 中每个阶段的 `frames` 保存帧间隔、绘制调用数和三角形数三个数值。另附各阶段的玩家位置和新版已加载分区。地图切换记录 `visits` 从确认地标操作前到新位置可见，包含 Playwright 输入及轮询耗时。脚本只在测试页内记录 WebGL 调用，这部分测量开销也包含在结果中。
