// 业务类型字段配置：不同业务（机组申报 / 偏差说明 / 业务申请）的字段、
// 联动显隐、必填条件、跨字段校验全部由本配置决定，SchemaForm 通用渲染。
// visibleWhen / requiredWhen / validate 均接收 (form, ctx)，ctx = { unit, site, records, user }

import { HOUR_LABELS } from '../../shared/domain.mjs'

export const HOUR_OPTIONS = HOUR_LABELS.map((label, i) => ({ value: i, label }))

const DEVIATION_TYPE_OPTIONS = [
  { value: 'none', label: '无偏差' },
  { value: 'equipment', label: '设备故障' },
  { value: 'fuel', label: '燃料供应' },
  { value: 'forecast', label: '负荷预测偏差' },
  { value: 'dispatch', label: '调度指令' },
  { value: 'weather', label: '天气影响' },
  { value: 'other', label: '其他原因' }
]

const PERIOD_OPTIONS = [
  { value: 'all_day', label: '全天（00:00–24:00）' },
  { value: 'morning', label: '早高峰（08:00–11:00）' },
  { value: 'peak', label: '晚高峰（18:00–21:00）' },
  { value: 'custom', label: '自定义时段' }
]

// 校验“自定义时段”文本：逗号分隔的 0-23 小时
function validateHours(v) {
  if (!v) return null
  const parts = String(v).split(/[,，\s]+/).filter(Boolean)
  if (!parts.length) return '请填写时段，如 19,20,21'
  for (const p of parts) {
    if (!/^\d{1,2}$/.test(p) || Number(p) > 23) return `时段“${p}”无效，需为 0–23 的小时数`
  }
  return null
}

const phoneRule = (v) => {
  if (!v) return null
  if (/^1[3-9]\d{9}$/.test(String(v).replace(/\s/g, ''))) return null
  if (/^0\d{2,3}-?\d{7,8}$/.test(String(v))) return null
  return '请输入有效的手机号或座机号码'
}

// 24 点曲线跨字段校验：任何时段不得超过机组容量（硬性拦截），不得为负
function validateCurve(curve, form, ctx) {
  if (!Array.isArray(curve) || curve.length !== 24) return '曲线必须包含 24 个时段'
  const cap = ctx.unit?.capacity
  for (let h = 0; h < 24; h++) {
    const v = Number(curve[h])
    if (!Number.isFinite(v)) return `第 ${h + 1} 时段（${HOUR_LABELS[h]}）出力未填写数字`
    if (v < 0) return `第 ${h + 1} 时段出力不能为负数`
    if (cap && v > cap + 1e-6) {
      return `第 ${h + 1} 时段（${HOUR_LABELS[h]}）申报出力 ${v}MW 超出${ctx.unit.name}容量 ${cap}MW，已拦截`
    }
  }
  const total = curve.reduce((s, v) => s + Number(v || 0), 0)
  if (total <= 0) return '申报曲线总电量为 0，请录入各时段出力'
  return null
}

