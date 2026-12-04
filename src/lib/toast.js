import { reactive } from 'vue'

// 极简全局 Toast（模块级响应式单例）
export const toastState = reactive({ items: [] })

let seq = 0
export function toast(message, type = 'info', opts = {}) {
  const id = ++seq
  toastState.items.push({ id, message, type, actionText: opts.actionText, onAction: opts.onAction })
  const ttl = opts.ttl || (type === 'error' ? 6000 : 3600)
  setTimeout(() => dismissToast(id), ttl)
  return id
}
export function dismissToast(id) {
  const i = toastState.items.findIndex((t) => t.id === id)
  if (i >= 0) toastState.items.splice(i, 1)
}
