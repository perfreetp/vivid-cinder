// 同步引擎：IndexedDB 待发队列 + 按 seq 创建顺序逐条回放 + 本地幂等键
//  - 每条队列项在创建时生成 idempotencyKey（本地 UUID），重试/续传始终复用同一键
//  - 回放严格按 seq 升序；遇到 409 CONFLICT 立即暂停在该条，等待用户逐字段裁决
//  - 网络错误把该条置 failed 并暂停；online 事件 / 手动按钮 / 定时器触发续传，
//    已 syncing 的项（可能已到达服务端）用同一幂等键重试，服务端去重
import { idb, kvGet, kvSet } from '../lib/idb.js';
import { api, ApiError } from '../api/client.js';
import { uuid, Q } from '../lib/contract.js';

const SEQ_KEY = 'queueSeq';
const CLIENT_KEY = 'clientId';
const AUTHOR_KEY = 'author';
const FORCE_OFFLINE_KEY = 'forceOffline';

class SyncEngine {
  constructor() {
    this.queue = [];
    this.running = false;          // 回放循环是否在跑
    this.pausedByConflict = null; // 等待裁决的队列项 id
    this.lastError = null;
    this.lastSyncAt = null;
    this.logs = [];                // 回放事件日志（最近 120 条）
    this.listeners = new Set();
    this.clientId = null;
    this.author = '林岚（外勤采编）';
    this.forceOffline = false;
    this._timer = null;
    this._initialized = false;
  }

  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { const snap = this.snapshot(); this.listeners.forEach((fn) => { try { fn(snap); } catch { /* listener */ } }); }
  snapshot() {
    return {
      queue: this.queue,
      running: this.running,
      pausedByConflict: this.pausedByConflict,
      lastError: this.lastError,
      lastSyncAt: this.lastSyncAt,
      logs: this.logs.slice(-80),
      clientId: this.clientId,
      author: this.author,
      forceOffline: this.forceOffline,
      online: typeof navigator !== 'undefined' ? navigator.onLine : true,
      counts: this.counts(),
    };
  }
  counts() {
    const c = { total: this.queue.length, queued: 0, syncing: 0, synced: 0, conflict: 0, failed: 0, remote: 0, pending: 0 };
    for (const it of this.queue) {
      if (it.status === Q.QUEUED) c.queued++;
      else if (it.status === Q.SYNCING) c.syncing++;
      else if (it.status === Q.SYNCED) c.synced++;
      else if (it.status === Q.CONFLICT) c.conflict++;
      else if (it.status === Q.FAILED) c.failed++;
      else if (it.status === Q.REMOTE) c.remote++;
    }
    c.pending = c.queued + c.syncing + c.failed;
    return c;
  }

  log(level, message, extra) {
    this.logs.push({ t: new Date().toISOString(), level, message, extra: extra ?? null });
    if (this.logs.length > 200) this.logs = this.logs.slice(-200);
    this.emit();
  }

  async init() {
    if (this._initialized) return;
    this._initialized = true;
    this.clientId = await kvGet(CLIENT_KEY, null);
    if (!this.clientId) { this.clientId = `c-${uuid().slice(0, 12)}`; await kvSet(CLIENT_KEY, this.clientId); }
    this.author = await kvGet(AUTHOR_KEY, this.author);
    this.forceOffline = await kvGet(FORCE_OFFLINE_KEY, false);
    this.queue = (await idb.all('queue')).sort((a, b) => a.seq - b.seq);
    // 上次中断时停在 syncing 的项：回到 queued，等待续传（幂等键不变）
    let touched = false;
    for (const it of this.queue) {
      if (it.status === Q.SYNCING) { it.status = Q.QUEUED; it.note = '上次回放中断，将用原幂等键续传'; await idb.set('queue', it); touched = true; }
    }
    const conflict = this.queue.find((i) => i.status === Q.CONFLICT);
    if (conflict) this.pausedByConflict = conflict.id;
    window.addEventListener('online', () => { this.log('info', '浏览器报告网络已恢复，自动续传'); this.kick(); });
    window.addEventListener('offline', () => this.log('warn', '浏览器报告网络已断开，改动继续留在本地队列'));
    // 每 8 秒尝试续传失败/待发项（仅在有未完成项且未在跑时）
    this._timer = setInterval(() => this.kick(), 8000);
    this.emit();
    if (this.isOnline()) this.kick();
  }

  async setAuthor(name) { this.author = name || this.author; await kvSet(AUTHOR_KEY, this.author); this.emit(); }
  async setForceOffline(on) {
    this.forceOffline = !!on;
    await kvSet(FORCE_OFFLINE_KEY, this.forceOffline);
    this.log(on ? 'warn' : 'info', on ? '已开启「模拟断网」：所有同步请求将在本地拦截' : '已关闭模拟断网');
    this.emit();
    if (!on) this.kick();
  }
  isOnline() { return (typeof navigator === 'undefined' ? true : navigator.onLine) && !this.forceOffline; }

