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
WORLD_STARTUP=1 WORLD_WARM=1 WORLD_LAPS=4 WORLD_REPORT=/tmp/gyyz-start.json pixi run benchmark-world
WORLD_REPORT=/tmp/gyyz-desktop.json pixi run benchmark-world
WORLD_MOBILE=1 WORLD_REPORT=/tmp/gyyz-touch.json pixi run benchmark-world
WORLD_WARM=1 WORLD_LAPS=5 WORLD_REPORT=/tmp/gyyz-repeat.json pixi run benchmark-world
```

也可从 `frontend/` 运行 `deno run -A tests/world-performance.mjs /path/to/dist`，指定已保存的完整构建目录。两次测量使用同一份产物，并关闭其他性能测试以减少资源争用。

默认视口为 1280 × 720，`WORLD_MOBILE=1` 改为 375 × 812，设备像素比均为 1。模拟触屏使用电脑的处理器和图形设备，手机实测需另行进行。报告包含浏览器版本、游戏构建号、图形后端、实际绘图像素和各阶段末尾的画质等级。不同版本沿用各自的默认画质，画质编号只在各版本内部比较。

## 采样顺序

设置 `WORLD_STARTUP=1` 时仅打开在线版，采集启动指标后等待 200 毫秒以接收长任务记录，再关闭页面。此模式跳过行走和地图路线，配合 `WORLD_WARM=1` 时用 `WORLD_LAPS` 指定复访次数，每次都在同一上下文新开页面。比较两个构建时应交替执行，分别统计空缓存和复访的中位数。

完整模式下三份构建都使用中文入口 `?lang=zh#landmark=entrance`，核对中心广场的第一人称位置。每个采样窗口持续约 3 秒。

1. `settled` 在进入游戏并预热 3 秒后原地观察。
2. `walk` 按住 W 步行。
3. `turn` 松开 W，按住左方向键原地转向。
4. `returned` 使用实际地图控件依次前往丫丫湖、图书馆、南明门、丫丫湖、中心广场，检查每次落点，回到广场 1.5 秒后采样。

默认每版运行一轮，不复访。可组合使用以下选项。

- `WORLD_WARM=1` 在 `online` 结束后关闭页面，用同一个浏览器上下文新开 `online-warm`，重复整条路线。两个页面共享 HTTP 缓存、Cache Storage 和站点偏好，各自从零累计流量。对照入口和首轮返回的字节数可区分启动复用与沿途复用。缓存容量不足、后台写入未完成时复访仍可能下载资源。
- `WORLD_LAPS=N` 为正整数。对每个版本，在同一页面重复第 4 步共 N 轮，每次都返回中心广场采样。首轮保留 `returned`，后续为 `returned-2`、`returned-3` 等。`visits[].lap` 标记轮次，`returns[].delta` 的四项内存值分别减去首轮返回时的值，单位 MiB。应结合各轮实际加载分区和画质观察趋势，单轮上升不能判定内存泄漏。

模拟触屏模式在地图上轻触两次，首次显示地标说明，第二次传送。为保持输入时长一致，步行和转向都用键盘。两代引擎的步速、转向速度和坐标系有所不同，记录中保留实际平面位移 `walked` 和起止朝向最小夹角 `headingChange`（弧度）。

## 指标

