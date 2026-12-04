// 偏差考核 / 扣款计算（前端看板、结算明细与服务端结算单共用）。
// 24 个时段，每段 1 小时，功率 MW 数值上等于该时段电量 MWh。

export const DEFAULT_RULES = {
  tolerancePct: 0.05, // 允许偏差带 = 机组容量 × 5%
  penaltyPrice: 260,  // 超出部分扣款单价（元/MWh）
  periodHours: 1
}

export function curveEnergy(curve) {
  return (curve || []).reduce((s, v) => s + (Number(v) || 0), 0)
}

/**
 * 逐时段对比参考曲线（合同或申报）与实际曲线，标注超限时段并计算扣款。
 * @param {object} p
 * @param {number[]} p.reference 参考曲线（合同/申报），24 点 MW
 * @param {number[]} p.actual    实际曲线，24 点 MW
 * @param {number} p.capacity    机组容量 MW
 * @param {number} [p.toleranceMw] 绝对允许偏差 MW；不传则按 capacity*tolerancePct
 * @param {number} [p.tolerancePct]
 * @param {number} [p.penaltyPrice] 元/MWh
 */
export function assessCurve({ reference, actual, capacity, toleranceMw, tolerancePct = DEFAULT_RULES.tolerancePct, penaltyPrice = DEFAULT_RULES.penaltyPrice }) {
  const tol = Number(toleranceMw ?? capacity * tolerancePct)
  const hours = (reference || []).length || 24
  const periods = []
  for (let h = 0; h < hours; h++) {
    const ref = round2(Number(reference?.[h] ?? 0))
    const act = round2(Number(actual?.[h] ?? 0))
    const dev = round2(act - ref)
    const absDev = round2(Math.abs(dev))
    const over = absDev > tol + 1e-6
    const excessMw = over ? round2(absDev - tol) : 0
    const excessEnergy = round2(excessMw * DEFAULT_RULES.periodHours)
    const amount = round2(excessEnergy * penaltyPrice)
    periods.push({
      h,
      label: `${String(h).padStart(2, '0')}:00–${String((h + 1) % 24).padStart(2, '0')}:00`,
      ref, actual: act, dev, absDev,
      tolerance: round2(tol),
      over,
      excessMw,
      excessEnergy,
      amount
    })
  }
  const overPeriods = periods.filter((p) => p.over)
  const summary = {
    periodCount: hours,
    overCount: overPeriods.length,
    maxAbsDev: round2(Math.max(0, ...periods.map((p) => p.absDev))),
    totalDevEnergy: round2(periods.reduce((s, p) => s + p.absDev * DEFAULT_RULES.periodHours, 0)),
    excessEnergy: round2(periods.reduce((s, p) => s + p.excessEnergy, 0)),
    deduction: round2(periods.reduce((s, p) => s + p.amount, 0)),
    tolerance: round2(tol),
    penaltyPrice
  }
  return { periods, summary }
}

function round2(n) {
  return Math.round(n * 100) / 100
}

/** 生成 CSV 文本（带 BOM，Excel 直接打开不乱码） */
export function toCsv(rows) {
  const esc = (v) => {
    if (v == null) return ''
    const s = typeof v === 'object' ? JSON.stringify(v) : String(v)
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return '﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n')
}

export function downloadTextFile(filename, text, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob([text], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}
