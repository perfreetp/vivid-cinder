import { create } from 'zustand'
import { apiFetch } from '../api'

let toastTimer = null

function mergeRows(rows, updated) {
  if (!updated.length) return rows
  const map = new Map(updated.map((r) => [r.id, r]))
  return rows.map((r) => map.get(r.id) || r)
}

export const useSecurityStore = create((set, get) => ({
  rows: [],
  loading: false,
  loadProgress: 0,
  operator: '安全员',
  filters: { status: '', building: '', dateFrom: '', dateTo: '' },
  staged: {}, // id -> { baseUpdatedAt, changes: {field: value} }
  conflicts: [],
  committing: false,
  toast: null,

  showToast(msg) {
    set({ toast: msg })
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => set({ toast: null }), 6000)
  },

  setOperator(operator) {
    set({ operator })
  },
  setFilter(patch) {
    set((s) => ({ filters: { ...s.filters, ...patch } }))
  },

  // 分页拉取全量 4 万行
  async loadAll() {
    set({ loading: true, loadProgress: 0 })
    try {
      const pageSize = 8000
      let page = 1
      let all = []
      let total = Infinity
      while (all.length < total) {
        const res = await apiFetch(`/api/items?page=${page}&pageSize=${pageSize}`)
        total = res.total
        all = all.concat(res.items)
        set({ loadProgress: all.length })
        page++
      }
      set({ rows: all, loading: false })
    } catch (e) {
      set({ loading: false })
      get().showToast('加载失败：' + e.message)
    }
  },

  // 暂存一批单元格修改（粘贴 / 框选赋值 / 单元格编辑都走这里）
  stageCells(edits) {
    set((state) => {
      const staged = { ...state.staged }
      for (const { row, key, value } of edits) {
        const cur = staged[row.id] || { baseUpdatedAt: row.updatedAt, changes: {} }
        const changes = { ...cur.changes }
        if (String(row[key] ?? '') === String(value)) {
          delete changes[key] // 改回原值视为撤销该字段
        } else {
          changes[key] = value
        }
        if (Object.keys(changes).length === 0) delete staged[row.id]
        else staged[row.id] = { baseUpdatedAt: cur.baseUpdatedAt, changes }
      }
      return { staged }
    })
  },

  clearStaged() {
    set({ staged: {} })
  },

  // 统一提交：冲突的行进入 conflicts 等待裁决
  async commit() {
    const { staged, operator } = get()
    const edits = Object.entries(staged).map(([id, s]) => ({
      id,
      baseUpdatedAt: s.baseUpdatedAt,
      changes: s.changes,
    }))
    if (!edits.length) return
    set({ committing: true })
    try {
      const res = await apiFetch('/api/items/batch', {
        method: 'POST',
        body: JSON.stringify({ edits, operator }),
      })
      const appliedIds = new Set(res.applied.map((r) => r.id))
      set((state) => {
        const stagedNext = { ...state.staged }
        appliedIds.forEach((id) => delete stagedNext[id])
        return {
          rows: mergeRows(state.rows, res.applied),
          staged: stagedNext,
          conflicts: res.conflicts,
          committing: false,
        }
      })
      get().showToast(
        `已提交 ${res.applied.length} 行` +
          (res.conflicts.length ? `，${res.conflicts.length} 行与服务器版本冲突，请逐行处理` : '')
      )
    } catch (e) {
      set({ committing: false })
      get().showToast('提交失败：' + e.message)
    }
  },

  // 冲突裁决：resolutions = [{id, choice: 'local'|'server'}]
  async resolveConflicts(resolutions) {
    const { conflicts, operator } = get()
    const payload = resolutions.map((r) => {
      const c = conflicts.find((x) => x.id === r.id)
      return {
        id: r.id,
        choice: r.choice,
        changes: r.choice === 'local' ? c.localChanges : undefined,
        operator,
      }
    })
    try {
      const res = await apiFetch('/api/items/resolve', {
        method: 'POST',
        body: JSON.stringify({ resolutions: payload, operator }),
      })
      const doneIds = new Set(resolutions.map((r) => r.id))
      set((state) => {
        const stagedNext = { ...state.staged }
        doneIds.forEach((id) => delete stagedNext[id])
        return {
          rows: mergeRows(state.rows, res.rows),
          staged: stagedNext,
          conflicts: [],
        }
      })
      get().showToast('冲突处理完成，已按所选版本回写')
    } catch (e) {
      get().showToast('冲突处理失败：' + e.message)
    }
  },
}))

// 暂存处数（按单元格计）
export const selectStagedCount = (s) =>
  Object.values(s.staged).reduce((a, x) => a + Object.keys(x.changes).length, 0)
