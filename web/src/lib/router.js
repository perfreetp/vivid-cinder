// 轻量 hash 路由：#/ 展馆页 · #/ar/:caseId AR 页 · #/admin 维护台
export function go(path) {
  const hash = path.startsWith('#') ? path : `#${path.startsWith('/') ? path : '/' + path}`
  if (location.hash === hash) {
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  } else {
    location.hash = hash
  }
}

export function parseRoute(hash = location.hash) {
  const h = hash.replace(/^#/, '') || '/'
  const parts = h.split('?')[0].split('/').filter(Boolean)
  if (parts[0] === 'ar' && parts[1]) return { name: 'ar', caseId: decodeURIComponent(parts[1]) }
  if (parts[0] === 'admin') return { name: 'admin' }
  return { name: 'hall' }
}

export function useHashRoute(onChange) {
  // 简单订阅式 hook 在 App 中用 useState + effect 实现；此处提供事件名常量
  return 'hashchange'
}
