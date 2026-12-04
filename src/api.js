// 统一请求封装：心跳检测在线状态，断线后自动重连并重发请求
let online = true
const listeners = new Set()

export function onOnlineChange(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
export function isOnline() {
  return online
}
function setOnline(v) {
  if (v !== online) {
    online = v
    listeners.forEach((f) => f(v))
  }
}

async function heartbeat() {
  try {
    const r = await fetch('/api/health')
    setOnline(r.ok)
  } catch {
    setOnline(false)
  }
}
setInterval(heartbeat, 4000)

function waitOnline(timeout = 60000) {
  if (online) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      off()
      reject(new Error('服务长时间不可用，请检查接口服务后重试'))
    }, timeout)
    const off = onOnlineChange((v) => {
      if (v) {
        clearTimeout(timer)
        off()
        resolve()
      }
    })
  })
}

export async function apiFetch(path, options = {}) {
  const doFetch = () =>
    fetch(path, { headers: { 'Content-Type': 'application/json' }, ...options })
  let res
  try {
    res = await doFetch()
  } catch {
    // 网络层失败：等待重连后重发一次
    setOnline(false)
    await waitOnline()
    res = await doFetch()
  }
  if (res.status === 503) {
    // 服务端不可用（如模拟断线）：同样等待重连后重发一次
    setOnline(false)
    await waitOnline()
    res = await doFetch()
    if (res.status === 503) throw new Error('服务不可用')
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.error || `请求失败 (${res.status})`)
  }
  setOnline(true)
  return res.json()
}
