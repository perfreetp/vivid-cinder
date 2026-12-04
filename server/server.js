// 电力现货申报 —— 本地模拟接口服务（零依赖，Node >= 18）
// 职责：
//  1. 承接前端同步：批量推送 / 增量拉取，基于 rev 的乐观锁冲突检测
//  2. 申报记录状态流转（提交 / 确认 / 退回），每步留操作人与时间
//  3. 站点终端心跳：汇总各电厂“待同步条数”（只汇总计数，不串数据）
//  4. 偏差曲线 / 考核扣款 / 结算单对账数据
//  5. 生产模式下托管 ../dist（单端口 3100 同时提供前端与 API）
// 启动：node server/server.js  （端口可用 PORT 覆盖）
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { SITES, USERS, getSite, getUnit, getCurves, makeDeclaredCurve, seedTime, uid } from '../shared/domain.mjs'
import { assessCurve } from '../shared/deviation.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const DATA_DIR = path.join(__dirname, 'data')
const DB_FILE = path.join(DATA_DIR, 'db.json')
const DIST_DIR = path.join(ROOT, 'dist')
const PORT = Number(process.env.PORT || 3100)

// ---------------------------------------------------------------- 数据持久化
function freshDb() {
  return {
    records: {}, // id -> 服务端记录（业务文档字段 + rev 服务端版本）
    heartbeats: {}, // clientId -> 心跳
    seed: true,
    createdAt: new Date().toISOString()
  }
}

let saveTimer = null
let db = null
db = loadDb()

function loadDb() {
  try {
    if (fs.existsSync(DB_FILE)) return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'))
  } catch (e) {
    console.warn('[server] db.json 读取失败，重新种子:', e.message)
  }
  const seeded = seedDatabase()
  persist(seeded)
  return seeded
}

function persist(next = db) {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true })
      const tmp = DB_FILE + '.tmp'
      fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8')
      fs.renameSync(tmp, DB_FILE)
    } catch (e) {
      console.error('[server] 持久化失败:', e.message)
    }
  }, 120)
}
function saveNow() {
  clearTimeout(saveTimer)
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true })
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8')
  } catch (e) {
    console.error('[server] 持久化失败:', e.message)
  }
}

// ---------------------------------------------------------------- 种子数据
function tl(at, userId, action, note) {
  const u = USERS.find((x) => x.id === userId) || { id: userId, name: userId }
  return { at, by: { id: u.id, name: u.name, role: u.role || 'trader' }, action, note: note || '' }
}

function seedRecord(r) {
  db.records[r.id] = r
}

