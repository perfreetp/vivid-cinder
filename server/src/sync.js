import { randomUUID } from 'node:crypto';
import { db, nowIso, withIdempotency } from './db.js';

export const EDITABLE_FIELDS = ['name', 'family', 'genus', 'habitat', 'part', 'photoMediaId', 'voiceMediaId'];
const DB_COLUMN = {
  name: 'name',
  family: 'family',
  genus: 'genus',
  habitat: 'habitat',
  part: 'part',
  photoMediaId: 'photo_media_id',
  voiceMediaId: 'voice_media_id',
};

function rowToHerb(row) {
  if (!row) return null;
  return {
    herbUid: row.herb_uid,
    name: row.name,
    family: row.family,
    genus: row.genus,
    habitat: row.habitat,
    part: row.part,
    photoMediaId: row.photo_media_id,
    voiceMediaId: row.voice_media_id,
    currentRev: row.current_rev,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedBy: row.updated_by,
    updatedAt: row.updated_at,
  };
}

/** 按修订记录重放，重建某一版本号时的完整字段快照 */
export function snapshotAtRev(herbUid, rev) {
  const revs = db.prepare(
    'SELECT rev, fields FROM revisions WHERE herb_uid = ? AND rev <= ? ORDER BY rev ASC'
  ).all(herbUid, rev);
  const snapshot = {};
  for (const r of revs) Object.assign(snapshot, JSON.parse(r.fields));
  return snapshot;
}

function currentHerb(herbUid) {
  return rowToHerb(db.prepare('SELECT * FROM herbs WHERE herb_uid = ?').get(herbUid));
}

