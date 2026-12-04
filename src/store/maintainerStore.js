import { create } from 'zustand'
import { apiFetch } from '../api'

export const useMaintainerStore = create((set, get) => ({
  team: '维保一组',
  buildings: [],
  items: [],
  total: 0,
  page: 1,
  pageSize: 50,
  status: '',
  checkedBy: '维保人员',
  loading: false,
  toast: null,

  showToast(msg) {
    set({ toast: msg })
    setTimeout(() => set({ toast: null }), 5000)
  },
  setTeam(team) {
    set({ team, page: 1 })
  },
  setStatus(status) {
    set({ status, page: 1 })
  },
  setPage(page) {
    set({ page })
  },
  setCheckedBy(checkedBy) {
    set({ checkedBy })
  },

  async load() {
    const { team, page, pageSize, status } = get()
    set({ loading: true })
    try {
      const q = new URLSearchParams({ team, page, pageSize })
      if (status) q.set('status', status)
      const res = await apiFetch(`/api/items?${q}`)
      set({ items: res.items, total: res.total, loading: false })
    } catch (e) {
      set({ loading: false })
      get().showToast('加载失败：' + e.message)
    }
  },

  async loadTeams() {
    try {
      const res = await apiFetch('/api/maintainers')
      const t = get().team
      set({ buildings: res.map[t] || [] })
      return res
    } catch {
      return null
    }
  },

  // 勾选已核查 / 上传照片（photo 为压缩后的 dataURL，可空）
  async check(id, checked, photo) {
    const { team, checkedBy } = get()
    try {
      const res = await apiFetch('/api/maintainer/check', {
        method: 'POST',
        body: JSON.stringify({ id, team, checked, checkedBy, photo }),
      })
      set((s) => ({ items: s.items.map((r) => (r.id === id ? res.row : r)) }))
      get().showToast(photo ? '已核查并上传现场照片' : checked ? '已标记核查' : '已取消核查标记')
      return true
    } catch (e) {
      get().showToast('操作失败：' + e.message)
      return false
    }
  },
}))
