// 种子数据：重置 SQLite 并生成一批可演示的数据（确定性伪随机，可重复执行）
import { db, NODE_TYPES, NODE_CAPACITY } from './db.js'
import { addDays, today, d, recalcSchedule } from './engine.js'
import { nanoid } from 'nanoid'

function mulberry32(seed) {
  return function () {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = mulberry32(20261205)
const pick = (arr) => arr[Math.floor(rand() * arr.length)]
const rint = (a, b) => a + Math.floor(rand() * (b - a + 1))
const dayOrd = (s) => Math.round(new Date(s).getTime() / 86400000)

const REGIONS = ['华东', '华北', '华南', '西北', '西南', '东北']
const PV_PREFIX = ['晨曦', '金辉', '日照', '骄阳', '清源', '瑞光', '耀能', '沐光']
const WIND_PREFIX = ['驭风', '凌云', '听涛', '追风', '长风', '瀚海', '朔风', '擎风']
const NAMES = ['张伟', '李娜', '王强', '赵敏', '陈杰', '刘洋', '周婷', '吴昊', '郑爽', '孙磊', '马芳', '朱军', '何静', '高峰', '林琳', '罗斌']

db.exec('DELETE FROM audit_logs; DELETE FROM task_dependencies; DELETE FROM tasks; DELETE FROM settlement_data; DELETE FROM stations; DELETE FROM specialists; DELETE FROM batches;')

// ---- 专员 ----
const specialists = NAMES.map((name, i) => ({
  id: `u${i + 1}`,
  name,
  role: i < 2 ? '高级结算专员' : '结算专员',
}))
const insSpec = db.prepare('INSERT INTO specialists (id, name, role) VALUES (?,?,?)')
for (const s of specialists) insSpec.run(s.id, s.name, s.role)

// ---- 电站 ----
const stations = []
const usedNames = new Set()
for (let i = 0; i < 60; i++) {
  const isWind = i % 3 === 2
  const prefix = pick(isWind ? WIND_PREFIX : PV_PREFIX)
  let name = `${prefix}${isWind ? '风电场' : '光伏电站'}${String(i + 1).padStart(2, '0')}`
  while (usedNames.has(name)) name = `${name}-${rint(1, 9)}`
  usedNames.add(name)
  stations.push({
    id: `st${String(i + 1).padStart(3, '0')}`,
    name,
    type: isWind ? '风电' : '光伏',
    region: pick(REGIONS),
    capacity_mw: rint(20, 300),
    tariff: Math.round((0.28 + rand() * 0.22) * 1000) / 1000,
  })
}
const insSt = db.prepare('INSERT INTO stations (id,name,type,region,capacity_mw,tariff) VALUES (?,?,?,?,?,?)')
for (const s of stations) insSt.run(s.id, s.name, s.type, s.region, s.capacity_mw, s.tariff)

// ---- 批次：上月已结 + 当月在办 ----
const batches = [
  { id: 'B202611', name: '2026年11月结算批次', month: '2026-11', status: 'settled' },
  { id: 'B202612', name: '2026年12月结算批次', month: '2026-12', status: 'draft' },
]
const insBatch = db.prepare('INSERT INTO batches (id,name,month,status) VALUES (?,?,?,?)')
for (const b of batches) insBatch.run(b.id, b.name, b.month, b.status)

// ---- 任务 ----
const insTask = db.prepare(
  `INSERT INTO tasks (id,batch_id,station_id,node_type,assignee_id,start_date,end_date,status,row_index)
   VALUES (?,?,?,?,?,?,?,?,?)`
)
const insDep = db.prepare('INSERT INTO task_dependencies (task_id, depends_on_id) VALUES (?,?)')
const insData = db.prepare(
  `INSERT INTO settlement_data (id,batch_id,station_id,declared_mwh,settled_mwh,deviation_fee)
   VALUES (?,?,?,?,?,?)`
)
const insAudit = db.prepare(
  `INSERT INTO audit_logs (task_id,operator_id,operator_name,action,changed_at,detail,before_json,after_json)
   VALUES (?,?,?,?,?,?,?,?)`
)

function buildBatch(batch, stationList, baseDate, allDone) {
  // ---- 第一遍：按电站行生成全部任务的日期、依赖、状态（不派专员）----
  const pending = []
  stationList.forEach((st, row) => {
    let prevId = null
    let cursor = addDays(baseDate, rint(0, allDone ? 10 : 55))
    for (let n = 0; n < NODE_TYPES.length; n++) {
      const node = NODE_TYPES[n]
      const span = node.duration + (rand() < 0.4 ? 1 : 0)
      const start = cursor
      const end = addDays(start, span - 1)
      const id = `t_${batch.id}_${st.id}_${node.key}`
      const status = allDone ? 'done' : n === 0 ? pick(['done', 'done', 'doing', 'pending']) : 'pending'
      pending.push({ id, st, row, node, start, end, status, prevId })
      prevId = id
      cursor = addDays(end, rint(0, 1)) // 下节点紧接或隔 1 天
    }

    // ---- 结算数据：制造缺失回填与三列不一致 ----
    const cap = st.capacity_mw
    const declared = Math.round(cap * 30 * (0.12 + rand() * 0.06) * 10) / 10 // 万kWh
    const settled = Math.round(declared * (1 + (rand() - 0.45) * 0.08) * 10) / 10
    const deviation = Math.round((settled - declared) * st.tariff * 10000) / 10
    if (allDone) {
      insData.run(nanoid(), batch.id, st.id, declared, settled, deviation)
    } else {
      // 当月批次：约 15% 电站申报电量未回填
      const missingDeclared = rand() < 0.15
      insData.run(
        nanoid(),
        batch.id,
        st.id,
        missingDeclared ? null : declared,
        rand() < 0.3 ? null : settled,   // 部分核对尚未完成
        rand() < 0.5 ? null : deviation
      )
    }
  })

  // ---- 第二遍：区间分区派单（按开始时间排序，复用最早空闲的专员）----
  // 最小堆按“最后任务结束序”排序；开始时间有序，堆顶即最早可用者，
  // 堆顶都未空闲则全员占用（窗口足够宽时不会发生），取负载最低者兜底。
  const endOrd = new Map(specialists.map((s) => [s.id, -Infinity]))
  const load = new Map(specialists.map((s) => [s.id, 0]))
  const assignment = new Map()
  const ordered = [...pending].sort((a, b) =>
    a.start < b.start ? -1 : a.start > b.start ? 1 : (a.end < b.end ? -1 : 1))
  for (const t of ordered) {
    const so = dayOrd(t.start), eo = dayOrd(t.end)
    // 合法条件：专员最后任务结束日 < 新任务开始日（首尾相接允许，同日才冲突）
    const free = specialists.filter((s) => endOrd.get(s.id) < so)
    const pool = free.length
      ? free.sort((a, b) => load.get(a.id) - load.get(b.id))
      : specialists.sort((a, b) => load.get(a.id) - load.get(b.id)) // 兜底
    const assignee = pool[0]
    endOrd.set(assignee.id, eo)
    load.set(assignee.id, load.get(assignee.id) + 1)
    assignment.set(t.id, assignee.id)
  }

  // ---- 落库（保持电站行序）----
  for (const t of pending) {
    insTask.run(t.id, batch.id, t.st.id, t.node.key, assignment.get(t.id), t.start, t.end, t.status, t.row)
    if (t.prevId) insDep.run(t.id, t.prevId)
  }
}

buildBatch(batches[0], stations.slice(0, 15), '2026-11-02', true)
buildBatch(batches[1], stations, '2026-12-01', false)

// ---- 故意植入演示用冲突 ----
{
  const upd = db.prepare('UPDATE tasks SET assignee_id=?, start_date=?, end_date=? WHERE id=?')
  // 1) 专员冲突：4 对任务，同专员 + 重叠时段
  const overlapPairs = [
    ['st003', 'st004', 'declaration', 'u1'],
    ['st010', 'st011', 'meter_check', 'u3'],
    ['st020', 'st021', 'deviation_review', 'u5'],
    ['st033', 'st034', 'payment_confirm', 'u2'],
  ]
  for (const [a, b, node, uid] of overlapPairs) {
    const t = db.prepare(`SELECT * FROM tasks WHERE station_id=? AND node_type=? AND batch_id='B202612'`).get(a, node)
    const t2 = db.prepare(`SELECT * FROM tasks WHERE station_id=? AND node_type=? AND batch_id='B202612'`).get(b, node)
    if (t && t2) upd.run(uid, t.start_date, t.end_date, t.id)
    if (t && t2) upd.run(uid, t.start_date, t.end_date, t2.id)
  }
  // 2) 批次容量冲突：5 个申报任务挤到同一 2 天窗口（容量 4）
  const crowded = ['st041', 'st042', 'st043', 'st044', 'st045']
  for (const sid of crowded) {
    const t = db.prepare(`SELECT * FROM tasks WHERE station_id=? AND node_type='declaration' AND batch_id='B202612'`).get(sid)
    if (t) upd.run(t.assignee_id, '2026-12-08', '2026-12-09', t.id)
  }
}

// 注入冲突后统一做一次依赖级联修正，保证不存在违反依赖约束的倒挂
{
  const all = db.prepare('SELECT * FROM tasks').all()
  const deps = db.prepare('SELECT task_id, depends_on_id FROM task_dependencies').all()
  const changed = recalcSchedule(all, deps)
  const upd = db.prepare('UPDATE tasks SET start_date=?, end_date=? WHERE id=?')
  for (const [tid, dates] of changed) upd.run(dates.start_date, dates.end_date, tid)
}

// 级联顺延会改变日期、破坏此前的无冲突着色：对未被“植入冲突”锁定的任务重新着色
{
  const locked = new Set()
  for (const [a, b, node] of [
    ['st003', 'st004', 'declaration'], ['st010', 'st011', 'meter_check'],
    ['st020', 'st021', 'deviation_review'], ['st033', 'st034', 'payment_confirm'],
  ]) {
    for (const sid of [a, b]) {
      const t = db.prepare(`SELECT id FROM tasks WHERE station_id=? AND node_type=? AND batch_id='B202612'`).get(sid, node)
      if (t) locked.add(t.id)
    }
  }
  const tasks = db.prepare(`SELECT * FROM tasks WHERE batch_id='B202612' ORDER BY start_date, end_date`).all()
  const endOrd = new Map(specialists.map((s) => [s.id, -Infinity]))
  const load = new Map(specialists.map((s) => [s.id, 0]))
  const updAssignee = db.prepare('UPDATE tasks SET assignee_id=? WHERE id=?')
  for (const t of tasks) {
    if (locked.has(t.id)) { // 锁定任务：登记占用，不参与重着色
      endOrd.set(t.assignee_id, dayOrd(t.end_date))
      load.set(t.assignee_id, load.get(t.assignee_id) + 1)
      continue
    }
    const so = dayOrd(t.start_date)
    const free = specialists.filter((s) => endOrd.get(s.id) < so)
    const pool = free.length ? free : specialists
    const assignee = pool.sort((a, b) => load.get(a.id) - load.get(b.id))[0]
    endOrd.set(assignee.id, dayOrd(t.end_date))
    load.set(assignee.id, load.get(assignee.id) + 1)
    if (assignee.id !== t.assignee_id) updAssignee.run(assignee.id, t.id)
  }
}

// 两条跨电站依赖，演示跨行动线
{
  const t1 = db.prepare(`SELECT id FROM tasks WHERE station_id=? AND node_type='declaration'`).all('st007')[0]
  const t2 = db.prepare(`SELECT id FROM tasks WHERE station_id=? AND node_type='meter_check'`).all('st008')[0]
  if (t1 && t2) insDep.run(t2.id, t1.id)
}

// ---- 示例审计日志 ----
{
  const sample = db.prepare(`SELECT * FROM tasks WHERE batch_id='B202612' LIMIT 3`).all()
  for (let i = 0; i < sample.length; i++) {
    const t = sample[i]
    const op = specialists[i % specialists.length]
    const hour = String(9 + i).padStart(2, '0')
    insAudit.run(
      t.id, op.id, op.name, 'reschedule',
      `${today()}T${hour}:12:00.000Z`,
      JSON.stringify({ reason: '电站侧资料延迟，整体顺延' }),
      JSON.stringify({ start_date: t.start_date, end_date: t.end_date }),
      JSON.stringify({ start_date: addDays(t.start_date, 1), end_date: addDays(t.end_date, 1) })
    )
  }
  insAudit.run(
    null, specialists[0].id, specialists[0].name, 'dependency_add',
    `${today()}T10:02:00.000Z`,
    JSON.stringify({ note: '新增跨电站依赖：st008 电量核对 依赖 st007 申报填报' }),
    null, null
  )
}

const counts = {
  stations: db.prepare('SELECT COUNT(*) c FROM stations').get().c,
  tasks: db.prepare('SELECT COUNT(*) c FROM tasks').get().c,
  deps: db.prepare('SELECT COUNT(*) c FROM task_dependencies').get().c,
  data: db.prepare('SELECT COUNT(*) c FROM settlement_data').get().c,
  missing: db.prepare(`SELECT COUNT(*) c FROM settlement_data WHERE batch_id='B202612' AND declared_mwh IS NULL`).get().c,
}
console.log('种子数据已生成:', counts)