function applyPatch(herbUid, patch, actorId, actorName, deviceId, baseRev, opId, conflictUid = null) {
  const herb = currentHerb(herbUid);
  const nextRev = herb.currentRev + 1;
  const sets = [];
  const params = [];
  for (const [field, value] of Object.entries(patch)) {
    if (!EDITABLE_FIELDS.includes(field)) continue;
    sets.push(`${DB_COLUMN[field]} = ?`);
    params.push(value);
  }
  // 即使没有字段变更（纯保留云端的裁决），也要推进版本号并记录裁决事件
  params.push(nextRev, actorId, nowIso(), herbUid);
  db.prepare(
    `UPDATE herbs SET ${sets.length ? `${sets.join(', ')}, ` : ''}current_rev = ?, updated_by = ?, updated_at = ? WHERE herb_uid = ?`
  ).run(...params);
  db.prepare(
    `INSERT INTO revisions (herb_uid, rev, op_id, actor_id, actor_name, device_id, base_rev, fields, resolved_conflict_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    herbUid, nextRev, opId, actorId, actorName, deviceId || null, baseRev,
    JSON.stringify(patch), conflictUid, nowIso()
  );
  return nextRev;
}

/**
 * 三向比对：base（两个队员共同的祖先版本）/ local（本机新值）/ remote（云端现值）
 * 本地未改动的字段直接跟云端走；本地与云端都改且改成不同值的字段才是冲突字段。
 */
function threeWayDiff(herb, baseSnapshot, localPatch) {
  const conflicts = {};
  const autoMerged = {};
  for (const [field, localValue] of Object.entries(localPatch)) {
    if (!EDITABLE_FIELDS.includes(field)) continue;
    const baseValue = baseSnapshot[field] ?? null;
    const remoteValue = herb[field] ?? null;
    const localChanged = JSON.stringify(baseValue) !== JSON.stringify(localValue);
    if (!localChanged) continue; // 本机没改这个字段，云端值胜出
    if (JSON.stringify(remoteValue) === JSON.stringify(localValue)) continue; // 两边改成一样
    if (JSON.stringify(remoteValue) === JSON.stringify(baseValue)) {
      autoMerged[field] = localValue; // 只有本机改了，自动合并
    } else {
      const whoChanged = db.prepare(
        'SELECT actor_id, actor_name, created_at, fields FROM revisions WHERE herb_uid = ? ORDER BY rev DESC LIMIT 20'
      ).all(herb.herbUid);
      let remoteChange = null;
      for (const r of whoChanged) {
        const f = JSON.parse(r.fields);
        if (field in f && JSON.stringify(f[field]) === JSON.stringify(remoteValue)) {
          remoteChange = { actorId: r.actor_id, actorName: r.actor_name, at: r.created_at };
          break;
        }
      }
      conflicts[field] = { base: baseValue, local: localValue, remote: remoteValue, remoteChange };
    }
  }
  return { conflicts, autoMerged };
}

/**
 * 推送一个写操作（create / update）。
 * 成功 → { status: 200, body }；冲突 → { status: 409, body }；错误 → 抛出 / 返回 4xx
 */
export function pushOp(op, deviceId) {
  return withIdempotency(op.opId, deviceId, () => {
    const { type, herbUid, actorId, actorName, baseRev, clientAt } = op;
    const fields = {};
    for (const f of EDITABLE_FIELDS) if (f in (op.fields || {})) fields[f] = op.fields[f] ?? null;

    if (type === 'create') {
      const existing = currentHerb(herbUid);
      if (!existing) {
        db.prepare(
          `INSERT INTO herbs (herb_uid, name, family, genus, habitat, part, photo_media_id, voice_media_id,
                              current_rev, created_by, created_at, updated_by, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`
        ).run(
          herbUid, fields.name ?? '未命名药材', fields.family ?? null, fields.genus ?? null,
          fields.habitat ?? null, fields.part ?? null, fields.photoMediaId ?? null,
          fields.voiceMediaId ?? null, actorId, clientAt || nowIso(), actorId, clientAt || nowIso()
        );
        const rev = applyPatch(herbUid, fields, actorId, actorName, deviceId, 0, op.opId);
        return { status: 200, body: { herb: currentHerb(herbUid), rev, replayed: false } };
      }
      // 编号已存在（通常是创建操作重试过但幂等记录丢失的极端情况），退化为更新处理
    }

    const herb = currentHerb(herbUid);
    if (!herb) return { status: 404, body: { error: 'HERB_NOT_FOUND', herbUid } };
    if (baseRev > herb.currentRev) {
      return { status: 409, body: { error: 'BASE_REV_AHEAD', herbUid, serverRev: herb.currentRev } };
    }

    if (baseRev === herb.currentRev) {
      const rev = applyPatch(herbUid, fields, actorId, actorName, deviceId, baseRev, op.opId);
      return { status: 200, body: { herb: currentHerb(herbUid), rev, replayed: false } };
    }

    // baseRev < currentRev：分叉，做三向比对
    const baseSnapshot = snapshotAtRev(herbUid, baseRev);
    const { conflicts, autoMerged } = threeWayDiff(herb, baseSnapshot, fields);
    if (Object.keys(conflicts).length === 0) {
      const rev = applyPatch(herbUid, { ...autoMerged }, actorId, actorName, deviceId, baseRev, op.opId);
      return { status: 200, body: { herb: currentHerb(herbUid), rev, autoMerged, replayed: false } };
    }
    const conflictUid = randomUUID();
    db.prepare(
      `INSERT INTO conflicts (conflict_uid, herb_uid, op_id, actor_id, base_rev, server_rev, fields, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?)`
    ).run(
      conflictUid, herbUid, op.opId, actorId, baseRev, herb.currentRev,
      JSON.stringify({ localPatch: fields, conflicts, autoMerged }), nowIso()
    );
    return {
      status: 409,
      body: {
        error: 'FIELDS_CONFLICT',
        conflictUid,
        herbUid,
        opId: op.opId,
        baseRev,
        serverRev: herb.currentRev,
        conflicts,
        autoMerged,
      },
    };
  });
}

/**
 * 冲突裁决。decision: local（保留本机）/ remote（保留云端）/ manual（手工合并）
 * 无论哪种裁决，无冲突的自动合并字段都会落库；裁决人、裁决时间、裁决方式全部留痕。
 */
export function resolveConflict(conflictUid, resolution, deviceId) {
  return withIdempotency(resolution.opId, deviceId, () => {
    const row = db.prepare('SELECT * FROM conflicts WHERE conflict_uid = ?').get(conflictUid);
    if (!row) return { status: 404, body: { error: 'CONFLICT_NOT_FOUND' } };
    if (row.status === 'resolved') {
      return { status: 200, body: { conflict: conflictRowToJson(row), replayed: true } };
    }
    const stored = JSON.parse(row.fields);
    const herb = currentHerb(row.herb_uid);
    const baseSnapshot = snapshotAtRev(row.herb_uid, row.base_rev);
    // 裁决期间云端可能又前进了：重新比对，确认冲突字段集合没有变化
    const fresh = threeWayDiff(herb, baseSnapshot, stored.localPatch);
    const oldKeys = Object.keys(stored.conflicts).sort();
    const newKeys = Object.keys(fresh.conflicts).sort();
    if (JSON.stringify(oldKeys) !== JSON.stringify(newKeys) && !resolution.force) {
      return {
        status: 409,
        body: {
          error: 'CONFLICT_CHANGED',
          conflictUid,
          serverRev: herb.currentRev,
          conflicts: fresh.conflicts,
          autoMerged: fresh.autoMerged,
        },
      };
    }

    // 以存储的冲突字段为准做裁决；自动合并字段用最新比对结果（云端若已改则转为新冲突）
    const finalPatch = { ...fresh.autoMerged };
    const conflictFieldNames = oldKeys;
    for (const field of conflictFieldNames) {
      if (resolution.decision === 'local') finalPatch[field] = stored.localPatch[field];
      else if (resolution.decision === 'remote') continue;
      else if (resolution.decision === 'manual') {
        if (!(field in (resolution.manualFields || {}))) {
          return { status: 400, body: { error: 'MANUAL_FIELD_MISSING', field } };
        }
        finalPatch[field] = resolution.manualFields[field];
      }
    }

    const rev = applyPatch(
      row.herb_uid, finalPatch, resolution.actorId, resolution.actorName, deviceId,
      herb.currentRev, resolution.opId, conflictUid
    );
    const record = {
      decision: resolution.decision,
      manualFields: resolution.manualFields || null,
      arbiterId: resolution.actorId,
      arbiterName: resolution.actorName,
      at: nowIso(),
    };
    db.prepare(
      "UPDATE conflicts SET status = 'resolved', resolved_at = ?, resolved_by = ?, resolution = ? WHERE conflict_uid = ?"
    ).run(record.at, resolution.actorId, JSON.stringify(record), conflictUid);
    return { status: 200, body: { herb: currentHerb(row.herb_uid), rev, resolution: record } };
  });
}

function conflictRowToJson(row) {
  const parsed = JSON.parse(row.fields);
  return {
    conflictUid: row.conflict_uid,
    herbUid: row.herb_uid,
    opId: row.op_id,
    actorId: row.actor_id,
    baseRev: row.base_rev,
    serverRev: row.server_rev,
    status: row.status,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at,
    resolvedBy: row.resolved_by,
    resolution: row.resolution ? JSON.parse(row.resolution) : null,
    ...parsed,
  };
}

export function listConflicts(status) {
  const sql = status
    ? db.prepare('SELECT * FROM conflicts WHERE status = ? ORDER BY created_at DESC')
    : db.prepare('SELECT * FROM conflicts ORDER BY created_at DESC');
  const rows = status ? sql.all(status) : sql.all();
  return rows.map(conflictRowToJson);
}

/** 拉取：返回全量药材当前态、全部冲突（含已解决留痕）和修订游标 */
export function pull(cursor = 0) {
  const herbs = db.prepare('SELECT * FROM herbs ORDER BY created_at ASC').all().map(rowToHerb);
  const conflicts = listConflicts();
  const maxRow = db.prepare('SELECT MAX(id) AS id FROM revisions').get();
  return {
    herbs,
    conflicts,
    cursor: maxRow.id || 0,
    serverTime: nowIso(),
    pulled: (maxRow.id || 0) > cursor,
  };
}

/** 版本链：每次修订改了哪些字段、新旧值、操作人、时间，以及冲突裁决留痕 */
export function history(herbUid) {
  const herb = currentHerb(herbUid);
  if (!herb) return null;
  const rows = db.prepare('SELECT * FROM revisions WHERE herb_uid = ? ORDER BY rev ASC').all(herbUid);
  let snapshot = {};
  const revisions = rows.map((r) => {
    const patch = JSON.parse(r.fields);
    const changes = {};
    for (const [field, value] of Object.entries(patch)) {
      changes[field] = { from: snapshot[field] ?? null, to: value };
    }
    snapshot = { ...snapshot, ...patch };
    return {
      rev: r.rev,
      opId: r.op_id,
      actorId: r.actor_id,
      actorName: r.actor_name,
      deviceId: r.device_id,
      baseRev: r.base_rev,
      changes,
      snapshot: { ...snapshot },
      resolvedConflictId: r.resolved_conflict_id,
      createdAt: r.created_at,
    };
  });
  return { herb, revisions };
}
