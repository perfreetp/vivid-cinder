# 森林防火巡护值守排程系统

React + TanStack Query 前端 + 本地 Express 模拟接口服务。排程的依赖顺延重算与冲突校验全部在服务端完成。

## 启动

```bash
npm run setup      # 安装 server 和 client 依赖（首次）
npm run server     # 终端 1：模拟接口服务 http://localhost:4100
npm run client     # 终端 2：前端 http://localhost:5173
```

登录账号：`dispatcher / fire123`（巡护调度员）、`admin / admin123`（防火办主任）。

## 功能对照

- **排程页时间轴**：按天展开（04:00–24:00），拖动条体改开始时间，拖两端手柄改时长（吸附 5 分钟）
- **依赖顺延**：同一哨位换班交接 15 分钟、同一队员转场/返程 30 分钟；拖动后服务端对后续几百项自动顺延重算
- **冲突校验**：同一队员同时段两处值守、同一瞭望塔同时段超 2 人 → 冲突行标红 + 顶部横幅列出具体是哪两项
- **锁定**：条上 🔒 切换，锁定的安排不参与自动重算；若被依赖阻挡会在确认弹窗中提示
- **多选平移**：Ctrl+点击多选，可整体前移/后移 15 分钟，也可直接拖动其中一条整体平移
- **调整确认**：每次调整先预演，展示受影响安排数（直接/连锁）与最晚结束时间，填写原因并记录操作人后落库
- **双视图**：塔台视图（按哨位分行）/ 队员视图（按队员分行）切换
- **模块划分**：排程 / 队员档案 / 调整记录，React.lazy 按需加载；登录态与当前巡护路线跨模块共享（localStorage 持久化）
- **模拟服务**：`server/` Express，内存数据（2 条路线 × 7 天 × 约 320 条排程），重算与冲突校验在服务端算好回传

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/login` | 登录，返回 token |
| GET | `/api/meta` `/api/routes` `/api/posts` `/api/members` | 基础数据 |
| GET | `/api/schedules?routeId&date` | 某日排程 + 冲突列表 |
| POST | `/api/schedules/preview` | 预演：重算 + 冲突校验，返回影响面（不落库） |
| POST | `/api/schedules/commit` | 确认落库，记录原因与操作人 |
| POST | `/api/schedules/:id/lock` | 锁定/解锁 |
| GET | `/api/adjustments?routeId` | 调整记录 |
