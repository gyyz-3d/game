# 发布流程

## 版本与标签

当前发布版本为 **4.2.8**，对应 Git 标签 `v4.2.8`。开发版内部构建号为 `5001`，对照版为 `4210`。内部构建号与发布版本分别维护。

在 [更新记录](../CHANGELOG.md) 顶部使用 `## 主版本.次版本.修订号` 标题。工作流使用第一个版本段落作为 Release 说明，标签必须与该版本完全匹配。发布前核对附件名称并确认目标提交已通过 CI。

## 正式发布

将 `TAG` 设为准备发布的新版本标签，在通过 CI 的提交上执行以下步骤。推送标签会公开发布附件。

```sh
pixi run setup
pixi run check
pixi run verify "$TAG"
pixi run python scripts/build_world.py
pixi run test-world
git tag -a "$TAG" -m "漫游贵阳一中 $TAG"
git push origin "refs/tags/$TAG"
```

工作流上传便携游戏 HTML、高清 ZIP、模型展示页 HTML 和 `SHA256SUMS.txt`。下载四个附件后，在同一目录运行 `shasum -a 256 -c SHA256SUMS.txt` 校验。

## 在线部署

`main` 的网页源码或构建配置更新会部署到 Pages。游戏位于 `/game/`，模型展示页位于 `/game/model/`。部署只复制 `dist/online/` 和 `dist/model/`。在发布游戏后，将同一构建的 `dist/online/game-support.json` 交给主页维护者，复测并更新主页固定清单。开发分支只运行检查，推送发布标签不会部署 Pages。

## 安装包预算

高清 ZIP 供浏览器离线使用。以后打包 Electron 时，按平台对每个最终安装包单独验收 1 GB 上限。当前构建不生成安装包，不能用离线 ZIP 大小代替安装包测量。

## macOS 安装包

macOS 安装包单独管理。旧版 LFS 指针保留在提交 8c70a34 的漫游贵阳一中.dmg。发布前从该版本取回真实安装包，确认版本匹配后再单独上传，不能直接上传指针文件。原文件为 235040064 字节，SHA-256 为 `f4af12f8ec282a0eb15fe74d843d1f25d8b7f245b9a9df88a586653948d6a524`。
