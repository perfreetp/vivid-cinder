import { BIZ_TYPES } from '../config/bizTypes.js'
import { getUnit } from '../../shared/domain.mjs'

export function fmtDateTime(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (isNaN(d)) return iso
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export function fmtTime(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (isNaN(d)) return iso
  const p = (n) => String(n).padStart(2, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

export function fmtDate(isoOrDate) {
  if (!isoOrDate) return '—'
  return String(isoOrDate).slice(0, 10)
}

export function fmtNum(n, digits = 1) {
  if (n === null || n === undefined || n === '' || Number.isNaN(Number(n))) return '—'
  return Number(n).toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: digits })
}

export function fmtMoney(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '¥0.00'
  return '¥' + Number(n).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function shortId(id) {
  return id ? id.replace(/^rec-?/, '').slice(-8) : '—'
}

export function bizTypeMeta(bizType) {
  return BIZ_TYPES[bizType] || { label: bizType, color: 'slate', icon: 'file-text' }
}

// 把字段值格式化为可读文本（用于详情只读与冲突 diff）
export function displayFieldValue(field, value, ctx = {}) {
  if (value === null || value === undefined || value === '') return '（空）'
  if (field.type === 'checkbox') return value ? '是' : '否'
  if (field.type === 'curve' || (Array.isArray(value) && field.key === 'curve')) {
    const arr = value
    const peak = Math.max(0, ...arr.map((v) => Number(v) || 0))
    const energy = arr.reduce((s, v) => s + (Number(v) || 0), 0)
    return `24 时段 · 峰值 ${fmtNum(peak)} MW · 合计 ${fmtNum(energy)} MWh`
  }
  if (field.type === 'select') {
    const opts = field.options || []
    const hit = opts.find((o) => String(o.value) === String(value))
    if (hit) return hit.label
    if (field.optionsFrom === 'declarations' && ctx.records) {
      const rec = ctx.records.find((r) => r.id === value)
      if (rec) return `${rec.payload?.tradeDate || ''} · ${getUnit(rec.siteId, rec.unitId)?.name || rec.unitId} · ${shortId(rec.id)}`
    }
    return String(value)
  }
  if (field.type === 'computed') {
    const v = typeof field.compute === 'function' ? field.compute(ctx.form || {}, ctx) : value
    return `${fmtNum(v, 2)}${field.unit ? ' ' + field.unit : ''}`
  }
  if (field.type === 'number') return `${fmtNum(value, 2)}${field.unit ? ' ' + field.unit : ''}`
  if (field.type === 'date') return fmtDate(value)
  return String(value)
}

export function recordTitle(rec) {
  const meta = bizTypeMeta(rec.bizType)
  const unit = getUnit(rec.siteId, rec.unitId)
  const date = rec.payload?.tradeDate || rec.payload?.startDate || ''
  return `${meta.label} · ${unit?.name || rec.unitId || '未选机组'}${date ? ' · ' + date : ''}`
}
