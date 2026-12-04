import { Router } from 'express';
import { db } from '../db/sqlite.js';
import { authRequired } from '../middleware/auth.js';

const router = Router();

router.get('/', authRequired, (_req, res) => {
  const rows = db.prepare('SELECT * FROM points ORDER BY seq').all();
  res.json(
    rows.map((p) => ({
      id: p.id,
      name: p.name,
      lat: p.lat,
      lng: p.lng,
      seq: p.seq,
      isKeySite: p.is_key_site === 1,
    }))
  );
});

export default router;
