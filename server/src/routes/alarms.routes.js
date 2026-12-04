import { Router } from 'express';
import crypto from 'node:crypto';
import { db, nowMs } from '../db/sqlite.js';
import { authRequired } from '../middleware/auth.js';
import { badRequest } from '../middleware/error.js';

const router = Router();

const TRANSITIONS = {
  open: ['acknowledged'],
  acknowledged: ['closed'],
  closed: [],
};

router.post('/', authRequired, (req, res, next) => {
  try {
    const { level, type, locationDesc, lat, lng, description } = req.body || {};
    if (!level || !type) throw badRequest('报警级别和类型必填');
    const id = crypto.randomUUID();
    const now = nowMs();
    db.prepare(
      `INSERT INTO alarms (id, sentinel_id, level, type, location_desc, lat, lng, description, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)`
    ).run(
      id, req.user.id, level, type, locationDesc || null,
      lat ?? null, lng ?? null, description || null, now, now
    );
    res.status(201).json(db.prepare('SELECT * FROM alarms WHERE id = ?').get(id));
  } catch (e) {
    next(e);
  }
});

router.get('/', authRequired, (req, res) => {
  const status = req.query.status;
  let rows;
  if (status) {
    rows = db.prepare('SELECT * FROM alarms WHERE status = ? ORDER BY created_at DESC').all(status);
  } else {
    rows = db.prepare('SELECT * FROM alarms ORDER BY created_at DESC LIMIT 100').all();
  }
  res.json(rows);
});

router.post('/:id/transition', authRequired, (req, res, next) => {
  try {
    const alarm = db.prepare('SELECT * FROM alarms WHERE id = ?').get(req.params.id);
    if (!alarm) {
      const err = new Error('报警不存在');
      err.status = 404;
      throw err;
    }
    const { action } = req.body || {};
    const allowed = TRANSITIONS[alarm.status] || [];
    if (!allowed.includes(action)) {
      throw badRequest(`当前状态 ${alarm.status} 不允许流转到 ${action || '空'}`, 'INVALID_TRANSITION');
    }
    db.prepare('UPDATE alarms SET status = ?, updated_at = ? WHERE id = ?').run(action, nowMs(), alarm.id);
    res.json(db.prepare('SELECT * FROM alarms WHERE id = ?').get(alarm.id));
  } catch (e) {
    next(e);
  }
});

export default router;
