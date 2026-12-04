# 中医药节气养生内容编排系统

面向**中医馆 / 博物馆宣教部门**的二十四节气养生图文内容编排与审核发布平台。
基于 **Vue 3 + Pinia + Vue Router + Vite**，接口层由**本地模拟服务**提供（素材分页、保存、提交、批注、退回、发布全部走 `/api`）。

![tech](https://img.shields.io/badge/Vue-3.5-42b883) ![tech](https://img.shields.io/badge/Pinia-3-ffd859) ![tech](https://img.shields.io/badge/Vue--Router-4-39b54a) ![tech](https://img.shields.io/badge/Vite-7-646cff)

## 一、功能对照

| 需求 | 实现 |
| --- | --- |
| 按二十四节气选当期主题 | 总览页自动计算当前节气并高亮；编排台内置 24 节气选择器（按四季分组、显示各包状态） |
| 从方剂 / 药材素材挑条目拼图文页 | 36 味药材、14 首经典方剂、28 道节气食单；素材选择抽屉支持**搜索、分类筛选、分页拉取**（含加载态/页码） |
| 六个固定区块 | 标题区、导语、药材卡片区、方剂说明、起居宜忌、节气食单，顺序即数组顺序 |
| 区块调顺序 / 换密度 / 显隐 | 每张区块卡提供上移/下移、`紧凑·适中·疏朗` 三档密度（作用于该区块间距令牌）、显示开关；隐藏区块在编排预览中显示占位，发布产物与读者视图中移除 |
| 三档断点重排 | 预览画框可切 **桌面 1280 / 平板 834 / 手机 390**（等比缩放适配画框）；内容样式使用 **CSS 容器查询**，桌面药材 4 列 → 平板 2 列 → 手机 1 列；食单 3→2→1、宜忌双栏→单栏、方剂栅格堆叠；导语 `line-break:strict + overflow-wrap` 保证折行不溢出、不断字 |
| 统一主题变量 | `src/styles/tokens.css` 统一管理间距（4px 基准）、字号、圆角、描边宽度、阴影、动效；颜色令牌按 `data-theme-mode`（亮/暗）× `data-brand`（朱砂/青瓷/赭金/黛蓝）矩阵切换 |
| 亮色 / 暗色 / 馆品牌主色 | 预览工具栏提供 3 个主题预设（宣纸朱砂·亮、墨韵青瓷·暗、馆藏赭金·亮）+ 独立明暗开关 + 4 个品牌色板；工作台外壳另有明暗切换，与内容主题互不干扰 |
| 切主题无白闪、无布局跳动 | `index.html` 内联脚本在首帧前恢复工作室主题；主题切换只替换颜色令牌，尺度令牌恒定；颜色过渡仅作用于颜色属性 |
| 预览即时切断点与主题 | 同一 `ContentPage` 组件驱动编辑预览、审核预览、应用内发布页与静态 HTML，所见即所得 |
| 提交 → 待审核 | 编辑提交后内容锁定（服务端 409 防护），审核台队列出现待审任务 |
| 审核人按区块留批注并退回 | 审核台三栏：队列 / 实时预览（每个区块有「加批注」入口与批注计数）/ 区块大纲 + 批注面板；批注锚定 `blockId`；可附退回说明一键退回 |
| 编辑看批注、定位区块、修改后重提 | 批注抽屉按区块筛选；「定位」同时滚动并脉冲高亮**左侧编排卡**与**预览对应区块**；可标记已处理；修改后重新提交（轮次 +1） |
| 发布生成双产物 | 审核通过并发布时，模拟服务写出 `server/output/<termId>/index.html`（自包含静态预览，内联主题与内容样式）与 `package.json`（小程序结构化数据包：`schema`、节气元信息、**区块顺序/显隐/密度/配置**、**卡片数据**、**主题配置**）；发布弹窗提供打开静态页、下载数据包、查看应用内发布页 |
| 接口层本地模拟服务 | 两套入口共用同一处理器：① `vite` 插件中间件（`npm run dev` / `npm run preview` 自动挂载，同源 `/api`）；② 独立 HTTP 服务 `npm run mock`（默认 127.0.0.1:8791，可用 `MOCK_PORT` 改端口） |

内置演示数据：**冬至**页面处于「待审核」（审核台开箱即有任务），**秋分**页面已「发布」并生成过产物（可直接查看静态页与数据包）。

## 二、快速开始

```bash
# 1. 安装依赖（Node 18+，开发环境验证于 Node 26 / npm 11）
npm install

# 2. 启动开发服务器（推荐：mock 接口以 Vite 插件形式同源挂载，无需另起服务）
npm run dev
# 浏览器打开终端输出的地址（默认 http://localhost:5173，端口被占用时自动递增）

# 可选：启动独立模拟接口服务（http://127.0.0.1:8791）
npm run mock
#   如需让前端走独立服务，取消 vite.config.js 中 /api 代理注释并指向 8791
```

其他命令：

```bash
npm run build        # 生产构建（vite build，含全部路由懒加载分块）
npm run preview      # 预览构建产物（同样挂载 mock 插件，/api 可用）
npm run smoke        # 接口端到端冒烟：34 项断言（分页/工作流/批注/退回/发布/产物）
npm run ui:check     # 无头 Chrome 走完整 UI 流程并截图到 ui-shots/（需先启动 dev，并把端口写入 .dev-port.txt 或设 UI_PORT）
npm run favicon      # 重新生成 public/favicon.ico
```

> `npm run ui:check` 依赖 `puppeteer-core`（复用本机 Chrome/Edge，不下载浏览器）；脚本会自动调用 `/api/dev/reset` 重置演示数据。

### 推荐演示动线

1. 首页查看「当期节气」（按系统日期计算，当前为**小雪**）与 24 节气网格。
2. 进入「编排工作台」，选择节气（如小雪）：
   - 右侧预览切换桌面/平板/手机，观察药材 4→2→1 列；
   - 切换三种主题与品牌色，观察无跳变；
   - 在「药材卡片区」点「添加药材」体验分页素材选择；
   - 调整区块顺序、密度、显隐。
3. 点右上「提交审核」（可在顶栏切换「审核人」角色，路由会自动同步角色）。
4. 进入「审核台」，在预览区块上点「加批注」或在右侧大纲选区块写批注，然后「退回修改」。
5. 回到编排台，打开「批注」抽屉，点「定位到…」查看高亮，修改后「重新提交」。
6. 再到审核台「审核通过并发布」，在弹窗中打开静态预览 / 下载 `package.json` / 查看发布页。
7. 也可直接访问已发布示例：`/published/qiufen` 或 `http://<mock>/static/qiufen/index.html`。

页面右上角「重置演示数据」（总览页底部按钮）或 `POST /api/dev/reset` 可随时恢复内置示例。

## 三、目录结构

```
workspace/
├── index.html                  # 入口 + 主题防白闪内联脚本 + favicon
├── vite.config.js              # Vue 插件 + mockApiPlugin（dev/preview 挂载）+ watch 忽略运行时目录
├── public/                     # favicon.svg / favicon.ico
├── scripts/
│   ├── smoke-flow.mjs          # 接口全流程冒烟（34 断言）
│   ├── ui-check.mjs            # puppeteer-core 无头 UI 巡检（19 步 + 截图 + 错误收集）
│   ├── probe.mjs               # DOM/Pinia/接口联调探针
│   └── gen-favicon.mjs         # favicon.ico 生成器
├── server/                     # 本地模拟服务（纯 ESM，无第三方依赖）
│   ├── data.js                 # 24 节气 / 36 药材 / 14 方剂 / 28 食单 / 起居宜忌 / 默认页面工厂
│   ├── artifacts.js           # 结构化数据包 + 自包含静态 HTML 生成（内联 tokens/content CSS）
│   ├── mock-api.js             # 路由处理器 + Vite 插件 + JSON 持久化（server/runtime/db.json）
│   ├── mock-server.mjs         # 独立 HTTP 服务（端口 8791）
│   ├── runtime/db.json         # 运行时数据（gitignore，首次启动自动播种）
│   └── output/<termId>/        # 发布产物 index.html + package.json（gitignore）
└── src/
    ├── main.js / App.vue       # 应用装配 / 顶栏导航·角色切换·工作室明暗·Toast
    ├── router/index.js         # 路由：总览 / 编排 / 审核队列 / 审核工作台 / 素材库 / 发布页
    ├── api/client.js           # fetch 接口层（统一错误、角色头、查询串）
    ├── config/theme.js         # 断点设备与三主题预设 / 品牌色
    ├── stores/                 # Pinia：theme（外壳主题）/ role（角色）/ toast / workflow（内容包与审核流）
    ├── utils/term.js           # 当期节气计算、时间格式化、JSON 下载
    ├── styles/
    │   ├── tokens.css          # 设计令牌 + 亮暗×品牌主题矩阵
    │   ├── content.css         # 内容页六区块样式 + 容器查询断点 + 批注高亮
    │   └── app.css             # 外壳/按钮/表单/抽屉/弹窗/Toast/响应式
    ├── components/
    │   ├── Icon.vue / TermPicker.vue / MaterialPicker.vue / CommentsDrawer.vue
    │   ├── content/            # ContentPage + 六个区块渲染组件（与静态 HTML 同类名契约）
    │   ├── preview/DeviceFrame.vue + PreviewPane.vue   # 设备画框（等比缩放）+ 断点/主题工具条
    │   └── editor/BlockEditorCard.vue + StringListEditor.vue
    └── views/
        ├── DashboardView.vue   # 当期主卡 / 统计 / 四步闭环 / 24 节气网格
        ├── EditorView.vue      # 编排工作台（左区块编辑 + 右实时预览 + 批注抽屉 + 素材选择器）
        ├── ReviewView.vue      # 审核台（队列 + 预览批注 + 面板 + 退回/发布弹窗）
        ├── LibraryView.vue     # 素材库（分页/搜索/分类）
        └── PublishedView.vue   # 应用内发布页（按发布时主题渲染 + 产物入口）
```

## 四、数据模型

内容包 `Package`（按节气一个，`id = pkg-<termId>`）：

```jsonc
{
  "id": "pkg-xiaoxue", "termId": "xiaoxue", "termName": "小雪",
  "status": "draft | pending | returned | published", // draft 草稿 / pending 待审 / returned 退回 / published 已发布
  "round": 2,
  "theme": { "mode": "light", "brand": "ochre", "preset": "museum-ochre" },
  "blocks": [
    { "id": "blk-herbs", "type": "herbs", "enabled": true, "density": "cozy",
      "data": { "title": "当期药材", "subtitle": "...", "herbIds": ["h-rougui", "..."] } }
    // type: title | intro | herbs | formula | lifestyle | food
  ],
  "comments": [
    { "id": "cmt_...", "blockId": "blk-herbs", "text": "...", "author": "审核·沈砚",
      "role": "reviewer", "createdAt": "ISO", "resolved": false, "kind": "normal | return-note" }
  ],
  "history": [{ "action": "create|submit|return|publish", "by": "...", "at": "...", "note": "..." }],
  "artifacts": { "htmlUrl": "/static/xiaoxue/index.html", "dataUrl": "/static/xiaoxue/package.json" }
}
```

`GET /api/packages/by-term/:termId` 会在首次访问时按 `server/data.js` 的节气预设生成完整六区块默认页，并附带解析后的 `cards: { herbs: {id: 药材}, formulas: {id: 方剂}, foods: [...] }`。

## 五、模拟接口一览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查 |
| GET | `/api/terms` | 24 节气 + 品牌 + 主题预设 |
| GET | `/api/materials?type=herb\|formula\|food&page=1&pageSize=8&q=&category=&season=` | 素材分页（返回 `items/total/page/totalPages/hasMore/categories`，内置 180ms 延迟） |
| GET | `/api/materials/:type/:id` | 素材详情 |
| GET | `/api/packages` | 内容包列表（摘要 + 批注计数） |
| GET | `/api/packages/by-term/:termId` | 按节气获取（不存在则创建默认页，含解析卡片） |
| GET | `/api/packages/:id` | 内容包详情 |
| PUT | `/api/packages/:id` | 保存 `{blocks, theme}`（pending/published 返回 409 LOCKED） |
| POST | `/api/packages/:id/submit` | 提交审核（round +1） |
| POST | `/api/packages/:id/comments` | 区块批注 `{blockId, text, author}` |
| POST | `/api/comments/:commentId/resolve` | 批注标记已处理/重开 |
| POST | `/api/packages/:id/return` | 退回（可附带 `comment:{blockId,text}` 退回批注） |
| POST | `/api/packages/:id/publish` | 审核通过并发布，生成静态 HTML + 数据包 |
| POST | `/api/dev/reset` | 重置为内置示例 |
| GET | `/static/:termId/index.html`、`/static/:termId/package.json` | 发布产物静态托管 |

> 角色身份通过请求头 `X-User-Role`（ASCII）传递；中文署名放在请求体 `author` 中（HTTP 头不允许非 Latin-1 字节）。

## 六、主题与响应式实现要点

- **令牌单一来源**：`--sp-1…9 / --fs-xs…3xl / --r-* / --bw*` 为尺度令牌，任何主题下不变；颜色令牌在 `[data-theme-mode]` 与 `[data-brand]` 选择器下覆写，暗色模式对品牌色做提亮以保证对比度。
- **作用域主题**：工作台外壳在 `<html>` 上挂主题属性；内容页 `.content-page` 自带 `data-theme-mode/data-brand`，因此预览/发布页可使用与外壳不同的主题（审核台试主题不会污染已保存的内容主题；编排台的主题选择会随内容保存并进入数据包）。
- **断点方案**：内容布局用容器查询 `@container cp (max-width:1024px/640px)`，容器即 `.content-page` 本身——预览画框（固定模拟宽度 + `transform: scale` 适配）、真实路由页、生成的静态 HTML 行为完全一致。
- **防白闪**：`index.html` 内联脚本在 CSS/首帧前读取 `localStorage.tcm-studio-theme` 设置属性；主题切换不涉及任何尺寸令牌变化，故无布局跳动。

## 七、验证记录

- `npm run build`：通过（79 模块，路由级懒加载分块）。
- `node scripts/smoke-flow.mjs`（对 Vite mock 插件或独立服务）：**34/34 断言通过**，覆盖分页数量/末页/搜索、六区块默认工厂、保存与锁定 409、提交轮次、区块批注、退回、已处理、重提、发布、静态 HTML（含容器断点与主题属性）、数据包 schema/顺序/卡片/主题、队列与重置。
- `node scripts/ui-check.mjs`（无头 Chrome 1440×900 + 390×844）：**19 个 UI 步骤全部通过**，关键测量：桌面药材列数 4 / 平板 2 / 手机 1；手机导语 `scrollWidth-clientWidth=0`；暗色内容背景 `rgb(20,18,12)`；批注定位时编排卡与预览区块均出现高亮；截图见 `ui-shots/01…19`。

## 八、说明

- 素材中的中医理论与养生建议依据传统典籍辑录，仅用于馆方宣教内容编排演示，**不构成诊疗建议**；正式上线前应由专业医师/编审复核。
- 模拟服务数据持久化在 `server/runtime/db.json`，发布产物在 `server/output/`，均已 gitignore；删除后重启会重新播种。
- 本项目未引入 UI 组件库与外部字体/图片资源，所有视觉（印章字、药材字形、图标）均为 CSS / 内联 SVG，离线可用。
