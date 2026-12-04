import { v4 as uuid } from 'uuid';
import { idbPut, idbGet, idbGetAll, idbDelete, idbGetAllByIndex, STORES, nextSeq } from './idb.js';

export const FIELDS = ['name', 'family', 'genus', 'habitat', 'part', 'photoMediaId', 'voiceMediaId'];
export const FIELD_LABELS = {
  name: '药材名称', family: '科', genus: '属', habitat: '生长环境',
  part: '采摘部位', photoMediaId: '照片', voiceMediaId: '语音备注',
};

function blankRecord(herbUid, user) {
  return {
    herbUid,
    name: '', family: '', genus: '', habitat: '', part: '',
    photoMediaId: null, voiceMediaId: null,
    baseRev: 0,
    localRev: 0,
    syncedRev: 0,
    dirty: false,
    lastEditBy: user.actorId,
    lastEditByName: user.name,
    updatedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  };
}

export async function listRecords() {
  const herbs = await idbGetAll(STORES.HERBS);
  const outbox = await idbGetAll(STORES.OUTBOX);
  const pendingByHerb = new Map();
  for (const op of outbox) {
    pendingByHerb.set(op.herbUid, (pendingByHerb.get(op.herbUid) || 0) + 1);
  }
  return herbs
    .map((h) => ({ ...h, pendingOps: pendingByHerb.get(h.herbUid) || 0 }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getRecord(herbUid) {
  return idbGet(STORES.HERBS, herbUid);
}

/**
 * 野外录入/编辑：先落本地库 + 本地版本链 + 发件箱，全部本地事务完成后才返回。
 * 无信号时同样可用。
 */
export async function saveRecord(input, user) {
  const isCreate = !input.herbUid;
  const herbUid = input.herbUid || uuid();
  const existing = isCreate ? blankRecord(herbUid, user) : await idbGet(STORES.HERBS, herbUid);
  if (!existing) throw new Error('RECORD_NOT_FOUND');

  const patch = {};
  for (const f of FIELDS) {
    if (f in input) {
      const v = input[f] ?? '';
      if ((existing[f] ?? '') !== v) patch[f] = v === '' ? null : v;
    }
  }
  if (!Object.keys(patch).length) return { herbUid, unchanged: true };

  const now = new Date().toISOString();
  const updated = { ...existing, ...Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v ?? ''])),
    dirty: true, localRev: existing.localRev + 1, lastEditBy: user.actorId, lastEditByName: user.name, updatedAt: now };
  await idbPut(STORES.HERBS, updated);

  // 保存该版本的完整字段快照，回退时可精确还原（不依赖后续版本的当前值）
  const fullSnapshot = {};
  for (const f of FIELDS) fullSnapshot[f] = updated[f] ?? '';
  await idbPut(STORES.REVISIONS, {
    herbUid, rev: updated.localRev, syncedRev: existing.syncedRev,
    actorId: user.actorId, actorName: user.name, patch, fullSnapshot, source: 'local', createdAt: now,
  });

  const opId = uuid();
  await idbPut(STORES.OUTBOX, {
    opId, seq: await nextSeq(), herbUid,
    type: isCreate ? 'create' : 'update',
    actorId: user.actorId, actorName: user.name,
    baseRev: existing.syncedRev,
    fields: patch, clientAt: now,
    status: 'queued', progress: 0, error: null, attempts: 0,
  });

  // 入队后主动唤醒同步引擎（离线时引擎自行跳过，恢复网络后由 online 事件接管）
  const { syncEngine } = await import('./sync.js');
  syncEngine.processQueue();
  return { herbUid, opId, changed: Object.keys(patch) };
}

