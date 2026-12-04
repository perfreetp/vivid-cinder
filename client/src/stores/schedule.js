import { defineStore } from 'pinia'
import { api } from '../api'

function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d) + n * 86400000).toISOString().slice(0, 10)
}
function diffDays(a, b) {
  const pa = a.split('-').map(Number)
  const pb = b.split('-').map(Number)
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000)
}

export const useScheduleStore = defineStore('schedule', {
  state: () => ({
    date: '',
    sessions: [],          // 当前日期所有疗次
    conflicts: [],         // 服务端下发的重叠疗次 id
    summary: null,
    loading: false,
    saving: false,
    error: '',
    carriedNotice: 0,
    // 拖拽预览: id -> { start_min, duration_min, cabin_id, date },不触发深响应
    previews: {},
  }),
  getters: {
    sessionsByCabin(state) {
      const map = new Map()
      for (const s of state.sessions) {
        if (!map.has(s.cabin_id)) map.set(s.cabin_id, [])
        map.get(s.cabin_id).push(s)
      }
      return map
    },
    conflictSet(state) {
      return new Set(state.conflicts)
    },
    doneCount(state) {
      return state.sessions.filter((s) => s.status === 'done').length
    },
    flaggedCount(state) {
      return state.sessions.filter((s) => s.reaction_flag && !s.reviewed).length
    },
  },
  actions: {
    async load(date) {
      this.loading = true
      this.error = ''
      this.previews = {}
      try {
        const data = await api.get(`/schedule?date=${date}`)
        this.date = data.date
        this.sessions = data.sessions
        this.conflicts = data.conflicts
        this.summary = data.summary
        this.carriedNotice = data.carried
      } catch (e) {
        this.error = e.message
      } finally {
        this.loading = false
      }
    },

    // 拖拽提交: 先本地乐观重算(含后续疗次顺延),再与服务器对齐
    async moveSession(id, patch) {
      const idx = this.sessions.findIndex((s) => s.id === id)
      if (idx === -1) return
      const before = { ...this.sessions[idx] }
      const dayDelta = patch.date ? diffDays(before.date, patch.date) : 0

      // 乐观更新本体
      Object.assign(this.sessions[idx], patch)
      // 乐观顺延: 日期变化时,同疗程后续疗次同步平移
      const shifted = []
      if (dayDelta !== 0) {
        const courseId = before.course_id
        const seq = before.seq
        for (const s of this.sessions) {
          if (s.course_id === courseId && s.seq > seq) {
            // 只平移当前视图内的;视图外的由服务器响应补齐
            shifted.push({ id: s.id, date: s.date })
            s.date = addDays(s.date, dayDelta)
          }
        }
        // 被移出当前日期的疗次暂时保留在列表中,服务器响应后统一刷新
      }
      delete this.previews[id]

      this.saving = true
      try {
        const res = await api.patch(`/sessions/${id}`, patch)
        this._applyServerSessions(res.sessions)
        this.conflicts = res.conflicts
      } catch (e) {
        // 回滚
        Object.assign(this.sessions[idx], before)
        for (const sh of shifted) {
          const t = this.sessions.find((x) => x.id === sh.id)
          if (t) t.date = sh.date
        }
        this.error = e.message
        throw e
      } finally {
        this.saving = false
      }
    },

    _applyServerSessions(serverSessions) {
      const byId = new Map(serverSessions.map((s) => [s.id, s]))
      // 更新仍在当前日期的,移除被改期移走的
      this.sessions = this.sessions.filter((s) => {
        const sv = byId.get(s.id)
        if (sv) {
          Object.assign(s, sv)
          return sv.date === this.date
        }
        return s.date === this.date
      })
      // 补进新移入当前日期的
      for (const sv of serverSessions) {
        if (sv.date === this.date && !this.sessions.some((s) => s.id === sv.id)) {
          this.sessions.push(sv)
        }
      }
    },

    async recordSession(id, payload) {
      const res = await api.put(`/sessions/${id}/record`, payload)
      const idx = this.sessions.findIndex((s) => s.id === id)
      if (idx !== -1) Object.assign(this.sessions[idx], res.session)
      return res
    },

    async fetchSession(id) {
      return api.get(`/sessions/${id}`)
    },

    async submitSummary(userId) {
      const res = await api.post('/summary', { date: this.date, user_id: userId })
      this.summary = { date: this.date, submitted_by: userId, submitted_at: new Date().toISOString() }
      return res
    },
  },
})
