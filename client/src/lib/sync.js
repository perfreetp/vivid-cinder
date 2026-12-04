import { apiPost, apiGet, uploadMedia, isOfflineError } from './api.js';
import {
  idbPut, idbGet, idbGetAll, idbDelete, STORES, getOutboxOrdered,
} from './idb.js';
import { markSynced, mergeServerHerb, getMedia } from './records.js';
import { getDeviceId } from '../team.js';

const HEARTBEAT_MS = 15_000;

class SyncEngine {
  constructor() {
    this.listeners = new Set();
    this.running = false;
    this.generation = 0;
    this.online = navigator.onLine;
    this.lastError = null;
    this.lastSyncAt = null;
    this.heartbeatTimer = null;
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    for (const fn of this.listeners) {
      try { fn(this.snapshot()); } catch (e) { console.error('sync listener error', e); }
    }
  }

  snapshot() {
    return { online: this.online, running: this.running, lastError: this.lastError, lastSyncAt: this.lastSyncAt };
  }

  start(user) {
    this.user = user;
    this.generation += 1; // 旧的处理循环（StrictMode 双挂载残留）见到代际变化会自行退出
    window.addEventListener('online', this.handleOnline);
    window.addEventListener('offline', this.handleOffline);
    clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = setInterval(() => this.heartbeat(), HEARTBEAT_MS);
    // 看门狗：兜底保证「在线 + 有积压」一定会触发同步，
    // 不依赖 online 事件（事件可能在组件重挂载的竞态窗口里被无效调用吞掉）
    clearInterval(this.watchdogTimer);
    this.watchdogTimer = setInterval(() => this.processQueue(), 3000);
    this.heartbeat();
    this.pull(); // 上线先拉云端
    this.processQueue();
  }

  stop() {
    this.generation += 1; // 令正在运行的循环在下一个 await 点退出
    this.running = false;
    window.removeEventListener('online', this.handleOnline);
    window.removeEventListener('offline', this.handleOffline);
    clearInterval(this.heartbeatTimer);
    clearInterval(this.watchdogTimer);
  }

  handleOnline = () => {
    this.online = true;
    this.emit();
    this.heartbeat(); // 恢复网络立即上报一次待同步/冲突数，不必等定时器
    this.pull();
    this.processQueue();
  };

  handleOffline = () => {
    this.online = false;
    this.emit();
  };

  async heartbeat() {
    if (!this.user || !navigator.onLine) return;
    try {
      const [outbox, conflicts] = await Promise.all([
        getOutboxOrdered(), idbGetAll(STORES.CONFLICTS),
      ]);
      await apiPost('/api/heartbeat', {
        deviceId: getDeviceId(),
        actorId: this.user.actorId,
        actorName: this.user.name,
        pending: outbox.length,
        conflicts: conflicts.filter((c) => c.status === 'open').length,
      });
    } catch { /* 心跳失败静默，下次再报 */ }
  }

  /** 拉取云端药材与冲突，合并进本地库 */
  async pull() {
    if (!navigator.onLine) return;
    try {
      const data = await apiGet('/api/sync/pull?cursor=0');
      for (const herb of data.herbs) await mergeServerHerb(herb);
      for (const c of data.conflicts) {
        // 本地已裁决的冲突不被云端旧状态覆盖；其余以服务端为准并保留本机补充字段
        const local = await idbGet(STORES.CONFLICTS, c.conflictUid);
        if (local?.status === 'resolved' && c.status === 'open') continue;
        await idbPut(STORES.CONFLICTS, { ...local, ...c });
      }
      this.lastSyncAt = data.serverTime;
      this.lastError = null;
      this.emit();
    } catch (err) {
      this.lastError = isOfflineError(err) ? null : err.message;
      this.emit();
    }
  }

