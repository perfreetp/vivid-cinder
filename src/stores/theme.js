import { defineStore } from 'pinia'

const KEY = 'tcm-studio-theme'

// 工作台外壳主题（与内容页主题相互独立；防白闪由 index.html 内联脚本预载）
export const useThemeStore = defineStore('studioTheme', {
  state: () => ({
    mode: 'light',
    brand: 'cinnabar'
  }),
  actions: {
    init() {
      try {
        const raw = localStorage.getItem(KEY)
        if (raw) {
          const t = JSON.parse(raw)
          if (t.mode) this.mode = t.mode
          if (t.brand) this.brand = t.brand
        }
      } catch { /* ignore */ }
      this.apply()
    },
    apply() {
      const el = document.documentElement
      el.setAttribute('data-theme-mode', this.mode)
      el.setAttribute('data-brand', this.brand)
      try { localStorage.setItem(KEY, JSON.stringify({ mode: this.mode, brand: this.brand })) } catch { /* ignore */ }
    },
    setMode(mode) { this.mode = mode; this.apply() },
    toggleMode() { this.setMode(this.mode === 'light' ? 'dark' : 'light') },
    setBrand(brand) { this.brand = brand; this.apply() }
  }
})
