import { defineStore } from 'pinia'
import { api, ApiError } from '../api/client'
import { useToastStore } from './toast'
import { useRoleStore } from './role'

let saveTimer = null

export const useWorkflowStore = defineStore('workflow', {
  state: () => ({
    packageList: [],
    listLoading: false,
    current: null, // { package, cards }
    currentTermId: null,
    loadingCurrent: false,
    saving: false,
    lastSavedAt: null,
    saveError: false,
    device: 'desktop', // desktop | tablet | phone（预览三档断点）
    highlightBlockId: null,
    commentDrawerOpen: false,
    commentFilterBlock: null,
    picker: { open: false, type: 'herb', blockId: null },
    publishResult: null,
    loadedAt: 0
  }),
  getters: {
    pkg: (s) => s.current?.package || null,
    cards: (s) => s.current?.cards || { herbs: {}, formulas: {}, foods: [] },
    comments: (s) => s.current?.package?.comments || [],
    commentCountByBlock: (s) => {
      const map = {}
      for (const c of s.current?.package?.comments || []) {
        if (c.resolved) continue
        map[c.blockId] = (map[c.blockId] || 0) + 1
      }
      return map
    },
    blockById: (s) => (id) => s.current?.package?.blocks?.find((b) => b.id === id) || null
  },
  actions: {
    async fetchPackages() {
      this.listLoading = true
      try {
        const data = await api.packages()
        this.packageList = data.packages
      } catch (e) {
        useToastStore().error(`加载内容列表失败：${e.message}`)
      } finally {
        this.listLoading = false
      }
    },

    async openTerm(termId) {
      this.currentTermId = termId
      this.loadingCurrent = true
      this.publishResult = null
      this.highlightBlockId = null
      try {
        const data = await api.packageByTerm(termId)
        this.current = data
        this.loadedAt = Date.now()
        return data
      } catch (e) {
        useToastStore().error(`打开节气内容失败：${e.message}`)
        throw e
      } finally {
        this.loadingCurrent = false
      }
    },

    setDevice(device) { this.device = device },

    // ---------- 区块编排 ----------
    getBlock(blockId) {
      return this.current?.package?.blocks?.find((b) => b.id === blockId)
    },
    mutateBlock(blockId, fn) {
      const b = this.getBlock(blockId)
      if (!b) return
      fn(b)
      this.scheduleSave()
    },
    patchBlockData(blockId, patch) {
      this.mutateBlock(blockId, (b) => { Object.assign(b.data, patch) })
    },
    setBlockEnabled(blockId, enabled) {
      this.mutateBlock(blockId, (b) => { b.enabled = enabled })
    },
    setBlockDensity(blockId, density) {
      this.mutateBlock(blockId, (b) => { b.density = density })
    },
    moveBlock(index, dir) {
      const blocks = this.current.package.blocks
      const target = index + dir
      if (target < 0 || target >= blocks.length) return
      const [item] = blocks.splice(index, 1)
      blocks.splice(target, 0, item)
      this.scheduleSave()
    },
    reorderBlocks(from, to) {
      if (from === to) return
      const blocks = this.current.package.blocks
      const [item] = blocks.splice(from, 1)
      blocks.splice(to, 0, item)
      this.scheduleSave()
    },
    setTheme(patch) {
      if (!this.current) return
      Object.assign(this.current.package.theme, patch)
      this.scheduleSave()
    },

    openPicker(type, blockId) {
      this.picker = { open: true, type, blockId }
    },
    closePicker() { this.picker.open = false },

    // ---------- 保存 ----------
    scheduleSave(delay = 700) {
      if (saveTimer) clearTimeout(saveTimer)
      saveTimer = setTimeout(() => { this.saveNow() }, delay)
    },
    async saveNow() {
      if (!this.current) return
      const pkg = this.current.package
      if (['pending', 'published'].includes(pkg.status)) return
      this.saving = true
      this.saveError = false
      try {
        // 本地状态即编辑权威状态；保存成功后只记录时间，不用响应整体替换 current，
        // 避免“替换 → 深度 watcher → 再保存”的循环
        await api.savePackage(pkg.id, { blocks: pkg.blocks, theme: pkg.theme })
        this.lastSavedAt = new Date()
      } catch (e) {
        this.saveError = true
        if (e instanceof ApiError && e.data?.code === 'LOCKED') {
          useToastStore().warning('内容已进入审核或已发布，编辑已锁定')
          await this.openTerm(this.currentTermId)
        } else {
          useToastStore().error(`自动保存失败：${e.message}`)
        }
      } finally {
        this.saving = false
      }
    },

    // ---------- 审核流 ----------
    async submit() {
      if (!this.current) return
      // 提交前立即落盘一次
      if (saveTimer) { clearTimeout(saveTimer); saveTimer = null }
      await this.saveNow()
      try {
        const data = await api.submitPackage(this.current.package.id)
        this.current = data
        useToastStore().success('已提交审核，审核人将收到待审任务')
        await this.fetchPackages()
      } catch (e) {
        useToastStore().error(`提交失败：${e.message}`)
        throw e
      }
    },

    async addComment(blockId, text) {
      const role = useRoleStore()
      try {
        const data = await api.addComment(this.current.package.id, { blockId, text, author: role.userName })
        this.current.package.comments = data.package.comments
        return data.comment
      } catch (e) {
        useToastStore().error(`批注失败：${e.message}`)
        throw e
      }
    },

    async resolveComment(commentId, resolved = true) {
      try {
        await api.resolveComment(commentId, resolved)
        const c = this.comments.find((x) => x.id === commentId)
        if (c) { c.resolved = resolved; c.resolvedAt = new Date().toISOString() }
      } catch (e) {
        useToastStore().error(`操作批注失败：${e.message}`)
      }
    },

    async returnPackage(payload = {}) {
      try {
        const data = await api.returnPackage(this.current.package.id, payload)
        this.current = data
        useToastStore().warning('已退回编辑，批注已同步给编辑')
        await this.fetchPackages()
      } catch (e) {
        useToastStore().error(`退回失败：${e.message}`)
        throw e
      }
    },

    async publish() {
      try {
        const data = await api.publishPackage(this.current.package.id)
        this.current = data
        this.publishResult = data.artifacts
        useToastStore().success('发布成功：已生成静态预览与小程序数据包')
        await this.fetchPackages()
        return data.artifacts
      } catch (e) {
        useToastStore().error(`发布失败：${e.message}`)
        throw e
      }
    },

    async resetDemo() {
      await api.resetDemo()
      this.packageList = []
      useToastStore().success('演示数据已重置')
      await this.fetchPackages()
    },

    locateBlock(blockId, openDrawer = false) {
      this.highlightBlockId = blockId
      if (openDrawer) this.commentDrawerOpen = true
      // 高亮动画结束后保留定位态，再次定位可重新触发
      setTimeout(() => { if (this.highlightBlockId === blockId) this.highlightBlockId = null }, 2600)
    }
  }
})
