// 中医药博物馆 AR 识药导览 —— 本地模拟接口服务
// 启动：npm start（根目录或 server 目录均可），默认 http://localhost:3001
// 同时托管 web/dist 生产构建与 /media 音频/模型文件。
import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { loadDb, saveDb, appendEvent, readEvents, PATHS } from './store.mjs'
import { ensureSeedAudio, MEDIA_DIR, DATA_DIR } from './audio-seed.mjs'
import { aggregateProgress, summarizeCaseProgress, decorateRecords } from './stats.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..', '..')
const WEB_DIST = path.join(ROOT, 'web', 'dist')
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads')
const PORT = Number(process.env.PORT || 3001)
const CHUNK_LIMIT = 20 * 1024 * 1024

const app = express()
app.disable('x-powered-by')

// 极简 CORS（开发期直连/冒烟脚本方便；vite 代理时同源不受影响）
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Device-Id, X-Simulate-Error')
  if (req.method === 'OPTIONS') return res.sendStatus(204)
  next()
})
app.use(express.json({ limit: '4mb' }))

// ---------- 启动：载入/播种数据库，确保种子音频并回写真实时长 ----------
const db = loadDb()
try {
  const durations = await ensureSeedAudio(db.cases)
  let changed = false
  for (const c of db.cases) {
    for (const s of c.segments) {
      const d = durations.get(`${c.id}:${s.id}`)
      if (d && Math.abs(d - (s.duration || 0)) > 0.3) { s.duration = d; changed = true }
    }
  }
  if (changed) saveDb()
} catch (err) {
  console.warn('[boot] 种子音频检查失败（不影响服务）：', err.message)
}

// ---------- 工具 ----------
function caseSummary(c, progressMap) {
  const segCount = c.segments.length
  const durationSec = Math.round(c.segments.reduce((n, s) => n + (s.duration || 0), 0))
  const p = progressMap ? summarizeCaseProgress(c, progressMap) : null
  return {
    id: c.id, name: c.name, pinyin: c.pinyin, latin: c.latin,
    hallId: c.hallId, zoneId: c.zoneId, dynasty: c.dynasty,
    modelKind: c.modelKind, modelUrl: c.modelUrl || null,
    coverTone: c.coverTone, tagline: c.tagline, summary: c.summary,
    effects: c.effects || [], segCount, durationSec,
    version: c.version || 1, updatedAt: c.updatedAt,
    progress: p
  }
}

function getCaseOr404(id, res) {
  const c = db.cases.find((x) => x.id === id)
  if (!c) { res.status(404).json({ error: 'CASE_NOT_FOUND', message: `展柜 ${id} 不存在` }); return null }
  return c
}

// ---------- 基础 ----------
app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'tcm-museum-ar-mock', time: Date.now(), cases: db.cases.length })
})

app.get('/api/meta', (req, res) => {
  const hallCounts = {}
  const zoneCounts = {}
  for (const c of db.cases) {
    hallCounts[c.hallId] = (hallCounts[c.hallId] || 0) + 1
    zoneCounts[c.zoneId] = (zoneCounts[c.zoneId] || 0) + 1
  }
  res.json({
    serverTime: Date.now(),
    halls: db.halls,
    zones: db.zones,
    hallCounts,
    zoneCounts,
    caseCount: db.cases.length,
    segmentCount: db.cases.reduce((n, c) => n + c.segments.length, 0)
  })
})

// ---------- 展柜列表（按展厅/主题筛选 + 分页 + 设备进度） ----------
app.get('/api/cases', (req, res) => {
  const { hallId, zoneId, q } = req.query
  const page = Math.max(1, Number(req.query.page) || 1)
  const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize) || 6))
  const deviceId = req.header('X-Device-Id') || req.query.deviceId || null

  let list = db.cases.slice()
  if (hallId) list = list.filter((c) => c.hallId === hallId)
  if (zoneId) list = list.filter((c) => c.zoneId === zoneId)
  if (q && String(q).trim()) {
    const kw = String(q).trim().toLowerCase()
    list = list.filter((c) =>
      [c.name, c.pinyin, c.latin, c.tagline, c.summary, ...(c.effects || [])]
        .join(' ')
        .toLowerCase()
        .includes(kw)
    )
  }

  const agg = deviceId ? aggregateProgress(readEvents(5000), deviceId) : null
  const total = list.length
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const items = list.slice((page - 1) * pageSize, page * pageSize).map((c) => caseSummary(c, agg))

  res.json({ items, page, pageSize, total, totalPages, hasMore: page < totalPages })
})

// ---------- 展柜详情 ----------
app.get('/api/cases/:id', (req, res) => {
  const c = getCaseOr404(req.params.id, res)
  if (!c) return
  res.json(c)
})

