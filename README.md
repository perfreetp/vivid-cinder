# 墨册 · 品牌画册外勤采编离线录入同步系统

面向品牌画册外勤采编场景：采编人员带笔记本到**印厂 / 客户现场**，在没有网络的环境下记录每页的
**开本、纸张克重、图片替换、文案改动、批注**；所有改动先落 **IndexedDB + 待发队列**，回到有网环境
**按创建顺序逐条幂等回放**；同页同字段被他人先改时逐字段摆出本地值 / 线上值供裁决；内置**逐页印前校验**
（栏线对齐、裁切线/出血越界、图片 300dpi），问题块红框标注页码；整册定稿后可导出**改动清单**与
**带批注的版面预览 HTML** 供印厂核对。

技术栈：**React 18 + Vite + Workbox（vite-plugin-pwa）+ IndexedDB** ／ **Node 内置 `node:http` + `node:sqlite`（零第三方服务端依赖）**。

---

## 一、快速开始（Windows）

要求：Node.js **≥ 22.5**（本仓库在 Node v26 验证；`node:sqlite` 为内置模块，无需 `npm install` 服务端依赖、无需编译原生模块）。

### 方式 A：一键脚本（推荐）

双击或在终端执行：

```bat
start.cmd
```

脚本会自动：安装前端依赖（若缺失）→ 构建前端（若 `web/dist` 缺失）→ 首次启动自动建库并生成 10 页种子画册与版面图 → 等待服务就绪后打开浏览器。

打开地址：**http://127.0.0.1:8791/**

> 端口使用 **8791**（本机 8787 可能被其他服务占用）。如需换端口：`set PORT=8800 && node server\server.js`，
> 开发模式下同时改 `web/vite.config.js` 的代理 target。

### 方式 B：手动三步

```powershell
# 1. 安装前端依赖
npm install --prefix web

# 2. 构建前端（产出 web/dist，含 Workbox sw.js / manifest）
npm run build:web

# 3. 启动 Node 接口 + SQLite + 静态托管（首次自动种子）
npm start
```

浏览器访问 http://127.0.0.1:8791/ 。服务端同时托管 API、`/uploads` 图片与 `web/dist`。

### 方式 C：前端热更新开发（两个进程）

```powershell
# 终端 1：接口服务（8791）
npm start

# 终端 2：Vite 开发服务器（5173，已配置 /api、/uploads 代理到 8791；PWA dev SW 已启用）
npm run dev:web
```

访问 http://127.0.0.1:5173/ 。

### 重置演示数据

```powershell
npm run seed        # 重建 SQLite 库并重新生成种子图片/图标（会清空所有同步记录）
```

或在界面「同步中心 → 重置本地数据」清空浏览器 IndexedDB（下次打开重新从服务端引导）。

---

## 二、推荐演示动线（约 5 分钟）

种子画册为《岚山物候》2026 春季品牌画册，共 **10 页**，已内置真实的印前问题与协作历史：

1. **采编工作台（默认页）**：左侧 10 个页序（带红/琥珀/蓝状态点）；中间是毫米级 SVG 版面
   （黑实线=裁切线、橙虚线=3mm 出血边界、蓝虚线=6 栏栏线、四角裁切标记）；右侧可改**开本**
   （大16开/正度16开/32开/A4/自定义）、**纸张克重与工艺**（105–300g、光面/哑光/覆哑膜）、
   点选图文块**替换图片**（浏览器读取自然像素并按框尺寸实时算 DPI）、**改文案**、**在版面上点落点加批注**。
2. **离线录入**：进入「同步中心」打开 **模拟断网** 开关（或直接断网/停掉服务）；回工作台连续做几条改动
   （如 P1 纸张改 128g、P3 替换图片、P5 加批注）。每条立即写入 IndexedDB，队列显示「待发 #seq」，
   本地按 `页序号::字段` 记录版本链。
3. **回网自动同步**：关闭模拟断网（或恢复网络），引擎按 `#seq` 逐条回放；日志面板可见每条的幂等键、
   应用版本与「幂等命中」。中途可在回放中停掉服务/开模拟断网，再次恢复后从最早未完成条**用同一幂等键续传**，
   服务端去重不重复写。
4. **冲突裁决**：在同步中心点 **「🧪 一键演练：同事抢先改 P4 纸张」**——服务端模拟第二采编周敏抢先把
   第 4 页纸张改为别的克重，而你本地也改了同字段；回放该条时服务端返回 **409 CONFLICT**，回放暂停，
   冲突卡**左右逐字段摆出本地值与线上值**（图片字段显示缩略图与 DPI）。选择「保留本地值并继续」
   （以最新线上版本为基线、用新裁决键写入）或「采用线上值并继续」（放弃本地），随后自动回放后续队列。
   也可用两个浏览器窗口/两台机器分别设置不同采编姓名做真实并发。
