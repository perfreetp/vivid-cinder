// 纯日期(YYYY-MM-DD)工具 + 排程引擎：依赖级联重算、冲突检测
import dayjs from 'dayjs'

export const d = (s) => dayjs(s, 'YYYY-MM-DD')
export const fmt = (x) => x.format('YYYY-MM-DD')
export const addDays = (s, n) => fmt(d(s).add(n, 'day'))
export const diffDays = (a, b) => d(b).diff(d(a), 'day')
export const durDays = (start, end) => diffDays(start, end) + 1
export const today = () => fmt(dayjs())

/** 区间重叠：[s1,e1] 与 [s2,e2]（含首尾） */
export function overlap(s1, e1, s2, e2) {
  return !(d(e1).isBefore(d(s2)) || d(e2).isBefore(d(s1)))
}

/**
 * 依赖约束下推：任务最早开始日 = max(前驱 end + 1)
 * 对受影响的任务做拓扑传播，返回 Map<taskId, {start_date, end_date}>（仅含变化项）。
 * tasks: 全量任务数组（含 id/start_date/end_date），deps: [{task_id, depends_on_id}]
 */
export function recalcSchedule(tasks, deps, seedIds = []) {
  const byId = new Map(tasks.map((t) => [t.id, { ...t }]))
  const preds = new Map() // taskId -> 前驱 id 列表
  for (const dep of deps) {
    if (!preds.has(dep.task_id)) preds.set(dep.task_id, [])
    preds.get(dep.task_id).push(dep.depends_on_id)
  }
  // 后继邻接表，用于从种子向下游传播
  const succs = new Map()
  for (const dep of deps) {
    if (!succs.has(dep.depends_on_id)) succs.set(dep.depends_on_id, [])
    succs.get(dep.depends_on_id).push(dep.task_id)
  }

  const changed = new Map()
  const visiting = new Set()

  const constrain = (id) => {
    if (visiting.has(id)) return // 防御环
    visiting.add(id)
    const t = byId.get(id)
    if (!t) return
    let earliest = t.start_date
    for (const pId of preds.get(id) || []) {
      const p = byId.get(pId)
      if (!p) continue
      const lb = addDays(p.end_date, 1)
      if (d(lb).isAfter(d(earliest))) earliest = lb
    }
    if (earliest !== t.start_date) {
      const span = durDays(t.start_date, t.end_date) - 1
      t.start_date = earliest
      t.end_date = addDays(earliest, span)
      changed.set(id, { start_date: t.start_date, end_date: t.end_date })
      for (const sId of succs.get(id) || []) constrain(sId)
    }
    visiting.delete(id)
  }

  // 从种子沿后继边传播；无种子时全量约束一遍
  const roots = seedIds.length ? seedIds : tasks.map((t) => t.id)
  for (const id of roots) {
    for (const sId of succs.get(id) || []) constrain(sId)
    if (!seedIds.length) constrain(id)
  }
  return changed
}

/**
 * 冲突检测：
 *  1) assignee 冲突 —— 同一专员同一天被两个及以上任务占用
 *  2) batch 冲突   —— 同批次同节点类型的日并行量超过容量
 * 返回每个任务的冲突标记 + 按组聚合的冲突明细（含重叠时段）。
 */
