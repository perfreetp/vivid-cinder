// 模拟接口服务客户端（同源 /api；开发期由 Vite 代理到 3100，生产由 Node 同端口托管）
const BASE = '/api'

function currentUserId() {
  try {
    const u = JSON.parse(localStorage.getItem('pes_user') || 'null')
    return u?.id || ''
  } catch {
    return ''
  }
}

async function request(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) }
  const uid = currentUserId()
  if (uid) headers['X-User-Id'] = uid
  let res
  try {
    res = await fetch(BASE + path, {
      method: options.method || 'GET',
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined
    })
  } catch (e) {
    const err = new Error('无法连接本地接口服务（' + e.message + '）')
    err.network = true
    throw err
  }
  let data = null
  const text = await res.text()
  if (text) {
    try { data = JSON.parse(text) } catch { data = { raw: text } }
  }
  if (!res.ok) {
    const err = new Error(data?.error || `请求失败 HTTP ${res.status}`)
    err.status = res.status
    err.data = data
    throw err
  }
  return data
}

export const api = {
  health: () => request('/health'),
  sites: () => request('/sites'),
  users: () => request('/users'),
  assessment: () => request('/assessment'),
  curves: (siteId, unitId, date) =>
    request(`/curves?siteId=${encodeURIComponent(siteId)}&unitId=${encodeURIComponent(unitId)}&date=${encodeURIComponent(date)}`),
  overview: () => request('/overview'),
  settlementList: (period) => request(`/settlement?period=${encodeURIComponent(period)}`),
  settlementDetail: (id) => request(`/settlement/${encodeURIComponent(id)}`),
  records: (params = {}) => {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString()
    return request('/records' + (q ? '?' + q : ''))
  },
  record: (id) => request(`/records/${encodeURIComponent(id)}`),
  push: (payload) => request('/sync/push', { method: 'POST', body: payload }),
  pull: (clientId) => request(`/sync/pull?clientId=${encodeURIComponent(clientId)}`),
  resolve: (payload) => request('/sync/resolve', { method: 'POST', body: payload }),
  transition: (id, payload) => request(`/records/${encodeURIComponent(id)}/transition`, { method: 'POST', body: payload }),
  heartbeat: (payload) => request('/site-heartbeat', { method: 'POST', body: payload }),
  concurrentEdit: (id) => request('/mock/concurrent-edit', { method: 'POST', body: { id } }),
  reset: () => request('/admin/reset', { method: 'POST', body: {} })
}