- `readyMs` 从文档导航开始计时，到页面首次报告 `data-ready=yes`。它涵盖初始化、资源读取和首帧准备。主页确认、跨站跳转和真实公网耗时应另测。
- 在线版 `network.httpBytes` 统计 Chromium 通过 CDP 报告的本机同源 HTTP 响应接收字节，包含 HTML、响应头与经过传输编码的响应体。已完成请求取 `Network.loadingFinished` 的 `encodedDataLength`，中断和在途请求只计浏览器已报告的部分。`completed`、`failed`、`pending` 分别记录完成、失败或取消、仍在进行的请求数。该值不含请求上行、协议栈开销及外部站点流量。
- 新版 `assetBytes` 按来源累计通过完整性校验的资产文件字节。`network` 为网络获取，`cache` 为 Cache Storage 命中，`embedded` 为本地内联或相邻文件。网页运行时的网络流量按压缩文件计，缓存读取按解压后脚本计，两者的差值不代表节省的流量。它不含 HTML 和失败的请求，重复读取会重复计数。每次运行的顶层数据记录启动情况，资产字节在页面就绪时读取，HTTP 数据在测试端确认就绪后读取。`stages` 与 `returns` 中的数据均从本次导航开始累计。
- `longTasks` 保存 Chromium 报告的主线程长任务起点与时长，单位为毫秒。`startupBlockingMs` 只累加就绪前每项任务超过 50 毫秒的部分，跨越就绪时刻的任务按该时刻截断。全程记录包含地图操作和测试采样本身的开销。
- `fps` 统计包含 WebGL 绘制调用的动画帧，每次采样以第一帧为起点。原版可能跳过部分动画回调。帧间隔以毫秒计，`p50`、`p95`、`p99` 取排序后的最近秩分位数，`over50` 为超过 50 毫秒的间隔数。短窗口的尾部统计容易受偶发卡顿影响，比较时应复测。
- `draws`、`triangles` 为每帧提交的绘制调用和三角形数量中位数，包含额外的渲染通道。实例化三角形按实例数展开。接近刷新率上限时，绘制工作减少的倍数不能直接换算为帧率提升。
- `jsMiB` 与 `backingMiB` 在各阶段末尾主动回收垃圾后，通过 CDP `Runtime.getHeapUsage` 读取。前者统计 JS 堆，后者统计数组缓冲区和外部字符串的底层存储，可能包含 WebAssembly 内存。
- `textureMiB` 和 `bufferMiB` 为 **WebGL 逻辑分配估算**。按纹理格式、宽高、数组层和显式 mip 层累计，自动生成的 mip 链按基础层的 4/3 估算。顶点、索引和统一缓冲区按 `bufferData` 的大小统计。重新分配替换原值，显式删除扣除相应分配。`untracked` 记录已拦截但未能计量的调用次数。
- 这些估值不涵盖驱动开销、压缩和对齐差异、默认帧缓冲、多重采样、独立渲染缓冲区、着色器等，也无法观测驱动实际回收时间。**不能据此报告硬件显存实测值**，也不能和 JS 堆、外部存储或进程 RSS 直接相加。

设置 `WORLD_REPORT` 后，JSON 中每个阶段的 `frames` 保存帧间隔、绘制调用数和三角形数三个数值。另附各阶段的玩家位置和新版已加载分区。地图切换记录 `visits` 从确认地标操作前到新位置可见，包含 Playwright 输入及轮询耗时。脚本只在测试页内记录 WebGL 调用，这部分测量开销也包含在结果中。

## 高清离线连续切区

从游戏仓根目录运行以下命令。脚本在同一页面使用地图依次前往德忠楼、逸群楼、其毅楼、丫丫湖、国际部，再回到中心广场。第一个参数也可以传入已留存的旧版高清入口。前后测量时请使用同一台机器，分开运行，保持视口、档位和轮数一致。

```sh
cd frontend
WORLD_LAPS=3 ../.pixi/envs/default/bin/deno run -A tests/world-soak.mjs ../dist/desktop/index.html /tmp/gyyz-soak.json
```

固定 1280 × 720、模型和特效均为高档。每站采样 4 秒动画回调间隔，保存分区变化与末帧提交量，单独记录点击到落点可用的耗时。每轮回到广场后才主动回收并读取堆和外部存储。几何体和贴图按渲染器已登记对象计数，不能折算为物理显存。多轮结果可发现重复加载导致的累积增长，连续步行、快速转向和真机仍需单独测量。

## 高清离线连续步行和驾驶

在游戏仓构建后，依次运行以下命令。对照版本使用同一台电脑、同一 Chromium 和相同参数，替换入口与输出路径。各轮共用一个页面，测试时避免同时运行其他图形任务。

