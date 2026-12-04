# 要害部位安防核查清单系统

React + Zustand + React Router 前端，Express 模拟接口服务，安全员 / 维保方两端。

## 启动

```bash
npm install
npm run server   # 终端1：模拟接口服务 http://localhost:3001（4 万行数据）
npm run dev      # 终端2：前端 http://localhost:5173
```

## 功能

**安全员端**（/security）
- 4 万行清单虚拟滚动，左侧冻结「部位编号 / 楼栋」，右侧冻结「状态」
- 双击单元格编辑；按住鼠标框选一片单元格后统一赋值
- 从 Excel 复制区域直接粘贴，逐行解析，格式不对的行号汇总提示
- 改动先暂存本地（黄色标记），顶部显示暂存处数，统一提交
- 提交按 部位编号 + 上次修改时间 做乐观锁冲突判断，冲突行弹窗逐行选择保留本地 / 服务器
- 提交成功后回写经办人和时间；按状态 / 楼栋 / 时间筛选，导出当前视图 CSV
- 「模拟断线」按钮演示断线重连（接口 503，前端心跳自动重连并重发）

**维保方端**（/maintenance）
- 只能看到自己负责的楼栋（服务端强制过滤）
- 勾选已核查，上传现场照片（预览 + 前端压缩后提交）
- 服务端分页查询

## 接口

- `GET /api/items?page&pageSize&status&building&dateFrom&dateTo&team` 分页查询
- `POST /api/items/batch` 批量提交（baseUpdatedAt 冲突检测）
- `POST /api/items/resolve` 冲突裁决
- `POST /api/maintainer/check` 维保核查 + 照片上传
- `GET /api/health` 心跳；`POST /api/admin/outage {on}` 模拟断线
