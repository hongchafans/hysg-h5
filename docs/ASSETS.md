# 素材映射

## 从核对原图生成显示素材

核对原图放在项目同级的 `hysg-h5-art-originals/assets/`，保留原目录结构。也可设置 `HYSG_ART_ROOT` 指向包含 `assets/` 的目录。网页与常规构建只需要项目内的生成结果，不会访问核对目录。仅在更换原图、动画帧定义或显示尺寸时重新生成。请单独备份核对目录。

1. 使用 Node 24 和锁定的依赖。编辑帧配置时同步核对目录与 `tools/data/animation-frames.json`。
2. 运行 `npm run art:bake`。建筑使用原有图层合成、采样和亮度处理。界面图片按固定布局和常见屏幕密度从原图直接生成。烟雾、弹道、爆炸与火焰保留各自的帧数、图集分格和时钟。每档都从源图生成，超过源图细节的部分以原图为限。两档地表单独维护，生成脚本保留现有文件。
3. 运行 `npm run art:verify`。校验器重新生成建筑包，并用游戏解码器逐帧对比原渲染的 RGBA、尺寸、偏移和点击遮罩。界面、地表和特效按 `tools/data/*-art.json` 的记录核对输出。
4. 执行 `npm run check`、`npm run check:scene` 和 `npm run build`。启用了 WebP 协商的站点在全新构建后执行 `npm run art:webp`。脚本校验像素并在 `dist/assets/` 下生成更小的无损 `.png.webp` 副本。服务器根据 `Accept` 选择格式并返回 `Vary: Accept`。发布时同步更新压缩副本和静态缓存版本，避免旧图片覆盖新内容。

`public/assets/city.bin` 包含正常和远景两档建筑、菜单缩略图、阴影、武器、废墟、分级和点击遮罩。同尺寸动画使用逐字节差分和 gzip 无损压缩。浏览器恢复显示像素，按当前视图选择已有帧。主城整图以 3636 × 2226 绘制，远景单独使用 1818 × 1113。原生兵种图集保留单帧大小，动态火焰、抛射物和可适配窗口仍按场景变换。

## 主城地表

正式底图为 [courtyard.png](../public/assets/ground/courtyard.png)，半倍远景为 [overview.png](../public/assets/ground/overview.png)。两张图使用相同的世界范围，全图的 (1818, 1113) 对应城池原点。远景在拼接边缘保留了单独核对过的像素。更换时一并更新这两张文件、[两档校验值](../tools/data/ground-art.json)和[资源地址](../src/render/sanguo-background.ts)。地址中的 `v` 取各自文件 SHA-256 的前 16 位。

在原有 3210 × 1890 拼接图的左、右、下侧分别补绘 244、182、336 像素。上沿不变。拼接图从 (244, 0) 开始，原远景从 (122, 0) 开始。三侧新增地形用于布局时避开界面，原游戏的实际地图边界尚未确认。

两档底图都保留了原截图拼接层覆盖的区域。玩家头像、军旗和出战按钮旁有少量漏采的地面，已根据原截图补回。左侧靠上的红褐色地面和暗砖缝在两张战斗截图中相符。左下另一块红褐斑只有右边一条能交叉核对，保留原截图可见内容。

原截图里能找到相隔约 400 像素的相似草簇和草纹，局部偏移和明暗各有差异。现有截图无法确认整张地图按固定间距平铺。外围缺图处保留部分有多处样本支持的细纹，按截图中的草地颗粒和明暗衔接补绘，去掉了此前成排复制的亮草簇。补绘使用了生成的连续草地作为明暗参考，右上溪流和树丛也从截图边缘向右续画。缺图处的具体纹理与地物位置仍属推测。

地砖外沿有两种接法。右侧部分大石板直接挨着草地，原截图中可见。另一些地方由小块苔石过渡到草地。左上、左侧、左下、下沿和右下的缺图段参照其他位置能对齐的斜向砖缝修补，保持清晰可辨的大石板轮廓和花边断口。

扩建 5 次后，建造白线的四个尖角各距对应图边 408 像素，半倍远景下保留 204 屏幕像素。镜头根据当前底图的实际范围、窗口大小和界面预留位置限制移动。默认使用 1 倍和 0.5 倍。若某档无法覆盖窗口，只将场景等比放大到铺满窗口的最小倍率，点击和投兵位置随同一变换换算。界面尺寸保持不变。

## 目录与命名

运行素材放在 `public/assets/`。下表的 `buildings/` 仅在项目外的核对目录中使用。目录和文件名使用小写英文和数字，单词之间用短横线。名称描述用途，保留兵种编号、等级、方向和帧号。日期、版本号和评审状态留在版本记录里。

