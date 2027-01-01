# 本地世界服务

`npm run dev` 和 `npm run preview` 将服务挂载到网页同一地址下的 `/local-game`。第一次访问游戏服务时创建世界，无需单独启动后端。

- [run.mjs](run.mjs) 负责启动、文件读写和初始化。[new-world.ts](new-world.ts) 提供新城市的默认布局。
- [server.mjs](server.mjs) 处理健康检查、当前玩家会话和游戏请求。[world.ts](world.ts) 负责游戏状态、保存与请求去重。[city.ts](city.ts) 校验城建、生产和招募，[campaign.ts](campaign.ts) 生成出战快照并复算战斗。
- [social.ts](social.ts) 读取好友与邻城所属军团。[alliance-menu.ts](alliance-menu.ts) 处理军团名册与管理操作，[alliance.ts](alliance.ts) 将本机世界数据提供给原版军团控制器。
- 玩家固定为本机城主 1002。存档位于 `.local-world/core-world-sanguo-v1.json`，重新启动时已有存档会备份为同名 `.bak`。不要同时用两个进程写入同一世界。
- 需要从空白环境开始时，先停止服务，将整个 `.local-world/` 目录备份到项目外，再重新启动。

开发服务仅使用回环地址。静态部署时需要另外提供相同的游戏协议。

## 网页试玩

网页试玩使用独立的 [demo.mjs](demo.mjs) 入口和[访客存档](guests.mjs)。开发和预览命令仍使用上面的本机城主。访客各自拥有一个单人世界，城主编号都为 1002，无法彼此对战。服务端通过随机签发的 HttpOnly Cookie 识别回访的浏览器，Cookie 有效期为一年，每次进入续期。清除 Cookie 或换浏览器会得到新城，原存档不会自动删除。浏览器只缓存网页资源、识别信息和静音偏好。

1. 使用 Node 24 执行 `npm run build` 和 `npm run build:demo`。静态站点只发布 `dist/`。将 `.local-build/demo.mjs` 放在站点目录外。不要上传开发存档。
2. 服务进程需要 `HYSG_WEB` 指向静态目录，`HYSG_ORIGIN` 设为浏览器访问的完整源（协议和主机，非默认端口也需包含），`STATE_DIRECTORY` 指向仅该服务可读写的独立存档目录。使用一个非特权 Node 进程运行服务包。systemd 可用 `StateDirectory=hysg` 和 `StateDirectoryMode=0700` 创建目录并传入路径。
3. 服务监听 `127.0.0.1:4174`。反向代理只转发 `/local-game/health`、`/local-game/session` 和 `/local-game/request`。保留请求的 Host、Origin、Cookie 和 Authorization，禁用接口缓存，限制请求体 64 KiB 并对会话创建和写入限流。HTTPS 站点使用 Secure Cookie。HTTP 传输未加密，只适合临时展示。
4. 重新部署时同步客户端与服务包，更新过的图片要同步替换或移除对应的无损压缩副本，保留存档目录。检查健康接口，再用两个不同的 Cookie 验证同步、重启、进度隔离和重复请求。一次只能由一个进程写该目录。

每个存档上限 4 MiB，最多 4096 个存档。最近使用的 64 个世界保留在内存中，其余从磁盘重新加载。达到上限会拒绝新建或超限写入。没有正式账号、跨设备找回或自动清理功能。
