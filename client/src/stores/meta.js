import { defineStore } from 'pinia'
import { api } from '../api'

// 全局元数据: 治疗舱 / 反应阈值 / 时间范围
export const useMetaStore = defineStore('meta', {
  state: () => ({
    cabins: [],
    users: [],
    reactionThreshold: 3,
    dayStart: 480,
    dayEnd: 1080,
    today: '',
    loaded: false,
  }),
  actions: {
    async load() {
      if (this.loaded) return
      const meta = await api.get('/meta')
      this.cabins = meta.cabins
      this.users = meta.users
      this.reactionThreshold = meta.reactionThreshold
      this.dayStart = meta.dayStart
      this.dayEnd = meta.dayEnd
      this.today = meta.today
      this.loaded = true
    },
  },
})
