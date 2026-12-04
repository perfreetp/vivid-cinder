import { defineStore } from 'pinia'
import { api } from '../lib/api.js'
import { metaGet, metaSet, addLog, getLogs } from '../lib/db.js'
import { useRecordsStore, toWireDoc } from './records.js'
import { useSessionStore } from './session.js'
import { toast } from '../lib/toast.js'
import { uid } from '../../shared/domain.mjs'

// 同步引擎：本地 IndexedDB ⇄ 模拟接口服务。
// 推送基于 baseRev 乐观锁；服务端 rev 超前即返回冲突，进入逐条裁决队列。
export const useSyncStore = defineStore('sync', {
  state: () => ({
    clientId: null,
    realOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    demoOffline: false, // 演示用“模拟断网”开关
    syncing: false,
    lastSyncAt: null,
    lastError: '',
    logs: [],
    conflictModalOpen: false,
    heartbeatAt: null,
    bound: false,
    timer: null
  }),
  getters: {
    online: (s) => s.realOnline && !s.demoOffline,
    conflictCount(state) {
      return useRecordsStore().conflicts.length
    }
  },
  actions: {
    async init() {
      if (!this.clientId) {
        this.clientId = await metaGet('clientId')
        if (!this.clientId) {
          this.clientId = 'dev_' + uid('c').slice(0, 12)
          await metaSet('clientId', this.clientId)
        }
      }
      this.logs = await getLogs(80)
      if (!this.bound) {
        this.bound = true
        window.addEventListener('online', () => {
          this.realOnline = true
          this.addLog('success', '网络已恢复', '浏览器报告 online，自动开始同步')
          this.syncNow()
        })
        window.addEventListener('offline', () => {
          this.realOnline = false
          this.addLog('warn', '网络已断开', '录入数据仍保存在本地 IndexedDB，恢复后自动同步')
        })
        this.timer = setInterval(() => {
          const session = useSessionStore()
          if (session.user && this.online && !this.syncing) this.syncNow({ silent: true })
        }, 20000)
      }
      // 启动后稍等片刻执行首次同步
      setTimeout(() => this.syncNow({ silent: true }), 500)
    },

    async addLog(level, title, detail = '') {
      const entry = { id: uid('log'), at: new Date().toISOString(), level, title, detail }
      this.logs.unshift(entry)
      if (this.logs.length > 120) this.logs.length = 120
      try { await addLog(entry) } catch { /* 日志失败不影响主流程 */ }
    },

    setDemoOffline(v) {
      this.demoOffline = !!v
      this.addLog(v ? 'warn' : 'success', v ? '已开启模拟断网' : '已恢复联网', v ? '所有同步请求将被跳过，草稿继续写入本地' : '立即执行同步')
      if (!v) this.syncNow()
    },

    // 上报本站点终端的待同步条数（只传计数与站点，不传记录内容）
    async pushHeartbeat() {
      const session = useSessionStore()
      const records = useRecordsStore()
      if (!session.user || session.user.role !== 'trader') return
      const mine = records.records.filter((r) => r.siteId === session.siteId)
      const pending = mine.filter((r) => ['local', 'pending', 'error', 'conflict'].includes(r.syncState)).length
      const drafts = mine.filter((r) => r.status === 'draft').length
      try {
        await api.heartbeat({
          clientId: this.clientId,
          siteId: session.siteId,
          user: { id: session.user.id, name: session.user.name },
          deviceLabel: `${session.siteId} 现场终端（${session.user.name}）`,
          pendingCount: pending,
          draftCount: drafts
        })
        this.heartbeatAt = new Date().toISOString()
      } catch (e) {
        // 心跳失败不阻断同步
      }
    },

    async syncNow(opts = {}) {
      if (this.syncing) return { skipped: true }
      const records = useRecordsStore()
      const session = useSessionStore()
      if (!session.user) return { skipped: true }

      if (!this.online) {
        this.lastError = this.demoOffline ? '模拟断网中：数据已保存在本地' : '当前无网络连接：数据已保存在本地'
        if (!opts.silent) toast(this.lastError, 'warn')
        return { offline: true }
      }

      this.syncing = true
      this.lastError = ''
      const summary = { pushed: 0, accepted: 0, conflicts: 0, pulled: 0, adopted: 0 }
      try {
        await records.load()
        await this.pushHeartbeat()

        // ---------- 1) 推送本地待同步记录 ----------
        const outgoing = records.records.filter((r) => ['local', 'pending', 'error'].includes(r.syncState))
        if (outgoing.length) {
          const items = []
          for (const rec of outgoing) {
            if (!rec.clientId) { rec.clientId = this.clientId; await records.upsert({ ...rec }) }
            await records.markState(rec.id, 'syncing')
            items.push({ baseRev: rec.syncBaseRev || 0, doc: toWireDoc(rec) })
          }
          summary.pushed = items.length
          const res = await api.push({ clientId: this.clientId, user: { id: session.user.id, name: session.user.name }, items })
          for (const result of res.results || []) {
            if (result.ok) {
              await records.markSynced(result.id, result.rev)
              summary.accepted++
            } else if (result.conflict) {
              await records.markConflict(result.id, result.server)
              summary.conflicts++
              this.addLog('warn', `记录 ${result.id.slice(-8)} 同步冲突`, `服务端版本 rev=${result.serverRev} 已被他人修改，等待逐条裁决`)
            } else {
              await records.markState(result.id, 'error')
              this.addLog('error', `推送失败 ${result.id || ''}`, result.error || '未知错误')
            }
          }
        }

        // ---------- 2) 拉取服务端最新记录（总部操作 / 其他终端） ----------
        const pull = await api.pull(this.clientId)
        for (const serverDoc of pull.records || []) {
          summary.pulled++
          const local = records.get(serverDoc.id)
          const serverRev = serverDoc.rev
          if (!local) {
            await records.adoptServer(serverDoc)
            summary.adopted++
          } else if (local.syncState === 'conflict') {
            // 冲突已在队列中，刷新远端版本快照
            local.conflictServer = serverDoc
            await records.upsert({ ...local })
          } else if (local.syncState === 'synced') {
            if (serverRev > (local.syncBaseRev || 0)) {
              await records.adoptServer(serverDoc)
              summary.adopted++
            }
          } else if (['local', 'pending', 'error'].includes(local.syncState)) {
            // 本地有未推送修改，且服务端已被别人推进 → 冲突
            if (serverRev > (local.syncBaseRev || 0)) {
              await records.markConflict(serverDoc.id, serverDoc)
              summary.conflicts++
              this.addLog('warn', `记录 ${serverDoc.id.slice(-8)} 拉取发现冲突`, '本地修改与远端修改基于不同版本')
            }
          }
        }

        this.lastSyncAt = new Date().toISOString()
        await this.pushHeartbeat()
        await this.addLog('success', '同步完成',
          `推送 ${summary.pushed} 条（接受 ${summary.accepted}），拉取 ${summary.pulled} 条（更新 ${summary.adopted}），冲突 ${summary.conflicts} 条`)
        if (!opts.silent) {
          if (summary.conflicts > 0) toast(`同步完成：发现 ${summary.conflicts} 条冲突，请逐条选择保留哪边`, 'warn', { ttl: 6000 })
          else toast(`同步完成：推送 ${summary.accepted} 条，更新 ${summary.adopted} 条`, 'success')
        }
        if (records.conflicts.length > 0) this.conflictModalOpen = true
        return summary
      } catch (e) {
        this.lastError = e.message || '同步失败'
        await this.addLog('error', '同步失败', e.message)
        // 网络类失败：把 syncing 中的记录回退为 pending，等待下次重试
        for (const r of records.records) {
          if (r.syncState === 'syncing') await records.markState(r.id, 'pending')
        }
        if (!opts.silent) toast('同步失败：' + e.message + '（本地草稿不受影响）', 'error', { ttl: 6000 })
        return { error: e.message }
      } finally {
        this.syncing = false
      }
    },

    // ---------- 冲突逐条裁决 ----------
    async resolveConflict(id, choice) {
      const records = useRecordsStore()
      const session = useSessionStore()
      const rec = records.get(id)
      if (!rec) return
      const serverDoc = rec.conflictServer
      if (choice === 'server') {
        if (serverDoc) await records.adoptServer(serverDoc)
        await this.addLog('info', `冲突已解决：采用远端版本`, `记录 ${id.slice(-8)}，操作人 ${session.user?.name}`)
        toast('已保留总部/远端版本，本地内容已替换', 'success')
      } else {
        const res = await api.resolve({
          id,
          choice: 'local',
          record: toWireDoc(rec),
          user: { id: session.user.id, name: session.user.name }
        })
        await records.adoptServer(res.record)
        await this.addLog('success', `冲突已解决：保留现场版本`, `记录 ${id.slice(-8)} 已覆盖远端并生成 rev=${res.rev}`)
        toast('已保留本地版本并同步到总部', 'success')
      }
      if (records.conflicts.length === 0) this.conflictModalOpen = false
    },

    // 一键演示：对某条记录同时制造“本地修改 + 他人并发修改”，下次同步即弹出冲突
    async demoConflict(recordId) {
      const records = useRecordsStore()
      const session = useSessionStore()
      let rec = recordId ? records.get(recordId) : null
      if (!rec) {
        // 默认取当前站点第一条申报单
        rec = records.records.find((r) => r.bizType === 'declaration' && r.siteId === session.siteId) || records.records.find((r) => r.bizType === 'declaration')
      }
      if (!rec) { toast('本地还没有申报记录，请先新建一条并同步', 'error'); return }
      const id = rec.id
      // 1) 本地先做一处修改（标记待推送）
      const payload = JSON.parse(JSON.stringify(rec.payload || {}))
      const stamp = new Date().toLocaleString('zh-CN', { hour12: false })
      if (Array.isArray(payload.curve) && payload.curve.length === 24) {
        payload.curve[8] = Math.round((Number(payload.curve[8]) || 0) + 8)
      }
      payload.remark = `${payload.remark ? payload.remark + '；' : ''}【现场本地修改 ${stamp}】`
      await records.savePayload(id, payload)
      // 若记录原本是 synced，savePayload 已置 pending；确保 baseRev 保留
      // 2) 服务端模拟“别人也改过”
      await api.concurrentEdit(id)
      await this.addLog('warn', '已制造并发冲突场景', `记录 ${id.slice(-8)}：本地修改 + 模拟他人（总部/另一终端）修改`)
      toast('已制造并发修改，正在同步以检测冲突…', 'info')
      // 3) 立即同步，冲突检测后自动弹出逐条裁决
      await this.syncNow()
    },

    async resetServer() {
      await api.reset()
      await this.addLog('info', '服务端数据已重置为演示种子')
      toast('服务端已重置，重新同步可拉取种子数据', 'success')
    }
  }
})
