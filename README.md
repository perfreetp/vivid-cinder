# 本草镜 · 中医药博物馆 AR 识药导览

面向中医药博物馆展厅的 AR 识药导览应用：参观者在展馆页选择药材展柜 → 点击识别进入 AR 页（相机画面叠加 + 三维药材模型 + 跟随信息卡 + 分段讲解标注联动）；讲解员在维护台更换模型、重录讲解，改动实时同步到参观者端；所有收听/打卡/识别行为按设备记录。

- 前端：React 18 + Vite 5 + Three.js 0.169（原生 Three 场景，无 react-three-fiber 依赖）
- 服务端：Node.js + Express 4，本地模拟接口 + JSON/JSONL 文件持久化 + 分块断点续传上传
- 种子内容：2 个展厅、4 个主题分区、**21 个药材展柜**、**64 段**中文讲解音频（Windows 中文 TTS 合成，缺失时自动回退为合成五声音阶音频）
- 已用 Playwright + 系统 Chrome（SwiftShader WebGL）完成 31 项端到端验证，全部通过

## 快速开始

```bash
# 1. 安装依赖（npm workspaces：根目录一次安装 server + web）
npm install

# 2. 构建参观者端（产出 web/dist，由模拟服务同源托管）
npm run build

# 3. 启动本地模拟接口服务（同时托管构建产物与 /media 音视频）
npm start
# → 打开 http://localhost:3001
```

开发模式（前端热更新 + API 代理）：

```bash
npm run dev
# → 前端 http://localhost:5173 （/api、/media 代理到 3001；脚本会同时拉起服务端）
```

接口冒烟测试（先启动 `npm start`，另开终端）：

```bash
npm run smoke
```

> 首次启动服务时，若 `server/data/media/seed/` 下缺少讲解 WAV，会自动调用 Windows PowerShell + System.Speech 中文语音（Huihui/Kangkang）逐段合成；非 Windows 或无中文语音时自动生成轻柔的五声音阶占位音频。

## 路由

| 地址 | 页面 |
| --- | --- |
| `#/` | 展馆页：展厅/主题分区、搜索、分页加载、收听进度与打卡标记 |
| `#/ar/<caseId>` | AR 识药页：相机叠加、识别模拟、三维模型、标注点、信息卡、分段讲解播放器 |
| `#/admin` | 讲解员维护台：展柜编辑、换模型、GLB 上传、分段重录/上传、收听记录 |

## 评审演示路径（建议）

1. **展馆页**：一号展厅有 13 个展柜，每页 6 个，点「加载更多」分页；切换二号厅/主题筛选/搜索；卡片显示分段讲解数、收听进度条与「打卡」印章。
2. **AR 识别**：点任意展柜 → 自动扫描识别（默认角度 40° 成功）→ 相机画面（无摄像头时自动使用博物馆展柜模拟取景）上叠加程序化三维药材模型、4 个标注点与跟随模型的标签卡。
3. **模型交互**：单指/鼠标拖动旋转、滚轮/双指缩放；拖拽后自动旋转停止；视角按展柜记忆，再次进入恢复。
4. **信息卡**：卡片随模型投影位置移动并自动避让；点「详情」展开**性味、归经、功效标签与药材介绍**。
5. **分段讲解**：点播放，讲解按时间轴分段连续播放；当前段绑定的标注点脉冲高亮、进度环跟随；可点章节胶囊或模型标注点跳转；进度按设备上报。
6. **识别失败与重试**：点右上角「重新识别」→ 把「摆放角度」滑块拖到红色区（如 82°）→ 开始识别 → 出现「识别失败，请换个角度重试」面板（含机型/角度/光线建议）；点「调整角度重试」拖回绿色区（25°–60°）→ 识别成功，**相机视角与播放状态保持不变**。
7. **返回展馆**：该展柜出现打卡印章与收听进度；已听完所有分段显示「讲解已完成」。
8. **讲解员维护台**（`#/admin`）：左侧选展柜 → 右侧可改文案/性味归经功效；模型区可切换 21 种内置程序化模型（带实时 Three 预览，可拖动）或上传 `.glb`；每段讲解可麦克风录制（MediaRecorder）或上传音频文件。
9. **断点续传**：上传控件勾选「模拟一次网络中断」后选文件 → 下一分块被服务端注入 500，界面显示已传分块与「从断点继续」→ 点击后查询服务端断点、只传缺失分块、合并完成（`npm run smoke` 对该链路有自动化断言）。
10. **同步与记录**：维护台点「保存并同步到参观者端」（版本号 +1），展馆页 6 秒轮询增量更新、已打开的 AR 页 7 秒轮询热更新；「收听记录」页展示**哪台设备（设备号+机型）在什么时间收听/打卡/识别了哪个展柜的哪一段**，5 秒自动刷新。

