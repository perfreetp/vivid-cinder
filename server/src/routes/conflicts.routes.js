import { Router } from 'express';
import { db } from '../db/sqlite.js';
import { authRequired } from '../middleware/auth.js';
import { listOpenConflicts, resolveConflict, buildConflictPayload } from '../services/conflict.service.js';

const router = Router();

router.get('/', authRequired, (req, res) => {
  if (req.query.status === 'open') return res.json(listOpenConflicts());
  const rows = db.prepare('SELECT * FROM conflicts ORDER BY created_at DESC').all();
  res.json(rows.map(buildConflictPayload));
});

router.post('/:id/resolve', authRequired, (req, res, next) => {
  try {
    const { decision } = req.body || {};
    const result = resolveConflict(req.params.id, decision);
    res.json(result);
  } catch (e) {
    next(e);
  }
});

export default router;
