import express from 'express'
import { db, NODE_TYPES, NODE_CAPACITY } from './db.js'
import { detectConflicts, recalcSchedule, durDays, addDays, today } from './engine.js'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const app = express()
app.use(express.json())

// ---- 操作员身份（前端在顶栏切换，请求头携带）----
app.use((req, res, next) => {
  const id = req.header('x-operator-id')
  req.operator = id
    ? db.prepare('SELECT * FROM specialists WHERE id=?').get(id)
    : db.prepare('SELECT * FROM specialists ORDER BY id LIMIT 1').get()
  next()
})

const TASK_SELECT = `
  SELECT t.*, s.name AS station_name, s.type AS station_type, s.region,
         sp.name AS assignee_name, b.name AS batch_name
  FROM tasks t
  JOIN stations s     ON s.id = t.station_id
  JOIN batches b      ON b.id = t.batch_id
  LEFT JOIN specialists sp ON sp.id = t.assignee_id`

const loadTasks = (batchId) =>
  db.prepare(`${TASK_SELECT} ${batchId ? 'WHERE t.batch_id = ?' : ''} ORDER BY t.row_index, t.node_type`).all(
    ...(batchId ? [batchId] : [])
  )
const loadDeps = () => db.prepare('SELECT task_id, depends_on_id FROM task_dependencies').all()

function writeAudit(taskId, action, detail, before, after, operator) {
  db.prepare(
    `INSERT INTO audit_logs (task_id,operator_id,operator_name,action,changed_at,detail,before_json,after_json)
     VALUES (?,?,?,?,?,?,?,?)`
  ).run(
    taskId,
    operator?.id ?? null,
    operator?.name ?? '系统',
    action,
    new Date().toISOString(),
    detail ? JSON.stringify(detail) : null,
    before ? JSON.stringify(before) : null,
    after ? JSON.stringify(after) : null
  )
}

// ================= 基础元数据 =================
app.get('/api/meta', (req, res) => {
  res.json({
    nodeTypes: NODE_TYPES,
    capacity: NODE_CAPACITY,
    specialists: db.prepare('SELECT * FROM specialists ORDER BY id').all(),
    batches: db.prepare('SELECT * FROM batches ORDER BY month DESC').all(),
    stations: db.prepare('SELECT * FROM stations ORDER BY id').all(),
  })
})

// ================= 排程任务 =================
app.get('/api/tasks', (req, res) => {
  const tasks = loadTasks(req.query.batchId)
  const deps = loadDeps()
  const { conflictMap, groups } = detectConflicts(tasks, NODE_CAPACITY)
  res.json({
    tasks,
    dependencies: deps,
    conflicts: tasks
      .filter((t) => conflictMap.has(t.id))
      .map((t) => ({ taskId: t.id, ...conflictMap.get(t.id), items: undefined })),
    conflictGroups: groups,
  })
})

