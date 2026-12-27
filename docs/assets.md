# 资源与模型

游戏、校园导览与建模工程各自独立构建。开发游戏无需下载 Blender 工程或访问建模仓库。

## 运行资源

- `src/world/models.json` 对应主页的 18 个观山湖轻量 GLB，`landmarks.json` 保留双语地标、别名、区域与坐标。杏坛巷留在主页。
- `src/world/layers.json` 列出游戏专用模型的路径、三角面数、字节数和 SHA-256。中档和高档分别位于 `assets/medium` 和 `assets/high`，同一位置只绘制当前档位。校外道路、学校对面建筑和万象汇等街景按格子从 `assets/district` 加载。
- 校园重点增强区域包括中心广场、苾园、书院、图书馆、丫丫湖和西运动区。角色、车辆运动和碰撞由游戏控制。调整特效强度不会改变手动选择的模型档位。
- `src/game/assets.txt` 维护 4210 对照版的资源顺序。新版直接复用部分图片和音效，运行时不读取原版导航、场景压缩包或 `engine.wasm`。Rapier 物理库和 Meshopt 解码器仍使用 WebAssembly。

## 体积口径

| 版本 | 校验对象 | 上限 |
| --- | --- | --- |
| 主页轻模型 | 单个 GLB 的三角面数和文件大小 | 90,000 面、768 KiB |
| 网页游戏 | `dist/online` 中全部文件总和，含所有可选区域 | 100,000,000 字节 |
| 单文件 | 使用与网页版一致的轻、中档模型，内联数据的 Base64 体积单列 | 最高中档 |
| 高清离线 | 打包前的实际 GLB、碰撞、遮蔽和模型纹理，含复用的轻、中档 | 768,000,000 字节 |

每次构建将网页完整目录、单文件、高清模型和高清目录的字节数写入 `dist/budgets.json`。主页模型仅含校园，街区只在游戏中提供。高清模型不进入 Pages 和便携版。

## 导入成品

建模代码、原始 Blender 工程和展示页的模型交换工具在私有仓库 `gyyz-3d/model`。维护者先在该仓执行 `pixi run check`，把轻量模型同步到主页。随后从游戏仓根目录运行以下命令。导入会更新本地快照，日常构建跳过这一步。

```sh
pixi run python scripts/sync_world.py /path/to/gyyz-3d.github.io /path/to/model/out/game
pixi run check
pixi run verify
```

先核对每个文件的长度和 SHA-256，再复制文件。提交快照时保留主页许可和来源说明。将 `dist/online/game-support.json` 同步到主页的 `frontend/src/scenes/` 后执行跨仓验收。

独立展示页使用 `src/viewer/assets/campus.glb.gz`。GLB 应内嵌纹理，并保留展示页使用的对象名。尚未确认原工程与此 GLB 的精确版本对应关系，构建只校验并封装该成品。