export function detectConflicts(tasks, capacity) {
  const conflictMap = new Map() // taskId -> {assignee: [...], batch: [...]}
  const groups = [] // 供前端弹层展示

  const mark = (tid, kind, item) => {
    if (!conflictMap.has(tid)) conflictMap.set(tid, { assignee: false, batch: false, items: [] })
    const c = conflictMap.get(tid)
    c[kind] = true
    c.items.push(item)
  }

  // ---- 专员占用：按 (assignee, date) 建桶，同桶 ≥2 即冲突（线性，避免 O(n²)）----
  const personDay = new Map()
  for (const t of tasks) {
    if (!t.assignee_id) continue
    let cur = t.start_date
    while (!d(cur).isAfter(d(t.end_date))) {
      const key = `${t.assignee_id}|${cur}`
      if (!personDay.has(key)) personDay.set(key, [])
      personDay.get(key).push(t)
      cur = addDays(cur, 1)
    }
  }
  const emittedPair = new Set()
  for (const [key, ts] of personDay) {
    if (ts.length < 2) continue
    const [assigneeId] = key.split('|')
    ts.forEach((t) => mark(t.id, 'assignee', null))
    for (let i = 0; i < ts.length; i++) {
      for (let j = i + 1; j < ts.length; j++) {
        const a = ts[i], b = ts[j]
        const pairKey = [a.id, b.id].sort().join('~')
        if (emittedPair.has(pairKey)) continue
        emittedPair.add(pairKey)
        const os = d(a.start_date).isAfter(d(b.start_date)) ? a.start_date : b.start_date
        const oe = d(a.end_date).isBefore(d(b.end_date)) ? a.end_date : b.end_date
        const detail = {
          type: 'assignee',
          assigneeId,
          assigneeName: a.assignee_name,
          overlapStart: os,
          overlapEnd: oe,
          taskIds: [a.id, b.id],
          taskLabels: [taskLabel(a), taskLabel(b)],
        }
        groups.push(detail)
        mark(a.id, 'assignee', detail)
        mark(b.id, 'assignee', detail)
      }
    }
  }

  // ---- 批次节点容量：按 (batch, nodeType) 分组，展开到每一天统计并行量 ----
  const byBatchNode = new Map()
  for (const t of tasks) {
    const key = `${t.batch_id}|${t.node_type}`
    if (!byBatchNode.has(key)) byBatchNode.set(key, [])
    byBatchNode.get(key).push(t)
  }
  const hotTaskIds = new Set()
  for (const [key, list] of byBatchNode) {
    const [batchId, nodeType] = key.split('|')
    const cap = capacity[nodeType] ?? 99
    const dayBuckets = new Map()
    for (const t of list) {
      let cur = t.start_date
      while (!d(cur).isAfter(d(t.end_date))) {
        if (!dayBuckets.has(cur)) dayBuckets.set(cur, [])
        dayBuckets.get(cur).push(t)
        cur = addDays(cur, 1)
      }
    }
    // 连续超容量的天合并成时段
    const hotDays = [...dayBuckets.entries()]
      .filter(([, ts]) => ts.length > cap)
      .sort(([x], [y]) => (x < y ? -1 : 1))
    let seg = null
    const flush = () => {
      if (!seg) return
      const detail = {
        type: 'batch',
        assigneeId: null, assigneeName: null,
        batchId, batchName: seg.tasks[0].batch_name,
        nodeType, capacity: cap,
        overlapStart: seg.start, overlapEnd: seg.end,
        taskIds: seg.tasks.map((x) => x.id),
        taskLabels: seg.tasks.map(taskLabel),
      }
      groups.push(detail)
      for (const tid of detail.taskIds) {
        hotTaskIds.add(tid)
        mark(tid, 'batch', detail)
      }
    }
    for (const [day, ts] of hotDays) {
      if (seg && d(day).diff(d(seg.end), 'day') === 1) {
        seg.end = day
        for (const t of ts) if (!seg.tasks.includes(t)) seg.tasks.push(t)
      } else {
        flush()
        seg = { start: day, end: day, tasks: [...ts] }
      }
    }
    flush()
  }

  // 规整输出（纯 JSON，可直接序列化）
  const plainGroups = groups.map((g) => ({
    type: g.type,
    assigneeId: g.assigneeId ?? null,
    assigneeName: g.assigneeName ?? null,
    batchId: g.batchId ?? null,
    batchName: g.batchName ?? null,
    nodeType: g.nodeType ?? null,
    capacity: g.capacity ?? null,
    overlapStart: g.overlapStart,
    overlapEnd: g.overlapEnd,
    taskIds: g.taskIds,
    taskLabels: g.taskLabels,
  }))

  return { conflictMap, groups: plainGroups }
}

export function taskLabel(t) {
  return `${t.station_name || t.station_id} / ${t.node_type}`
}