// 拖动 / 拉长：更新目标任务 → 依赖级联重算 → 全部落库并写审计
app.patch('/api/tasks/:id/reschedule', (req, res) => {
  const { start_date, end_date, mode } = req.body // mode: move | resize
  const target = db.prepare('SELECT * FROM tasks WHERE id=?').get(req.params.id)
  if (!target) return res.status(404).json({ error: '任务不存在' })
  if (end_date < start_date) return res.status(400).json({ error: '结束日期不能早于开始日期' })

  const before = { start_date: target.start_date, end_date: target.end_date }
  const all = loadTasks(null)
  const idx = all.findIndex((t) => t.id === target.id)
  all[idx] = { ...all[idx], start_date, end_date }

  const changed = recalcSchedule(all, loadDeps(), [target.id])
  const upd = db.prepare('UPDATE tasks SET start_date=?, end_date=? WHERE id=?')
  upd.run(start_date, end_date, target.id)
  const cascadeList = []
  for (const [tid, dates] of changed) {
    const cur = db.prepare('SELECT * FROM tasks WHERE id=?').get(tid)
    upd.run(dates.start_date, dates.end_date, tid)
    cascadeList.push({ id: tid, ...dates })
    writeAudit(
      tid, 'cascade',
      { reason: `上游任务 ${target.id} ${mode === 'resize' ? '工期调整' : '改期'}，依赖自动顺延`, source: target.id },
      { start_date: cur.start_date, end_date: cur.end_date },
      dates, req.operator
    )
  }
  writeAudit(
    target.id, mode === 'resize' ? 'resize' : 'reschedule',
    { mode }, before, { start_date, end_date }, req.operator
  )

  const tasks = loadTasks(target.batch_id)
  const { conflictMap, groups } = detectConflicts(tasks, NODE_CAPACITY)
  res.json({
    changed: [{ id: target.id, start_date, end_date }, ...cascadeList],
    conflicts: tasks.filter((t) => conflictMap.has(t.id)).map((t) => ({ taskId: t.id, ...conflictMap.get(t.id), items: undefined })),
    conflictGroups: groups,
  })
})

// 改派专员
app.patch('/api/tasks/:id/assignee', (req, res) => {
  const t = db.prepare('SELECT * FROM tasks WHERE id=?').get(req.params.id)
  if (!t) return res.status(404).json({ error: '任务不存在' })
  const before = { assignee_id: t.assignee_id }
  db.prepare('UPDATE tasks SET assignee_id=? WHERE id=?').run(req.body.assignee_id ?? null, t.id)
  writeAudit(t.id, 'reassign', null, before, { assignee_id: req.body.assignee_id ?? null }, req.operator)
  const tasks = loadTasks(t.batch_id)
  const { conflictMap, groups } = detectConflicts(tasks, NODE_CAPACITY)
  res.json({ conflictGroups: groups, conflictTaskIds: [...conflictMap.keys()] })
})

// 状态流转
app.patch('/api/tasks/:id/status', (req, res) => {
  const t = db.prepare('SELECT * FROM tasks WHERE id=?').get(req.params.id)
  if (!t) return res.status(404).json({ error: '任务不存在' })
  db.prepare('UPDATE tasks SET status=? WHERE id=?').run(req.body.status, t.id)
  writeAudit(t.id, 'status_change', null, { status: t.status }, { status: req.body.status }, req.operator)
  res.json({ ok: true })
})

// 依赖管理
app.post('/api/tasks/:id/dependencies', (req, res) => {
  const { dependsOnId } = req.body
  if (dependsOnId === req.params.id) return res.status(400).json({ error: '不能依赖自身' })
  const exists = db.prepare('SELECT 1 FROM task_dependencies WHERE task_id=? AND depends_on_id=?')
    .get(req.params.id, dependsOnId)
  if (exists) return res.status(409).json({ error: '依赖已存在' })

  const all = loadTasks(null)
  const deps = [...loadDeps(), { task_id: req.params.id, depends_on_id: dependsOnId }]
  // 环检测：沿后继边能否回到自身
  const succ = new Map()
  for (const x of deps) {
    if (!succ.has(x.depends_on_id)) succ.set(x.depends_on_id, [])
    succ.get(x.depends_on_id).push(x.task_id)
  }
  const stack = [req.params.id]
  const seen = new Set()
  while (stack.length) {
    const cur = stack.pop()
    if (cur === dependsOnId) return res.status(400).json({ error: '该依赖会形成循环' })
    for (const n of succ.get(cur) || []) if (!seen.has(n)) { seen.add(n); stack.push(n) }
  }

  db.prepare('INSERT INTO task_dependencies (task_id, depends_on_id) VALUES (?,?)')
    .run(req.params.id, dependsOnId)
  writeAudit(req.params.id, 'dependency_add', { dependsOnId }, null, null, req.operator)

  // 全量重算：新增依赖后任务自身及其下游都可能需要顺延
  const changed = recalcSchedule(all, deps)
  const upd = db.prepare('UPDATE tasks SET start_date=?, end_date=? WHERE id=?')
  for (const [tid, dates] of changed) {
    const cur = db.prepare('SELECT start_date, end_date FROM tasks WHERE id=?').get(tid)
    upd.run(dates.start_date, dates.end_date, tid)
    writeAudit(tid, 'cascade', { reason: '新增依赖后自动顺延', source: req.params.id }, cur, dates, req.operator)
  }
  res.json({ ok: true, changed: [...changed.entries()].map(([id, v]) => ({ id, ...v })) })
})