function buildSeeds() {
  const recs = []
  const add = (r) => { recs.push(r); seedRecord(r) }

  // ---------- 2026-11 已出账结算期：三条有超限偏差的确认申报 ----------
  const nov15Curve = makeDeclaredCurve('S01', 'U1', '2026-11-15')
  add({
    id: 'rec-seed-101', bizType: 'declaration', siteId: 'S01', unitId: 'U1',
    clientId: 'demo-device-S01', rev: 4,
    status: 'confirmed',
    payload: {
      tradeDate: '2026-11-15', marketType: 'day_ahead',
      curve: nov15Curve, bidPrice: 412.5,
      deviationType: 'equipment', deviationPeriod: 'custom', deviationHours: '10,11,19,20',
      deviationReason: '1号机组引风机故障导致晚高峰出力受限，午间负荷爬坡预判不足',
      remark: '已附设备缺陷单 DF-20261115-07'
    },
    createdAt: seedTime(20, 15, 40), createdBy: { id: 'u_trader_lj', name: '王建国', role: 'trader' },
    updatedAt: seedTime(17, 10, 5), updatedBy: { id: 'u_hq_li', name: '李结算', role: 'hq' },
    timeline: [
      tl(seedTime(20, 15, 40), 'u_trader_lj', 'create', '现场录入机组申报曲线（24时段）'),
      tl(seedTime(20, 17, 2), 'u_trader_lj', 'submit', '提交申报，进入待对账'),
      tl(seedTime(18, 9, 20), 'u_hq_li', 'confirm', '曲线与偏差说明核对无误，确认入账')
    ]
  })

  const nov25Curve = makeDeclaredCurve('S02', 'U1', '2026-11-25')
  add({
    id: 'rec-seed-102', bizType: 'declaration', siteId: 'S02', unitId: 'U1',
    clientId: 'demo-device-S02', rev: 3,
    status: 'confirmed',
    payload: {
      tradeDate: '2026-11-25', marketType: 'day_ahead',
      curve: nov25Curve, bidPrice: 388.0,
      deviationType: 'fuel', deviationPeriod: 'peak',
      deviationReason: '燃气供应压力波动，晚高峰机组实际出力低于申报曲线',
      remark: '燃气调度单 GAS-1125-3'
    },
    createdAt: seedTime(10, 16, 10), createdBy: { id: 'u_trader_qs', name: '陈晓梅', role: 'trader' },
    updatedAt: seedTime(7, 14, 30), updatedBy: { id: 'u_hq_zhang', name: '张复核', role: 'hq' },
    timeline: [
      tl(seedTime(10, 16, 10), 'u_trader_qs', 'create', '现场录入申报曲线'),
      tl(seedTime(10, 16, 40), 'u_trader_qs', 'submit', '提交申报'),
      tl(seedTime(7, 14, 30), 'u_hq_zhang', 'confirm', '月度对账确认')
    ]
  })

  const nov20Curve = makeDeclaredCurve('S03', 'U1', '2026-11-20')
  add({
    id: 'rec-seed-103', bizType: 'declaration', siteId: 'S03', unitId: 'U1',
    clientId: 'demo-device-S03', rev: 2,
    status: 'confirmed',
    payload: {
      tradeDate: '2026-11-20', marketType: 'real_time',
      curve: nov20Curve, bidPrice: 455.2,
      deviationType: 'dispatch', deviationPeriod: 'peak',
      deviationReason: '接调度令 MW-DD-20261120-118，晚高峰参与调峰，实际曲线偏离申报',
      remark: ''
    },
    createdAt: seedTime(15, 17, 0), createdBy: { id: 'u_trader_ba', name: '赵磊', role: 'trader' },
    updatedAt: seedTime(12, 10, 15), updatedBy: { id: 'u_hq_li', name: '李结算', role: 'hq' },
    timeline: [
      tl(seedTime(15, 17, 0), 'u_trader_ba', 'create', '现场录入实时申报曲线'),
      tl(seedTime(15, 17, 25), 'u_trader_ba', 'submit', '提交申报'),
      tl(seedTime(12, 10, 15), 'u_hq_li', 'confirm', '调度令佐证齐全，确认')
    ]
  })

  add({
    id: 'rec-seed-104', bizType: 'declaration', siteId: 'S01', unitId: 'U2',
    clientId: 'demo-device-S01', rev: 2,
    status: 'confirmed',
    payload: {
      tradeDate: '2026-11-22', marketType: 'day_ahead',
      curve: makeDeclaredCurve('S01', 'U2', '2026-11-22'), bidPrice: 399.6,
      deviationType: 'none', deviationPeriod: 'all_day', deviationReason: '',
      remark: '运行平稳'
    },
    createdAt: seedTime(13, 15, 30), createdBy: { id: 'u_trader_lj', name: '王建国', role: 'trader' },
    updatedAt: seedTime(10, 11, 0), updatedBy: { id: 'u_hq_li', name: '李结算', role: 'hq' },
    timeline: [
      tl(seedTime(13, 15, 30), 'u_trader_lj', 'create', '现场录入申报曲线'),
      tl(seedTime(13, 15, 50), 'u_trader_lj', 'submit', '提交申报'),
      tl(seedTime(10, 11, 0), 'u_hq_li', 'confirm', '确认入账')
    ]
  })

  // ---------- 偏差说明单 ----------
  add({
    id: 'rec-seed-301', bizType: 'deviation', siteId: 'S01', unitId: 'U1',
    clientId: 'demo-device-S01', rev: 2,
    status: 'confirmed',
    payload: {
      relatedDeclarationId: 'rec-seed-101',
      deviationType: 'equipment', deviationPeriod: 'custom', deviationHours: '10,11,19,20',
      actualEnergy: 11860, plannedEnergy: 12420,
      causeDetail: '引风机轴承温度高保护动作，10:00-11:00 降出力 40MW；19:00 后风机振动超限，再次降负荷。',
      measures: '已切换备用引风机并安排检修，缺陷单 DF-20261115-07 闭环。',
      evidenceCount: 3, equipmentName: '1号机组引风机A',
      fuelSource: '', dispatchOrderNo: '', contactPhone: '13800001021', needDispatchConfirm: false, dispatchContact: ''
    },
    createdAt: seedTime(19, 8, 30), createdBy: { id: 'u_trader_lj', name: '王建国', role: 'trader' },
    updatedAt: seedTime(18, 9, 25), updatedBy: { id: 'u_hq_li', name: '李结算', role: 'hq' },
    timeline: [
      tl(seedTime(19, 8, 30), 'u_trader_lj', 'create', '录入偏差说明并关联申报 rec-seed-101'),
      tl(seedTime(19, 8, 55), 'u_trader_lj', 'submit', '提交偏差说明'),
      tl(seedTime(18, 9, 25), 'u_hq_li', 'confirm', '偏差原因与扣款明细核对一致')
    ]
  })

  add({
    id: 'rec-seed-302', bizType: 'deviation', siteId: 'S02', unitId: 'U1',
    clientId: 'demo-device-S02', rev: 1,
    status: 'reconcile',
    payload: {
      relatedDeclarationId: 'rec-seed-102',
      deviationType: 'fuel', deviationPeriod: 'peak', deviationHours: '',
      actualEnergy: 5210, plannedEnergy: 5480,
      causeDetail: '晚高峰燃气管网压力低于运行下限，机组自动减负荷，预计影响 19:00-21:00。',
      measures: '已联系燃气调度提压，调整次日申报保守曲线。',
      evidenceCount: 1, equipmentName: '', fuelSource: '西气东输二线', dispatchOrderNo: '',
      contactPhone: '13900003308', needDispatchConfirm: true, dispatchContact: '调度 周工 13700009911'
    },
    createdAt: seedTime(6, 9, 15), createdBy: { id: 'u_trader_qs', name: '陈晓梅', role: 'trader' },
    updatedAt: seedTime(6, 9, 15), updatedBy: { id: 'u_trader_qs', name: '陈晓梅', role: 'trader' },
    timeline: [
      tl(seedTime(6, 9, 15), 'u_trader_qs', 'create', '录入偏差说明'),
      tl(seedTime(6, 9, 40), 'u_trader_qs', 'submit', '提交，等待总部对账')
    ]
  })

  // ---------- 业务申请单 ----------
  add({
    id: 'rec-seed-303', bizType: 'application', siteId: 'S01', unitId: 'U2',
    clientId: 'demo-device-S01', rev: 1,
    status: 'reconcile',
    payload: {
      applyKind: 'maintenance', startDate: '2026-12-10', endDate: '2026-12-12',
      startHour: 8, endHour: 18, targetOutput: null, capacityReduce: 660,
      reason: '2号机组计划 A 级检修，更换高压缸调节级叶片，申请 12月10日-12日停机检修。',
      contactPhone: '13800001021', needDispatchConfirm: true, dispatchContact: '省调方式处 刘工'
    },
    createdAt: seedTime(4, 14, 20), createdBy: { id: 'u_trader_lj', name: '王建国', role: 'trader' },
    updatedAt: seedTime(4, 14, 45), updatedBy: { id: 'u_trader_lj', name: '王建国', role: 'trader' },
    timeline: [
      tl(seedTime(4, 14, 20), 'u_trader_lj', 'create', '录入检修申请单'),
      tl(seedTime(4, 14, 45), 'u_trader_lj', 'submit', '提交申请，等待总部/调度确认')
    ]
  })

  add({
    id: 'rec-seed-304', bizType: 'application', siteId: 'S03', unitId: 'U1',
    clientId: 'demo-device-S03', rev: 2,
    status: 'confirmed',
    payload: {
      applyKind: 'outputAdjust', startDate: '2026-12-02', endDate: '2026-12-02',
      startHour: 18, endHour: 22, targetOutput: 160, capacityReduce: 40,
      reason: '热负荷高峰需抽汽供热，申请晚高峰出力由 200MW 调整至 160MW。',
      contactPhone: '13700007745', needDispatchConfirm: false, dispatchContact: ''
    },
    createdAt: seedTime(5, 11, 0), createdBy: { id: 'u_trader_ba', name: '赵磊', role: 'trader' },
    updatedAt: seedTime(4, 16, 40), updatedBy: { id: 'u_hq_zhang', name: '张复核', role: 'hq' },
    timeline: [
      tl(seedTime(5, 11, 0), 'u_trader_ba', 'create', '录入出力调整申请'),
      tl(seedTime(5, 11, 20), 'u_trader_ba', 'submit', '提交申请'),
      tl(seedTime(4, 16, 40), 'u_hq_zhang', 'confirm', '同意调整，已通知调度')
    ]
  })

  // ---------- 2026-12 当前结算期 ----------
  add({
    id: 'rec-seed-201', bizType: 'declaration', siteId: 'S01', unitId: 'U1',
    clientId: 'demo-device-S01', rev: 3,
    status: 'confirmed',
    payload: {
      tradeDate: '2026-12-03', marketType: 'day_ahead',
      curve: makeDeclaredCurve('S01', 'U1', '2026-12-03'), bidPrice: 402.0,
      deviationType: 'none', deviationPeriod: 'all_day', deviationReason: '',
      remark: ''
    },
    createdAt: seedTime(2, 16, 30), createdBy: { id: 'u_trader_lj', name: '王建国', role: 'trader' },
    updatedAt: seedTime(1, 10, 10), updatedBy: { id: 'u_hq_zhang', name: '张复核', role: 'hq' },
    timeline: [
      tl(seedTime(2, 16, 30), 'u_trader_lj', 'create', '现场录入申报曲线'),
      tl(seedTime(2, 17, 0), 'u_trader_lj', 'submit', '提交申报'),
      tl(seedTime(1, 10, 10), 'u_hq_zhang', 'confirm', '确认')
    ]
  })

  // 重点演示记录：被总部退回，等待现场修改后重新提交
  add({
    id: 'rec-seed-202', bizType: 'declaration', siteId: 'S01', unitId: 'U2',
    clientId: 'demo-device-S01', rev: 2,
    status: 'returned',
    payload: {
      tradeDate: '2026-12-04', marketType: 'day_ahead',
      curve: makeDeclaredCurve('S01', 'U2', '2026-12-04', { wild: true }), bidPrice: 376.5,
      deviationType: 'other', deviationPeriod: 'custom', deviationHours: '18,19,20,21',
      deviationReason: '晚高峰可能有电网检修方式变化（现场初录，原因待核实）',
      remark: '曲线偏差较大，待补充'
    },
    createdAt: seedTime(1, 17, 10), createdBy: { id: 'u_trader_lj', name: '王建国', role: 'trader' },
    updatedAt: seedTime(0, 9, 10), updatedBy: { id: 'u_hq_li', name: '李结算', role: 'hq' },
    timeline: [
      tl(seedTime(1, 17, 10), 'u_trader_lj', 'create', '现场录入申报曲线'),
      tl(seedTime(1, 17, 35), 'u_trader_lj', 'submit', '提交申报'),
      tl(seedTime(0, 9, 10), 'u_hq_li', 'return', '12月4日晚高峰申报曲线与实际曲线偏差超过考核容忍带，且偏差原因说明不充分，请核实机组运行方式后修改重新提交。')
    ]
  })

  add({
    id: 'rec-seed-203', bizType: 'declaration', siteId: 'S02', unitId: 'U1',
    clientId: 'demo-device-S02', rev: 1,
    status: 'reconcile',
    payload: {
      tradeDate: '2026-12-04', marketType: 'day_ahead',
      curve: makeDeclaredCurve('S02', 'U1', '2026-12-04'), bidPrice: 395.0,
      deviationType: 'none', deviationPeriod: 'all_day', deviationReason: '',
      remark: ''
    },
    createdAt: seedTime(0, 8, 25), createdBy: { id: 'u_trader_qs', name: '陈晓梅', role: 'trader' },
    updatedAt: seedTime(0, 8, 25), updatedBy: { id: 'u_trader_qs', name: '陈晓梅', role: 'trader' },
    timeline: [
      tl(seedTime(0, 8, 25), 'u_trader_qs', 'create', '现场录入申报曲线'),
      tl(seedTime(0, 8, 40), 'u_trader_qs', 'submit', '提交申报，等待总部对账')
    ]
  })

  add({
    id: 'rec-seed-204', bizType: 'declaration', siteId: 'S03', unitId: 'U1',
    clientId: 'demo-device-S03', rev: 1,
    status: 'draft',
    payload: {
      tradeDate: '2026-12-05', marketType: 'real_time',
      curve: makeDeclaredCurve('S03', 'U1', '2026-12-05'), bidPrice: null,
      deviationType: 'none', deviationPeriod: 'all_day', deviationReason: '',
      remark: '现场录入中，电价待补'
    },
    createdAt: seedTime(0, 11, 20), createdBy: { id: 'u_trader_ba', name: '赵磊', role: 'trader' },
    updatedAt: seedTime(0, 11, 42), updatedBy: { id: 'u_trader_ba', name: '赵磊', role: 'trader' },
    timeline: [
      tl(seedTime(0, 11, 20), 'u_trader_ba', 'create', '开始现场抄录（草稿自动保存）')
    ]
  })

  // 模拟各电厂现场终端心跳：S03 终端离线队列里压了 3 条待同步
  const hb = (clientId, siteId, user, pendingCount, draftCount, agoMin) => {
    db.heartbeats[clientId] = {
      clientId, siteId, userId: user.id, userName: user.name, deviceLabel: `${getSite(siteId).short}现场终端-${clientId.slice(-2)}`,
      pendingCount, draftCount, at: new Date(Date.now() - agoMin * 60000).toISOString()
    }
  }
  hb('demo-device-S01', 'S01', USERS[0], 1, 0, 6)
  hb('demo-device-S02', 'S02', USERS[1], 0, 1, 12)
  hb('demo-device-S03', 'S03', USERS[2], 3, 1, 47)

  return recs.length
}

