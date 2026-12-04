import { defineStore } from 'pinia'

let seq = 0

export const useToastStore = defineStore('toast', {
  state: () => ({ items: [] }),
  actions: {
    push(message, type = 'info', ttl = 2800) {
      const id = ++seq
      this.items.push({ id, message, type })
      setTimeout(() => this.dismiss(id), ttl)
      return id
    },
    success(m) { return this.push(m, 'success') },
    error(m) { return this.push(m, 'error', 4200) },
    warning(m) { return this.push(m, 'warning', 3600) },
    dismiss(id) { this.items = this.items.filter((t) => t.id !== id) }
  }
})
