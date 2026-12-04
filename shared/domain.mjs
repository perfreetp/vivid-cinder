// 共享领域模型：前端与本地模拟接口服务共用（纯 ESM，无依赖）。
// 站点 / 机组 / 模拟用户 / 考核规则 / 确定性曲线生成。

export const HOURS = Array.from({ length: 24 }, (_, h) => h)
export const HOUR_LABELS = HOURS.map((h) => `${String(h).padStart(2, '0')}:00`)

// 典型日负荷/出力形状（0~1，对应 00:00-23:00 每小时一个时段）
const DAILY_SHAPE = [
  0.56, 0.53, 0.51, 0.49, 0.48, 0.50, 0.56, 0.63,
  0.72, 0.80, 0.85, 0.88, 0.90, 0.88, 0.86, 0.85,
  0.88, 0.92, 0.97, 1.00, 0.96, 0.90, 0.80, 0.68
]

export const SITES = [
  {
    id: 'S01', name: '华能临江电厂', short: '临江', region: '华东电网',
    units: [
      { id: 'U1', name: '1号机组', capacity: 600, minOutput: 180, type: '燃煤' },
      { id: 'U2', name: '2号机组', capacity: 660, minOutput: 200, type: '燃煤' }
    ]
  },
  {
    id: 'S02', name: '大唐青山电厂', short: '青山', region: '华东电网',
    units: [
      { id: 'U1', name: '1号机组', capacity: 300, minOutput: 90, type: '燃气' },
      { id: 'U2', name: '2号机组', capacity: 350, minOutput: 105, type: '燃煤' }
    ]
  },
  {
    id: 'S03', name: '国电北岸热电厂', short: '北岸', region: '华中电网',
    units: [
      { id: 'U1', name: '1号机组', capacity: 200, minOutput: 60, type: '热电联产' }
    ]
  }
]

export const USERS = [
  { id: 'u_trader_lj', name: '王建国', role: 'trader', siteId: 'S01', title: '临江电厂 · 现场交易员', phone: '138****1021' },
  { id: 'u_trader_qs', name: '陈晓梅', role: 'trader', siteId: 'S02', title: '青山电厂 · 现场交易员', phone: '139****3308' },
  { id: 'u_trader_ba', name: '赵磊', role: 'trader', siteId: 'S03', title: '北岸热电厂 · 现场交易员', phone: '137****7745' },
  { id: 'u_hq_li', name: '李结算', role: 'hq', siteId: null, title: '总部结算组 · 结算专员', phone: '136****0092' },
  { id: 'u_hq_zhang', name: '张复核', role: 'hq', siteId: null, title: '总部结算组 · 复核主管', phone: '135****6617' }
]

// 偏差考核 / 扣款规则（模拟总部规则配置）
export const ASSESSMENT_RULES = {
  tolerancePct: 0.05, // 允许偏差 = 机组容量 × 5%
  penaltyPrice: 260,  // 超出容忍带部分按 260 元/MWh 扣款
  periodHours: 1,     // 24 时段，每段 1 小时
  currency: 'CNY'
}

export function getSite(siteId) {
  return SITES.find((s) => s.id === siteId) || null
}
export function getUnit(siteId, unitId) {
  return getSite(siteId)?.units.find((u) => u.id === unitId) || null
}
export function getUser(userId) {
  return USERS.find((u) => u.id === userId) || null
}