export const BIZ_TYPES = {
  declaration: {
    key: 'declaration',
    label: '机组申报单',
    short: '申报',
    icon: 'curve',
    color: 'declaration',
    description: '现场抄录机组 24 时段申报出力曲线与报价，超出机组容量的时段将被拦截',
    defaultPayload: () => ({
      tradeDate: new Date().toISOString().slice(0, 10),
      marketType: 'day_ahead',
      curve: Array(24).fill(0),
      bidPrice: null,
      deviationType: 'none',
      deviationPeriod: 'all_day',
      deviationHours: '',
      deviationReason: '',
      remark: ''
    }),
    fields: [
      { key: 'tradeDate', label: '交易日期', type: 'date', required: true, span: 1 },
      {
        key: 'marketType', label: '市场类型', type: 'select', required: true, span: 1,
        options: [
          { value: 'day_ahead', label: '日前现货市场' },
          { value: 'real_time', label: '实时现货市场' },
          { value: 'ancillary', label: '辅助服务市场' }
        ]
      },
      {
        key: 'curve', label: '机组申报出力曲线（24 时段 · MW）', type: 'curve', required: true, span: 2,
        validate: validateCurve, help: '每格为该小时平均出力（MW）；红线为机组容量，超过容量的格子会标红并阻止提交'
      },
      {
        key: 'declaredEnergy', label: '申报电量合计', type: 'computed', span: 1, unit: 'MWh',
        compute: (form) => Math.round((form.curve || []).reduce((s, v) => s + Number(v || 0), 0) * 10) / 10
      },
      {
        key: 'peakOutput', label: '申报峰值出力', type: 'computed', span: 1, unit: 'MW',
        compute: (form) => Math.max(0, ...(form.curve || []).map((v) => Number(v) || 0))
      },
      { key: 'bidPrice', label: '申报电价', type: 'number', span: 1, unit: '元/MWh', min: 0, max: 2000, step: 0.1, placeholder: '如 412.5', help: '可选，现货报价上限按交易规则' },
      {
        key: 'deviationType', label: '预计偏差类型', type: 'select', span: 1,
        options: DEVIATION_TYPE_OPTIONS, help: '若预计申报与实际可能偏差，请选择类型并填写原因'
      },
      {
        key: 'deviationPeriod', label: '偏差时段', type: 'select', span: 1,
        options: PERIOD_OPTIONS,
        visibleWhen: (f) => f.deviationType && f.deviationType !== 'none'
      },
      {
        key: 'deviationHours', label: '自定义偏差小时', type: 'text', span: 1, placeholder: '如 18,19,20,21',
        visibleWhen: (f) => f.deviationPeriod === 'custom',
        requiredWhen: (f) => f.deviationPeriod === 'custom',
        validate: validateHours
      },
      {
        key: 'deviationReason', label: '偏差原因说明', type: 'textarea', span: 2, rows: 3,
        placeholder: '说明机组运行方式、设备/燃料/调度等原因，至少 10 个字',
        visibleWhen: (f) => f.deviationType && f.deviationType !== 'none',
        requiredWhen: (f) => f.deviationType && f.deviationType !== 'none',
        minLength: 10
      },
      { key: 'remark', label: '备注', type: 'textarea', span: 2, rows: 2, placeholder: '其他需要总部知悉的事项（可选）' }
    ]
  },

  deviation: {
    key: 'deviation',
    label: '偏差说明单',
    short: '偏差',
    icon: 'deviation',
    color: 'deviation',
    description: '针对某条机组申报，说明偏差时段、电量与原因，字段随偏差类型联动',
    defaultPayload: () => ({
      relatedDeclarationId: '',
      deviationType: 'equipment',
      deviationPeriod: 'peak',
      deviationHours: '',
      actualEnergy: null,
      plannedEnergy: null,
      causeDetail: '',
      measures: '',
      evidenceCount: 0,
      equipmentName: '',
      fuelSource: '',
      dispatchOrderNo: '',
      contactPhone: '',
      needDispatchConfirm: false,
      dispatchContact: ''
    }),
    fields: [
      {
        key: 'relatedDeclarationId', label: '关联申报记录', type: 'select', required: true, span: 2,
        optionsFrom: 'declarations',
        placeholder: '选择对应的机组申报单',
        help: '仅列出本站点的机组申报单；结算时按该申报版本核对扣款'
      },
      { key: 'deviationType', label: '偏差类型', type: 'select', required: true, span: 1, options: DEVIATION_TYPE_OPTIONS },
      { key: 'deviationPeriod', label: '偏差时段', type: 'select', required: true, span: 1, options: PERIOD_OPTIONS },
      {
        key: 'deviationHours', label: '自定义偏差小时', type: 'text', span: 1, placeholder: '如 10,11,19,20',
        visibleWhen: (f) => f.deviationPeriod === 'custom',
        requiredWhen: (f) => f.deviationPeriod === 'custom',
        validate: validateHours
      },
      {
        key: 'evidenceCount', label: '佐证材料份数', type: 'number', span: 1, min: 0, max: 50, step: 1,
        help: '缺陷单、调度令、燃料单据等'
      },
      { key: 'plannedEnergy', label: '合同/计划电量', type: 'number', required: true, span: 1, unit: 'MWh', min: 0, placeholder: '时段计划电量' },
      { key: 'actualEnergy', label: '实际电量', type: 'number', required: true, span: 1, unit: 'MWh', min: 0, placeholder: '时段实际电量' },
      {
        key: 'energyDiff', label: '电量偏差（实际-计划）', type: 'computed', span: 1, unit: 'MWh',
        compute: (f) => {
          const d = (Number(f.actualEnergy) || 0) - (Number(f.plannedEnergy) || 0)
          return Math.round(d * 10) / 10
        }
      },
      {
        key: 'energyCheck', label: '容量范围校验', type: 'computed', span: 1,
        compute: (f, ctx) => {
          const cap = ctx.unit?.capacity
          if (!cap) return '—'
          const max = cap * 24
          const bad = [f.plannedEnergy, f.actualEnergy].some((v) => Number(v) > max)
          return bad ? `超出机组 ${cap}MW×24h=${max}MWh 范围` : `在容量上限 ${max} MWh 内`
        }
      },
      {
        key: 'equipmentName', label: '涉事设备名称', type: 'text', span: 1, placeholder: '如 1号机组引风机A',
        visibleWhen: (f) => f.deviationType === 'equipment', requiredWhen: (f) => f.deviationType === 'equipment'
      },
      {
        key: 'fuelSource', label: '燃料来源', type: 'select', span: 1,
        options: [
          { value: 'coal', label: '燃煤 — 矿点/煤场' },
          { value: 'gas_pipeline', label: '燃气 — 长输管线' },
          { value: 'gas_lng', label: '燃气 — LNG 槽车' },
          { value: 'other', label: '其他' }
        ],
        visibleWhen: (f) => f.deviationType === 'fuel', requiredWhen: (f) => f.deviationType === 'fuel'
      },
      {
        key: 'dispatchOrderNo', label: '调度指令编号', type: 'text', span: 1, placeholder: '如 MW-DD-20261205-018',
        visibleWhen: (f) => f.deviationType === 'dispatch', requiredWhen: (f) => f.deviationType === 'dispatch'
      },
      {
        key: 'causeDetail', label: '偏差原因详述', type: 'textarea', required: true, span: 2, rows: 3, minLength: 10,
        placeholder: '按时间顺序描述偏差发生、发展与影响（至少 10 字）'
      },
      { key: 'measures', label: '已采取措施', type: 'textarea', span: 2, rows: 2, placeholder: '调整运行方式、切换备用设备、上报调度等（可选）' },
      { key: 'contactPhone', label: '现场联系电话', type: 'text', span: 1, validate: phoneRule, placeholder: '手机或座机（可选）' },
      { key: 'needDispatchConfirm', label: '需要调度/总部确认', type: 'checkbox', span: 1 },
      {
        key: 'dispatchContact', label: '调度联系人', type: 'text', span: 1, placeholder: '姓名 + 电话',
        visibleWhen: (f) => f.needDispatchConfirm === true,
        requiredWhen: (f) => f.needDispatchConfirm === true
      }
    ]
  },

  application: {
    key: 'application',
    label: '业务申请单',
    short: '申请',
    icon: 'apply',
    color: 'application',
    description: '检修、停机、出力调整、并网试验等申请；字段随申请类型联动并做日期/容量校验',
    defaultPayload: () => ({
      applyKind: 'maintenance',
      startDate: new Date().toISOString().slice(0, 10),
      endDate: new Date().toISOString().slice(0, 10),
      startHour: 8,
      endHour: 18,
      targetOutput: null,
      capacityReduce: null,
      reason: '',
      contactPhone: '',
      needDispatchConfirm: false,
      dispatchContact: ''
    }),
    fields: [
      {
        key: 'applyKind', label: '申请类型', type: 'select', required: true, span: 1,
        options: [
          { value: 'maintenance', label: '机组检修申请' },
          { value: 'outage', label: '停机申请' },
          { value: 'outputAdjust', label: '出力调整申请' },
          { value: 'gridTest', label: '并网/试验申请' }
        ]
      },
      { key: 'startDate', label: '开始日期', type: 'date', required: true, span: 1 },
      { key: 'endDate', label: '结束日期', type: 'date', required: true, span: 1,
        validate: (v, f) => (f.startDate && v && v < f.startDate ? '结束日期不能早于开始日期' : null) },
      { key: 'startHour', label: '开始时段', type: 'select', span: 1, options: HOUR_OPTIONS },
      { key: 'endHour', label: '结束时段', type: 'select', span: 1, options: HOUR_OPTIONS,
        validate: (v, f) => (f.startDate === f.endDate && Number(v) <= Number(f.startHour) ? '同一天内结束时段需晚于开始时段' : null) },
      {
        key: 'targetOutput', label: '申请目标出力', type: 'number', span: 1, unit: 'MW', min: 0,
        placeholder: '如 160',
        visibleWhen: (f) => f.applyKind === 'outputAdjust',
        requiredWhen: (f) => f.applyKind === 'outputAdjust',
        validate: (v, f, ctx) => {
          if (v === null || v === '' || v === undefined) return null
          const n = Number(v)
          if (!Number.isFinite(n) || n < 0) return '请输入非负数字'
          const cap = ctx.unit?.capacity
          if (cap && n > cap) return `目标出力 ${n}MW 超过机组容量 ${cap}MW`
          const min = ctx.unit?.minOutput
          if (min && n > 0 && n < min) return `目标出力低于最小技术出力 ${min}MW，请确认`
          return null
        }
      },
      {
        key: 'capacityReduce', label: '申请降容量', type: 'number', span: 1, unit: 'MW', min: 0,
        placeholder: '如 40',
        visibleWhen: (f) => ['maintenance', 'outage', 'outputAdjust'].includes(f.applyKind),
        validate: (v, f, ctx) => {
          if (v === null || v === '' || v === undefined) return null
          const n = Number(v)
          if (!Number.isFinite(n) || n < 0) return '请输入非负数字'
          const cap = ctx.unit?.capacity
          if (cap && n > cap) return `降容量 ${n}MW 超过机组容量 ${cap}MW`
          return null
        }
      },
      { key: 'contactPhone', label: '联系电话', type: 'text', span: 1, validate: phoneRule, placeholder: '手机或座机（可选）' },
      { key: 'needDispatchConfirm', label: '需调度确认', type: 'checkbox', span: 1 },
      {
        key: 'dispatchContact', label: '调度/审批联系人', type: 'text', span: 1, placeholder: '姓名 + 电话',
        visibleWhen: (f) => f.needDispatchConfirm === true,
        requiredWhen: (f) => f.needDispatchConfirm === true
      },
      { key: 'reason', label: '申请事由', type: 'textarea', required: true, span: 2, rows: 4, minLength: 10, placeholder: '说明检修/停机/调整的原因、影响范围与安全措施（至少 10 字）' }
    ]
  }
}