function seedDatabase() {
  db = freshDb()
  const n = buildSeeds()
  console.log(`[server] 已写入种子数据：${n} 条申报/说明/申请记录，${Object.keys(db.heartbeats).length} 个终端心跳`)
  return db
}

// ---------------------------------------------------------------- HTTP 工具
function sendJson(res, code, obj) {
  const body = JSON.stringify(obj)
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,X-User-Id,X-Client-Id'
  })
  res.end(body)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = ''
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > 8 * 1024 * 1024) { reject(new Error('body too large')); req.destroy(); return }
      raw += chunk
    })
    req.on('end', () => {
      if (!raw) return resolve({})
      try { resolve(JSON.parse(raw)) } catch (e) { reject(new Error('invalid JSON: ' + e.message)) }
    })
    req.on('error', reject)
  })
}

function userFromReq(req, body) {
  const uid = req.headers['x-user-id'] || body?.user?.id || null
  return USERS.find((u) => u.id === uid) || null
}

function scopeRecords(user) {
  const all = Object.values(db.records)
  if (!user) return all // 未带用户的调试请求不过滤
  if (user.role === 'trader') return all.filter((r) => r.siteId === user.siteId)
  return all // 总部可见全部站点
}

function publicRecord(r) {
  // 服务端记录即“业务文档 + rev”，直接返回
  return r
}