app.delete('/api/tasks/:id/dependencies/:depId', (req, res) => {
  db.prepare('DELETE FROM task_dependencies WHERE task_id=? AND depends_on_id=?')
    .run(req.params.id, req.params.depId)
  writeAudit(req.params.id, 'dependency_remove', { dependsOnId: req.params.depId }, null, null, req.operator)
  res.json({ ok: true })
})

// ================= 批次提交校验（核对环节闸门）=================
app.post('/api/batches/:id/submit', (req, res) => {
  const batch = db.prepare('SELECT * FROM batches WHERE id=?').get(req.params.id)
  if (!batch) return res.status(404).json({ error: '批次不存在' })

  const missing = db.prepare(`
    SELECT s.id AS station_id, s.name AS station_name, s.region, s.type
    FROM stations s
    JOIN tasks t ON t.station_id = s.id AND t.batch_id = ?
    LEFT JOIN settlement_data sd ON sd.station_id = s.id AND sd.batch_id = ?
    WHERE sd.declared_mwh IS NULL
    GROUP BY s.id ORDER BY s.id`).all(batch.id, batch.id)

  writeAudit(null, 'submit_check',
    { batchId: batch.id, passed: missing.length === 0, missingCount: missing.length },
    null, null, req.operator)

  if (missing.length) {
    return res.status(409).json({
      error: `批次申报电量未全部回填，仍有 ${missing.length} 座电站缺失，已拦下本次提交`,
      missing,
    })
  }
  db.prepare("UPDATE batches SET status='submitted' WHERE id=?").run(batch.id)
  res.json({ ok: true, message: '校验通过：申报电量已全部回填，批次已提交至核对环节' })
})

// ================= 结算单明细比对 =================
app.get('/api/batches/:id/settlement', (req, res) => {
  const batch = db.prepare('SELECT * FROM batches WHERE id=?').get(req.params.id)
  if (!batch) return res.status(404).json({ error: '批次不存在' })
  const rows = db.prepare(`
    SELECT sd.id, s.id AS station_id, s.name AS station_name, s.type, s.region,
           s.capacity_mw, s.tariff, sd.declared_mwh, sd.settled_mwh, sd.deviation_fee
    FROM settlement_data sd JOIN stations s ON s.id = sd.station_id
    WHERE sd.batch_id = ? ORDER BY s.id`).all(batch.id)

  const QTY_TOL = 0.05 // 万kWh，电量比对容差
  const FEE_TOL = 100 // 元，电费比对容差
  const result = rows.map((r) => {
    const qtyDiff = r.declared_mwh != null && r.settled_mwh != null
      ? Math.round((r.settled_mwh - r.declared_mwh) * 100) / 100 : null
    // 偏差电费期望值 = (结算-申报)[万kWh] * 10000 * 电价
    const expectedFee = qtyDiff != null
      ? Math.round(qtyDiff * 10000 * r.tariff * 100) / 100 : null
    const feeDiff = r.deviation_fee != null && expectedFee != null
      ? Math.round((r.deviation_fee - expectedFee) * 100) / 100 : null
    return {
      ...r,
      qtyDiff,
      expectedFee,
      feeDiff,
      qtyMismatch: qtyDiff != null && Math.abs(qtyDiff) > QTY_TOL,
      feeMismatch: feeDiff != null && Math.abs(feeDiff) > FEE_TOL,
      incomplete: r.declared_mwh == null || r.settled_mwh == null || r.deviation_fee == null,
    }
  })
  const summary = {
    total: result.length,
    incomplete: result.filter((r) => r.incomplete).length,
    qtyMismatch: result.filter((r) => r.qtyMismatch).length,
    feeMismatch: result.filter((r) => r.feeMismatch).length,
    declaredSum: round(sum(result, 'declared_mwh')),
    settledSum: round(sum(result, 'settled_mwh')),
    deviationFeeSum: round(sum(result, 'deviation_fee')),
  }
  res.json({ batch, rows: result, summary, tolerance: { qty: QTY_TOL, fee: FEE_TOL } })
})