5. **印前校验**：进入「印前校验」。整册统计：**5 个红框问题块、涉及 5 个页码、21 处栏线偏差**。
   种子中已布置：P1/P10 满版封面越裁切线、P5 杀青图超出出血位、P7 红色注记越裁切线、
   **P6 地图 640×480（约 156dpi）与 P10 封底 1240×1754（约 146dpi）低于 300dpi**；红框带
   「问题类型 · 页码」标签，右侧问题卡给出毫米级偏差数值，点「去修改此块」直接跳回工作台并选中该块；
   下方有每个块左右缘对最近栏线的偏差明细表。
6. **定稿导出**：队列清空、冲突解决、（可选）红框处理后，在「定稿导出」点 **整册定稿**；然后导出：
   - **改动清单_YYYYMMDD.md**：服务端账本 + 本地队列合并去重，含时间/页码/字段/采编/摘要/状态/幂等键；
   - **版面预览_带批注_YYYYMMDD.html**：自包含文件（图片转 dataURI 内嵌），逐页真实毫米排版，
     含红框、问题标签（带页码）、批注钉与批注列表、改动「改」角标、问题索引表与打印分页
     （`@page 216×291mm`，可直接浏览器打印/发印厂）；
   - **画册改动清单.csv**：服务端 SQLite 账本导出（Excel 可开，带 BOM）。

---

## 三、目录结构

```
workspace/
├─ package.json              # 根脚本：build:web / start / seed / smoke / verify:check / e2e
├─ start.cmd                 # Windows 一键启动
├─ server/                   # Node 模拟接口服务（零依赖）
│  ├─ server.js             # HTTP 路由、幂等回放、409 冲突、裁决、CSV、静态托管
│  ├─ db.js                  # node:sqlite schema 与事务写入/查询
│  ├─ seed.js                # 建库 + 生成种子图片/图标 + 历史账本
│  ├─ seed-data.js           # 10 页画册版面定义（坐标/块/批注/历史 OP）
│  ├─ smoke-test.mjs         # 19 项 API 契约测试
│  └─ lib/png.js, paint.js   # 零依赖 PNG 编码与种子图绘制
└─ web/                      # React 前端
   ├─ vite.config.js         # React + vite-plugin-pwa(Workbox) + /api 代理
   ├─ public/                # favicon.svg、PWA 图标（构建拷入 dist）
   └─ src/
      ├─ main.jsx / App.jsx / styles.css
      ├─ lib/
      │  ├─ idb.js           # IndexedDB 封装（kv/pages/fields/queue/blobs 五仓）
      │  ├─ contract.js      # 字段约定、队列状态、UUID、摘要/时间格式化
      │  ├─ layoutCheck.js   # 纯函数校验引擎（栏线/越界/DPI），可 Node 单测
      │  ├─ images.js        # 图片像素读取/DPI/下载
      │  └─ route.js         # hash 路由（#/editor?p=&b=）
      ├─ api/client.js       # fetch 封装，CONFLICT 转 ApiError
      ├─ sync/engine.js      # 同步引擎：队列顺序回放/幂等键/冲突暂停/裁决/续传/日志
      ├─ state/
      │  ├─ AppStore.jsx     # Context：初始化、服务端水合、入队、裁决、定稿、Toast
      │  └─ viewModel.js     # 服务端基线+本地版本+队列 → 有效版面；图片 dataURI 收集
      ├─ components/         # TopBar / EditorView / Inspector / PageCanvas /
      │                      # SyncView / CheckView / ExportView / Toast
      ├─ export/exporters.js # Markdown 清单 + 自包含批注预览 HTML 生成
      └─ scripts/            # verify-check.mjs（14 项校验断言）、e2e-browser.mjs（CDP E2E）、gen-icons.mjs
```

运行期数据（已在 `.gitignore`）：`server/data/moceshu.db`（SQLite + WAL）、`server/uploads/`（种子图与
同步上传的图片）、`web/dist/`（构建产物）。

---

## 四、同步与冲突设计（对照需求）

**离线写入与队列**
- IndexedDB 五个对象仓：`kv`（clientId/采编姓名/模拟断网/队列序号）、`pages`（服务端版面缓存）、
  `fields`（按 `pageNo::field` 的当前值 + `rev/history` 本地版本链）、`queue`（队列项，`seq` 唯一索引）、
  `blobs`（替换图片二进制）。
- 每次「记录」生成一条队列项：`seq` 单调递增（创建顺序）、**`idempotencyKey = crypto.randomUUID()` 本地生成且终身复用**、
  携带 `baseVersion/baseValue`（所基于的线上版本）、完整 `value`（图片含 dataURL 与像素/DPI）。

