import { Router } from 'express';
import { authRequired } from '../middleware/auth.js';
import { listShiftDefs, getOrCreateActiveInstance, getInstancePoints, localDate } from '../services/shift.service.js';

const router = Router();

router.get('/', authRequired, (_req, res) => {
  res.json(
    listShiftDefs().map((d) => ({
      id: d.id,
      name: d.name,
      startHm: d.start_hm,
      endHm: d.end_hm,
    }))
  );
});

router.get('/active-instance', authRequired, (req, res) => {
  const date = req.query.date || localDate();
  const instance = getOrCreateActiveInstance(date);
  const points = getInstancePoints(instance.id).map((p) => ({
    pointId: p.point_id,
    name: p.point_name,
    seq: p.seq,
    plannedAt: p.planned_at,
    lat: p.lat,
    lng: p.lng,
    isKeySite: p.is_key_site === 1,
  }));
  res.json({
    instance: {
      id: instance.id,
      shiftDefId: instance.shift_def_id,
      date: instance.date,
      startAt: instance.start_at,
      endAt: instance.end_at,
    },
    points,
  });
});

export default router;
