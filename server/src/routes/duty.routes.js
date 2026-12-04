import { Router } from 'express';
import { authRequired, roleRequired } from '../middleware/auth.js';
import { getOrCreateActiveInstance, localDate } from '../services/shift.service.js';
import { computeShiftStatus, buildTracks } from '../services/miss.service.js';
import { serializeRecord } from '../services/conflict.service.js';

const router = Router();

router.use(authRequired, roleRequired('duty'));

/** 漏打/迟到实时计算（值班员视图） */
router.get('/shift-status', (req, res) => {
  const date = req.query.date || localDate();
  const instance = getOrCreateActiveInstance(date);
  const points = computeShiftStatus(instance.id);
  res.json({
    instance: {
      id: instance.id,
      date: instance.date,
      startAt: instance.start_at,
      endAt: instance.end_at,
    },
    points,
  });
});

/** 巡更轨迹：仅同步完成后的有效记录，merged 展开双哨兵与双照片 */
router.get('/tracks', (req, res) => {
  let instanceId = req.query.shiftInstanceId;
  if (!instanceId) {
    instanceId = getOrCreateActiveInstance(req.query.date || localDate()).id;
  }
  const rows = buildTracks(instanceId);
  res.json({ shiftInstanceId: instanceId, track: rows.map(serializeRecord) });
});

export default router;