export const BIZ_TYPE_LIST = Object.values(BIZ_TYPES)

// 计算某字段当前是否可见
export function isFieldVisible(field, form, ctx) {
  if (typeof field.visibleWhen === 'function') return !!field.visibleWhen(form, ctx)
  return true
}

// 收集整张表单的校验错误（仅校验可见字段）
export function validateForm(schema, form, ctx) {
  const errors = {}
  for (const field of schema.fields) {
    if (!isFieldVisible(field, form, ctx)) continue
    const value = form[field.key]
    const isRequired = field.required || (typeof field.requiredWhen === 'function' && field.requiredWhen(form, ctx))
    const empty = value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0)
    if (isRequired && empty) {
      errors[field.key] = `请填写${field.label.replace(/（.*?）/g, '')}`
      continue
    }
    if (empty) continue
    if (field.type === 'number') {
      const n = Number(value)
      if (!Number.isFinite(n)) { errors[field.key] = '请输入数字'; continue }
      if (field.min != null && n < field.min) errors[field.key] = `不能小于 ${field.min}`
      if (field.max != null && n > field.max) errors[field.key] = `不能大于 ${field.max}`
    }
    if (field.minLength && typeof value === 'string' && value.trim().length < field.minLength) {
      errors[field.key] = `至少填写 ${field.minLength} 个字（当前 ${value.trim().length} 字）`
    }
    if (typeof field.validate === 'function') {
      const err = field.validate(value, form, ctx)
      if (err) errors[field.key] = err
    }
  }
  return errors
}