```sh
cd frontend
../.pixi/envs/default/bin/deno run -A tests/world-drive.mjs ../dist/desktop/index.html car /tmp/gyyz-car.json
../.pixi/envs/default/bin/deno run -A tests/world-drive.mjs ../dist/desktop/index.html walk /tmp/gyyz-walk.json
```

固定 1280 × 720、像素比 1，高模型和高特效，浏览器离线。脚本通过键盘事件控制实际角色和车辆，只在进入页面时指定初始位置。步行穿过德忠楼北楼架空层，沿楼间通道绕行后返回，第一圈常速，第二圈按住加速键。驾驶在德忠楼上车，驶离停车点后沿教学区和广场外围绕行五圈。上车和驶离停车点不计入成绩。

脚本默认驾驶五圈、步行两圈。加长对照时，分别在两条命令前加上 `WORLD_LAPS=10` 和 `WORLD_LAPS=4`。步行始终按常速、加速交替，前后版本须使用相同圈数。

每帧记录动画回调间隔，约每 200 毫秒采样位置、速度、三角面、绘制调用和资源计数。采样中的 `windowRooms` 单独记录窗后陈设的离屏绘制。`rooms` 是当前选中的开口数，`width` 和 `height` 是渲染目标尺寸，`calls` 和 `triangles` 是该帧的额外提交量。机位静止时可以复用窗后画面，此时有开口但没有额外提交。

每圈放开按键，等待 1.5 秒后记录回收前的内存与 DOM 计数，再主动回收并读取 JS 堆、外部存储、材质加载状态和已载分区。回收点的内存值不代表行进中的瞬时峰值或显存。计时与间隔分位数只计算行进段。车速和每圈端点可能略有差异，请同时比对里程、用时和各圈结束时实际驻留的分区。测试会检查模式、画质、游泳状态和错误，单帧位移超过 3 米、持续停滞超过 5.2 秒、单圈超过 300 秒或里程不足均报错。首轮通过后就会写入结果，验收时需确认 `runs.length` 与 `laps` 一致。

如需排除每圈停车和强制回收的影响，可在相同命令前加上 `WORLD_CONTINUOUS=1 WORLD_LAPS=3`。脚本在同一动画回调中接续下一圈的方向和速度，仅在整段结束后等待和回收一次。多圈合并为一条 `runs` 记录，`crossings` 逐圈保存结束时的累计帧号、累计毫秒、单圈距离、加速状态和资源计数。此时检查 `runs[0].crossings.length` 是否与圈数一致。中间圈没有回收后堆数据，内存趋势仍用默认逐圈采样判断。

复现偶发长帧时，两版均可启用 `WORLD_TRACE=1`。逐圈输出浏览器的主线程长任务、超过 50 毫秒的帧间隔及其结束时的位置和驻留分区。同时记录长间隔结束时的反射纹理、绘制调用与回调延迟。浏览器支持时另记长动画帧中的脚本时间和阻塞时长。以上记录使用同一时钟，时间重叠只能作为排查线索。逐圈的 `immutable` 按 WebGL 固定存储纹理的尺寸、格式、层数和释放操作估算当前及峰值字节量，`untracked` 记录未识别格式的分配次数。此估算不含驱动开销、缓冲区和其他纹理，不能当作进程显存实测值。

## 高清纹理生命周期

构建后在游戏仓根目录执行 `pixi run test-surfaces`。脚本在浏览器断网时打开高清版，默认交替切换模型与特效共六次（可用 `WORLD_CYCLES=24` 延长），在设置面板仍暂停时读取纹理和内存。测试检查反射图集、室外遮蔽场和五张 2048 × 2048 材质的实际上传情况。每张材质必须按顺序写入八条，每条 256 行。`surfaces.tiles` 在五张材质与一张灯具深度图全部就绪时为 6，降档后归零。

脚本逐一进入九个室内场景，检查三维光照纹理的分配和释放。教室和公寓还会在室内切换画质。随后通过 WebGL 扩展模拟上下文丢失，验证页面不会自行恢复绘制，点击重试后可重新载入材质。需要支持 WebGL 2 和 `WEBGL_lose_context` 的 Chromium。
