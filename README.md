# 电力现货申报现场抄录系统

面向**电厂现场交易员**（无网环境抄录机组申报曲线 / 偏差原因 / 申请单）与**总部结算组**（站点汇总、冲突裁决、偏差考核、结算核对导出）的一体化演示系统。

技术栈：**Vue 3 + Vue Router + Pinia + Vite + Workbox（vite-plugin-pwa）+ IndexedDB**，后端为**零依赖 Node 模拟接口服务**（同步 / 冲突检测 / 心跳汇总 / 曲线考核 / 结算单）。

## 快速开始

```bash
npm install        # 安装前端依赖
npm run build      # 构建前端到 dist/（含 Workbox Service Worker）
npm run server     # 启动模拟接口服务（同时托管 dist）→ http://127.0.0.1:3100
# 或一条命令：
npm start          # build + 启动服务
```

开发模式（热更新，API 代理到 3100）：

```bash
# 终端 1
npm run server
# 终端 2
npm run dev        # http://127.0.0.1:5173
```

> 首次启动服务会在 `server/data/db.json` 写入确定性演示种子（3 个电厂、5 个用户、15 条记录、曲线事件、终端心跳）。删除该文件或调用 `POST /api/admin/reset` 可重置。

## 演示账号（登录页任选）

| 身份 | 用户 | 数据范围 |
|---|---|---|
| 临江电厂现场交易员 | 王建国（S01） | 仅 S01 站点；含一条被总部退回的 `rec-seed-202`（12-04 2号机组） |
| 青山电厂现场交易员 | 陈晓梅（S02） | 仅 S02 |
| 北岸热电厂现场交易员 | 赵磊（S03） | 仅 S03 |
| 总部结算专员 | 李结算 | 全部站点，可确认/退回、看结算单 |
| 总部复核主管 | 张复核 | 全部站点 |

## 推荐演示路线

1. **离线抄录**：以「王建国」登录 → 同步中心打开「模拟断网」→ 新建机组申报单 → 点「填充典型曲线」或手动改 24 时段 → 故意把某时段改成超过机组容量（如 600MW 机组填 700），提交被跨字段校验拦截；改回后提交。刷新页面（F5）草稿仍在。
2. **自动同步与站点汇总**：关闭模拟断网 → 自动同步；切到「李结算」登录 → 总部总览可见各站点待同步条数（含种子终端 S03 的 3 条心跳）与状态计数。
3. **状态流转留痕**：总部在记录详情对「待对账」记录执行**确认入账**或**退回**（退回必填原因）；切回交易员同步后可见状态与完整操作时间线。
4. **冲突逐条裁决**：任一记录详情点「一键制造冲突」（或同步中心选择记录后演练）→ 同步检测到 `baseRev != 服务端 rev` → 自动弹出裁决窗 → 左右字段/曲线 diff → 逐条选择「保留本地」或「保留远端」，队列自动前进。
5. **偏差考核看板**：打开看板，切换四个演示场景（默认 临江1号 2026-11-15），查看合同/实际/申报三曲线、容忍带、超限红点与超限时段表。
6. **结算核对与导出**：总部进入「结算对账」→ 打开 `ST-2026-11-S01` 等结算单 → 查看每个申报版本的提交/确认人、逐时段偏差扣款明细 → 「导出对账清单（CSV）」（带 BOM，Excel 直接打开）。
7. **PWA / Workbox**：首次访问后 Service Worker 预缓存应用壳；DevTools → Application → Service Workers 可见；断网后刷新仍可打开应用与本地数据。

## 核心设计

### 配置驱动字段（`src/config/bizTypes.js`）
三类业务类型 `declaration / deviation / application` 的字段由 schema 描述：类型（text/textarea/number/date/select/checkbox/curve/computed）、必填、选项、`visibleWhen` 联动显隐、`requiredWhen` 条件必填、`validate` 跨字段校验（曲线逐时段 vs 机组容量、日期先后、电话格式、自定义小时格式、目标出力 ≤ 容量且 ≥ 最小技术出力等）。`SchemaForm.vue` 通用渲染，新增业务类型只需加配置。

### 离线优先与同步协议
- IndexedDB（`src/lib/db.js`，stores: records / meta / logs）是本地唯一事实源；表单 450ms 防抖自动保存，`visibilitychange/pagehide` 前兜底落库。
- 同步引擎（`src/stores/sync.js`）：心跳计数 → 推送 `{baseRev, doc}` → 拉取全量/本站记录合并。
- 服务端（`server/server.js`）对每条记录维护单调 `rev`：`existing.rev === baseRev` 才接受（rev+1），否则返回 `conflict` + 双方文档；裁决走 `/api/sync/resolve`（local 强制覆盖并追加冲突解决时间线 / server 采用远端）。
- 在线/离线事件 + 20s 轮询 + 手动同步；Workbox 对 `/api/curves|sites|overview|settlement` 等只读 GET 做 NetworkFirst 运行时缓存。

### 权限与数据边界
- 交易员：前端列表/同步拉取均按 `siteId` 过滤（服务端 `/api/sync/pull` 与 `/api/records` 依据 `X-User-Id` 角色过滤）；站点选择器锁定。
- 总部：可见全部站点，但总览页只消费各终端心跳的**计数**与服务端聚合，不跨站串明细。

### 偏差与扣款（`shared/deviation.mjs`，前后端共用）
24 时段、每段 1 小时；容忍带 = 容量 × 5%；逐时段 `超限电量 = max(0, |实际−参考| − 容忍)`；扣款 = 超限电量 × 260 元/MWh。看板以**合同曲线**为参考标超限；结算单以对应**申报版本曲线**为参考计算扣款明细。

## 目录

```
shared/domain.mjs        站点/机组/用户/考核规则/确定性曲线种子（前后端共用）
shared/deviation.mjs     偏差考核计算 + CSV 导出
server/server.js         零依赖 Node 模拟接口（静态托管 dist + API + 持久化 db.json）
src/config/bizTypes.js   业务字段配置 / 联动 / 跨字段校验
src/lib/db.js            IndexedDB 封装
src/lib/api.js           API 客户端（带 X-User-Id）
src/stores/              session / records(IDB 仓库) / sync(同步引擎+冲突队列)
src/components/          AppLayout / SchemaForm / CurveEditor / CurveChart / ConflictResolver / ConflictModal / AppIcon
src/views/               Login / Dashboard / Records / RecordEdit / RecordDetail / Board / SettlementList / SettlementDetail / SyncCenter / Conflicts
```
