import { db } from '../db/sqlite.js';
import { config } from '../config.js';
import { getInstancePoints } from './shift.service.js';

/**
 * 漏打/迟到判定（只认服务端已同步的有效记录 active/merged）。
 * done   : 有有效记录且 ts <= planned_at + 宽限
 * late   : 有有效记录但超出宽限
 * missed : 无有效记录且 now > planned_at + 宽限（标红）
 * pending: 宽限时间未到
 */
export function computeShiftStatus(instanceId, now = Date.now()) {
  const planned = getInstancePoints(instanceId);
  const graceMs = config.missGraceMinutes * 60_000;

  return planned.map((p) => {
    const plannedMs = new Date(p.planned_at).getTime();
    const record = db
      .prepare(
        `SELECT * FROM records
         WHERE shift_instance_id = ? AND point_id = ?
           AND status IN ('active', 'merged')
         ORDER BY ts ASC LIMIT 1`
      )
      .get(instanceId, p.point_id);

    let status = 'pending';
    if (record) {
      status = record.ts <= plannedMs + graceMs ? 'done' : 'late';
    } else if (now > plannedMs + graceMs) {
      status = 'missed';
    }

    return {
      pointId: p.point_id,
      pointName: p.point_name,
      seq: p.seq,
      lat: p.lat,
      lng: p.lng,
      isKeySite: p.is_key_site === 1,
      plannedAt: p.planned_at,
      plannedTs: plannedMs,
      status,
    };
  });
}

/** 巡更轨迹：有效记录按时间排序，merged 记录已在 serializeRecord 中展开双哨兵 */
export function buildTracks(instanceId) {
  const records = db
    .prepare(
      `SELECT * FROM records
       WHERE shift_instance_id = ? AND status IN ('active', 'merged')
       ORDER BY ts ASC`
    )
    .all(instanceId);
  // 延迟引入避免循环依赖
  return records;
}
