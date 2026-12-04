import { api } from './api.js';
import { queueRepo } from './queueRepo.js';
import { conflictRepo } from './conflictRepo.js';
import { getMeta, setMeta } from './metaRepo.js';
import { getDB } from './db.js';
import { STATUS, STORES, META_KEYS, SYNC_INTERVAL_MS } from '../utils/constants.js';

const listeners = new Set();
let state = {
  online: typeof navigator !== 'undefined' ? navigator.onLine : true,
  isSyncing: false,
  lastSyncAt: null,
  queueCounts: { queued: 0, syncing: 0, synced: 0, conflict: 0, failed: 0, total: 0 },
};

let drainPromise = null;
let timer = null;
let started = false;

function emit() {
  for (const fn of listeners) fn(state);
}

export function subscribe(fn) {
  listeners.add(fn);
  fn(state);
  return () => listeners.delete(fn);
}

export function getState() {
  return state;
}

async function refreshCounts() {
  const db = await getDB();
  const all = await db.getAll(STORES.RECORDS);
  const counts = { queued: 0, syncing: 0, synced: 0, conflict: 0, failed: 0, total: all.length };
  for (const r of all) counts[r.status] = (counts[r.status] || 0) + 1;
  state = { ...state, queueCounts: counts };
  emit();
}

function isTransient(err) {
  // 无网络、超时、5xx、429 都可重试；409 已单独处理，其余 4xx 为永久失败
  if (err.status === 409) return false;
  if (err.status && err.status >= 400 && err.status < 500 && err.status !== 429) return false;
  return true;
}

function buildForm(item) {
  const fd = new FormData();
  fd.append('clientId', item.id);
  fd.append('pointId', item.pointId);
  fd.append('shiftInstanceId', item.shiftInstanceId);
  fd.append('sentinelId', item.sentinelId);
  fd.append('lat', item.lat);
  fd.append('lng', item.lng);
  if (item.accuracy != null) fd.append('accuracy', item.accuracy);
  fd.append('ts', item.ts);
  if (item.note) fd.append('note', item.note);
  fd.append('photo', item.photoBlob, `checkin-${item.id}.jpg`);
  return fd;
}

/** 串行清空本地队列：单飞锁 + 逐条 claim */
export function drain() {
  if (drainPromise) return drainPromise;
  drainPromise = (async () => {
    if (!navigator.onLine) return;
    state = { ...state, isSyncing: true };
    emit();
    try {
      while (navigator.onLine) {
        const item = await queueRepo.claimOldest();
        if (!item) break;
        if (item.nextAttemptAt && item.nextAttemptAt > Date.now()) {
          // 退避未到，退回 queued 等下一轮
          await queueRepo.requeueEarly(item);
          break;
        }
        try {
          const data = await api.uploadRecord(buildForm(item));
          if (data.status === 'conflict') {
            await conflictRepo.upsert({ ...data.conflict, localRecordId: item.id });
            await queueRepo.markConflict(item.id, data.conflict.id);
          } else {
            await queueRepo.markSynced(item.id, data.record?.recordId);
          }
        } catch (err) {
          if (err.status === 409 && err.data?.conflict) {
            await conflictRepo.upsert({ ...err.data.conflict, localRecordId: item.id });
            await queueRepo.markConflict(item.id, err.data.conflict.id);
          } else if (isTransient(err)) {
            await queueRepo.requeue(item.id, err);
            break; // 等退避/下一轮触发，避免忙等
          } else {
            await queueRepo.markFailed(item.id, err);
          }
        } finally {
          await refreshCounts();
        }
      }
      state = { ...state, lastSyncAt: Date.now() };
      await setMeta(META_KEYS.LAST_SYNC, state.lastSyncAt);
    } finally {
      state = { ...state, isSyncing: false };
      await refreshCounts();
      drainPromise = null;
    }
  })();
  return drainPromise;
}

/** 冲突裁决后立刻回写服务端并更新本地状态 */
export async function resolveConflict(localRecordId, conflictId, decision) {
  const result = await api.resolveConflict(conflictId, decision);
  await conflictRepo.markResolved(conflictId);
  await queueRepo.resolveConflictLocal(localRecordId, result.record);
  await refreshCounts();
  return result;
}

/** 服务端补发的 open 冲突与本地记录对账（刷新页面/重登后） */
export async function reconcileConflicts() {
  if (!navigator.onLine) return;
  try {
    const remote = await api.openConflicts();
    const local = await (await getDB()).getAll(STORES.RECORDS);
    for (const c of remote) {
      // 上传 409 时本地记录尚无 serverRecordId，按点位+班次+本地 queued/conflict 记录匹配
      const match =
        local.find((r) => r.serverRecordId === c.mine?.recordId) ||
        local.find(
          (r) =>
            r.pointId === c.pointId &&
            r.shiftInstanceId === c.shiftInstanceId &&
            [STATUS.QUEUED, STATUS.SYNCING, STATUS.CONFLICT].includes(r.status)
        );
      await conflictRepo.upsert({ ...c, localRecordId: match?.id ?? c.localRecordId });
      if (match && match.status !== STATUS.CONFLICT) {
        await queueRepo.markConflict(match.id, c.id);
      }
    }
    await refreshCounts();
  } catch {
    /* 离线或未登录时静默 */
  }
}

export async function restoreState() {
  state = { ...state, lastSyncAt: (await getMeta(META_KEYS.LAST_SYNC)) || null };
  await refreshCounts();
}

export function setOnline(online) {
  state = { ...state, online };
  emit();
  if (online) drain();
}

let debounceTimer = null;
export function scheduleDrain(delay = 2_000) {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => drain(), delay);
}

const onOnline = () => setOnline(true);
const onOffline = () => setOnline(false);

export function startEngine() {
  if (started) return;
  started = true;
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  timer = setInterval(() => {
    if (navigator.onLine) {
      drain();
      reconcileConflicts();
    }
  }, SYNC_INTERVAL_MS);
  restoreState().then(() => drain()).then(reconcileConflicts);
}

export function stopEngine() {
  started = false;
  clearInterval(timer);
  timer = null;
  window.removeEventListener('online', onOnline);
  window.removeEventListener('offline', onOffline);
}
