import { Router } from 'express';
import { db } from '../db/sqlite.js';
import { signToken } from '../services/token.service.js';
import { verifyPassword } from '../services/auth.service.js';
import { authRequired } from '../middleware/auth.js';

const router = Router();

function publicUser(row) {
  return { id: row.id, username: row.username, name: row.name, role: row.role, squad: row.squad };
}

router.post('/login', (req, res, next) => {
  try {
    const { username, password } = req.body || {};
    if (!username || !password) {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: '用户名和密码必填' } });
    }
    const user = db.prepare('SELECT * FROM sentinels WHERE username = ? AND active = 1').get(username);
    if (!user || !verifyPassword(password, user.salt, user.password_hash)) {
      return res.status(401).json({ error: { code: 'BAD_CREDENTIALS', message: '用户名或密码错误' } });
    }
    const { token, expiresAt } = signToken(user);
    res.json({ token, expiresAt, user: publicUser(user) });
  } catch (e) {
    next(e);
  }
});

router.get('/me', authRequired, (req, res) => {
  const user = db.prepare('SELECT * FROM sentinels WHERE id = ?').get(req.user.id);
  if (!user) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: '账号不存在' } });
  res.json(publicUser(user));
});

/** 交接班接班人下拉：所有在岗哨兵 */
router.get('/sentinels', authRequired, (_req, res) => {
  const rows = db
    .prepare("SELECT id, name, role, squad FROM sentinels WHERE active = 1 AND role = 'sentinel' ORDER BY name")
    .all();
  res.json(rows);
});

export default router;
