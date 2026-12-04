import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { router } from './router'
import { useThemeStore } from './stores/theme'

import './styles/tokens.css'
import './styles/content.css'
import './styles/app.css'

const app = createApp(App)
const pinia = createPinia()
app.use(pinia)
app.use(router)

// 恢复工作台外壳主题（index.html 内联脚本已先行设置属性防白闪）
useThemeStore(pinia).init()

app.mount('#app')