// ---------------------------------------------------------------- 业务处理
function handlePush(body, user) {
  const clientId = body.clientId || 'unknown'
  const items = Array.isArray(body.items) ? body.items : []
  const results = []
  for (const item of items) {
    const doc = item.doc || {}
    const id = doc.id
    const baseRev = Number(item.baseRev || 0)
    if (!id) { results.push({ id: null, ok: false, error: 'missing id' }); continue }
    const existing = db.records[id]
    if (existing && existing.rev !== baseRev) {
      // 冲突：服务端版本已被别人推进，且客户端基于的版本过旧
      results.push({
        id, ok: false, conflict: true,
        server: publicRecord(existing),
        client: doc,
        serverRev: existing.rev, baseRev
      })
      continue
    }
    // 接受写入（新增 baseRev=0 且服务端不存在；或基于最新 rev 的更新）
    const nextRev = existing ? existing.rev + 1 : 1
    const record = { ...doc, rev: nextRev, serverClientId: clientId }
    db.records[id] = record
    results.push({ id, ok: true, rev: nextRev })
  }
  persist()
  return { results, serverTime: new Date().toISOString() }
}

function handleResolve(body, user) {
  const { id, choice } = body
  const existing = db.records[id]
  if (!existing) return { code: 404, obj: { error: 'record not found' } }
  if (choice === 'server') {
    return { obj: { ok: true, record: publicRecord(existing) } }
  }
  if (choice === 'local') {
    const doc = body.record || {}
    const operator = user || doc.updatedBy || { id: 'unknown', name: '未知操作员', role: 'trader' }
    const nextRev = existing.rev + 1
    const record = {
      ...doc,
      id,
      rev: nextRev,
      timeline: [
        ...(doc.timeline || []),
        tl(new Date().toISOString(), operator.id, 'conflict-resolve', `冲突逐条处理：选择保留现场（${operator.name}）版本，覆盖远端修改`)
      ],
      updatedAt: new Date().toISOString(),
      updatedBy: { id: operator.id, name: operator.name, role: operator.role || 'trader' }
    }
    db.records[id] = record
    persist()
    return { obj: { ok: true, rev: nextRev, record: publicRecord(record) } }
  }
  return { code: 400, obj: { error: 'choice must be local|server' } }
}