// ---------- 增量同步（参观者轮询维护端改动） ----------
app.get('/api/sync', (req, res) => {
  const since = Number(req.query.since) || 0
  const changes = db.cases
    .filter((c) => (c.updatedAt || 0) > since)
    .map((c) => ({ id: c.id, updatedAt: c.updatedAt, version: c.version || 1 }))
  res.json({ serverTime: Date.now(), latestUpdatedAt: Math.max(0, ...db.cases.map((c) => c.updatedAt || 0)), changes })
})

// ---------- 讲解员维护：更新展柜（换模型 / 重录讲解 / 文案） ----------
const ADMIN_FIELDS = ['name', 'pinyin', 'latin', 'dynasty', 'modelKind', 'modelUrl', 'coverTone',
  'tagline', 'summary', 'nature', 'meridian', 'description']
app.put('/api/cases/:id', (req, res) => {
  const c = getCaseOr404(req.params.id, res)
  if (!c) return
  const body = req.body || {}
  for (const f of ADMIN_FIELDS) {
    if (body[f] !== undefined) c[f] = body[f]
  }
  if (Array.isArray(body.effects)) c.effects = body.effects.filter(Boolean).map(String)
  if (Array.isArray(body.annotations)) c.annotations = body.annotations
  if (Array.isArray(body.segments)) {
    c.segments = body.segments.map((s, i) => ({
      id: String(s.id || `${c.id}-s${i + 1}`),
      title: String(s.title || `第 ${i + 1} 段`),
      annotationId: String(s.annotationId || ''),
      duration: Number(s.duration) || 0,
      script: String(s.script || ''),
      audioUrl: String(s.audioUrl || '')
    }))
  }
  c.version = (c.version || 1) + 1
  c.updatedAt = Date.now()
  saveDb()
  console.log(`[admin] 展柜 ${c.id} 已更新到 v${c.version}（${new Date(c.updatedAt).toLocaleString()}）`)
  res.json({ ok: true, case: c })
})

// ---------- 行为事件上报（收听进度 / 打卡 / 识别结果） ----------
app.post('/api/events', (req, res) => {
  const body = req.body || {}
  const deviceId = String(body.deviceId || req.header('X-Device-Id') || '').slice(0, 64)
  if (!deviceId) return res.status(400).json({ error: 'DEVICE_ID_REQUIRED' })
  const events = Array.isArray(body.events) ? body.events : [body]
  let accepted = 0
  for (const e of events) {
    if (!e || !e.type) continue
    const rec = {
      ...e,
      deviceId,
      device: e.device || body.device || null,
      ts: Number(e.ts) || Date.now(),
      serverTs: Date.now()
    }
    appendEvent(rec)
    accepted++
    // 打卡事件也可直接走 checkin 类型
  }
  res.json({ ok: true, accepted })
})

// ---------- 某设备的收听/打卡进度（展馆页用） ----------
app.get('/api/progress', (req, res) => {
  const deviceId = req.header('X-Device-Id') || req.query.deviceId
  if (!deviceId) return res.json({ deviceId: null, checkins: {}, cases: {} })
  const agg = aggregateProgress(readEvents(8000), String(deviceId))
  const cases = {}
  for (const c of db.cases) cases[c.id] = summarizeCaseProgress(c, agg)
  res.json({ deviceId, checkins: agg.checkins, cases, detail: agg.cases })
})

// ---------- 管理员：收听记录（哪台设备、何时、听了哪段） ----------
app.get('/api/records', (req, res) => {
  const deviceId = req.query.deviceId
  let events = readEvents(2000)
  if (deviceId) events = events.filter((e) => e.deviceId === deviceId)
  const records = decorateRecords(events, db.cases).filter((e) => e.type === 'listen' || e.type === 'checkin' || e.type === 'recognize')
  res.json({ items: records.slice(0, 500), total: records.length })
})

// ---------- 分块上传（断点续传） ----------
function uploadDir(uploadId) { return path.join(UPLOAD_DIR, uploadId) }
function metaFile(uploadId) { return path.join(uploadDir(uploadId), 'meta.json') }

app.post('/api/uploads/init', (req, res) => {
  const { filename, size, chunkSize, kind } = req.body || {}
  if (!filename || !size) return res.status(400).json({ error: 'BAD_REQUEST', message: 'filename/size 必填' })
  const uploadId = crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex')
  const cs = Math.min(5 * 1024 * 1024, Math.max(64 * 1024, Number(chunkSize) || 512 * 1024))
  const totalChunks = Math.ceil(Number(size) / cs)
  const dir = uploadDir(uploadId)
  fs.mkdirSync(dir, { recursive: true })
  const meta = {
    uploadId, filename: String(filename), size: Number(size), chunkSize: cs, totalChunks,
    kind: ['audio', 'model', 'other'].includes(kind) ? kind : 'other',
    createdAt: Date.now()
  }
  fs.writeFileSync(metaFile(uploadId), JSON.stringify(meta, null, 2))
  res.json({ uploadId, chunkSize: cs, totalChunks, received: [] })
})

