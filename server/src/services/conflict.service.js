import crypto from 'node:crypto';
import { db, nowMs } from '../db/sqlite.js';
import { config } from '../config.js';

function photoUrl(photoPath) {
  if (!photoPath) return null;
  const name = photoPath.includes('/') || photoPath.includes('\\')
    ? photoPath.split(/[\\/]/).pop()
    : photoPath;
  return name;
}

function recordBrief(record) {
  const sentinel = db.prepare('SELECT id, name FROM sentinels WHERE id = ?').get(record.sentinel_id);
  return {
    recordId: record.id,
    sentinelId: record.sentinel_id,
    sentinelName: sentinel ? sentinel.name : '未知哨兵',
    ts: record.ts,
    tsIso: new Date(record.ts).toISOString(),
    lat: record.lat,
    lng: record.lng,
    accuracy: record.accuracy,
    note: record.note,
    photoUrl: `/api/records/${record.id}/photo`,
  };
}

export function buildConflictPayload(conflict) {
  const incoming = db.prepare('SELECT * FROM records WHERE id = ?').get(conflict.incoming_record_id);
  const existing = db.prepare('SELECT * FROM records WHERE id = ?').get(conflict.existing_record_id);
  return {
    id: conflict.id,
    status: conflict.status,
    resolution: conflict.resolution,
    windowMinutes: conflict.window_minutes,
    pointId: conflict.point_id,
    shiftInstanceId: conflict.shift_instance_id,
    mine: recordBrief(incoming),
    theirs: recordBrief(existing),
  };
}

/**
 * 记录入库 + 冲突判定。
 * @returns {{httpStatus:number, body:object}}
 * 201 created / 200 duplicate（幂等或同人去重）/ 409 conflict
 */