function handleTransition(id, body, user) {
  const rec = db.records[id]
  if (!rec) return { code: 404, obj: { error: 'record not found' } }
  const action = body.action
  const note = (body.note || '').trim()
  const operator = user || body.user || { id: 'unknown', name: '未知操作员', role: 'hq' }
  const flow = {
    submit: { from: ['draft', 'returned'], to: 'reconcile', label: 'submit', needNote: false },
    confirm: { from: ['reconcile'], to: 'confirmed', label: 'confirm', needNote: false },
    return: { from: ['reconcile'], to: 'returned', label: 'return', needNote: true }
  }
  const rule = flow[action]
  if (!rule) return { code: 400, obj: { error: `unknown action ${action}` } }
  if (!rule.from.includes(rec.status)) {
    return { code: 409, obj: { error: `当前状态 ${rec.status} 不允许执行 ${action}`, status: rec.status } }
  }
  if (rule.needNote && !note) return { code: 400, obj: { error: '退回必须填写退回原因' } }
  rec.status = rule.to
  rec.rev += 1
  rec.updatedAt = new Date().toISOString()
  rec.updatedBy = { id: operator.id, name: operator.name, role: operator.role || 'hq' }
  rec.timeline = rec.timeline || []
  rec.timeline.push(tl(rec.updatedAt, operator.id, rule.label, note))
  persist()
  return { obj: { ok: true, record: publicRecord(rec) } }
}

