const express = require('express');
const cors = require('cors');
const { buildData } = require('./seed');
const { recalc, findConflicts, fmtTime } = require('./scheduler');

const db = buildData();
const app = express();
app.use(cors());
app.use(express.json());

const p2 = (n) => String(n).padStart(2, '0');
const baseDateStr = `${db.baseDate.getFullYear()}-${p2(db.baseDate.getMonth() + 1)}-${p2(db.baseDate.getDate())}`;

// ---- 登录态校验（模拟 token）----
app.use((req, res, next) => {
  if (req.path === '/api/login') return next();
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  const user = db.users.find((u) => 'token-' + u.username === token);
  if (!user) return res.status(401).json({ error: '未登录或登录已过期' });
  req.user = user;
  next();
});

app.post('/api/login', (req, res) => {
  const { username, password } = req.body || {};
  const user = db.users.find((u) => u.username === username && u.password === password);
  if (!user) return res.status(401).json({ error: '用户名或密码错误' });
  res.json({ token: 'token-' + user.username, user: { username: user.username, name: user.name, role: user.role } });
});

app.get('/api/meta', (req, res) => {
  res.json({ baseDate: baseDateStr, days: db.days });
});

app.get('/api/routes', (req, res) => res.json(db.routes));

app.get('/api/posts', (req, res) => {
  res.json(db.posts.filter((p) => p.routeId === req.query.routeId));
});

app.get('/api/members', (req, res) => {
  res.json(db.members.filter((m) => m.routeId === req.query.routeId));
});

// 某日排程 + 服务端冲突校验结果
app.get('/api/schedules', (req, res) => {
  const { routeId, date } = req.query;
  const dayIdx = Math.round((new Date(date + 'T00:00:00') - db.baseDate) / 86400000);
  const w0 = dayIdx * 1440;
  const w1 = w0 + 1440;
  const all = db.schedules.filter((s) => s.routeId === routeId);
  const items = all.filter((s) => s.start < w1 && s.end > w0);
  const conflicts = findConflicts(all, db.postsById, db.membersById, db.baseDate).filter((c) =>
    c.ids.some((id) => items.some((s) => s.id === id))
  );
  res.json({ schedules: items, conflicts });
});

// 预演：应用改动 + 依赖顺延重算 + 冲突校验，返回影响面，不落库
app.post('/api/schedules/preview', (req, res) => {
  const { routeId, changes } = req.body || {};
  const all = db.schedules.filter((s) => s.routeId === routeId);
  const { items, affected, violations } = recalc(all, changes || []);
  const conflicts = findConflicts(items, db.postsById, db.membersById, db.baseDate);
  const directIds = new Set((changes || []).map((c) => c.id));
  const latestEnd = items.reduce((m, s) => Math.max(m, s.end), 0);
  res.json({
    directCount: directIds.size,
    cascadedCount: affected.size - directIds.size,
    affectedCount: affected.size,
    affected: [...affected],
    latestEnd,
    latestEndText: fmtTime(db.baseDate, latestEnd),
    conflicts,
    violations: [...new Map(violations.map((v) => [v.id, v])).values()].map((v) => {
      const s = items.find((x) => x.id === v.id);
      const post = db.postsById.get(s.postId);
      const member = db.membersById.get(s.memberId);
      return {
        id: v.id,
        message: `锁定安排「${post ? post.name : s.postId} / ${member ? member.name : s.memberId}」被依赖要求顺延至 ${fmtTime(
          db.baseDate,
          v.needStart
        )}，但已锁定不参与重算`,
      };
    }),
    updated: items.filter((s) => affected.has(s.id)).map((s) => ({ id: s.id, start: s.start, end: s.end })),
  });
});

// 确认：重算并落库，记录调整原因与操作人
app.post('/api/schedules/commit', (req, res) => {
  const { routeId, changes, reason } = req.body || {};
  if (!reason || !String(reason).trim()) return res.status(400).json({ error: '请填写调整原因' });
  const all = db.schedules.filter((s) => s.routeId === routeId);
  const { items, affected } = recalc(all, changes || []);
  const byId = new Map(items.map((s) => [s.id, s]));
  for (const id of affected) {
    const src = byId.get(id);
    const dst = db.schedules.find((s) => s.id === id);
    if (dst) {
      dst.start = src.start;
      dst.end = src.end;
    }
  }
  const after = db.schedules.filter((s) => s.routeId === routeId);
  const conflicts = findConflicts(after, db.postsById, db.membersById, db.baseDate);
  const latestEnd = after.reduce((m, s) => Math.max(m, s.end), 0);
  const record = {
    id: 'a' + ++db.adjSeq,
    routeId,
    time: new Date().toISOString(),
    operator: req.user.name,
    reason: String(reason).trim(),
    changedCount: (changes || []).length,
    cascadedCount: affected.size - (changes || []).length,
    affectedCount: affected.size,
    latestEndText: fmtTime(db.baseDate, latestEnd),
    conflictCount: conflicts.length,
  };
  db.adjustments.push(record);
  res.json({ ok: true, record, conflicts });
});

// 锁定/解锁：锁定的安排不参与自动重算
app.post('/api/schedules/:id/lock', (req, res) => {
  const s = db.schedules.find((x) => x.id === req.params.id);
  if (!s) return res.status(404).json({ error: '安排不存在' });
  s.locked = !!(req.body && req.body.locked);
  res.json({ ok: true, id: s.id, locked: s.locked });
});

app.get('/api/adjustments', (req, res) => {
  const list = db.adjustments
    .filter((a) => a.routeId === req.query.routeId)
    .slice()
    .sort((a, b) => (a.time < b.time ? 1 : -1));
  res.json(list);
});

const PORT = process.env.PORT || 4100;
app.listen(PORT, () => {
  console.log(`[mock-api] 森林防火排程模拟服务已启动: http://localhost:${PORT}`);
  console.log(`[mock-api] 基准日期 ${baseDateStr}，排程 ${db.schedules.length} 条 / ${db.days} 天 / ${db.routes.length} 条路线`);
});
