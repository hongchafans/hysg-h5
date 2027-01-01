# hysg-h5

基于 TypeScript 和 PixiJS 开发的 H5 游戏项目，使用 Vite 构建。

Vibe Coding 产物。

## 本地运行

使用 Node.js 24.12 或更高的 24.x 版本，在项目根目录执行以下命令。

```sh
npm ci
npm run dev
```

在浏览器中打开 [http://127.0.0.1:5173/](http://127.0.0.1:5173/)。首次运行会自动创建本机存档，之后直接运行 `npm run dev` 即可。

## 项目目录

| 目录 | 内容 |
| --- | --- |
| [src/](src/) | 游戏逻辑、战斗模拟、场景渲染与界面 |
| [local-server/](local-server/) | 本机服务、存档和战斗结算 |
| [public/](public/) | 游戏素材与配置数据 |
| [tests/](tests/) | 自动化测试和离线场景 |
| [tools/](tools/) | 素材与构建检查工具 |

## 常用命令

- `npm run check` 检查类型和素材，运行测试。
- `npm run build` 构建客户端。普通构建直接使用项目内的显示尺寸素材。
- `npm run check:scene` 检查两档地图缩放、建筑帧、战斗效果和 Pixi 与 Canvas 的离线对照。
- `npm run art:bake` 从项目外的核对原图重新生成显示素材。原图目录和校验方式见[素材说明](docs/ASSETS.md)。
- `npm run preview` 预览构建结果。请先停止开发服务，两者共用同一份存档。

[开发进度](docs/STATUS.md) · [项目架构](docs/ARCHITECTURE.md) · [素材说明](docs/ASSETS.md) · [开发说明](CONTRIBUTING.md)

项目包含第三方代码与素材，分享前请核对[来源与许可](THIRD_PARTY_NOTICES.md)。