// 演示用：模拟“另一个人/另一终端”并发修改同一条记录，制造真实版本冲突
function handleConcurrentEdit(body, user) {
  const { id } = body
  const rec = db.records[id]
  if (!rec) return { code: 404, obj: { error: 'record not found' } }
  // 选择一个与当前更新人不同的编辑者：优先总部复核，其次同站点另一交易员
  const candidates = USERS.filter((u) => u.id !== rec.updatedBy?.id)
  const editor = candidates.find((u) => u.role === 'hq') || candidates[0]
  const at = new Date().toISOString()
  rec.rev += 1
  rec.updatedAt = at
  rec.updatedBy = { id: editor.id, name: editor.name, role: editor.role }
  rec.timeline = rec.timeline || []
  if (rec.bizType === 'declaration' && Array.isArray(rec.payload?.curve)) {
    // 改动第 12 时段（12:00）申报出力 +12MW，模拟总部/他人校核调整
    const idx = 12
    rec.payload.curve[idx] = Math.round((Number(rec.payload.curve[idx]) + 12) * 10) / 10
    rec.timeline.push(tl(at, editor.id, 'edit', `并发修改演示：${editor.name} 将 12:00 时段申报出力校核调整 +12MW（服务端版本 rev=${rec.rev}）`))
  } else {
    rec.payload = rec.payload || {}
    rec.payload.remark = `${rec.payload.remark ? rec.payload.remark + '；' : ''}【${editor.name} 并发修改 ${new Date(at).toLocaleString('zh-CN')}】`
    rec.timeline.push(tl(at, editor.id, 'edit', `并发修改演示：${editor.name} 更新了备注（服务端版本 rev=${rec.rev}）`))
  }
  persist()
  return { obj: { ok: true, record: publicRecord(rec), editor } }
}

function handleOverview() {
  const devices = Object.values(db.heartbeats)
  const sites = SITES.map((s) => {
    const recs = Object.values(db.records).filter((r) => r.siteId === s.id)
    const devs = devices.filter((h) => h.siteId === s.id)
    const counts = { total: recs.length, draft: 0, reconcile: 0, confirmed: 0, returned: 0 }
    for (const r of recs) counts[r.status] = (counts[r.status] || 0) + 1
    return {
      site: s,
      devices: devs,
      pendingSync: devs.reduce((a, h) => a + (Number(h.pendingCount) || 0), 0),
      draftLocal: devs.reduce((a, h) => a + (Number(h.draftCount) || 0), 0),
      lastHeartbeat: devs.reduce((m, h) => (h.at > m ? h.at : m), null),
      serverCounts: counts,
      latestUpdate: recs.reduce((m, r) => (r.updatedAt > m ? r.updatedAt : m), null)
    }
  })
  return {
    serverTime: new Date().toISOString(),
    sites,
    totals: {
      pendingSync: sites.reduce((a, s) => a + s.pendingSync, 0),
      records: sites.reduce((a, s) => a + s.serverCounts.total, 0),
      reconcile: sites.reduce((a, s) => a + s.serverCounts.reconcile, 0),
      returned: sites.reduce((a, s) => a + s.serverCounts.returned, 0),
      confirmed: sites.reduce((a, s) => a + s.serverCounts.confirmed, 0)
    }
  }
}

function buildSettlement(period) {
  // period: '2026-11' 或 '2026-12'
  const orders = SITES.map((s) => {
    const recs = Object.values(db.records).filter(
      (r) => r.siteId === s.id && r.bizType === 'declaration' && String(r.payload?.tradeDate || '').startsWith(period)
    )
    const include = recs.filter((r) => ['confirmed', 'reconcile'].includes(r.status))
    const periodLabel = `${period.slice(0, 4)}年${Number(period.slice(5, 7))}月`
    const closed = period < '2026-12' // 11 月已出账，12 月核对中
    return {
      id: `ST-${period}-${s.id}`,
      period,
      periodLabel,
      siteId: s.id,
      siteName: s.name,
      status: closed ? 'issued' : 'checking',
      statusLabel: closed ? '已出账' : '核对中',
      recordIds: include.map((r) => r.id),
      recordCount: include.length,
      createdAt: seedTime(period === '2026-11' ? 28 : 5, 17, 0)
    }
  }).filter((o) => o.recordCount > 0)
  return orders
}

