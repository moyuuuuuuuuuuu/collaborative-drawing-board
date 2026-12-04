# 绘画板 NAS 自动发版

发版仓库为 collaborative-drawing-board，默认分支为 ts，Komodo Stack 为 drawing。前端与 Socket.IO 后端在同一个 NAS 容器中运行。生产镜像使用域名根路径并通过同源 WebSocket 连接，原 GitHub Pages 构建配置保留。

正式 GitHub Release 的 published 事件会构建 linux/amd64 镜像并推送 GHCR，随后通过部署专用 ZeroTier 网络调用 Komodo。普通 push、单独推送标签、预发布版不部署 NAS。创建标签时请选择 ts 分支；发布流水线检查源提交属于 ts 历史。手动 Komodo Release 默认 deploy=false，只构建和验证。

NAS 目录为 /volume1/docker/drawing，运行配置为 compose.yaml。服务只绑定宿主机 127.0.0.1:18094，由 Cloudflare 群晖 Tunnel 转发 drawing.moyuu.ink 到 http://localhost:18094。Cloudflare Bot Fight Mode 保持开启。

私网使用 154a350c86e6dc8f，项目节点 a2b0a4d9e0 / 10.171.27.24，只能连接网关 https://10.171.27.10:9443 的发布 API。GitHub Secrets 为 KOMODO_API_KEY、KOMODO_API_SECRET、KOMODO_ZEROTIER_IDENTITY；均为本项目独立凭证，不存放 ZeroTier Central 管理令牌。deployment-ca.crt 只含公开 CA 证书。网关服务器证书需要在 2036 年 12 月到期前更新。

发布采用镜像 sha256 摘要，全部构建、依赖检查和双客户端 WebSocket 测试通过后才会部署，并等待 Komodo Update 与容器健康检查结束。超时不代表 NAS 操作停止，先检查 Komodo 再重试。

当前版本的房间数据仅保存在内存，最后一个用户离开房间或容器重启后清空。不依赖数据库，也不会自动迁移或导入数据。需要长期保存画作时应另行设计持久化。
