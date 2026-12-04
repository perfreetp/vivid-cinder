# 营区周界巡更打卡 Web 应用

哨兵沿周界围墙与要害部位按点位顺序巡更打卡的离线优先 PWA：无信号时照常打卡（照片压缩到 200KB 以下、经纬度、时间戳存 IndexedDB 队列），回值班室联网后自动同步；同点位跨哨兵记录冲突时逐条弹窗裁决（保留我的 / 保留对方 / 合并）；值班员在另一台设备只看已同步的巡更轨迹与漏打点位。

## 技术栈

- 前端：React 19 + React Router 7（lazy 按需加载）+ Vite 8 + vite-plugin-pwa（Workbox generateSW）+ IndexedDB（idb）+ Leaflet
- 服务端：Node + Express 5 + 内置 `node:sqlite`（零原生编译）+ multer
- 工程：npm workspaces 单仓双包（`client/`、`server/`）

## 快速开始

```bash
npm install
npm run seed -w server     # 建库 + 种子数据
npm run dev                # 同时拉起 Vite(5173) 与 Express(4000)，/api 自动代理
```

浏览器打开 http://localhost:5173 （localhost 是安全上下文，定位/相机可用）。

### 演示账号

| 用户名 | 密码 | 角色 |
|---|---|---|
| sentinel01 | patrol123 | 哨兵甲 |
| sentinel02 | patrol123 | 哨兵乙（制造冲突） |
| duty01 | duty123 | 值班员 |

种子含 8 个周界点位（其中 2 个要害部位）、白班 08:00–20:00 / 夜班 20:00–次日 08:00，计划时间 = 开班时间 + 序号 × 20 分钟。

## 生产模式

```bash
npm run build              # 构建 client/dist（含 sw.js 与 precache 清单）
npm run start -w server    # Express 静态托管 dist，同源提供 /api
# 打开 http://localhost:4000
```

服务端配置走环境变量（见 `.env.example`，Node 26 支持 `node --env-file`）：
`PORT`、`TOKEN_SECRET`、`CONFLICT_WINDOW_MINUTES`（默认 10）、`DEDUP_WINDOW_MINUTES`（默认 5）、`MISS_GRACE_MINUTES`（默认 15）、`APP_VERSION`。

## 核心业务规则

### 离线打卡与同步

- 每条记录含点位、班次、哨兵、经纬度（含精度）、客户端时间戳、现场照片（JPEG，canvas 压缩 ≤200KB）。
- IndexedDB `records` store 队列状态机：`queued → syncing → synced`，分支 `conflict` / `failed`，失败指数退避（5s→30s→5min）。
- 同步引擎在应用层实现（非 Workbox Background Sync）：`online` 事件 + 30s 定时器 + 打卡后 2s debounce + 手动按钮，单飞锁串行 claim；服务端以 `client_id UNIQUE` 保证重试幂等。
- 切换到报警/交接班页面再切回，或刷新页面：未同步条数与选中点位由提升到 Router 外的 Context + IDB `meta` 持久化，不丢失。

### 冲突裁决

- 判定：同点位、同班次、**不同哨兵**、双方有效记录打卡时间差 ≤ `CONFLICT_WINDOW_MINUTES`。同哨兵近重复走去重，不制造冲突。
- 弹窗逐条展示双方打卡时间、坐标、现场照片，三选一后立即 `POST /api/conflicts/:id/resolve`：
  - **保留我的**：对方记录置 superseded；
  - **保留对方**：我的记录置 superseded；
  - **合并成一条**：两张照片都保留（`record_photos` 两行）、打卡时间取较早、经纬度取当前哨兵本条、两个哨兵都关联（primary/secondary）。
- 裁决接口幂等，重复提交返回当前态。

### 漏打判定（服务端，值班员视图）

只认已同步的有效记录（active/merged）。超过点位计划时间 15 分钟（`MISS_GRACE_MINUTES`）仍无记录 → `missed` 标红；超时后补卡 → `late`；按时 → `done`；未到宽限 → `pending`。

构造迟到/漏打场景：`npm run seed -w server -- --now-offset=-30`（计划时间整体前移 30 分钟）。

### 版本更新（双通道）

1. PWA 通道：构建产物 hash 变化 → 新 SW waiting → 顶部提示「立即刷新」→ skipWaiting 后自动 reload；
2. 服务端通道：60s 轮询 + 页面可见时拉取 `/api/version`，与本地基线不符同样提示。发版改 `.env` 的 `APP_VERSION` 或环境变量后重启即可。

## 端到端验证

```bash
node server/scripts/e2e-check.mjs   # 需先启动服务；覆盖鉴权/上传/幂等/409/三种裁决/轨迹/漏打/照片鉴权/报警/交接班
```

手动验证离线：Chrome DevTools → Network 切 Offline、Sensors 模拟经纬度，打 2–3 张卡后在 Application → IndexedDB 查看 queued 记录与 ≤200KB 的 Blob；恢复在线后队列自动 drain。用两个浏览器配置文件分别登录 sentinel01/sentinel02 可复现冲突弹窗。

## 真机注意

手机通过局域网 IP 访问 http 地址不是安全上下文，定位/相机/ServiceWorker 都会被浏览器拒绝。两种办法：

- USB 连 Android，用 `chrome://inspect` 的 Port forwarding 把手机端口映射到电脑 localhost；
- 或给 Vite 配置 https 受信证书（mkcert）。

## 目录说明

```
client/src/
  context/        Auth/Patrol/Sync 三个共享 Context（在 Router 之外，模块卸载不丢状态）
  services/       db(IDB 封装) queueRepo(状态机) syncEngine(应用层同步) image(压缩)
                  geolocation referenceData(NetworkFirst+IDB) versionPoller pwaRegister
  pages/          patrol/alarm/handover 三个 lazy 业务模块 + duty 值班看板 + login
  components/     conflicts(裁决弹窗) duty(时间线/Leaflet 地图/漏打) update(更新提示)
server/src/
  db/             node:sqlite 连接与 001_init.sql 迁移
  services/       conflict(判定/裁决/merge) miss(漏打) shift(班次实例) token/auth
  routes/         auth points shifts records conflicts duty alarms handovers version
  seed/seed.js    可重复执行的种子脚本
```