## 目录结构

```
.
├── package.json              # npm workspaces 根脚本（build/start/dev/smoke）
├── scripts/dev.mjs           # 并行启动 server(3001) + vite(5173)
├── server/
│   ├── package.json
│   ├── src/
│   │   ├── index.mjs         # Express：展柜分页/详情、PUT 维护、sync 增量、
│   │   │                     #   events/progress/records、分块上传 init/status/chunk/complete、静态托管
│   │   ├── seed-data.mjs     # 2 展厅 / 4 分区 / 21 展柜 / 64 段讲解文案与锚点 id
│   │   ├── audio-seed.mjs    # TTS 种子音频生成 + WAV 时长读取 + 合成回退
│   │   ├── store.mjs         # db.json 原子写入 + events.jsonl 追加
│   │   └── stats.mjs         # 设备进度聚合、记录装饰
│   └── scripts/
│       ├── gen-seed-audio.ps1# Windows SAPI 中文 TTS 批量合成
│       ├── gen-audio.mjs     # 手动生成种子音频
│       └── smoke.mjs         # 23 项接口冒烟（含断点续传）
└── web/
    ├── vite.config.js        # /api、/media 代理到 3001；构建到 dist
    ├── index.html
    └── src/
        ├── main.jsx / App.jsx# 入口 + hash 路由
        ├── styles.css        # 博物馆设计系统（宣纸/朱砂/青铜/本草绿 + AR 深色层）
        ├── lib/
        │   ├── client.js     # 设备指纹、API 客户端、事件批量上报/Beacon、视角记忆
        │   ├── uploader.js   # 分块上传器（断点查询/续传/故障注入/进度）
        │   └── router.js
        ├── three/
        │   ├── herbModels.js # 21 种程序化药材模型工厂 + 标注锚点定义
        │   └── ARScene.js    # 渲染器/灯光/阴影/OrbitControls/GLB 加载/锚点投影/光环/释放
        └── components/
            ├── HallPage.jsx      # 展馆页
            ├── ARPage.jsx        # AR 识别 + 相机叠加 + 播放器
            ├── AdminPage.jsx     # 维护台 + 记录
            ├── UploadWidgets.jsx # ChunkedUpload + 录音音频字段
            └── HerbGlyph.jsx     # 21 种 SVG 封面意象
```

## 主要模拟接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/meta` | 展厅、主题分区、各区/厅展柜计数 |
| GET | `/api/cases?hallId&zoneId&q&page&pageSize` | 展柜分页列表（每页默认 6），带 `X-Device-Id` 时附设备进度摘要 |
| GET | `/api/cases/:id` | 展柜完整详情（含分段讲解、锚点绑定） |
| PUT | `/api/cases/:id` | 讲解员更新（文案/模型/分段），版本号 +1、`updatedAt` 刷新 |
| GET | `/api/sync?since=` | 增量变更列表，供参观者端轮询同步 |
| POST | `/api/events` | 批量上报 listen/checkin/recognize 事件（含设备信息） |
| GET | `/api/progress?deviceId=` | 某设备的打卡与分段收听进度聚合 |
| GET | `/api/records` | 管理员视角的全设备收听/打卡/识别记录（关联展柜与分段名） |
| POST | `/api/uploads/init` | 初始化分块上传，返回 `uploadId/chunkSize/totalChunks/received` |
| GET | `/api/uploads/:id/status` | 查询已落盘分块（断点） |
| PUT | `/api/uploads/:id/chunks/:i` | 上传单个分块（`X-Simulate-Error: 1` 可注入 500 演示中断） |
| POST | `/api/uploads/:id/complete` | 按序合并为 `/media/...` 文件 |

所有接口均为本地模拟，数据保存在 `server/data/`（`db.json`、`events.jsonl`、`uploads/`、`media/`）；删除 `db.json` 后重启即恢复种子数据，种子音频已生成则直接复用。

## 说明与边界

- **AR 识别为模拟实现**：无真实图像识别；识别置信度由「摆放角度」模型（滑块/演示）驱动，真机上可由陀螺仪与视觉流程接入同一 `runRecognition` 入口。相机通过 `getUserMedia` 获取后置摄像头；无摄像头/无权限（如无头环境）时自动使用 CSS/Canvas 模拟展柜取景，所有 AR 交互仍可完整演示。
- **录音/相机权限**需要安全上下文（`localhost` 或 HTTPS）。
- 程序化模型为风格化示意，药材知识文案仅供科普，不构成用药建议。