app.get('/api/uploads/:uploadId/status', (req, res) => {
  const mf = metaFile(req.params.uploadId)
  if (!fs.existsSync(mf)) return res.status(404).json({ error: 'UPLOAD_NOT_FOUND' })
  const meta = JSON.parse(fs.readFileSync(mf, 'utf8'))
  const dir = uploadDir(req.params.uploadId)
  const received = []
  for (let i = 0; i < meta.totalChunks; i++) {
    if (fs.existsSync(path.join(dir, `${i}.part`))) received.push(i)
  }
  res.json({ ...meta, received })
})

app.put('/api/uploads/:uploadId/chunks/:index', express.raw({ type: 'application/octet-stream', limit: CHUNK_LIMIT }), (req, res) => {
  const { uploadId, index } = req.params
  const mf = metaFile(uploadId)
  if (!fs.existsSync(mf)) return res.status(404).json({ error: 'UPLOAD_NOT_FOUND' })
  const meta = JSON.parse(fs.readFileSync(mf, 'utf8'))
  const idx = Number(index)
  if (!Number.isInteger(idx) || idx < 0 || idx >= meta.totalChunks) return res.status(400).json({ error: 'BAD_CHUNK_INDEX' })
  // 演示用故障注入：请求头 X-Simulate-Error: 1 时返回 500 且不落盘（客户端据此演示断点续传）
  if (req.header('x-simulate-error') === '1') {
    return res.status(500).json({ error: 'SIMULATED_NETWORK_ERROR', message: '模拟网络中断' })
  }
  const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || [])
  fs.writeFileSync(path.join(uploadDir(uploadId), `${idx}.part`), buf)
  res.json({ ok: true, index: idx, bytes: buf.length })
})

app.post('/api/uploads/:uploadId/complete', (req, res) => {
  const { uploadId } = req.params
  const mf = metaFile(uploadId)
  if (!fs.existsSync(mf)) return res.status(404).json({ error: 'UPLOAD_NOT_FOUND' })
  const meta = JSON.parse(fs.readFileSync(mf, 'utf8'))
  const dir = uploadDir(uploadId)
  const missing = []
  for (let i = 0; i < meta.totalChunks; i++) {
    if (!fs.existsSync(path.join(dir, `${i}.part`))) missing.push(i)
  }
  if (missing.length) return res.status(409).json({ error: 'CHUNKS_MISSING', missing })

  const ext = path.extname(meta.filename) || (meta.kind === 'audio' ? '.webm' : '.bin')
  const safeBase = path.basename(meta.filename, ext).replace(/[^\w一-龥-]+/g, '_').slice(0, 40) || 'file'
  const outDir = path.join(MEDIA_DIR, meta.kind === 'model' ? 'models' : meta.kind === 'audio' ? 'recordings' : 'uploads')
  fs.mkdirSync(outDir, { recursive: true })
  const outName = `${Date.now()}_${safeBase}${ext}`
  const outPath = path.join(outDir, outName)
  const write = fs.createWriteStream(outPath)
  for (let i = 0; i < meta.totalChunks; i++) {
    const part = fs.readFileSync(path.join(dir, `${i}.part`))
    write.write(part)
  }
  write.end(() => {
    // 清理分片
    try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* ignore */ }
    const url = `/media/${path.relative(MEDIA_DIR, outPath).split(path.sep).join('/')}`
    console.log(`[upload] 完成 ${meta.filename} -> ${url} (${meta.size} bytes)`)
    res.json({ ok: true, url, filename: meta.filename, size: fs.statSync(outPath).size })
  })
  write.on('error', (err) => res.status(500).json({ error: 'ASSEMBLE_FAILED', message: err.message }))
})

// ---------- 静态媒体与生产构建 ----------
app.use('/media', express.static(MEDIA_DIR, { acceptRanges: true, maxAge: '1h' }))

if (fs.existsSync(path.join(WEB_DIST, 'index.html'))) {
  app.use(express.static(WEB_DIST, { maxAge: '1h' }))
  app.get(/^\/(?!api|media).*/, (req, res) => res.sendFile(path.join(WEB_DIST, 'index.html')))
}

// ---------- 错误处理 ----------
app.use((err, req, res, next) => {
  console.error('[server error]', err)
  if (res.headersSent) return next(err)
  res.status(500).json({ error: 'INTERNAL', message: err.message })
})

app.listen(PORT, '0.0.0.0', () => {
  console.log('────────────────────────────────────────────────')
  console.log('  本草镜 AR 导览 · 本地模拟接口服务已启动')
  console.log(`  API:    http://localhost:${PORT}/api/health`)
  console.log(`  展柜数: ${db.cases.length} · 音频段: ${db.cases.reduce((n, c) => n + c.segments.length, 0)}`)
  if (fs.existsSync(path.join(WEB_DIST, 'index.html'))) {
    console.log(`  参观者端(生产构建): http://localhost:${PORT}/`)
  } else {
    console.log('  前端开发: 在 web 目录运行 npm run dev（Vite 5173 已配置代理）')
  }
  console.log('────────────────────────────────────────────────')
})
