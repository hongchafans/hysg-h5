---
name: hysg-assets
description: 核查后院三国 H5 城池、兵种、动画和 UI 的美术资源及运行引用。适合换图、排查缺图和整理静态资源。
---

# 核查游戏素材

1. 执行 `npm run check:assets`。用 `node tools/check-assets.mjs --json` 定位缺失项和未识别路径，用 `npm run --silent assets:report` 查询对应的建筑、兵种和原始图片。
2. 先看 [素材映射](../../../docs/ASSETS.md)。从 `src/assets` 追到 `src/scene` 和 `src/render` 的实际绘制代码。核对普通、损毁、阴影、攻击、受击、缩放和备用资源。动态拼接规则变更时更新检查器。
3. 核实旧图是否被动画数据、图集或其他模块引用。只有确认停用的文件才移到工程外。不要根据版本号批量清除图片。
4. 运行 `npm run check`、`npm run check:scene`、`npm run build`。在相同窗口和缩放下复核受影响的界面或战斗阶段。说明哪些是离线断言、哪些是浏览器观察，并列出还未验证的部分。