  /**
   * 入队一条字段改动（离线-first）。
   * input: { pageNo, field, kind, value, baseVersion, baseValue, summary?, blockName? }
   * 返回队列项。
   */
  async enqueue(input) {
    const seq = (await kvGet(SEQ_KEY, 0)) + 1;
    await kvSet(SEQ_KEY, seq);
    const item = {
      id: uuid(),
      seq,
      idempotencyKey: uuid(),           // 本地生成的幂等键，终身复用
      clientId: this.clientId,
      author: this.author,
      pageNo: input.pageNo,
      field: input.field,
      kind: input.kind || 'set',
      value: input.value,
      baseVersion: input.baseVersion ?? 0,
      baseValue: input.baseValue ?? null,
      summary: input.summary ?? null,
      blockName: input.blockName ?? null,
      status: Q.QUEUED,
      attempts: 0,
      createdAt: new Date().toISOString(),
      syncedAt: null,
      serverVersion: null,
      conflict: null,
      note: null,
    };
    await idb.set('queue', item);
    this.queue.push(item);
    this.queue.sort((a, b) => a.seq - b.seq);
    this.log('info', `#${seq} 已入待发队列：P${item.pageNo} ${item.field}（幂等键 ${item.idempotencyKey.slice(0, 8)}…）`);
    this.emit();
    this.kick();
    return item;
  }

  /** 手动/自动触发回放 */
  kick() {
    if (this.running) return;
    if (!this.isOnline()) return;
    if (this.pausedByConflict) return; // 有冲突待裁决时暂停整条回放
    const next = this.queue.find((i) => i.status === Q.QUEUED || i.status === Q.FAILED);
    if (!next) { this.emit(); return; }
    this._runLoop();
  }

  async _runLoop() {
    if (this.running) return;
    this.running = true;
    this.lastError = null;
    this.emit();
    try {
      while (true) {
        if (!this.isOnline()) { this.log('warn', '网络不可用，回放暂停（进度已保存，恢复后从该位置续传）'); break; }
        if (this.pausedByConflict) { this.log('warn', '存在待裁决冲突，回放暂停，裁决后继续'); break; }
        const item = this.queue.find((i) => i.status === Q.QUEUED || i.status === Q.FAILED);
        if (!item) { this.log('success', `队列全部回放完成（共 ${this.queue.filter((i) => i.status === Q.SYNCED || i.status === Q.REMOTE).length} 条已落地）`); this.lastSyncAt = new Date().toISOString(); break; }

        item.status = Q.SYNCING;
        item.attempts += 1;
        await idb.set('queue', item);
        this.emit();
        this.log('info', `回放 #${item.seq}：P${item.pageNo} ${item.field}（第 ${item.attempts} 次，键 ${item.idempotencyKey.slice(0, 8)}…）`);

        try {
          const resp = await api.postOp({
            idempotencyKey: item.idempotencyKey,
            clientId: item.clientId,
            author: item.author,
            pageNo: item.pageNo,
            field: item.field,
            kind: item.kind,
            baseVersion: item.baseVersion,
            baseValue: item.baseValue,
            value: item.value,
            createdAt: item.createdAt,
          });
          if (resp.outcome === 'duplicate') {
            item.note = '服务端已有该幂等键记录（上次请求可能已到达），确认未重复写入';
            this.log('success', `#${item.seq} 幂等命中：服务端已存在，跳过重复写入`);
          } else {
            this.log('success', `#${item.seq} 已同步，线上字段版本 v${resp.version}`);
          }
          item.status = Q.SYNCED;
          item.syncedAt = new Date().toISOString();
          item.serverVersion = resp.state?.version ?? resp.version ?? null;
          item.conflict = null;
          item.lastError = null;
          await idb.set('queue', item);
          this._applyServerState(resp.state);
          this.emit();
        } catch (e) {
          if (e instanceof ApiError && e.kind === 'CONFLICT') {
            item.status = Q.CONFLICT;
            item.conflict = e.payload; // {pageNo,field,localValue,server:{...}}
            await idb.set('queue', item);
            this.pausedByConflict = item.id;
            this.log('error', `#${item.seq} 冲突：P${item.pageNo} ${item.field} 已被 ${e.payload.server?.updatedBy || '他人'} 改为 v${e.payload.server?.version}，等待逐字段裁决`);
            this.emit();
            break; // 停在冲突条，裁决后继续后面的
          }
          // 网络/超时/5xx：标记 failed，保留位置与幂等键，稍后续传
          item.status = Q.FAILED;
          item.lastError = e.message;
          await idb.set('queue', item);
          this.lastError = e.message;
          this.log('error', `#${item.seq} 回放中断：${e.message}。进度已保存，恢复网络后从本条继续`);
          this.emit();
          break;
        }
      }
    } finally {
      this.running = false;
      this.emit();
    }
  }

