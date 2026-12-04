import { verifyToken } from '../services/token.service.js';

export function authRequired(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  const payload = verifyToken(token);
  if (!payload) {
    return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: '登录态无效或已过期' } });
  }
  req.user = { id: payload.sub, role: payload.role, name: payload.name };
  next();
}

export function roleRequired(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: '无权访问该功能' } });
    }
    next();
  };
}
