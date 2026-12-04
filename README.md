# 皮肤科光疗中心 · 疗程排程与执行记录系统

Vue 3 + Pinia + Vue Router 前端,Node 本地模拟接口(node:http + node:sqlite,零第三方依赖),数据落 SQLite(`server/data/phototherapy.db`)。

## 快速开始

```bash
npm run setup     # 安装 server 与 client 依赖
npm run dev       # 同时启动后端 :3001 与前端 :5173
```

打开 http://localhost:5173 ,选择身份登录(演示环境点击即入):

- **技师**:排程看板 —— 拖拽/拉伸疗次、填写剂量与皮肤反应、提交当日汇总
- **医生**:我的患者 —— 当天排程 + 最近皮肤反应记录
- **管理员**:运营总览 —— 各治疗舱占用、患者剩余次数、汇总提交记录

## 功能对照

| 需求 | 实现 |
| --- | --- |
| 按治疗舱分行排程 | `ScheduleBoard` 每舱一行,时间轴 08:00–18:00 |
| 拖动/拉伸 + 后续疗次顺延 | 拖出左右边界换日,`PATCH /api/sessions/:id` 按天差平移同疗程后续疗次(前端先乐观重算再对齐) |
| 同舱重叠实时标红 | 拖拽中前端按舱扫描 + 服务端返回权威冲突集 |
| 几百项拖拽跟手 | 拖拽只改本地 `transform`,预览值走浅响应,仅拖动块重渲染 |
| 剂量 + 反应分级记录 | 疗次抽屉 `SessionEditor`,分级 ≥3 提醒复核并标黄 |
| 跨月剩余次数结转 | `ensureCarryOver`:进入新月份首次查询时把上月未完成疗次重排到本月,幂等 |
| 医生只看自己患者 | `GET /api/doctor/today` + 路由角色守卫 |
| 路由拆包懒加载 | 所有视图 `() => import()` |
| 照片/长列表视口加载 | `v-lazy-img` 指令 + `LazyRender` 组件(IntersectionObserver) |
| 骨架屏不跳动 | `SkeletonBoard` 行高与看板一致;照片占位固定宽高比 |
| 当日汇总 | `POST /api/summary`,管理员在运营总览可见 |

## 目录

```
server/   模拟接口 + SQLite(首启自动灌入演示数据,`npm --prefix server run seed` 可重建)
client/   Vue 3 前端(Vite 代理 /api -> :3001)
```

演示数据:8 个治疗舱、4 位医生、100 位患者、约 140 个疗程、2000+ 疗次(含已完成、爽约待结转、超阈值反应样本)。