// 稳定字符串哈希（用于按日期/机组生成确定性波动）
function hashStr(str) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}
function mulberry32(seed) {
  let a = seed >>> 0
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const round1 = (n) => Math.round(n * 10) / 10

// 特定日期/机组的实际曲线冲击事件（制造超限时段，供看板与扣款演示）
const CURVE_EVENTS = {
  'S01/U2/2026-12-04': { 18: 22, 19: 72, 20: 64, 21: 40 },
  'S01/U1/2026-11-15': { 10: 50, 11: 42, 19: 56, 20: 44 },
  'S02/U1/2026-11-25': { 9: 27, 10: 36, 19: 42, 20: 20 },
  'S03/U1/2026-11-20': { 19: 46, 20: 41 },
  'S01/U1/2026-12-03': { 8: 14, 19: 18 },
  'S02/U2/2026-12-03': { 19: 24, 20: 16 }
}

/**
 * 生成合同曲线与实际曲线（24 点，单位 MW）。
 * 合同曲线 = 容量 × 日形状 × 机组合同分解系数；实际 = 合同 + 确定性波动 + 冲击事件。
 */
export function getCurves(siteId, unitId, date) {
  const unit = getUnit(siteId, unitId)
  if (!unit) return { contract: Array(24).fill(0), actual: Array(24).fill(0) }
  const key = `${siteId}/${unitId}/${date}`
  const rnd = mulberry32(hashStr(key))
  const contractFactor = 0.92 + rnd() * 0.06 // 0.92~0.98
  const contract = DAILY_SHAPE.map((shape, h) => {
    const v = unit.capacity * shape * contractFactor
    return round1(Math.max(unit.minOutput * 0.9, v))
  })
  const events = CURVE_EVENTS[key] || {}
  const actual = contract.map((c, h) => {
    const wobble = (rnd() - 0.5) * unit.capacity * 0.035 // ±1.75% 常规波动
    const spike = events[h] || 0
    return round1(Math.max(0, c + wobble + spike))
  })
  return { contract, actual }
}

/** 生成一条“申报曲线”种子：默认紧贴合同曲线的小幅偏离；wild=true 时制造大幅偏差（退回场景） */
export function makeDeclaredCurve(siteId, unitId, date, opts = {}) {
  const unit = getUnit(siteId, unitId)
  const { contract } = getCurves(siteId, unitId, date)
  const key = `decl/${siteId}/${unitId}/${date}`
  const rnd = mulberry32(hashStr(key + (opts.wild ? '/wild' : '/ok')))
  if (opts.wild) {
    // 申报曲线在晚高峰明显偏低、午间偏高，与实际/合同严重背离
    return contract.map((c, h) => {
      let delta = (rnd() - 0.5) * unit.capacity * 0.05
      if (h >= 18 && h <= 21) delta -= unit.capacity * (0.16 + rnd() * 0.05)
      if (h >= 10 && h <= 12) delta += unit.capacity * 0.12
      return round1(Math.min(unit.capacity, Math.max(unit.minOutput * 0.6, c + delta)))
    })
  }
  return contract.map((c) => round1(Math.min(unit.capacity, Math.max(0, c + (rnd() - 0.5) * unit.capacity * 0.02))))
}

export function uid(prefix = 'rec') {
  const rnd = (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`)
  return `${prefix}_${rnd.replace(/-/g, '').slice(0, 16)}`
}

export function nowIso() {
  return new Date().toISOString()
}

// 以固定基准时间生成种子时间（避免依赖运行时刻，保证演示数据稳定）
export function seedTime(daysAgo = 0, hour = 10, minute = 0) {
  const base = new Date('2026-12-05T12:00:00+08:00')
  base.setDate(base.getDate() - daysAgo)
  base.setHours(hour, minute, 0, 0)
  return base.toISOString()
}

export const STAGE_META = {
  draft: { label: '现场录入', color: 'slate', step: 0 },
  reconcile: { label: '待对账', color: 'blue', step: 1 },
  confirmed: { label: '已确认', color: 'green', step: 2 },
  returned: { label: '退回', color: 'red', step: 1 }
}

export const SYNC_META = {
  new: { label: '仅本地', color: 'slate' },
  dirty: { label: '待同步', color: 'amber' },
  sending: { label: '同步中', color: 'blue' },
  synced: { label: '已同步', color: 'green' },
  conflict: { label: '有冲突', color: 'red' },
  error: { label: '同步失败', color: 'red' }
}
