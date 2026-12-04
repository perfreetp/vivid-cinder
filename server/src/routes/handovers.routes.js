import { Router } from 'express';
import crypto from 'node:crypto';
import { db, nowMs } from '../db/sqlite.js';
import { authRequired } from '../middleware/auth.js';
import { badRequest } from '../middleware/error.js';

const router = Router();

router.post('/', authRequired, (req, res, next) => {
  try {
    const { shiftInstanceId, toSentinelId, summary, checklist, content } = req.body || {};
    if (!content && !(checklist && checklist.length)) {
      throw badRequest('交接备注或装备清单必填');
    }
    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO handovers (id, shift_instance_id, from_sentinel_id, to_sentinel_id, summary_json, checklist_json, content, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      shiftInstanceId || null,
      req.user.id,
      toSentinelId || null,
      summary ? JSON.stringify(summary) : null,
      checklist ? JSON.stringify(checklist) : null,
      content || null,
      nowMs()
    );
    res.status(201).json(db.prepare('SELECT * FROM handovers WHERE id = ?').get(id));
  } catch (e) {
    next(e);
  }
});

router.get('/', authRequired, (req, res) => {
  const rows = db.prepare('SELECT * FROM handovers ORDER BY created_at DESC LIMIT 100').all();
  res.json(
    rows.map((r) => ({
      ...r,
      summary: r.summary_json ? JSON.parse(r.summary_json) : null,
      checklist: r.checklist_json ? JSON.parse(r.checklist_json) : [],
    }))
  );
});

export default router;