function buildSettlementDetail(orderId) {
  const m = orderId.match(/^ST-(\d{4}-\d{2})-(S\d+)$/)
  if (!m) return null
  const [, period, siteId] = m
  const order = buildSettlement(period).find((o) => o.id === orderId)
  if (!order) return null
  const items = order.recordIds.map((id) => {
    const rec = db.records[id]
    const unit = getUnit(siteId, rec.unitId)
    const date = rec.payload.tradeDate
    const { contract, actual } = getCurves(siteId, rec.unitId, date)
    const declared = Array.isArray(rec.payload.curve) ? rec.payload.curve : []
    const deduction = assessCurve({ reference: declared, actual, capacity: unit.capacity })
    const contractCheck = assessCurve({ reference: contract, actual, capacity: unit.capacity })
    const submitEntry = rec.timeline?.find((t) => t.action === 'submit')
    const confirmEntry = rec.timeline?.find((t) => t.action === 'confirm')
    return {
      recordId: rec.id,
      rev: rec.rev,
      bizType: rec.bizType,
      unitId: rec.unitId,
      unitName: unit.name,
      capacity: unit.capacity,
      tradeDate: date,
      status: rec.status,
      statusLabel: { draft: '现场录入', reconcile: '待对账', confirmed: '已确认', returned: '退回' }[rec.status],
      declaredEnergy: Math.round(declared.reduce((a, b) => a + Number(b || 0), 0) * 10) / 10,
      actualEnergy: Math.round(actual.reduce((a, b) => a + b, 0) * 10) / 10,
      submitBy: submitEntry?.by || null,
      submitAt: submitEntry?.at || rec.createdAt,
      confirmBy: confirmEntry?.by || null,
      confirmAt: confirmEntry?.at || null,
      deduction,
      contractCheck,
      remark: rec.payload?.remark || ''
    }
  })
  const totals = {
    declaredEnergy: Math.round(items.reduce((a, i) => a + i.declaredEnergy, 0) * 10) / 10,
    actualEnergy: Math.round(items.reduce((a, i) => a + i.actualEnergy, 0) * 10) / 10,
    overPeriods: items.reduce((a, i) => a + i.deduction.summary.overCount, 0),
    excessEnergy: Math.round(items.reduce((a, i) => a + i.deduction.summary.excessEnergy, 0) * 100) / 100,
    deductionAmount: Math.round(items.reduce((a, i) => a + i.deduction.summary.deduction, 0) * 100) / 100
  }
  return { order, items, totals, rules: { tolerancePct: 0.05, penaltyPrice: 260 } }
}

// ---------------------------------------------------------------- 静态托管
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2', '.map': 'application/json'
}

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname === '/' ? '/index.html' : pathname)
  let filePath = path.join(DIST_DIR, rel)
  if (!filePath.startsWith(DIST_DIR)) { res.writeHead(403); res.end('forbidden'); return }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // SPA 回退
    filePath = path.join(DIST_DIR, 'index.html')
    if (!fs.existsSync(filePath)) {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('API 服务已启动，但尚未构建前端。请先运行 npm run build（或 npm start）。\nAPI 根路径：/api/health')
      return
    }
  }
  const ext = path.extname(filePath).toLowerCase()
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' })
  fs.createReadStream(filePath).pipe(res)
}

