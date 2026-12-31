# 素材映射

## 目录与命名

项目素材放在 `public/assets/`。目录和文件名使用小写英文和数字，单词之间用短横线。名称描述用途，保留兵种编号、等级、方向和帧号。日期、版本号和评审状态留在版本记录里。

| 目录 | 用法 |
| --- | --- |
| `buildings/<建筑名>/` | `body.png` 为主体，`shadow.png` 为阴影，`idle.png` 为待机图集，`ruin.png` 和 `ruin-shadow.png` 为废墟和阴影。按实际需要提供。 |
| `buildings/<建筑名>/attack/` | 弓箭塔和抛石塔使用完整攻击帧，从 `frame-00.png` 开始。播放次序和命中时点由配置决定。 |
| `buildings/wall/level-1/`、`buildings/crossbow/directions/` | 分级素材按等级归档，方向图按 `east.png`、`south-west.png` 等方向命名。 |
| `troops/<兵种编号>/` | 按动作命名，例如 `troops/c13/strike.png`。 |
| `effects/`、`ground/` | 通用特效和地表。仅供单栋建筑使用的弹道或命中特效跟随建筑。 |
| `ui/hud/`、`ui/governor/`、`ui/building-work/` | 按界面和控件分组，开关、选中、禁用等状态写在名称末尾。 |

原版游戏资源在 `public/bym-original/` 中保留上游路径。离线校验器直接读取 `tools/data/embedded-symbols.json.gz` 中的原版符号索引。索引无需手动解压，不随网页发布。

## 引用与校验

由代码解码的图片统一通过 [images](../src/assets/images.ts) 加载。单张用 `load`，批量用 `group`。同一地址共用加载结果，失败后允许重新请求。生成独立特效画布后可用 `release` 释放对应原图的缓存引用。DOM 图片和 CSS 背景仍由浏览器加载。新增素材同时检查首次载入、重入场景和两档缩放。

运行 `npm run check:assets` 校验引用、建筑和兵种映射、原版清单的路径、长度与哈希。运行 `npm run --silent assets:report` 查看 JSON 格式的映射。用 `node tools/check-assets.mjs --json` 检查项目素材的引用来源、未解析片段及缺失项。

| 内容 | 文件 |
| --- | --- |
| 普通建筑、阴影和废墟 | `src/assets/buildings.ts`、`src/skin-definitions.ts`、`src/render/sanguo-presentation.ts` |
| 动画帧与绘制 | `public/assets/animation-frames.json`、`src/render/building-flag-sheets.ts`、`src/scene/buildings.ts` |
| 原始图片及数值 | `public/bym-original/catalog.json`、`public/bym-original/assets/`、`public/bym-original/embedded/` |
| 兵种 | `src/assets/troops.ts`、`src/scene/view.ts`。C12 与 C13 使用专用图集，其余兵种从目录读取原版战场图 |
| 特效与数字 | `src/assets/effects.ts`、`src/scene/effects.ts`、`src/render/combat-number.ts` |
| 主界面和导航 | `src/assets/hud.ts`、`src/render/sanguo-hud-navigation.ts`、`src/render/sanguo-hud.ts` |
| 窗口和施工进度 | `src/render/governor-window.ts`、`src/render/building-work-status.ts` |

随游戏分发的字体放在 `public/assets/` 下，纳入引用检查。通过名称调用的系统字体无需复制到项目中。

城防百分比使用 [defense.woff](../public/assets/ui/hud/profile/defense.woff)，由项目已有的城防数字轮廓转换，仅含 0 至 9。浏览器以 24.25px 排版白色文字，相对右侧面板的水平中心为 97.625px，基线为 26px。核对 0、两位数和 100 时保持居中，避免修改全局字体影响徽章。原字形与其他原版素材一样需要在分发前核实授权。

急速令余额由浏览器在 66 × 22 CSS 像素的固定区域内直接排版。首选微软雅黑 700，字号 12.5px，黄字黑边，描边 2.75px。常规字距 0.5px，八位数起取消额外字距。系统没有安装微软雅黑时使用无衬线后备字体。余额、伤害与摧毁数字的样式见 [typography.ts](../src/render/typography.ts)。修改余额样式时核对短数字、八位数和浏览器缩放下的显示。

报告中 `preload` 指直接预载的原版兵种和血条，`embedded` 指符号索引声明，`catalog` 指目录中的候选图，`upstream` 指保留的其余原版图。原版素材留作对应和替换依据，清单数量不代表每场都会加载全部图片。

检查器从运行代码、入口页面和动画配置提取完整路径。仅在测试或文档中提到的素材会列为待复核。新增动态路径时同步补充检查规则。缺图、未识别引用的文件或命名不合规都会使检查失败。

改动素材时核对占地、方向、锚点、透明区、缩放、攻击时点和损毁状态。执行 `npm run check` 检查主界面各状态的素材引用，执行 `npm run check:scene` 离线回放两档缩放和战斗。制作原件、未选用方案和评审记录放在工程外。