**顺序回放与断点续传**
- 引擎严格按 `seq` 升序取最早 `queued/failed` 项，置 `syncing` 后 POST `/api/ops`；
- 启动时把上次停在 `syncing` 的项回退为 `queued`（响应可能已到达服务端），重试复用同一幂等键；
- 网络/超时/5xx → 该项 `failed` 并暂停循环，状态与位置持久化；`online` 事件、8 秒定时器、
  手动「立即同步/续传」都会从最早未完成条继续。

**服务端幂等**
- `ops.idempotency_key` 为主键；同键重放直接返回首次结果（`outcome:'duplicate'`），不重复写
  `field_state` 与账本。图片 OP 的 dataURL 由服务端落盘到 `server/uploads/ops/<幂等键>.png` 并回写 URL。

**冲突判定与裁决**
- `field_state(page_no, field)` 带单调 `version` 与最后写入人；回放时若 `baseVersion !== 当前版本`
  且不是同一客户端的连续离线版本链（同 `clientId` 允许链式追加，避免同一人多条离线编辑自冲突），
  返回 **409 `CONFLICT`** + 本地值/基线/线上值（版本、修改人、时间）。
- 前端把该条置 `conflict` 并**暂停整条回放**；裁决：
  - 保留本地：`POST /api/ops/resolve`，以冲突载荷中的线上版本为 `baseVersion`、用**新的裁决幂等键**
    提交本地值（服务端版本匹配才应用，期间若又被改会再次 409 刷新对比）；
  - 采用线上：写一条 `resolved-remote` 账本，本地对齐线上值。
- 裁决成功后清空 `pausedByConflict` 并 `kick()`，**继续回放后面的队列条目**。

**接口一览**

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查 |
| GET | `/api/bootstrap` | 一次拉取画册/10 页版面/全部字段状态/账本（前端水合 + 离线缓存） |
| POST | `/api/ops` | 回放一条 OP（幂等；409 冲突） |
| POST | `/api/ops/resolve` | 冲突裁决（`decision: local|remote`，带 resolutionKey） |
| POST | `/api/demo/remote-edit` | 演示辅助：模拟第二采编抢先改同字段 |
| POST | `/api/catalog/finalize` | 整册定稿 |
| GET | `/api/export/changes.csv` | SQLite 账本 CSV（带 BOM） |
| GET | `/uploads/**` | 种子图与上传图片 |
| GET | `/` | 托管 `web/dist`（SPA 回退 + Workbox SW） |

---

## 五、印前校验规则（`web/src/lib/layoutCheck.js`，纯函数）

- **栏线对齐**：按 `grid={marginMm:18, columns:6, gutterMm:6}` 生成每栏左右边界（相对裁切线，mm）；
  每个非满版块的左/右缘取最近栏线，偏差 ≤ `alignToleranceMm=1.2` 视为对齐，否则琥珀色提示并在明细表给出数值。
- **越界**：块矩形与裁切线盒 `(0,0,210,285)`、出血盒 `(-3,-3,216,291)` 比较；超出出血位为
  `overflow-bleed`（红），仅越过裁切线为 `overflow-trim`（红；满版出血块附「属预期出血」说明）。
- **分辨率**：图片有效 DPI = `min(widthPx/(wMm/25.4), heightPx/(hMm/25.4))`，`<300` 为 `low-dpi`（红）。
- 红框块在画布上以红色描边 + 半透明填充 + 「类型 · P页码」标签呈现，右侧问题卡给出可操作入口；
  校验结果实时随本地改动/图片替换重算（替换高清图后对应红框立即消除）。

## 六、验证

```powershell
node web/scripts/verify-check.mjs   # 校验引擎 14 项断言（种子问题全部检出 + 替换后消除）
node server/smoke-test.mjs          # API 契约 19 项（幂等/409/两种裁决/链式/CSV/静态/SW）
node web/scripts/e2e-browser.mjs     # 无头 Chrome + CDP 全链路 E2E（渲染/跳转/导出落盘/冲突/离线续传）
```

E2E 最近一次结果：**24 项断言全部通过、浏览器 0 未处理异常**（其中开关断言在脚本中以状态 settle 后读取）。

## 七、PWA / 离线说明

- `vite-plugin-pwa`（Workbox `generateSW`）：构建产出 `sw.js` + `workbox-*.js` + `manifest.webmanifest`，
  预缓存全部构建资源（14 项）；`/api/(bootstrap|health|export)` 用 NetworkFirst（3s 超时回退缓存），
  `/uploads/` 图片用 StaleWhileRevalidate；`registerType: autoUpdate`。
- 注意：**编辑同步不依赖 SW 缓存**——所有写路径与队列在 IndexedDB，API 不可达时引擎自动排队；
  SW 保证应用外壳与已访问图片在离线时可打开。生产形态由 Node 同源托管，无需额外 Web 服务器。