// ---------------------------------------------------------------- 服务器
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
  const p = url.pathname
  try {
    if (req.method === 'OPTIONS') { sendJson(res, 204, {}); return }

    if (p.startsWith('/api/')) {
      // 健康检查
      if (p === '/api/health' && req.method === 'GET') {
        sendJson(res, 200, { ok: true, service: 'pes-mock-api', time: new Date().toISOString(), records: Object.keys(db.records).length }); return
      }
      if (p === '/api/sites' && req.method === 'GET') {
        sendJson(res, 200, { sites: SITES }); return
      }
      if (p === '/api/users' && req.method === 'GET') {
        sendJson(res, 200, { users: USERS }); return
      }
      if (p === '/api/assessment' && req.method === 'GET') {
        sendJson(res, 200, { rules: { tolerancePct: 0.05, penaltyPrice: 260, periodHours: 1 } }); return
      }
      if (p === '/api/curves' && req.method === 'GET') {
        const siteId = url.searchParams.get('siteId')
        const unitId = url.searchParams.get('unitId')
        const date = url.searchParams.get('date')
        if (!getSite(siteId) || !getUnit(siteId, unitId) || !date) { sendJson(res, 400, { error: 'siteId/unitId/date 必填且有效' }); return }
        sendJson(res, 200, { siteId, unitId, date, ...getCurves(siteId, unitId, date) }); return
      }
      if (p === '/api/overview' && req.method === 'GET') {
        sendJson(res, 200, handleOverview()); return
      }
      if (p === '/api/settlement' && req.method === 'GET') {
        const period = url.searchParams.get('period') || '2026-12'
        sendJson(res, 200, { orders: buildSettlement(period) }); return
      }
      const sm = p.match(/^\/api\/settlement\/([^/]+)$/)
      if (sm && req.method === 'GET') {
        const detail = buildSettlementDetail(sm[1])
        if (!detail) { sendJson(res, 404, { error: '结算单不存在' }); return }
        sendJson(res, 200, detail); return
      }
      if (p === '/api/records' && req.method === 'GET') {
        const user = userFromReq(req, {})
        let recs = scopeRecords(user)
        const siteId = url.searchParams.get('siteId')
        const status = url.searchParams.get('status')
        const bizType = url.searchParams.get('bizType')
        if (siteId) recs = recs.filter((r) => r.siteId === siteId)
        if (status) recs = recs.filter((r) => r.status === status)
        if (bizType) recs = recs.filter((r) => r.bizType === bizType)
        sendJson(res, 200, { records: recs.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) }); return
      }
      const rm = p.match(/^\/api\/records\/([^/]+)$/)
      if (rm && req.method === 'GET') {
        const rec = db.records[rm[1]]
        if (!rec) { sendJson(res, 404, { error: '记录不存在' }); return }
        sendJson(res, 200, { record: rec }); return
      }
      if (p === '/api/sync/push' && req.method === 'POST') {
        const body = await readBody(req)
        const user = userFromReq(req, body)
        sendJson(res, 200, handlePush(body, user)); return
      }
      if (p === '/api/sync/pull' && req.method === 'GET') {
        const user = userFromReq(req, {})
        const clientId = url.searchParams.get('clientId') || ''
        const recs = scopeRecords(user).map(publicRecord)
        sendJson(res, 200, { records: recs, serverTime: new Date().toISOString(), clientId }); return
      }
      const tm = p.match(/^\/api\/records\/([^/]+)\/transition$/)
      if (tm && req.method === 'POST') {
        const body = await readBody(req)
        const user = userFromReq(req, body)
        const out = handleTransition(tm[1], body, user)
        sendJson(res, out.code || 200, out.obj); return
      }
      if (p === '/api/sync/resolve' && req.method === 'POST') {
        const body = await readBody(req)
        const user = userFromReq(req, body)
        const out = handleResolve(body, user)
        sendJson(res, out.code || 200, out.obj); return
      }
      if (p === '/api/site-heartbeat' && req.method === 'POST') {
        const body = await readBody(req)
        const clientId = body.clientId || uid('dev')
        const user = userFromReq(req, body)
        const siteId = body.siteId || user?.siteId
        if (!getSite(siteId)) { sendJson(res, 400, { error: '无效 siteId' }); return }
        db.heartbeats[clientId] = {
          clientId, siteId,
          userId: user?.id || body.user?.id || null,
          userName: user?.name || body.user?.name || '未知',
          deviceLabel: body.deviceLabel || `${getSite(siteId).short}现场终端`,
          pendingCount: Number(body.pendingCount) || 0,
          draftCount: Number(body.draftCount) || 0,
          at: new Date().toISOString()
        }
        persist()
        sendJson(res, 200, { ok: true, heartbeat: db.heartbeats[clientId] }); return
      }
      if (p === '/api/mock/concurrent-edit' && req.method === 'POST') {
        const body = await readBody(req)
        const user = userFromReq(req, body)
        const out = handleConcurrentEdit(body, user)
        sendJson(res, out.code || 200, out.obj); return
      }
      if (p === '/api/admin/reset' && req.method === 'POST') {
        db = seedDatabase()
        saveNow()
        sendJson(res, 200, { ok: true, records: Object.keys(db.records).length }); return
      }
      sendJson(res, 404, { error: 'api not found', path: p }); return
    }

    // 非 API：静态前端
    if (req.method === 'GET' || req.method === 'HEAD') { serveStatic(req, res, p); return }
    sendJson(res, 405, { error: 'method not allowed' })
  } catch (e) {
    console.error('[server] 处理失败:', e)
    sendJson(res, 500, { error: e.message })
  }
})

server.listen(PORT, '127.0.0.1', () => {
  console.log('────────────────────────────────────────────────────')
  console.log('  电力现货申报 · 模拟接口服务已启动')
  console.log(`  API:    http://127.0.0.1:${PORT}/api/health`)
  console.log(`  前端:   http://127.0.0.1:${PORT}/  ${fs.existsSync(DIST_DIR) ? '(已托管 dist)' : '(dist 未构建，仅 API)'}`)
  console.log(`  数据:   ${DB_FILE}`)
  console.log('────────────────────────────────────────────────────')
})
