import dayjs from 'dayjs'

export const D = (s) => dayjs(s, 'YYYY-MM-DD')
export const fmt = (x) => x.format('YYYY-MM-DD')
export const addDays = (s, n) => fmt(D(s).add(n, 'day'))
export const diffDays = (a, b) => D(b).diff(D(a), 'day')
export const durDays = (s, e) => diffDays(s, e) + 1

/**
 * 本地依赖级联预览：给定目标任务的新起止日期，返回全部需要顺延的任务新日期。
 * 返回 { dates: Map<id,{start_date,end_date}>, violations: [] }
 */
export function previewCascade(tasks, deps, targetId, newStart, newEnd) {
  const byId = new Map(tasks.map((t) => [t.id, { ...t }]))
  const preds = new Map()
  const succs = new Map()
  for (const dep of deps) {
    if (!preds.has(dep.task_id)) preds.set(dep.task_id, [])
    preds.get(dep.task_id).push(dep.depends_on_id)
    if (!succs.has(dep.depends_on_id)) succs.set(dep.depends_on_id, [])
    succs.get(dep.depends_on_id).push(dep.task_id)
  }
  const t = byId.get(targetId)
  const span = durDays(t.start_date, t.end_date) - 1
  t.start_date = newStart
  t.end_date = newEnd || addDays(newStart, span)

  const dates = new Map([[targetId, { start_date: t.start_date, end_date: t.end_date }]])
  const visiting = new Set()
  const constrain = (id) => {
    if (visiting.has(id)) return
    visiting.add(id)
    const cur = byId.get(id)
    let earliest = cur.start_date
    for (const pId of preds.get(id) || []) {
      const p = byId.get(pId)
      const lb = addDays(p.end_date, 1)
      if (D(lb).isAfter(D(earliest))) earliest = lb
    }
    if (earliest !== cur.start_date) {
      const sp = durDays(cur.start_date, cur.end_date) - 1
      cur.start_date = earliest
      cur.end_date = addDays(earliest, sp)
      dates.set(id, { start_date: cur.start_date, end_date: cur.end_date })
      ;(succs.get(id) || []).forEach(constrain)
    }
    visiting.delete(id)
  }
  ;(succs.get(targetId) || []).forEach(constrain)
  return { byId, dates }
}

/**
 * 本地冲突预检（规则与后端 detectConflicts 一致），拖动过程中每帧调用。
 * 仅线性计算“红标任务集合”（分组明细由服务端在落库后返回，供冲突抽屉使用），
 * 区间展开到“人-天 / 批次节点-天”桶，同桶超限即标红，无 O(n²) 两两比较。
 */
export function previewConflicts(tasks, capacity) {
  const taskIds = new Set()
  const personDay = new Map()
  const capDay = new Map()

  for (const t of tasks) {
    let cur = t.start_date
    while (!D(cur).isAfter(D(t.end_date))) {
      if (t.assignee_id) {
        const pk = `${t.assignee_id}|${cur}`
        if (!personDay.has(pk)) personDay.set(pk, [])
        personDay.get(pk).push(t.id)
      }
      const ck = `${t.batch_id}|${t.node_type}|${cur}`
      if (!capDay.has(ck)) capDay.set(ck, [])
      capDay.get(ck).push(t)
      cur = addDays(cur, 1)
    }
  }

  for (const ids of personDay.values()) {
    if (ids.length >= 2) ids.forEach((id) => taskIds.add(id))
  }
  for (const [key, ts] of capDay) {
    const nodeType = key.split('|')[1]
    if (ts.length > (capacity[nodeType] ?? 99)) ts.forEach((t) => taskIds.add(t.id))
  }
  return { taskIds, groups: [] } // 分组以服务端 conflictGroups 为准
}
