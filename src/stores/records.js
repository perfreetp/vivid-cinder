import { defineStore } from 'pinia'
import { idbGetAll, idbPut } from '../lib/db.js'
import { BIZ_TYPES } from '../config/bizTypes.js'
import { uid } from '../../shared/domain.mjs'

// 本地申报记录仓库：IndexedDB 为唯一本地事实源，记录内嵌同步元数据。
// syncState: local(仅本地新记录) | pending(有未推送修改) | syncing | synced | conflict | error
export const useRecordsStore = defineStore('records', {
  state: () => ({
    records: [],
    loaded: false
  }),
  getters: {
    byId: (s) => {
      const m = {}
      for (const r of s.records) m[r.id] = r
      return m
    },
    conflicts: (s) => s.records.filter((r) => r.syncState === 'conflict'),
    // 待同步条数：本地尚未成功同步到总部的记录（含冲突待处理）
    pendingRecords: (s) => s.records.filter((r) => ['local', 'pending', 'error', 'conflict'].includes(r.syncState)),
    siteRecords: (s) => (siteId) => s.records.filter((r) => r.siteId === siteId)
  },
  actions: {
    async load() {
      const all = await idbGetAll('records')
      this.records = all.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
      this.loaded = true
    },
    async upsert(rec) {
      await idbPut('records', rec)
      const i = this.records.findIndex((r) => r.id === rec.id)
      if (i >= 0) this.records.splice(i, 1, rec)
      else this.records.push(rec)
      this.records.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
      return rec
    },
    get(id) {
      return this.records.find((r) => r.id === id) || null
    },
    // 新建草稿记录（进入编辑页前创建，保证刷新后草稿仍在）
    createDraft(bizType, user, siteId, unitId) {
      const schema = BIZ_TYPES[bizType]
      const now = new Date().toISOString()
      const rec = {
        id: uid('rec'),
        bizType,
        siteId: siteId || user?.siteId || 'S01',
        unitId: unitId || '',
        payload: schema.defaultPayload(),
        status: 'draft',
        timeline: [
          { at: now, by: { id: user?.id || 'local', name: user?.name || '本机交易员', role: user?.role || 'trader' }, action: 'create', note: '开始现场抄录（草稿自动保存）' }
        ],
        createdAt: now,
        updatedAt: now,
        createdBy: { id: user?.id || 'local', name: user?.name || '本机交易员', role: user?.role || 'trader' },
        updatedBy: { id: user?.id || 'local', name: user?.name || '本机交易员', role: user?.role || 'trader' },
        clientId: null,
        syncState: 'local',
        syncBaseRev: 0,
        syncRev: 0,
        conflictServer: null,
        draftSavedAt: now
      }
      return this.upsert(rec)
    },
    // 自动保存表单内容（防抖由调用方控制）
    async savePayload(id, payload) {
      const rec = this.get(id)
      if (!rec) return null
      const now = new Date().toISOString()
      rec.payload = payload
      rec.updatedAt = now
      rec.draftSavedAt = now
      // 已同步过的记录被修改 → 待推送；全新本地记录保持 local
      if (rec.syncState === 'synced') rec.syncState = 'pending'
      if (rec.syncState === 'syncing') rec.syncState = 'pending'
      return this.upsert({ ...rec })
    },
    async appendTimeline(id, action, note, user) {
      const rec = this.get(id)
      if (!rec) return
      const now = new Date().toISOString()
      rec.timeline = rec.timeline || []
      rec.timeline.push({ at: now, by: { id: user.id, name: user.name, role: user.role }, action, note: note || '' })
      rec.updatedAt = now
      rec.updatedBy = { id: user.id, name: user.name, role: user.role }
      return this.upsert({ ...rec })
    },
    // 现场提交：draft/returned → reconcile（状态与时间线先落本地，随同步上报）
    async submitRecord(id, user) {
      const rec = this.get(id)
      if (!rec) return
      const now = new Date().toISOString()
      rec.status = 'reconcile'
      rec.timeline.push({
        at: now, by: { id: user.id, name: user.name, role: user.role },
        action: 'submit',
        note: rec.status === 'returned' ? '按退回意见修改后重新提交' : '现场提交，进入待对账'
      })
      rec.updatedAt = now
      rec.updatedBy = { id: user.id, name: user.name, role: user.role }
      if (rec.syncState === 'synced') rec.syncState = 'pending'
      return this.upsert({ ...rec })
    },
    // 用服务端文档覆盖本地（拉取到更新 / 选择保留远端）
    async adoptServer(serverDoc) {
      const { rev, ...doc } = serverDoc
      const local = this.get(doc.id)
      const rec = {
        ...(local || {}),
        ...doc,
        syncState: 'synced',
        syncBaseRev: rev,
        syncRev: rev,
        conflictServer: null
      }
      return this.upsert(rec)
    },
    async markConflict(id, serverDoc) {
      const rec = this.get(id)
      if (!rec) return
      rec.syncState = 'conflict'
      rec.conflictServer = serverDoc
      return this.upsert({ ...rec })
    },
    async markSynced(id, rev) {
      const rec = this.get(id)
      if (!rec) return
      rec.syncState = 'synced'
      rec.syncBaseRev = rev
      rec.syncRev = rev
      rec.conflictServer = null
      return this.upsert({ ...rec })
    },
    async markState(id, state, extra = {}) {
      const rec = this.get(id)
      if (!rec) return
      rec.syncState = state
      Object.assign(rec, extra)
      return this.upsert({ ...rec })
    }
  }
})

// 剥除本地同步元数据，得到可上报的业务文档
export function toWireDoc(rec) {
  const { syncState, syncBaseRev, syncRev, conflictServer, draftSavedAt, ...doc } = rec
  return doc
}