const sum = (arr, k) => arr.reduce((a, r) => a + (r[k] ?? 0), 0)
const round = (n) => Math.round(n * 100) / 100

// ================= 测试辅助（仅冒烟测试使用）=================
app.post('/api/_test/fill-declared', (req, res) => {
  const info = db.prepare(`
    UPDATE settlement_data SET declared_mwh = COALESCE(declared_mwh, 100)
    WHERE batch_id = 'B202612' AND declared_mwh IS NULL`)
    .run()
  res.json({ ok: true, filled: info.changes })
})

// ================= 审计日志 =================
app.get('/api/audit', (req, res) => {
  const { taskId, batchId, limit = 200 } = req.query
  const where = []
  const params = []
  if (taskId) { where.push('a.task_id = ?'); params.push(taskId) }
  if (batchId) { where.push("(a.detail LIKE ? OR a.task_id IN (SELECT id FROM tasks WHERE batch_id=?))"); params.push(`%${batchId}%`, batchId) }
  const sql = `SELECT a.* FROM audit_logs a ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
               ORDER BY a.changed_at DESC LIMIT ?`
  params.push(Number(limit))
  res.json({ logs: db.prepare(sql).all(...params) })
})

// ================= 看板汇总 =================
app.get('/api/dashboard', (req, res) => {
  const batchId = req.query.batchId
  const tasks = loadTasks(batchId ?? 'B202612')
  const { groups } = detectConflicts(tasks, NODE_CAPACITY)
  const byNode = NODE_TYPES.map((n) => ({
    node: n.key, name: n.name,
    total: tasks.filter((t) => t.node_type === n.key).length,
    done: tasks.filter((t) => t.node_type === n.key && t.status === 'done').length,
  }))
  const missing = db.prepare(
    'SELECT COUNT(*) c FROM settlement_data WHERE batch_id=? AND declared_mwh IS NULL').get(batchId ?? 'B202612').c
  const settlement = db.prepare(
    `SELECT COUNT(*) total,
            SUM(CASE WHEN declared_mwh IS NULL OR settled_mwh IS NULL OR deviation_fee IS NULL THEN 1 ELSE 0 END) incomplete
     FROM settlement_data WHERE batch_id=?`).get(batchId ?? 'B202612')
  res.json({
    taskTotal: tasks.length,
    done: tasks.filter((t) => t.status === 'done').length,
    doing: tasks.filter((t) => t.status === 'doing').length,
    conflictGroups: groups.length,
    assigneeConflicts: groups.filter((g) => g.type === 'assignee').length,
    batchConflicts: groups.filter((g) => g.type === 'batch').length,
    missingDeclared: missing,
    byNode,
    settlement,
  })
})

// 生产模式托管前端构建产物
const dist = join(__dirname, '..', 'dist')
if (existsSync(dist)) {
  app.use(express.static(dist))
  app.get('*', (req, res) => res.sendFile(join(dist, 'index.html')))
}

const PORT = process.env.PORT || 33001
app.listen(PORT, () => console.log(`API 服务已启动: http://localhost:${PORT}`))
