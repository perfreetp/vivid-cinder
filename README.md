# 保护区巡护力量调度系统

巡护员 / 巡护车辆 / 无人机三类资源的统一排班调度。前端 React + TanStack Query，
后端零依赖 Node mock API。所有时间内部统一存 UTC，界面按所选保护区时区显示。

## 启动

```bash
npm install
npm run dev          # 同时启动 API(:4001) 与前端(:5173)，打开 http://localhost:5173
```

分开启动：`npm run dev:server` / `npm run dev:client`
构建：`npm run build`
测试：`npm test`（= 纯逻辑单测 `test:lib` + 真实接口集成 `test:api` + SSR 挂载冒烟 `test:ssr`）

数据持久化在 `server/data/db.json`，顶栏「重置演示数据」可恢复种子数据。

## 目录结构

```
shared/                 前后端共用纯逻辑（无依赖、可独立测试）
  time.js               UTC↔时区换算、当地网格对齐、DST 安全的加减日
  recurrence.js         周重复规则展开、exDates 排除、月底计算
  validation.js         硬校验 + 合规提示 + 同资源重叠检测
  config.js             三类任务的字段配置与资源组定义
server/                 零依赖 Node HTTP mock API（:4001，JSON 文件持久化）
client/src/
  components/Calendar.jsx       资源占用日历（自绘指针拖拽，无第三方日历库）
  components/AssignmentForm.jsx 配置驱动表单、跨字段校验、30 秒草稿
  App.jsx / hooks.js / api.js   状态编排、TanStack Query、接口封装
scripts/                开发并发启动与三层测试
```

## 双时区模型（关键设计）

- **保护区时区 `RESERVE_TZ`（Asia/Shanghai）**：数据语义时区。重复规则的星期匹配、
  “当地 09:00”时刻、30 分钟网格对齐、22:00 夜间与 6 小时合规判定，全部锚定时区，固定不变。
- **显示时区 `timeZone`（顶栏下拉）**：只影响 `toZonedParts` 之后的文本呈现。
  切换显示时区时，占用格子的 UTC 位置、片段数量、重叠关系都不变，只有格子上的时间文字、
  日期表头、提示文案跟着变。记录本身一律存 UTC 毫秒时间戳。
- 因此「周一三五重复到月底」在数据库里是一条主记录 + 规则，展开按保护区挂钟星期逐日生成，
  跨夏令时也能保持每天同一挂钟时刻（见 `test-lib.mjs` 的纽约 23h/25h DST 用例）。


## 核心功能与实现位置

| 需求 | 实现 |
| --- | --- |
| 三组资源各占一行、横轴天/小时的占用日历 | `client/src/components/Calendar.jsx`（自绘指针拖拽，无第三方日历库） |
| 空白拖出新建、拖两端改起止、跨行换资源 | 同上，`create / resize-start / resize-end / move` 四种拖拽模式 |
| 松手前实时重叠检测，标红并说明撞上哪条 | `findOverlaps`（`shared/validation.js`）+ `DragTip` 浮动提示 |
| 连续巡护 >6h、22:00 后出发判不合规 | `complianceChecks`，拖拽提示与表单实时校验双入口 |
| 周一三五重复到月底、展开占用所有格子 | `shared/recurrence.js` 的 `expandAssignments`，按当地挂钟星期匹配，DST 安全 |
| 跨时区统一按当地时间显示，切换后全量联动 | `shared/time.js`（Intl 偏移换算）+ `timezones.js`，UTC 存储、时区只影响展示 |
| 三类任务字段由配置决定 | `shared/config.js` 的 `TASK_TYPES`，表单动态渲染 |
| 应急核查自动带出事件编号/响应时限 | 类型切换时 `autoFill`，编号可重新生成 |
| 跨字段校验拦提交（时间颠倒、SLA<30 分钟等） | `validateAssignmentData`，前端禁用提交 + 服务端 422 双重校验 |
| 30 秒自动草稿、下次进入恢复 | `AssignmentForm.js` 定时器 + `/api/drafts/*`，pagehide 前补存一次 |

## 约定

- **硬校验**（时间先后、必填、SLA 下限、重复规则）拦住提交；**重叠与合规项**是业务预警：
  日历标红/文案警告，但允许保存（应急场景可能必须强行排程）。
- 重复安排的单个片段被改动或删除时，该日期写入主记录 `exDates`，其余日期照常展开。
- 夜间格 22:00–06:00 深色底；拖拽按 30 分钟网格、以当地挂钟时间对齐。
