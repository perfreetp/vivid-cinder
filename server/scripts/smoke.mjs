// 端到端冒烟：健康检查 -> 分页 -> 详情 -> 事件/进度 -> 分块上传+断点续传 -> 同步
// 用法：先启动 server（npm start），再 npm run smoke
const BASE = process.env.BASE || 'http://127.0.0.1:3001'
const DEVICE = 'smoke-device-001'
let pass = 0, fail = 0
function ok(cond, msg) {
  if (cond) { pass++; console.log('  ✓', msg) }
  else { fail++; console.log('  ✗', msg) }
}
async function j(path, opts) {
  const r = await fetch(BASE + path, opts)
  const text = await r.text()
  let body
  try { body = JSON.parse(text) } catch { body = text }
  if (!r.ok) throw new Error(`${opts?.method || 'GET'} ${path} -> ${r.status}: ${typeof body === 'string' ? body.slice(0, 200) : JSON.stringify(body).slice(0, 200)}`)
  return body
}

console.log('1) 健康与元数据')
const health = await j('/api/health')
ok(health.ok && health.cases >= 18, `health ok, cases=${health.cases}`)
const meta = await j('/api/meta')
ok(meta.halls.length === 2 && meta.zones.length === 4, `halls=${meta.halls.length} zones=${meta.zones.length}`)

console.log('2) 分页（每页 6）')
const p1 = await j('/api/cases?page=1&pageSize=6', { headers: { 'X-Device-Id': DEVICE } })
ok(p1.items.length === 6 && p1.total >= 18 && p1.hasMore === true, `page1 items=${p1.items.length} total=${p1.total} hasMore=${p1.hasMore}`)
const p2 = await j('/api/cases?page=2&pageSize=6')
ok(p2.items.length === 6, `page2 items=${p2.items.length}`)
const h1 = await j('/api/cases?hallId=h1&pageSize=50')
ok(h1.items.length === 13, `一号厅展柜数=${h1.items.length}（应 13）`)
const z = await j('/api/cases?zoneId=z-qingre&pageSize=50')
ok(z.items.length === 4, `清热解表区=${z.items.length}`)

console.log('3) 详情与种子音频')
const renshen = await j('/api/cases/renshen')
ok(renshen.segments.length === 4 && renshen.modelKind === 'ginseng', `人参 segments=${renshen.segments.length} model=${renshen.modelKind}`)
const audioHead = await fetch(BASE + renshen.segments[0].audioUrl, { method: 'GET' })
ok(audioHead.ok && (audioHead.headers.get('content-type') || '').includes('audio'), `种子音频可访问 ${renshen.segments[0].audioUrl} type=${audioHead.headers.get('content-type')}`)

console.log('4) 事件上报与进度聚合')
await j('/api/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
  deviceId: DEVICE, device: { model: 'SmokePhone X1', ua: 'smoke' },
  events: [
    { type: 'checkin', caseId: 'renshen', action: 'checkin', ts: Date.now() - 60000 },
    { type: 'listen', caseId: 'renshen', segmentId: 'renshen-s1', action: 'play', position: 0 },
    { type: 'listen', caseId: 'renshen', segmentId: 'renshen-s1', action: 'progress', position: 4.2, duration: renshen.segments[0].duration },
    { type: 'listen', caseId: 'renshen', segmentId: 'renshen-s1', action: 'ended', position: renshen.segments[0].duration, duration: renshen.segments[0].duration }
  ]
}) })
const prog = await j(`/api/progress?deviceId=${DEVICE}`)
ok(prog.cases.renshen.checkedIn === true, '打卡状态已聚合')
ok(prog.detail.renshen.segments['renshen-s1']?.completed === true, '分段完成已聚合')
ok(prog.cases.renshen.percent > 0, `人参进度 percent=${prog.cases.renshen.percent} completed=${prog.cases.renshen.completedSegments}/${prog.cases.renshen.totalSegments}`)
const records = await j('/api/records?deviceId=' + DEVICE)
ok(records.items.some((r) => r.caseName === '人参' && r.segmentTitle), `记录含设备/时间/展柜/分段：${records.items.length} 条`)

console.log('5) 分块上传 + 断点续传')
const fileSize = 300 * 1024 + 123 // ~293KB，小于默认 512KB 块 => 1 块；改用小块
const init = await j('/api/uploads/init', { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ filename: 'smoke-narration.webm', size: fileSize, chunkSize: 128 * 1024, kind: 'audio' }) })
ok(init.totalChunks === 3, `分块数=${init.totalChunks} chunkSize=${init.chunkSize}`)
const payload = Buffer.alloc(fileSize, 0x5a)
async function putChunk(i, failSim = false) {
  const chunk = payload.subarray(i * init.chunkSize, Math.min(fileSize, (i + 1) * init.chunkSize))
  const headers = { 'Content-Type': 'application/octet-stream' }
  if (failSim) headers['X-Simulate-Error'] = '1'
  return fetch(`${BASE}/api/uploads/${init.uploadId}/chunks/${i}`, { method: 'PUT', headers, body: chunk })
}
const r0 = await putChunk(0)
ok(r0.ok, '第 0 块上传成功')
const rf = await putChunk(1, true)
ok(rf.status === 500, '故障注入块返回 500（模拟中断）')
const status1 = await j(`/api/uploads/${init.uploadId}/status`)
ok(JSON.stringify(status1.received) === JSON.stringify([0]), `断点状态 received=${status1.received}`)
// 续传：重传第 1 块 + 第 2 块
ok((await putChunk(1)).ok, '断点续传第 1 块成功')
ok((await putChunk(2)).ok, '第 2 块上传成功')
const status2 = await j(`/api/uploads/${init.uploadId}/status`)
ok(status2.received.length === 3, `全部块到位 received=${status2.received}`)
const done = await j(`/api/uploads/${init.uploadId}/complete`, { method: 'POST' })
ok(!!done.url && done.size === fileSize, `合并完成 url=${done.url} size=${done.size}`)
const downloaded = await fetch(BASE + done.url)
const ab = Buffer.from(await downloaded.arrayBuffer())
ok(ab.length === fileSize && ab.every((b) => b === 0x5a), '合并文件内容完整')

console.log('6) 管理员更新 + 同步')
const before = await j('/api/cases/chenpi')
const updated = await j('/api/cases/chenpi', { method: 'PUT', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ tagline: before.tagline + '（维护更新）' }) })
ok(updated.case.version === before.version + 1, `版本递增 v${before.version}->v${updated.case.version}`)
const sync = await j(`/api/sync?since=${before.updatedAt - 1000}`)
ok(sync.changes.some((c) => c.id === 'chenpi'), '同步接口返回变更')

console.log(`\n结果：${pass} 通过 / ${fail} 失败`)
process.exit(fail ? 1 : 0)
