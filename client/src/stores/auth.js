import { defineStore } from 'pinia'
import { api } from '../api'

export const useAuthStore = defineStore('auth', {
  state: () => ({
    currentUser: JSON.parse(localStorage.getItem('pt_user') || 'null'),
    users: [],
  }),
  getters: {
    homePath(state) {
      const role = state.currentUser?.role
      return role === 'doctor' ? '/doctor' : role === 'admin' ? '/admin' : '/schedule'
    },
  },
  actions: {
    async fetchUsers() {
      if (this.users.length) return
      const meta = await api.get('/meta')
      this.users = meta.users
    },
    login(user) {
      this.currentUser = user
      localStorage.setItem('pt_user', JSON.stringify(user))
    },
    logout() {
      this.currentUser = null
      localStorage.removeItem('pt_user')
    },
  },
})
