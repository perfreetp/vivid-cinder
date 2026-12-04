import { defineStore } from 'pinia'

const KEY = 'tcm-role'

export const ROLE_NAMES = {
  editor: '编辑·林晚',
  reviewer: '审核·沈砚'
}

// 模拟登录角色：编辑 / 审核人（真实系统由鉴权与权限体系承担）
export const useRoleStore = defineStore('role', {
  state: () => ({
    role: (() => { try { return localStorage.getItem(KEY) || 'editor' } catch { return 'editor' } })()
  }),
  getters: {
    isEditor: (s) => s.role === 'editor',
    isReviewer: (s) => s.role === 'reviewer',
    userName: (s) => ROLE_NAMES[s.role] || ROLE_NAMES.editor
  },
  actions: {
    setRole(role) {
      this.role = role
      try { localStorage.setItem(KEY, role) } catch { /* ignore */ }
    }
  }
})
