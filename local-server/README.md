# 本地世界服务

`npm run dev` 和 `npm run preview` 将服务挂载到网页同一地址下的 `/local-game`。第一次访问游戏服务时创建世界，无需单独启动后端。

- [run.mjs](run.mjs) 负责启动、文件读写和初始化。[new-world.ts](new-world.ts) 提供新城市的默认布局。
- [server.mjs](server.mjs) 处理健康检查、当前玩家会话和游戏请求。[world.ts](world.ts) 负责游戏状态、保存与请求去重。[city.ts](city.ts) 校验城建、生产和招募，[campaign.ts](campaign.ts) 生成出战快照并复算战斗。
- [social.ts](social.ts) 读取好友与邻城所属军团。[alliance-menu.ts](alliance-menu.ts) 处理军团名册与管理操作，[alliance.ts](alliance.ts) 将本机世界数据提供给原版军团控制器。
- 玩家固定为本机城主 1002。存档位于 `.local-world/core-world-sanguo-v1.json`，重新启动时已有存档会备份为同名 `.bak`。不要同时用两个进程写入同一世界。
- 需要从空白环境开始时，先停止服务，将整个 `.local-world/` 目录备份到项目外，再重新启动。

服务面向单机开发，仅使用回环地址。静态部署时需要另外提供相同的游戏协议。公网服务需要独立的用户身份和权限设计。
