// 接口层：所有数据（含素材分页拉取、发布提交）均经过本地模拟服务 /api
const BASE = '/api'

export class ApiError extends Error {
  constructor(status, message, data) {
    super(message)
    this.status = status
    this.data = data
  }
}

function roleHeaders() {
  // 注意：HTTP 请求头只能是 Latin-1 字节，中文作者名放在请求体里传递，这里只发 ASCII 角色
  try {
    const role = localStorage.getItem('tcm-role') || 'editor'
    return { 'X-User-Role': role === 'reviewer' ? 'reviewer' : 'editor' }
  } catch {
    return {}
  }
}

async function request(path, options = {}) {
  const { method = 'GET', body } = options
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...roleHeaders() },
    body: body ? JSON.stringify(body) : undefined
  })
  let data = null
  const text = await res.text()
  if (text) {
    try { data = JSON.parse(text) } catch { data = { raw: text } }
  }
  if (!res.ok) {
    throw new ApiError(res.status, data?.error || `请求失败（${res.status}）`, data)
  }
  return data
}

function qs(params = {}) {
  const sp = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') sp.append(k, String(v))
  })
  const s = sp.toString()
  return s ? `?${s}` : ''
}

export const api = {
  health: () => request('/health'),
  terms: () => request('/terms'),

  // 素材分页：type=herb|formula|food，page/pageSize/q/category/season
  materials: (params) => request(`/materials${qs(params)}`),
  material: (type, id) => request(`/materials/${type}/${id}`),

  packages: () => request('/packages'),
  packageByTerm: (termId) => request(`/packages/by-term/${encodeURIComponent(termId)}`),
  packageById: (id) => request(`/packages/${encodeURIComponent(id)}`),
  savePackage: (id, patch) => request(`/packages/${encodeURIComponent(id)}`, { method: 'PUT', body: patch }),
  submitPackage: (id) => request(`/packages/${encodeURIComponent(id)}/submit`, { method: 'POST' }),
  addComment: (id, payload) => request(`/packages/${encodeURIComponent(id)}/comments`, { method: 'POST', body: payload }),
  resolveComment: (commentId, resolved) => request(`/comments/${encodeURIComponent(commentId)}/resolve`, { method: 'POST', body: { resolved } }),
  returnPackage: (id, payload) => request(`/packages/${encodeURIComponent(id)}/return`, { method: 'POST', body: payload || {} }),
  publishPackage: (id) => request(`/packages/${encodeURIComponent(id)}/publish`, { method: 'POST' }),
  resetDemo: () => request('/dev/reset', { method: 'POST' }),

  // 发布产物（由模拟服务静态托管）
  artifactUrl: (termId, file = 'index.html') => `/static/${encodeURIComponent(termId)}/${file}`
}
