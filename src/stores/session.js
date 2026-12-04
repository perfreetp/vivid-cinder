import { defineStore } from 'pinia'

// 模拟登录：选择内置用户（现场交易员 / 总部结算组），会话持久化到 localStorage
export const useSessionStore = defineStore('session', {
  state: () => ({
    user: JSON.parse(localStorage.getItem('pes_user') || 'null')
  }),
  getters: {
    isTrader: (s) => s.user?.role === 'trader',
    isHq: (s) => s.user?.role === 'hq',
    siteId: (s) => s.user?.siteId || null,
    userId: (s) => s.user?.id || null
  },
  actions: {
    login(user) {
      this.user = user
      localStorage.setItem('pes_user', JSON.stringify(user))
    },
    logout() {
      this.user = null
      localStorage.removeItem('pes_user')
    }
  }
})
