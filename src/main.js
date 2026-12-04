import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { registerSW } from 'virtual:pwa-register'
import App from './App.vue'
import { router } from './router.js'
import { useSyncStore } from './stores/sync.js'
import { useSessionStore } from './stores/session.js'
import { toast } from './lib/toast.js'
import './style.css'

const app = createApp(App)
app.use(createPinia())
app.use(router)
app.mount('#app')

// Workbox 生成的 Service Worker：预缓存应用壳 + 运行时缓存 API 只读数据
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    toast('系统有新版本，点击刷新以更新', 'info', {
      actionText: '立即刷新',
      onAction: () => updateSW(true)
    })
  },
  onOfflineReady() {
    // 离线壳已就绪（首次访问后）
    document.documentElement.classList.add('pwa-ready')
  }
})

// 启动后：恢复会话 → 加载本地库 → 自动同步
const session = useSessionStore()
if (session.user) {
  const sync = useSyncStore()
  sync.init()
}