export function ingestRecord({ fields, file, sentinelId }) {
  // 1. clientId 幂等：重试直接返回既有结果
  const existingByClient = db
    .prepare('SELECT * FROM records WHERE client_id = ?')
    .get(fields.clientId);
  if (existingByClient) {
    const openConflict = db
      .prepare("SELECT * FROM conflicts WHERE incoming_record_id = ? AND status = 'open'")
      .get(existingByClient.id);
    if (openConflict) {
      return { httpStatus: 409, body: { status: 'conflict', conflict: buildConflictPayload(openConflict) } };
    }
    return { httpStatus: 200, body: { status: 'duplicate', record: recordBrief(existingByClient) } };
  }

  const ts = Number(fields.ts);
  const recordId = crypto.randomUUID();
  const receivedAt = nowMs();

  db.prepare(
    `INSERT INTO records
       (id, client_id, shift_instance_id, point_id, sentinel_id,
        lat, lng, accuracy, ts, note, status, record_type,
        photo_path, photo_size, server_received_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 'normal', ?, ?, ?, ?)`
  ).run(
    recordId,
    fields.clientId,
    fields.shiftInstanceId,
    fields.pointId,
    sentinelId,
    Number(fields.lat),
    Number(fields.lng),
    fields.accuracy != null && fields.accuracy !== '' ? Number(fields.accuracy) : null,
    ts,
    fields.note || null,
    file ? file.filename : null,
    file ? file.size : null,
    receivedAt,
    receivedAt
  );
  const inserted = db.prepare('SELECT * FROM records WHERE id = ?').get(recordId);

  // 2. 同哨兵同点位近重复：直接去重，不制造冲突
  const dedupMs = config.dedupWindowMinutes * 60_000;
  const ownDup = db
    .prepare(
      `SELECT * FROM records
       WHERE point_id = ? AND shift_instance_id = ? AND sentinel_id = ?
         AND id <> ? AND status IN ('active', 'merged')
         AND ABS(ts - ?) <= ?
       ORDER BY ABS(ts - ?) ASC LIMIT 1`
    )
    .get(fields.pointId, fields.shiftInstanceId, sentinelId, recordId, ts, dedupMs, ts);
  if (ownDup) {
    db.prepare("UPDATE records SET status = 'superseded' WHERE id = ?").run(recordId);
    return { httpStatus: 200, body: { status: 'duplicate', record: recordBrief(ownDup) } };
  }

  // 3. 跨哨兵冲突：同点位、同班次、不同哨兵、时间窗接近
  const windowMs = config.conflictWindowMinutes * 60_000;
  const candidate = db
    .prepare(
      `SELECT * FROM records
       WHERE point_id = ? AND shift_instance_id = ? AND sentinel_id <> ?
         AND status IN ('active', 'merged')
         AND ABS(ts - ?) <= ?
       ORDER BY ABS(ts - ?) ASC LIMIT 1`
    )
    .get(fields.pointId, fields.shiftInstanceId, sentinelId, ts, windowMs, ts);

  if (candidate) {
    db.prepare("UPDATE records SET status = 'pending_conflict' WHERE id = ?").run(recordId);
    const conflictId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO conflicts
         (id, shift_instance_id, point_id, incoming_record_id, existing_record_id,
          window_minutes, status, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?)`
    ).run(
      conflictId,
      fields.shiftInstanceId,
      fields.pointId,
      recordId,
      candidate.id,
      config.conflictWindowMinutes,
      sentinelId,
      receivedAt
    );
    const conflict = db.prepare('SELECT * FROM conflicts WHERE id = ?').get(conflictId);
    return { httpStatus: 409, body: { status: 'conflict', conflict: buildConflictPayload(conflict) } };
  }

  return { httpStatus: 201, body: { status: 'created', record: recordBrief(inserted) } };
}

/** 冲突裁决：keep_mine / keep_theirs / merge（合并：两照片都留、时间取早、坐标取本条） */
export function resolveConflict(conflictId, decision) {
  const conflict = db.prepare('SELECT * FROM conflicts WHERE id = ?').get(conflictId);
  if (!conflict) {
    const err = new Error('冲突记录不存在');
    err.status = 404;
    err.code = 'CONFLICT_NOT_FOUND';
    throw err;
  }
  if (conflict.status === 'resolved') {
    // 幂等：重复裁决返回当前态
    const effectiveId = conflict.merged_record_id ||
      (conflict.resolution === 'keep_theirs' ? conflict.existing_record_id : conflict.incoming_record_id);
    return {
      conflict: buildConflictPayload(conflict),
      record: serializeRecord(db.prepare('SELECT * FROM records WHERE id = ?').get(effectiveId)),
    };
  }
  if (!['keep_mine', 'keep_theirs', 'merge'].includes(decision)) {
    const err = new Error('无效的裁决方式');
    err.status = 400;
    throw err;
  }

  const incoming = db.prepare('SELECT * FROM records WHERE id = ?').get(conflict.incoming_record_id);
  const existing = db.prepare('SELECT * FROM records WHERE id = ?').get(conflict.existing_record_id);
  let effectiveId;

  if (decision === 'keep_mine') {
    db.prepare("UPDATE records SET status = 'active' WHERE id = ?").run(incoming.id);
    db.prepare("UPDATE records SET status = 'superseded' WHERE id = ?").run(existing.id);
    effectiveId = incoming.id;
  } else if (decision === 'keep_theirs') {
    db.prepare("UPDATE records SET status = 'superseded' WHERE id = ?").run(incoming.id);
    // existing 保持 active/merged
    effectiveId = existing.id;
  } else {
    const merged = mergeRecords(incoming, existing);
    effectiveId = merged.id;
  }

  db.prepare(
    `UPDATE conflicts SET status = 'resolved', resolution = ?, merged_record_id = ?, resolved_at = ?
     WHERE id = ?`
  ).run(decision, decision === 'merge' ? effectiveId : null, nowMs(), conflictId);

  const refreshed = db.prepare('SELECT * FROM conflicts WHERE id = ?').get(conflictId);
  const effectiveRecord = db.prepare('SELECT * FROM records WHERE id = ?').get(effectiveId);
  return { conflict: buildConflictPayload(refreshed), record: serializeRecord(effectiveRecord) };
}

function mergeRecords(incoming, existing) {
  const mergedId = crypto.randomUUID();
  const receivedAt = nowMs();
  // 时间取较早，坐标取当前哨兵（incoming）本条
  db.prepare(
    `INSERT INTO records
       (id, client_id, shift_instance_id, point_id, sentinel_id,
        lat, lng, accuracy, ts, note, status, record_type,
        photo_path, photo_size, server_received_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 'merged', ?, ?, ?, ?)`
  ).run(
    mergedId,
    `merged-${mergedId}`,
    incoming.shift_instance_id,
    incoming.point_id,
    incoming.sentinel_id,
    incoming.lat,
    incoming.lng,
    incoming.accuracy,
    Math.min(incoming.ts, existing.ts),
    incoming.note,
    incoming.photo_path,
    incoming.photo_size,
    receivedAt,
    receivedAt
  );

  // 两张照片都保留
  const photos = db
    .prepare('SELECT * FROM record_photos WHERE record_id = ? ORDER BY seq')
    .all(existing.id);
  const allPhotos = [
    { path: incoming.photo_path, sentinelId: incoming.sentinel_id, sourceId: incoming.id },
    { path: existing.photo_path, sentinelId: existing.sentinel_id, sourceId: existing.id },
  ];
  // 若 existing 本身是 merged（多照片），展开其全部照片
  for (const ph of photos) {
    if (!allPhotos.some((a) => a.path === ph.photo_path)) {
      allPhotos.push({ path: ph.photo_path, sentinelId: ph.source_sentinel_id, sourceId: ph.source_record_id });
    }
  }
  const insertPhoto = db.prepare(
    `INSERT INTO record_photos (id, record_id, photo_path, source_sentinel_id, source_record_id, seq)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  allPhotos.forEach((ph, idx) => {
    if (ph.path) insertPhoto.run(crypto.randomUUID(), mergedId, ph.path, ph.sentinelId, ph.sourceId, idx);
  });

  // 两个哨兵都关联；primary = 提供经纬度的当前哨兵
  const insertSentinel = db.prepare(
    'INSERT OR IGNORE INTO record_sentinels (record_id, sentinel_id, role) VALUES (?, ?, ?)'
  );
  insertSentinel.run(mergedId, incoming.sentinel_id, 'primary');
  insertSentinel.run(mergedId, existing.sentinel_id, 'secondary');

  db.prepare("UPDATE records SET status = 'superseded' WHERE id = ?").run(incoming.id);
  db.prepare("UPDATE records SET status = 'superseded' WHERE id = ?").run(existing.id);

  return db.prepare('SELECT * FROM records WHERE id = ?').get(mergedId);
}

/** 列表/轨迹用的完整序列化（含照片数组与哨兵数组） */
export function serializeRecord(record) {
  if (!record) return null;
  const photoRows = db
    .prepare('SELECT * FROM record_photos WHERE record_id = ? ORDER BY seq')
    .all(record.id);
  let photos;
  if (photoRows.length > 0) {
    photos = photoRows.map((r) => `/api/records/${record.id}/photos/${r.seq}`);
  } else {
    photos = record.photo_path ? [`/api/records/${record.id}/photo`] : [];
  }

  const sentinelRows = db
    .prepare(
      `SELECT s.id, s.name, rs.role
       FROM record_sentinels rs JOIN sentinels s ON s.id = rs.sentinel_id
       WHERE rs.record_id = ?`
    )
    .all(record.id);
  const sentinels = sentinelRows.length > 0
    ? sentinelRows.map((r) => ({ sentinelId: r.id, name: r.name, role: r.role }))
    : (() => {
        const s = db.prepare('SELECT id, name FROM sentinels WHERE id = ?').get(record.sentinel_id);
        return s ? [{ sentinelId: s.id, name: s.name, role: 'primary' }] : [];
      })();

  const point = db.prepare('SELECT name FROM points WHERE id = ?').get(record.point_id);
  return {
    recordId: record.id,
    clientId: record.client_id,
    shiftInstanceId: record.shift_instance_id,
    pointId: record.point_id,
    pointName: point ? point.name : null,
    ts: record.ts,
    tsIso: new Date(record.ts).toISOString(),
    lat: record.lat,
    lng: record.lng,
    accuracy: record.accuracy,
    note: record.note,
    status: record.status,
    recordType: record.record_type,
    photos,
    photoUrl: photos[0] || null,
    sentinels,
  };
}

export function listOpenConflicts() {
  const rows = db.prepare("SELECT * FROM conflicts WHERE status = 'open' ORDER BY created_at").all();
  return rows.map(buildConflictPayload);
}

export function getConflictPhotoPath(recordId) {
  const record = db.prepare('SELECT id, photo_path FROM records WHERE id = ?').get(recordId);
  return record && record.photo_path ? record.photo_path : null;
}
