// 分块上传器：初始化 -> 查询断点 -> 逐块 PUT -> 合并；
// 失败（网络错误或演示用 X-Simulate-Error）后保留 uploadId 与已传块，resume() 从断点继续。
import { device } from './client.js'

export const CHUNK_SIZE = 512 * 1024 // 512KB

function authHeaders(extra = {}) {
  return { 'X-Device-Id': device.id, ...extra }
}

export class ChunkUploader {
  /**
   * @param {File} file
   * @param {object} opts { kind:'audio'|'model'|'other', chunkSize?, onProgress?, onState?, armSimulateFailure? }
   */
  constructor(file, opts = {}) {
    this.file = file
    this.kind = opts.kind || 'other'
    this.chunkSize = opts.chunkSize || CHUNK_SIZE
    this.onProgress = opts.onProgress || (() => {})
    this.onState = opts.onState || (() => {})
    this.armSimulateFailure = !!opts.armSimulateFailure
    this.uploadId = null
    this.totalChunks = Math.ceil(file.size / this.chunkSize)
    this.received = new Set()
    this.aborted = false
    this.state = 'idle' // idle | uploading | paused | done | error
    this.error = null
    this.result = null
  }

  setState(state, extra = {}) {
    this.state = state
    this.onState({ state, error: this.error, ...extra })
  }

  progressSnapshot() {
    let bytes = 0
    for (const i of this.received) {
      const start = i * this.chunkSize
      bytes += Math.min(this.chunkSize, this.file.size - start)
    }
    return {
      loaded: bytes, total: this.file.size,
      chunksDone: this.received.size, chunksTotal: this.totalChunks,
      percent: this.file.size ? Math.round((bytes / this.file.size) * 100) : 0
    }
  }

  async init() {
    const r = await fetch('/api/uploads/init', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ filename: this.file.name, size: this.file.size, chunkSize: this.chunkSize, kind: this.kind })
    })
    if (!r.ok) throw new Error(`初始化上传失败 ${r.status}`)
    const data = await r.json()
    this.uploadId = data.uploadId
    this.chunkSize = data.chunkSize || this.chunkSize
    this.totalChunks = data.totalChunks || this.totalChunks
    this.received = new Set(data.received || [])
  }

  async fetchStatus() {
    const r = await fetch(`/api/uploads/${this.uploadId}/status`, { headers: authHeaders() })
    if (!r.ok) throw new Error(`查询断点失败 ${r.status}`)
    const data = await r.json()
    this.received = new Set(data.received || [])
    return data
  }

  async putChunk(index, { simulate = false } = {}) {
    const start = index * this.chunkSize
    const chunk = this.file.slice(start, Math.min(this.file.size, start + this.chunkSize))
    const headers = { 'Content-Type': 'application/octet-stream' }
    if (simulate) headers['X-Simulate-Error'] = '1'
    const r = await fetch(`/api/uploads/${this.uploadId}/chunks/${index}`, {
      method: 'PUT', headers: authHeaders(headers), body: chunk
    })
    if (!r.ok) {
      let msg = `分块 ${index + 1} 上传失败（HTTP ${r.status}）`
      try { const j = await r.json(); if (j.message) msg = j.message } catch { /* ignore */ }
      const err = new Error(msg)
      err.chunkIndex = index
      err.simulated = simulate
      throw err
    }
  }

  /** 开始或从断点继续 */
  async start() {
    if (this.state === 'uploading') return
    this.aborted = false
    this.error = null
    this.setState('uploading', this.progressSnapshot())
    try {
      if (!this.uploadId) await this.init()
      await this.fetchStatus() // 以服务端已落盘块为准（断点）
      this.emitProgress()

      for (let i = 0; i < this.totalChunks; i++) {
        if (this.aborted) { this.setState('paused', this.progressSnapshot()); return }
        if (this.received.has(i)) continue
        // 演示故障：仅对下一个未传块注入一次 500
        const simulate = this.armSimulateFailure && !this._simUsed
        if (simulate) this._simUsed = true
        try {
          await this.putChunk(i, { simulate })
        } catch (err) {
          if (this.aborted) { this.setState('paused', this.progressSnapshot()); return }
          this.error = err.message || '网络中断'
          // 重新核对断点（失败块未落盘）
          try { await this.fetchStatus() } catch { /* ignore */ }
          this.emitProgress()
          this.setState('error', { ...this.progressSnapshot(), error: this.error })
          return
        }
        this.received.add(i)
        this.emitProgress()
        // 让进度条有机会渲染
        await new Promise((r) => setTimeout(r, 30))
      }

      const r = await fetch(`/api/uploads/${this.uploadId}/complete`, { method: 'POST', headers: authHeaders() })
      if (!r.ok) {
        const j = await r.json().catch(() => ({}))
        throw new Error(j.message || `合并失败 ${r.status}`)
      }
      this.result = await r.json()
      this.setState('done', { ...this.progressSnapshot(), result: this.result })
      this.onProgress(this.progressSnapshot())
      return this.result
    } catch (err) {
      this.error = err.message || '上传失败'
      this.setState('error', { ...this.progressSnapshot(), error: this.error })
      throw err
    }
  }

  pause() {
    this.aborted = true
  }

  emitProgress() {
    const snap = this.progressSnapshot()
    this.onProgress(snap)
    this.onState({ state: 'uploading', ...snap })
  }
}

export function formatBytes(n) {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(2)} MB`
}

/** 读取音频文件时长（秒），用于回填分段时长 */
export function probeAudioDuration(file) {
  return new Promise((resolve) => {
    try {
      const url = URL.createObjectURL(file)
      const au = new Audio()
      au.preload = 'metadata'
      au.onloadedmetadata = () => { const d = au.duration; URL.revokeObjectURL(url); resolve(Number.isFinite(d) ? d : 0) }
      au.onerror = () => { URL.revokeObjectURL(url); resolve(0) }
      au.src = url
    } catch { resolve(0) }
  })
}