  /** 服务端返回最新字段状态时，刷新本地 fields 缓存（供版面即时反映线上值） */
  async _applyServerState(state) {
    if (!state || state.pageNo == null || !state.field) return;
    const key = `${state.pageNo}::${state.field}`;
    const rec = await idb.get('fields', key);
    const next = {
      key,
      pageNo: state.pageNo,
      field: state.field,
      value: state.value,
      version: state.version,
      updatedBy: state.author,
      updatedAt: state.updatedAt,
      origin: 'server',
      localDirty: false,
    };
    await idb.set('fields', next);
    if (rec) { /* 保留历史版本链 */ }
  }

  /**
   * 冲突裁决。
   * decision='local'：以线上最新版本为基线，用新的裁决幂等键重放本地值
   * decision='remote'：放弃本地值，采用线上值
   * 完成后把冲突项标记为 synced/resolved-remote，并继续回放后续队列。
   */
  async resolveConflict(itemId, decision) {
    const item = this.queue.find((i) => i.id === itemId);
    if (!item || item.status !== Q.CONFLICT || !item.conflict) throw new Error('冲突项不存在或已裁决');
    const c = item.conflict;
    const resolutionKey = uuid();
    this.log('info', `裁决 #${item.seq} P${item.pageNo} ${item.field}：${decision === 'local' ? '保留本地值' : '采用线上值'}`);
    try {
      const payload = {
        resolutionKey,
        conflictKey: item.idempotencyKey,
        clientId: this.clientId,
        author: this.author,
        pageNo: item.pageNo,
        field: item.field,
        decision,
        baseVersion: c.server.version,
        value: decision === 'local' ? item.value : undefined,
      };
      const resp = await api.resolveConflict(payload);
      if (decision === 'local') {
        item.status = Q.SYNCED;
        item.syncedAt = new Date().toISOString();
        item.serverVersion = resp.state?.version ?? null;
        item.resolutionKey = resolutionKey;
        item.note = `冲突裁决：保留本地（裁决键 ${resolutionKey.slice(0, 8)}…）`;
        this.log('success', `#${item.seq} 已按“保留本地”写入，线上版本 v${item.serverVersion}`);
      } else {
        item.status = Q.REMOTE;
        item.syncedAt = new Date().toISOString();
        item.serverVersion = c.server.version;
        item.resolutionKey = resolutionKey;
        item.value = c.server.value; // 本地记录对齐线上
        item.note = `冲突裁决：采用线上（${c.server.updatedBy || '他人'} v${c.server.version}）`;
        this.log('success', `#${item.seq} 已按“采用线上”放弃本地改动`);
      }
      item.conflict = null;
      await idb.set('queue', item);
      await this._applyServerState(resp.state);
      this.pausedByConflict = null;
      this.emit();
      // 选完继续回放后面几条
      setTimeout(() => this.kick(), 120);
      return { ok: true, item };
    } catch (e) {
      if (e instanceof ApiError && e.kind === 'CONFLICT') {
        // 裁决时线上又被改动：更新冲突载荷，让用户重新选择
        item.conflict = e.payload;
        await idb.set('queue', item);
        this.log('error', `裁决时发现线上再次变更，已刷新冲突对比，请重新选择`);
        this.emit();
        throw new Error('线上值在你裁决期间又被修改，请重新选择保留哪一份');
      }
      this.log('error', `裁决提交失败：${e.message}（可重试）`);
      this.emit();
      throw e;
    }
  }

  /** 手动重试所有 failed 项 */
  async retryFailed() {
    for (const it of this.queue) if (it.status === Q.FAILED) { it.status = Q.QUEUED; await idb.set('queue', it); }
    this.log('info', '已将失败项重新置为待发');
    this.emit();
    this.kick();
  }

  /** 重试单条失败项（续传位置不变，幂等键不变） */
  async retryItem(id) {
    const it = this.queue.find((i) => i.id === id);
    if (!it) return;
    it.status = Q.QUEUED;
    it.lastError = null;
    await idb.set('queue', it);
    this.log('info', `#${it.seq} 已重新置为待发，将用原幂等键续传`);
    this.emit();
    this.kick();
  }

  /** 清空已完成（synced/resolved-remote）的队列记录（不影响已落库数据） */
  async clearCompleted() {
    const done = this.queue.filter((i) => i.status === Q.SYNCED || i.status === Q.REMOTE);
    for (const it of done) await idb.del('queue', it.id);
    this.queue = this.queue.filter((i) => !(i.status === Q.SYNCED || i.status === Q.REMOTE));
    this.log('info', `已清理 ${done.length} 条已完成队列记录`);
    this.emit();
  }

  /** 重置本地全部数据（演示用） */
  async resetAll() {
    await idb.clearAll();
    this.queue = []; this.logs = []; this.pausedByConflict = null; this.lastSyncAt = null;
    this.clientId = null;
    this.emit();
  }
}

export const syncEngine = new SyncEngine();
