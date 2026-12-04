// 接口封装：操作员身份通过 x-operator-id 头传递，落审计日志
const OPERATOR_KEY = 'settlement-operator-id'

export const getOperatorId = () => localStorage.getItem(OPERATOR_KEY) || 'u1'
export const setOperatorId = (id) => localStorage.setItem(OPERATOR_KEY, id)

async function request(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'x-operator-id': getOperatorId(),
      ...(options.headers || {}),
    },
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(body.error || `请求失败 (${res.status})`), { status: res.status, body })
  return body
}

export const api = {
  meta: () => request('/api/meta'),
  tasks: (batchId) => request(`/api/tasks?batchId=${encodeURIComponent(batchId)}`),
  reschedule: (id, payload) => request(`/api/tasks/${id}/reschedule`, {
    method: 'PATCH', body: JSON.stringify(payload),
  }),
  setAssignee: (id, assigneeId) => request(`/api/tasks/${id}/assignee`, {
    method: 'PATCH', body: JSON.stringify({ assignee_id: assigneeId }),
  }),
  setStatus: (id, status) => request(`/api/tasks/${id}/status`, {
    method: 'PATCH', body: JSON.stringify({ status }),
  }),
  addDependency: (taskId, dependsOnId) => request(`/api/tasks/${taskId}/dependencies`, {
    method: 'POST', body: JSON.stringify({ dependsOnId }),
  }),
  removeDependency: (taskId, dependsOnId) =>
    request(`/api/tasks/${taskId}/dependencies/${dependsOnId}`, { method: 'DELETE' }),
  submitBatch: (batchId) => request(`/api/batches/${batchId}/submit`, { method: 'POST' }),
  settlement: (batchId) => request(`/api/batches/${batchId}/settlement`),
  audit: (params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '')).toString()
    return request(`/api/audit?${qs}`)
  },
  dashboard: (batchId) => request(`/api/dashboard?batchId=${encodeURIComponent(batchId)}`),
}

export const ACTION_META = {
  reschedule: { label: '拖动改期', color: 'blue' },
  resize: { label: '工期调整', color: 'geekblue' },
  cascade: { label: '依赖级联顺延', color: 'purple' },
  reassign: { label: '改派专员', color: 'cyan' },
  dependency_add: { label: '新增依赖', color: 'orange' },
  dependency_remove: { label: '移除依赖', color: 'gold' },
  status_change: { label: '状态变更', color: 'green' },
  submit_check: { label: '提交校验', color: 'magenta' },
}

export const fmtTime = (iso) => {
  const dt = new Date(iso)
  return Number.isNaN(dt.getTime()) ? String(iso ?? '—') : dt.toLocaleString('zh-CN', { hour12: false })
}

export const NODE_NAME = {
  declaration: '申报填报',
  meter_check: '电量核对',
  deviation_review: '偏差复核',
  payment_confirm: '支付确认',
}
