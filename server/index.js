import express from 'express'
import cors from 'cors'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const UPLOAD_DIR = path.join(__dirname, 'uploads')
fs.mkdirSync(UPLOAD_DIR, { recursive: true })

const PORT = 3001
const BUILDINGS = ['A栋', 'B栋', 'C栋', 'D栋', 'E栋', 'F栋', 'G栋', 'H栋']
const DEVICE_TYPES = ['烟感探测器', '手动报警按钮', '室内消防栓', '应急照明灯', '监控摄像头', '门禁控制器', '灭火器', '喷淋头']
const STATUSES = ['正常', '异常', '待核查', '已停用']
const OWNERS = ['张伟', '王芳', '李强', '赵敏', '陈杰', '刘洋', '孙丽', '周涛', '吴静', '郑浩']
const TEAMS = {
  '维保一组': ['A栋', 'B栋'],
  '维保二组': ['C栋', 'D栋'],
  '维保三组': ['E栋', 'F栋'],
  '维保四组': ['G栋', 'H栋'],
}

// 确定性伪随机，保证每次启动数据一致
let seed = 20261205
function rand() {
  seed = (seed * 1103515245 + 12345) % 2147483648
  return seed / 2147483648
}
function pick(arr) {
  return arr[Math.floor(rand() * arr.length)]
}

const rows = []
for (let i = 0; i < 40000; i++) {
  const days = Math.floor(rand() * 330)
  const last = new Date(Date.UTC(2026, 0, 1) + days * 86400000)
  rows.push({
    id: `BW-${String(i + 1).padStart(5, '0')}`,
    building: BUILDINGS[i % 8],
    room: `${1 + Math.floor(rand() * 18)}${String(1 + Math.floor(rand() * 28)).padStart(2, '0')}`,
    deviceType: pick(DEVICE_TYPES),
    owner: pick(OWNERS),
    lastCheckDate: last.toISOString().slice(0, 10),
    status: pick(STATUSES),
    remark: rand() < 0.15 ? pick(['需重点关注', '已报修', '待复核']) : '',
    updatedAt: Date.UTC(2026, 10, 1) + Math.floor(rand() * 30) * 86400000,
    updatedBy: '系统初始化',
    maintChecked: false,
    maintCheckedBy: '',
    maintCheckedAt: null,
    photos: [],
  })
}
const rowMap = new Map(rows.map((r) => [r.id, r]))

const app = express()
app.use(cors())
app.use(express.json({ limit: '25mb' }))

// 断线模拟开关：开启后除管理接口外全部返回 503
let outage = false
app.use((req, res, next) => {
  if (outage && req.path !== '/api/admin/outage') {
    return res.status(503).json({ error: '模拟断线中' })
  }
  next()
})

app.get('/api/health', (req, res) => res.json({ ok: true, time: Date.now() }))
app.get('/api/admin/outage', (req, res) => res.json({ outage }))
app.post('/api/admin/outage', (req, res) => {
  outage = !!(req.body && req.body.on)
  console.log(`[admin] 模拟断线: ${outage ? '开' : '关'}`)
  res.json({ outage })
})

function filterRows(q) {
  let list = rows
  if (q.team) {
    const bs = TEAMS[q.team]
    if (!bs) return []
    list = list.filter((r) => bs.includes(r.building))
  }
  if (q.building) list = list.filter((r) => r.building === q.building)
  if (q.status) list = list.filter((r) => r.status === q.status)
  if (q.dateFrom) list = list.filter((r) => r.lastCheckDate >= q.dateFrom)
  if (q.dateTo) list = list.filter((r) => r.lastCheckDate <= q.dateTo)
  return list
}

// 分页查询（安全员端拉全量、维保方端分页都用它）
app.get('/api/items', (req, res) => {
  const page = Math.max(1, parseInt(req.query.page) || 1)
  const pageSize = Math.min(10000, Math.max(1, parseInt(req.query.pageSize) || 50))
  const list = filterRows(req.query)
  const start = (page - 1) * pageSize
  res.json({ total: list.length, page, pageSize, items: list.slice(start, start + pageSize) })
})

// 安全员批量提交：按 部位编号 + baseUpdatedAt 做乐观锁冲突判断
app.post('/api/items/batch', (req, res) => {
  const { edits = [], operator = '安全员' } = req.body || {}
  const applied = []
  const conflicts = []
  const notFound = []
  const now = Date.now()
  for (const e of edits) {
    const row = rowMap.get(e.id)
    if (!row) {
      notFound.push(e.id)
      continue
    }
    if (row.updatedAt !== e.baseUpdatedAt) {
      conflicts.push({ id: e.id, localChanges: e.changes, serverRow: { ...row } })
      continue
    }
    Object.assign(row, e.changes)
    row.updatedAt = now
    row.updatedBy = operator
    applied.push({ ...row })
  }
  console.log(`[batch] 提交 ${edits.length} 行, 应用 ${applied.length}, 冲突 ${conflicts.length}`)
  res.json({ applied, conflicts, notFound })
})

// 冲突裁决：逐行选择保留本地还是服务器
app.post('/api/items/resolve', (req, res) => {
  const { resolutions = [], operator = '安全员' } = req.body || {}
  const now = Date.now()
  const out = []
  for (const r of resolutions) {
    const row = rowMap.get(r.id)
    if (!row) continue
    if (r.choice === 'local' && r.changes) {
      Object.assign(row, r.changes)
      row.updatedAt = now
      row.updatedBy = operator
    }
    out.push({ ...row })
  }
  res.json({ rows: out })
})

app.get('/api/maintainers', (req, res) => res.json({ teams: Object.keys(TEAMS), map: TEAMS }))

// 维保方核查：只能操作自己负责的楼栋，可带压缩后的现场照片(base64)
app.post('/api/maintainer/check', (req, res) => {
  const { id, team, checked, checkedBy = '维保人员', photo } = req.body || {}
  const row = rowMap.get(id)
  if (!row) return res.status(404).json({ error: '部位不存在' })
  const bs = TEAMS[team]
  if (!bs || !bs.includes(row.building)) {
    return res.status(403).json({ error: '该楼栋不在此维保方负责范围内' })
  }
  const now = Date.now()
  if (typeof checked === 'boolean') {
    row.maintChecked = checked
    if (checked) {
      row.maintCheckedBy = checkedBy
      row.maintCheckedAt = now
      row.lastCheckDate = new Date().toISOString().slice(0, 10)
    }
  }
  if (photo && typeof photo === 'string') {
    const m = photo.match(/^data:image\/(jpeg|png);base64,(.+)$/)
    if (m) {
      const ext = m[1] === 'png' ? 'png' : 'jpg'
      const file = `${id}-${now}.${ext}`
      fs.writeFileSync(path.join(UPLOAD_DIR, file), Buffer.from(m[2], 'base64'))
      row.photos.push({ path: `/api/uploads/${file}`, uploadedBy: checkedBy, uploadedAt: now })
    }
  }
  row.updatedAt = now
  row.updatedBy = checkedBy
  res.json({ row: { ...row } })
})

app.use('/api/uploads', express.static(UPLOAD_DIR))

app.listen(PORT, () => {
  console.log(`模拟接口服务已启动: http://localhost:${PORT}（${rows.length} 行清单数据）`)
})