  /** 发件箱严格按 seq 顺序处理；任一操作未决时不启动新批次，保证顺序上传 */
  async processQueue() {
    if (this.running || !navigator.onLine) return;
    this.running = true;
    const runId = (this.runId || 0) + 1;
    this.runId = runId;
    const gen = this.generation;
    const stale = () => gen !== this.generation || this.runId !== runId;
    this.emit();
    try {
      // eslint-disable-next-line no-constant-condition
      while (navigator.onLine) {
        if (stale()) break; // 被 stop()/新 start() 取代
        const queue = await getOutboxOrdered();
        if (!queue.length) {
          // 队列暂时为空：安排一次短延迟补偿检查，覆盖 StrictMode 双挂载、
          // 保存与挂载竞态等场景下漏掉的入队
          await new Promise((r) => setTimeout(r, 400));
          if (stale()) break;
          const again = await getOutboxOrdered();
          if (!again.length) break;
          continue;
        }
        const op = queue[0]; // FIFO
        try {
          await this.ensureMediaUploaded(op);
          if (stale()) break;
          await this.pushOne(op);
        } catch (err) {
          if (isOfflineError(err)) {
            await this.updateOp(op.opId, { status: 'waiting', error: '离线，恢复网络后自动续传' });
            this.lastError = null;
            break; // 网络断了：整队暂停，保持顺序
          }
          if (err.status === 409 && err.body?.error === 'FIELDS_CONFLICT') {
            await this.handleConflict(op, err.body);
            continue; // 冲突已转人工裁决，本操作出队，继续下一条
          }
          // 4xx 数据类错误：保留在队头并暂停整队，显示原因等待人工重试（自动重试无意义）
          if (err.status >= 400 && err.status < 500) {
            await this.updateOp(op.opId, {
              status: 'failed', progress: 0, attempts: (op.attempts || 0) + 1,
              error: friendlyError(err),
            });
            break;
          }
          // 网络抖动/服务端 5xx：记录原因后自动退避重试，最多 5 次
          const attempts = (op.attempts || 0) + 1;
          await this.updateOp(op.opId, {
            status: 'failed', progress: 0, attempts,
            error: friendlyError(err),
          });
          if (attempts >= 5) break;
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
      this.lastError = null;
    } finally {
      if (!stale()) this.running = false; // 代际已变时由新的 start() 负责接管
      this.heartbeat();
      this.emit();
    }
  }

  /** 操作引用的本地媒体必须先按顺序上传，拿到稳定 mediaId（此处 ID 客户端预生成，天然稳定） */
  async ensureMediaUploaded(op) {
    const refs = [op.fields?.photoMediaId, op.fields?.voiceMediaId].filter(Boolean);
    for (const mediaId of refs) {
      const local = await getMedia(mediaId);
      if (!local || local.uploaded) continue;
      await this.updateOp(op.opId, { status: 'uploading-media', progress: 0, error: null });
      await uploadMedia(
        mediaId, local.blob, local.kind, op.actorId, op.herbUid,
        (progress) => this.updateOp(op.opId, { progress })
      );
      await idbPut(STORES.MEDIA, { ...local, uploaded: true });
    }
  }

  async pushOne(op) {
    await this.updateOp(op.opId, { status: 'uploading', progress: 50, error: null });
    const result = await apiPost('/api/sync/push', op);
    await this.updateOp(op.opId, { status: 'uploading', progress: 90 });
    await markSynced(op, result.herb);
    this.emit();
  }

  async handleConflict(op, body) {
    await idbPut(STORES.CONFLICTS, {
      ...body,
      actorName: op.actorName,
      status: 'open',
      localPatch: body.localPatch || op.fields,
      receivedAt: new Date().toISOString(),
    });
    await idbDelete(STORES.OUTBOX, op.opId);
    const rec = await idbGet(STORES.HERBS, op.herbUid);
    if (rec) await idbPut(STORES.HERBS, { ...rec, dirty: true });
    this.emit();
  }

  async updateOp(opId, patch) {
    const op = await idbGet(STORES.OUTBOX, opId);
    if (op) await idbPut(STORES.OUTBOX, { ...op, ...patch });
    this.emit();
  }

  async retryOp(opId) {
    const op = await idbGet(STORES.OUTBOX, opId);
    if (op) await this.updateOp(opId, { status: 'queued', error: null, attempts: 0 });
    return this.processQueue();
  }

  async retryAll() {
    const queue = await getOutboxOrdered();
    for (const op of queue) await this.updateOp(op.opId, { status: 'queued', error: null, attempts: 0 });
    return this.processQueue();
  }

  /**
   * 冲突裁决：保留本地 / 保留云端 / 手工合并。
   * 裁决结果写回本地库，并由服务端记录裁决人与裁决时间（opId 幂等）。
   */
  async resolveConflict(conflictUid, decision, manualFields, user) {
    const conflict = await idbGet(STORES.CONFLICTS, conflictUid);
    if (!conflict) throw new Error('CONFLICT_NOT_FOUND');
    const opId = crypto.randomUUID();
    const result = await apiPost(`/api/sync/conflicts/${conflictUid}/resolve`, {
      opId, decision, manualFields: decision === 'manual' ? manualFields : undefined,
      actorId: user.actorId, actorName: user.name,
    });
    await idbPut(STORES.CONFLICTS, { ...conflict, status: 'resolved', resolution: result.resolution });
    // 裁决结果强制写回本机（此时本机脏值已被裁决取代），清除待同步标记
    if (result.herb) {
      const local = await idbGet(STORES.HERBS, conflict.herbUid);
      if (local) {
        const resolutionPatch = {};
        for (const f of ['name', 'family', 'genus', 'habitat', 'part', 'photoMediaId', 'voiceMediaId']) {
          if ((local[f] ?? '') !== (result.herb[f] ?? '')) resolutionPatch[f] = result.herb[f] ?? null;
        }
        const now = new Date().toISOString();
        await idbPut(STORES.HERBS, {
          ...local,
          name: result.herb.name, family: result.herb.family, genus: result.herb.genus,
          habitat: result.herb.habitat, part: result.herb.part,
          photoMediaId: result.herb.photoMediaId, voiceMediaId: result.herb.voiceMediaId,
          syncedRev: result.rev, baseRev: result.rev, dirty: false,
          localRev: local.localRev + 1,
          lastEditBy: user.actorId, lastEditByName: user.name,
          updatedAt: now,
        });
        if (Object.keys(resolutionPatch).length) {
          await idbPut(STORES.REVISIONS, {
            herbUid: conflict.herbUid, rev: local.localRev + 1, syncedRev: result.rev,
            actorId: user.actorId, actorName: user.name,
            patch: resolutionPatch, source: `conflict-resolution:${decision}`, createdAt: now,
          });
        }
      }
    }
    this.heartbeat();
    this.emit();
    return result;
  }
}

function friendlyError(err) {
  if (err.status === 400) return `请求被拒绝：${err.body?.message || err.body?.error || '数据格式有误'}`;
  if (err.status === 404) return '云端找不到该药材记录（可能已被删除）';
  if (err.status >= 500) return `服务端错误（${err.status}），将自动重试`;
  return err.body?.error || err.message || '上传失败';
}

export const syncEngine = new SyncEngine();