| 目录 | 用法 |
| --- | --- |
| `buildings/<建筑名>/` | `body.png` 为主体，`shadow.png` 为阴影，`idle.png` 为待机图集，`ruin.png` 和 `ruin-shadow.png` 为废墟和阴影。按实际需要提供。 |
| `buildings/<建筑名>/attack/` | 弓箭塔和抛石塔使用完整攻击帧，从 `frame-00.png` 开始。播放次序和命中时点由配置决定。 |
| `buildings/wall/level-1/`、`buildings/crossbow/directions/` | 分级素材按等级归档，方向图按 `east.png`、`south-west.png` 等方向命名。 |
| `troops/<兵种编号>/` | 按动作命名，例如 `troops/c13/strike.png`。 |
| `effects/`、`ground/` | 运行时使用 `effects/density-*/` 下的特效图集与两档地表。单栋建筑的弹道或命中特效原图在外部核对目录中跟随建筑。 |
| `ui/hud/`、`ui/governor/`、`ui/building-work/` | 按界面和控件分组，开关、选中、禁用等状态写在名称末尾。 |

原版游戏资源在 `public/bym-original/` 中保留上游路径。离线校验器直接读取 `tools/data/embedded-symbols.json.gz` 中的原版符号索引。索引无需手动解压，不随网页发布。

## 引用与校验

由代码解码的图片统一通过 [images](../src/assets/images.ts) 加载。单张用 `load`，批量用 `group`。同一地址共用加载结果，失败后允许重新请求。生成独立特效画布后可用 `release` 释放对应原图的缓存引用。DOM 图片和 CSS 背景仍由浏览器加载。新增素材同时检查首次载入、重入场景和两档缩放。

运行 `npm run check:assets` 校验引用、建筑和兵种映射、原版清单的路径、长度与哈希。运行 `npm run --silent assets:report` 查看 JSON 格式的映射。用 `node tools/check-assets.mjs --json` 检查项目素材的引用来源、未解析片段及缺失项。

| 内容 | 文件 |
| --- | --- |
| 普通建筑、阴影和废墟 | `src/assets/buildings.ts`、`src/skin-definitions.ts`、`src/render/sanguo-presentation.ts` |
| 动画帧与绘制 | `tools/data/animation-frames.json`、`src/render/building-flag-sheets.ts`、`src/scene/buildings.ts` |
| 原始图片及数值 | `public/bym-original/catalog.json`、`public/bym-original/assets/`、`public/bym-original/embedded/` |
| 兵种 | `src/assets/troops.ts`、`src/scene/view.ts`。C12 与 C13 使用专用图集，其余兵种从目录读取原版战场图 |
| 特效与数字 | `src/assets/effects.ts`、`src/scene/effects.ts`、`src/render/combat-number.ts` |
| 主界面和导航 | `src/assets/hud.ts`、`src/render/sanguo-hud-navigation.ts`、`src/render/sanguo-hud.ts` |
| 窗口和施工进度 | `src/render/governor-window.ts`、`src/render/building-work-status.ts` |

随游戏分发的字体放在 `public/assets/` 下，纳入引用检查。通过名称调用的系统字体无需复制到项目中。

城防百分比使用 [defense.woff](../public/assets/ui/hud/profile/defense.woff)，由项目已有的城防数字轮廓转换，仅含 0 至 9。浏览器以 24.25px 排版白色文字，相对右侧面板的水平中心为 97.625px，基线为 26px。核对 0、两位数和 100 时保持居中，避免修改全局字体影响徽章。原字形与其他原版素材一样需要在分发前核实授权。

急速令余额由浏览器在 66 × 22 CSS 像素的固定区域内直接排版。首选微软雅黑 700，字号 12.5px，黄字黑边，描边 2.75px。常规字距 0.5px，八位数起取消额外字距。系统没有安装微软雅黑时使用无衬线后备字体。余额、伤害与摧毁数字的样式见 [typography.ts](../src/render/typography.ts)。修改余额样式时核对短数字、八位数和浏览器缩放下的显示。

报告中 `preload` 统计主城和战斗两个阶段会用到的原版兵种和血条，`embedded` 指符号索引声明，`catalog` 指目录中的候选图，`upstream` 指保留的其余原版图。原版素材留作对应和替换依据，清单数量不代表每场都会加载全部图片。

检查器从运行代码、入口页面和动画配置提取完整路径。仅在测试或文档中提到的素材会列为待复核。新增动态路径时同步补充检查规则。缺图、未识别引用的文件或命名不合规都会使检查失败。

改动素材时核对占地、方向、锚点、透明区、缩放、攻击时点和损毁状态。执行 `npm run check` 检查主界面各状态的素材引用，执行 `npm run check:scene` 离线回放两档缩放和战斗。制作原件、未选用方案和评审记录放在工程外。
