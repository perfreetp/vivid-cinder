// 冒烟测试：node smoke-test.mjs（需先启动 server）
const BASE = 'http://localhost:33001'
const H = { 'Content-Type': 'application/json', 'x-operator-id': 'u1' }
let pass = 0, fail = 0
const ok = (cond, msg) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'} - ${msg}`) }

const j = (r) => r.json()

// 1. 元数据
const meta = await j(await fetch(`${BASE}/api/meta`))
ok(meta.specialists.length === 16 && meta.stations.length === 60, `元数据: ${meta.specialists.length}专员 ${meta.stations.length}电站`)

// 2. 任务与冲突
const sched = await j(await fetch(`${BASE}/api/tasks?batchId=B202612`))
const aConf = sched.conflictGroups.filter((g) => g.type === 'assignee')
const bConf = sched.conflictGroups.filter((g) => g.type === 'batch')
ok(sched.tasks.length === 240, `任务数 240 (实得 ${sched.tasks.length})`)
ok(sched.dependencies.length >= 200, `依赖链 ${sched.dependencies.length} 条`)
ok(aConf.length > 0 && aConf.length <= 12, `专员冲突组规模可演示: ${aConf.length}`)
ok(bConf.length > 0, `批次容量冲突存在: ${bConf.length} 组`)
ok(sched.conflicts.every((c) => c.assignee || c.batch), '红标任务均带冲突类型')

// 3. 拖动改期 + 级联重算（自动挑选排得最紧的链路作为目标）
const sched0 = await j(await fetch(`${BASE}/api/tasks?batchId=B202612`))
const dayGap = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000)
const tight = sched0.tasks
  .filter((t) => t.node_type === 'declaration')
  .map((dec) => {
    const dep = sched0.dependencies.find((d) => d.depends_on_id === dec.id)
    const succ = dep && sched0.tasks.find((t) => t.id === dep.task_id)
    return succ ? { dec, succ, gap: dayGap(dec.end_date, succ.start_date) } : null
  })
  .filter(Boolean)
  .sort((a, b) => a.gap - b.gap)[0]
ok(tight && tight.gap <= 1, `最紧链路间隔 ${tight?.gap} 天（${tight?.dec.id} → ${tight?.succ.id}）`)

// 把声明节点直接拖到其核对节点开工日之后，强制后继顺延
const newStart = tight.succ.start_date
const moveEnd = newStart
const move = await j(await fetch(`${BASE}/api/tasks/${tight.dec.id}/reschedule`, {
  method: 'PATCH', headers: H, body: JSON.stringify({ start_date: newStart, end_date: moveEnd, mode: 'move' }),
}))
ok(move.changed.length >= 2, `拖动后级联影响 ${move.changed.length} 个任务（含目标任务）`)
const after = await j(await fetch(`${BASE}/api/tasks?batchId=B202612`))
const tAfter = after.tasks.find((t) => t.id === tight.dec.id)
const sAfter = after.tasks.find((t) => t.id === tight.succ.id)
ok(tAfter.start_date === newStart, '目标任务日期已更新')
ok(dayGap(tAfter.end_date, sAfter.start_date) >= 1,
  `后继满足 end+1 约束: 目标 end=${tAfter.end_date}, 后继 start=${sAfter.start_date}`)
// 全量校验：所有依赖边均满足 后继.start >= 前驱.end+1
const byId = new Map(after.tasks.map((t) => [t.id, t]))
const violations = after.dependencies
  .map((d) => [byId.get(d.task_id), byId.get(d.depends_on_id)])
  .filter(([a, b]) => a && b && dayGap(b.end_date, a.start_date) < 1)
ok(violations.length === 0, `全部 ${after.dependencies.length} 条依赖约束成立（违例 ${violations.length}）`)

// 4. 拉长工期
const resizeTargetId = move.changed[0].id
const cur = byId.get(resizeTargetId)
const resize = await j(await fetch(`${BASE}/api/tasks/${resizeTargetId}/reschedule`, {
  method: 'PATCH', headers: H,
  body: JSON.stringify({ start_date: cur.start_date, end_date: '2026-12-31', mode: 'resize' }),
}))
ok(resize.changed[0].end_date === '2026-12-31', '拉长工期生效')

// 5. 提交闸门（存在缺失即拦截）
const submit = await fetch(`${BASE}/api/batches/B202612/submit`, { method: 'POST', headers: H })
const submitBody = await j(submit)
ok(submit.status === 409 && submitBody.missing.length > 0, `提交被拦截: ${submitBody.missing.length} 座电站缺失`)
ok(submitBody.missing[0].station_name, '缺失项含电站名称')

// 6. 回填后再提交（应通过）
const beforeFill = submitBody.missing.length
await fetch(`${BASE}/api/_test/fill-declared`, { method: 'POST', headers: H }).catch(() => {})
const resubmit = await fetch(`${BASE}/api/batches/B202612/submit`, { method: 'POST', headers: H })
const resubmitBody = await j(resubmit)
ok(resubmit.ok && resubmitBody.ok, `回填后提交通过（原缺失 ${beforeFill} 座）`)

// 7. 明细比对
const stl = await j(await fetch(`${BASE}/api/batches/B202612/settlement`))
ok(stl.rows.length === 60, `比对明细 ${stl.rows.length} 行`)
ok(stl.summary.qtyMismatch > 0, `电量不一致 ${stl.summary.qtyMismatch} 行标黄`)
const sample = stl.rows.find((r) => r.qtyMismatch)
ok(sample.qtyDiff != null && sample.expectedFee != null, '差额与期望电费已计算')

// 8. 审计
const audit = await j(await fetch(`${BASE}/api/audit?batchId=B202612`))
ok(audit.logs.length >= 4, `审计日志 ${audit.logs.length} 条，含操作人和时间`)
const mv = audit.logs.find((l) => l.action === 'reschedule')
ok(mv && mv.operator_name && mv.changed_at && mv.before_json && mv.after_json, '改期记录含 谁/何时/前后值')

// 9. 看板
const dash = await j(await fetch(`${BASE}/api/dashboard?batchId=B202612`))
ok(dash.taskTotal === 240 && dash.byNode.length === 4, '看板汇总正确')

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
