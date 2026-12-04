import { getDB } from './db.js';
import { STORES, STATUS } from '../utils/constants.js';

/** 队列状态迁移唯一写入口，组件不得直接改 status */
export const queueRepo = {
  async add(record) {
    await (await getDB()).put(STORES.RECORDS, record);
    return record;
  },

  async get(id) {
    return (await getDB()).get(STORES.RECORDS, id);
  },

  async all() {
    return (await getDB()).getAllFromIndex(STORES.RECORDS, 'by_createdAt');
  },

  async byStatus(status) {
    return (await getDB()).getAllFromIndex(STORES.RECORDS, 'by_status', status);
  },

  /** 领取最老的一条 queued 记录并置为 syncing（串行 claim，避免重复上传） */
  async claimOldest() {
    const db = await getDB();
    const tx = db.transaction(STORES.RECORDS, 'readwrite');
    const idx = tx.store.index('by_status_created');
    // 复合索引 [status, createdAt]：限定 queued 后取第一条即最老
    const range = IDBKeyRange.bound([STATUS.QUEUED, 0], [STATUS.QUEUED, Number.MAX_SAFE_INTEGER]);
    const next = await idx.get(range);
    if (!next) {
      await tx.done;
      return null;
    }
    next.status = STATUS.SYNCING;
    next.updatedAt = Date.now();
    await tx.store.put(next);
    await tx.done;
    return next;
  },

  async markSynced(id, serverRecordId) {
    const db = await getDB();
    const rec = await db.get(STORES.RECORDS, id);
    if (!rec) return;
    rec.status = STATUS.SYNCED;
    rec.serverRecordId = serverRecordId || rec.serverRecordId;
    rec.conflictId = null;
    rec.lastError = null;
    rec.updatedAt = Date.now();
    await db.put(STORES.RECORDS, rec);
  },

  async markConflict(id, conflictId) {
    const db = await getDB();
    const rec = await db.get(STORES.RECORDS, id);
    if (!rec) return;
    rec.status = STATUS.CONFLICT;
    rec.conflictId = conflictId;
    rec.updatedAt = Date.now();
    await db.put(STORES.RECORDS, rec);
  },

  /** 临时失败重新排队，指数退避信息写 retryCount/lastError */
  async requeue(id, error) {
    const db = await getDB();
    const rec = await db.get(STORES.RECORDS, id);
    if (!rec) return;
    rec.status = STATUS.QUEUED;
    rec.retryCount = (rec.retryCount || 0) + 1;
    rec.lastError = error?.message || String(error);
    rec.nextAttemptAt = Date.now() + backoffMs(rec.retryCount);
    rec.updatedAt = Date.now();
    await db.put(STORES.RECORDS, rec);
  },

  async markFailed(id, error) {
    const db = await getDB();
    const rec = await db.get(STORES.RECORDS, id);
    if (!rec) return;
    rec.status = STATUS.FAILED;
    rec.lastError = error?.message || String(error);
    rec.updatedAt = Date.now();
    await db.put(STORES.RECORDS, rec);
  },

  /** 退避时间未到：claim 出来的 syncing 记录原样退回 queued */
  async requeueEarly(record) {
    const db = await getDB();
    record.status = STATUS.QUEUED;
    record.updatedAt = Date.now();
    await db.put(STORES.RECORDS, record);
  },

  /** 手动重试失败记录 */
  async retry(id) {
    const db = await getDB();
    const rec = await db.get(STORES.RECORDS, id);
    if (!rec) return;
    rec.status = STATUS.QUEUED;
    rec.nextAttemptAt = 0;
    rec.updatedAt = Date.now();
    await db.put(STORES.RECORDS, rec);
  },

  /** 冲突解决后按服务端结果落定 */
  async resolveConflictLocal(id, serverRecord) {
    const db = await getDB();
    const rec = await db.get(STORES.RECORDS, id);
    if (!rec) return;
    rec.status = STATUS.SYNCED;
    rec.serverRecordId = serverRecord?.recordId || rec.serverRecordId;
    rec.conflictId = null;
    rec.lastError = null;
    rec.updatedAt = Date.now();
    await db.put(STORES.RECORDS, rec);
  },
};

function backoffMs(retryCount) {
  const steps = [5_000, 15_000, 30_000, 60_000, 300_000];
  return steps[Math.min(retryCount - 1, steps.length - 1)];
}