/** 服务端确认后回写本地状态 */
export async function markSynced(op, serverHerb) {
  const rec = await idbGet(STORES.HERBS, op.herbUid);
  if (rec) {
    await idbPut(STORES.HERBS, {
      ...rec,
      ...(serverHerb ? {
        name: serverHerb.name, family: serverHerb.family, genus: serverHerb.genus,
        habitat: serverHerb.habitat, part: serverHerb.part,
        photoMediaId: serverHerb.photoMediaId, voiceMediaId: serverHerb.voiceMediaId,
      } : {}),
      syncedRev: serverHerb?.currentRev ?? rec.syncedRev,
      baseRev: serverHerb?.currentRev ?? rec.syncedRev,
      dirty: false,
    });
  }
  await idbDelete(STORES.OUTBOX, op.opId);
}

/** 拉取的云端记录合并进本地库（不覆盖本机未同步的修改） */
export async function mergeServerHerb(serverHerb) {
  const local = await idbGet(STORES.HERBS, serverHerb.herbUid);
  if (local) {
    if (local.dirty) return false; // 本机有未同步修改，保留本机，等同步引擎处理
    if (local.syncedRev >= serverHerb.currentRev) return false;
    await idbPut(STORES.HERBS, {
      ...local,
      name: serverHerb.name, family: serverHerb.family, genus: serverHerb.genus,
      habitat: serverHerb.habitat, part: serverHerb.part,
      photoMediaId: serverHerb.photoMediaId, voiceMediaId: serverHerb.voiceMediaId,
      syncedRev: serverHerb.currentRev, baseRev: serverHerb.currentRev, dirty: false,
      updatedAt: serverHerb.updatedAt || local.updatedAt,
    });
    return true;
  }
  await idbPut(STORES.HERBS, {
    herbUid: serverHerb.herbUid,
    name: serverHerb.name || '', family: serverHerb.family || '', genus: serverHerb.genus || '',
    habitat: serverHerb.habitat || '', part: serverHerb.part || '',
    photoMediaId: serverHerb.photoMediaId, voiceMediaId: serverHerb.voiceMediaId,
    baseRev: serverHerb.currentRev, localRev: 0, syncedRev: serverHerb.currentRev,
    dirty: false, lastEditBy: serverHerb.updatedBy || serverHerb.createdBy,
    lastEditByName: serverHerb.updatedBy || '',
    updatedAt: serverHerb.updatedAt || serverHerb.createdAt,
    createdAt: serverHerb.createdAt,
  });
  return true;
}

/** 本机版本链：每次本地保存的字段级变更 */
export async function getLocalRevisions(herbUid) {
  const rows = await idbGetAllByIndex(STORES.REVISIONS, 'herbUid', herbUid);
  let snapshot = {};
  return rows
    .sort((a, b) => a.rev - b.rev)
    .map((r) => {
      const changes = {};
      for (const [field, to] of Object.entries(r.patch)) {
        changes[field] = { from: snapshot[field] ?? null, to };
      }
      snapshot = { ...snapshot, ...r.patch };
      // 新版修订带完整快照；旧数据回退到增量快照
      return { ...r, changes, snapshot: r.fullSnapshot ? { ...r.fullSnapshot } : { ...snapshot } };
    });
}

/**
 * 按时间回退到某个本地版本：以该版本的完整快照为新值再做一次本地保存，
 * 生成新的修订（不抹掉历史），并进入发件箱同步给云端。
 */
export async function rollbackToRevision(herbUid, targetRev, user) {
  const revs = await getLocalRevisions(herbUid);
  const target = revs.find((r) => r.rev === targetRev);
  if (!target) throw new Error('REVISION_NOT_FOUND');
  const rollbackInput = { herbUid };
  for (const f of FIELDS) rollbackInput[f] = target.snapshot[f] ?? '';
  return saveRecord(rollbackInput, user);
}

export async function saveMedia(mediaId, blob, meta) {
  await idbPut(STORES.MEDIA, { mediaId, blob, ...meta, createdAt: new Date().toISOString() });
}

export async function getMedia(mediaId) {
  const local = await idbGet(STORES.MEDIA, mediaId);
  if (local) return local;
  return null;
}

export async function listMediaFor(herbUid) {
  const all = await idbGetAll(STORES.MEDIA);
  return all.filter((m) => m.herbUid === herbUid);
}
