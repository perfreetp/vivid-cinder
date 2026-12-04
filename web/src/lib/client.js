// 设备身份 + API 客户端 + 行为事件上报（本地模拟服务）
// 生产环境由 Express 同源托管；开发环境经 Vite 代理 /api、/media 到 3001。

const DEVICE_KEY = 'tcm-ar-device-id'

function detectDeviceModel() {
  const ua = navigator.userAgent || ''
  const uaData = navigator.userAgentData
  if (uaData?.platform) {
    // 桌面/部分安卓
  }
  const android = ua.match(/Android[^;]*;\s*([^;)]+)/i)
  if (android) return `Android · ${android[1].trim().slice(0, 40)}`
  if (/iPhone/.test(ua)) {
    const m = ua.match(/iPhone OS ([\d_]+)/)
    return `iPhone${m ? ' iOS ' + m[1].replace(/_/g, '.') : ''}`
  }
  if (/iPad/.test(ua)) return 'iPad'
  if (/Windows NT 10/.test(ua)) return 'Windows PC'
  if (/Windows NT/.test(ua)) return 'Windows PC'
  if (/Mac OS X/.test(ua)) return 'Mac'
  if (/Linux/.test(ua)) return 'Linux'
  return navigator.platform || '未知设备'
}

export const device = {
  id: '',
  model: detectDeviceModel(),
  os: navigator.platform || '',
  screen: `${window.screen.width}×${window.screen.height}`,
  ua: (navigator.userAgent || '').slice(0, 160),
  lang: navigator.language || 'zh-CN'
}

try {
  let id = localStorage.getItem(DEVICE_KEY)
  if (!id) {
    id = 'dev-' + (crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10))
    localStorage.setItem(DEVICE_KEY, id)
  }
  device.id = id
} catch {
  device.id = 'dev-' + Math.random().toString(36).slice(2, 10)
}

export function shortDeviceId() {
  return device.id.replace('dev-', '').slice(0, 8)
}

async function request(path, options = {}) {
  const headers = { 'X-Device-Id': device.id, ...(options.headers || {}) }
  if (options.body && !(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json'
  }
  const res = await fetch(path, { ...options, headers })
  const text = await res.text()
  let data
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  if (!res.ok) {
    const err = new Error(data?.message || data?.error || `请求失败 ${res.status}`)
    err.status = res.status
    err.data = data
    throw err
  }
  return data
}

export const api = {
  health: () => request('/api/health'),
  meta: () => request('/api/meta'),
  cases: (params = {}) => {
    const qs = new URLSearchParams({
      page: String(params.page || 1),
      pageSize: String(params.pageSize || 6),
      ...(params.hallId ? { hallId: params.hallId } : {}),
      ...(params.zoneId ? { zoneId: params.zoneId } : {}),
      ...(params.q ? { q: params.q } : {})
    }).toString()
    return request(`/api/cases?${qs}`)
  },
  caseDetail: (id) => request(`/api/cases/${encodeURIComponent(id)}`),
  updateCase: (id, body) => request(`/api/cases/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(body) }),
  sync: (since) => request(`/api/sync?since=${Number(since) || 0}`),
  progress: () => request(`/api/progress?deviceId=${encodeURIComponent(device.id)}`),
  records: () => request('/api/records?limit=500'),
  report: (events) => request('/api/events', {
    method: 'POST',
    body: JSON.stringify({ deviceId: device.id, device: { model: device.model, screen: device.screen, ua: device.ua }, events })
  })
}

// ---------------- 行为事件追踪（批量 + 页面卸载 sendBeacon） ----------------
class Tracker {
  constructor() {
    this.queue = []
    this.timer = null
    this.flushing = false
    if (typeof window !== 'undefined') {
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.flushBeacon() })
      window.addEventListener('pagehide', () => this.flushBeacon())
    }
  }
  track(e) {
    const rec = { ts: Date.now(), ...e }
    this.queue.push(rec)
    if (this.queue.length >= 8) this.flush()
    else this.schedule()
  }
  schedule() {
    if (this.timer) return
    this.timer = setTimeout(() => { this.timer = null; this.flush() }, 1800)
  }
  async flush() {
    if (!this.queue.length || this.flushing) return
    this.flushing = true
    const events = this.queue.splice(0, this.queue.length)
    try { await api.report(events) } catch { this.queue.unshift(...events) }
    this.flushing = false
  }
  flushBeacon() {
    if (!this.queue.length) return
    const events = this.queue.splice(0, this.queue.length)
    try {
      const blob = new Blob([JSON.stringify({
        deviceId: device.id,
        device: { model: device.model, screen: device.screen, ua: device.ua },
        events
      })], { type: 'application/json' })
      navigator.sendBeacon?.('/api/events', blob)
    } catch { /* 忽略卸载上报失败 */ }
  }
}
export const tracker = new Tracker()

// ---------------- 本地视图/进度记忆（跨会话保留上次位置） ----------------
const VIEW_KEY = 'tcm-ar-view-v1'
export function saveViewState(caseId, state) {
  try {
    const all = JSON.parse(localStorage.getItem(VIEW_KEY) || '{}')
    all[caseId] = { ...(all[caseId] || {}), ...state, savedAt: Date.now() }
    localStorage.setItem(VIEW_KEY, JSON.stringify(all))
  } catch { /* ignore */ }
}
export function loadViewState(caseId) {
  try { return JSON.parse(localStorage.getItem(VIEW_KEY) || '{}')[caseId] || null } catch { return null }
}
