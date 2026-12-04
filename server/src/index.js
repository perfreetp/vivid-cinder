/**
 * 年鉴版面校样核对系统 —— 本地模拟接口服务
 *
 * 技术栈：Node.js + Express + 内置 node:sqlite（数据文件 server/data/yearbook.db）
 * 启动：npm start --prefix server  （默认 127.0.0.1:3001；自动托管 web/dist）
 *
 * 核心约定：
 *  - 校对员只能操作分配给自己的清单行（rows.assignee_id）。
 *  - 提交采用乐观锁：每行携带 baseVersion；服务端事务内比对 version。
 *  - 首次提交发现冲突 → 409 CONFLICT，不写任何数据，前端保留全部暂存；
 *    用户逐行裁决 overwrite / keep 后带 resolutions 再次提交，整批一个事务，
 *    任何失败整体 ROLLBACK。
 */
import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { db, initSchema, serializeRow, ROW_SELECT, DB_PATH } from './db.js';
import { validateValue, FIELD_MAP, EDITABLE_FIELDS } from '../../shared/spec-rules.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIST = path.resolve(__dirname, '../../web/dist');
const PORT = Number(process.env.PORT || 3001);

initSchema();
if (db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 0) {
  console.log('[server] 检测到空数据库，自动写入年鉴演示数据（约 3.2 万行）…');
  // seed.js 与本进程共用同一个 db 连接单例；幂等，空库时执行一次
  await import('./seed.js');
  console.log('[server] 演示数据就绪');
}

const app = express();
app.use(express.json({ limit: '25mb' }));

/* 开发期跨域（Vite 走代理时用不到） */
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-simulate-fail');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

/* ---------------- 会话与鉴权 ---------------- */
const sessions = new Map(); // token -> { userId }
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function publicUser(u) {
  return { id: u.id, username: u.username, name: u.name, role: u.role, title: u.title, team: u.team };
}

function authRequired(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  const sess = token && sessions.get(token);
  if (!sess) return res.status(401).json({ code: 'UNAUTHORIZED', error: '未登录或登录已失效，请重新登录' });
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(sess.userId);
  if (!user) return res.status(401).json({ code: 'UNAUTHORIZED', error: '用户不存在' });
  req.user = user;
  req.token = token;
  next();
}

function roleRequired(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ code: 'FORBIDDEN', error: '当前账号无权执行此操作' });
    }
    next();
  };
}

const nowIso = () => new Date().toISOString();
/** 格式化为服务器本地时区的 YYYY-MM-DD HH:mm:ss（部署环境为中国时区） */
function fmtTime(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).replace('T', ' ').slice(0, 19);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/* ---------------- 认证接口 ---------------- */
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ code: 'BAD_REQUEST', error: '请输入账号和密码' });
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(String(username).trim());
  if (!user || user.password_hash !== sha256(String(password))) {
    return res.status(401).json({ code: 'BAD_CREDENTIALS', error: '账号或密码不正确' });
  }
  const token = crypto.randomBytes(24).toString('hex');
  sessions.set(token, { userId: user.id, createdAt: Date.now() });
  res.json({ token, user: publicUser(user) });
});

app.get('/api/auth/me', authRequired, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

app.post('/api/auth/logout', authRequired, (req, res) => {
  sessions.delete(req.token);
  res.json({ ok: true });
});

/* ---------------- 元数据 ---------------- */
app.get('/api/meta', authRequired, (req, res) => {
  const sections = db.prepare('SELECT id, name, sort FROM sections ORDER BY sort').all();
  const proofreaders = db
    .prepare("SELECT id, username, name, title, team FROM users WHERE role = 'proofreader' ORDER BY id")
    .all();
  res.json({ sections, proofreaders, fields: EDITABLE_FIELDS });
});

/* ---------------- 清单行 ---------------- */
/**
 * 校对员：GET /api/rows/mine —— 自己名下的全部行（本地虚拟滚动，一次拉全量）。
 * 主编：GET /api/rows?assigneeId= 可只读查看任意校对员清单。
 */
app.get('/api/rows/mine', authRequired, roleRequired('proofreader'), (req, res) => {
  const rows = db
    .prepare(`${ROW_SELECT} WHERE r.assignee_id = ? ORDER BY r.id`)
    .all(req.user.id)
    .map(serializeRow);
  res.json({ rows, total: rows.length });
});

app.get('/api/rows', authRequired, (req, res) => {
  const assigneeId = req.query.assigneeId ? Number(req.query.assigneeId) : null;
  let sql = ROW_SELECT;
  const params = [];
  if (req.user.role === 'proofreader') {
    sql += ' WHERE r.assignee_id = ?';
    params.push(req.user.id);
  } else if (assigneeId) {
    sql += ' WHERE r.assignee_id = ?';
    params.push(assigneeId);
  }
  sql += ' ORDER BY r.id';
  const rows = db.prepare(sql).all(...params).map(serializeRow);
  res.json({ rows, total: rows.length });
});

/* ---------------- 提交（暂存 → 统一提交 + 冲突裁决 + 事务回滚） ---------------- */
const insertSubmission = db.prepare(`
  INSERT INTO submissions (id, client_batch_id, user_id, total_rows, applied_count, kept_count,
                           status, review_comment, reviewed_by, reviewed_at, created_at)
  VALUES (?, ?, ?, ?, ?, ?, 'pending', NULL, NULL, NULL, ?)
`);
const insertChange = db.prepare(`
  INSERT INTO row_changes (submission_id, row_id, row_name, user_id, user_name, action, changes_json, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`);
const getRowById = db.prepare(`${ROW_SELECT} WHERE r.id = ?`);
const getUserById = db.prepare('SELECT * FROM users WHERE id = ?');

function buildChanges(oldRow, changes) {
  const out = [];
  for (const [field, rawValue] of Object.entries(changes || {})) {
    const rule = FIELD_MAP[field];
    if (!rule) throw new Error(`未知字段：${field}`);
    const checked = validateValue(field, rawValue);
    if (!checked.ok) {
      const e = new Error(checked.reason);
      e.status = 400;
      throw e;
    }
    const oldVal = oldRow[rule.column];
    if (Number(oldVal) !== checked.value) {
      out.push({ field, label: rule.label, old: oldVal, new: checked.value });
    }
  }
  return out;
}

app.post('/api/submissions', authRequired, roleRequired('proofreader'), (req, res) => {
  const body = req.body || {};
  const items = Array.isArray(body.items) ? body.items : [];
  const resolutions = body.resolutions || {}; // { [rowId]: 'overwrite' | 'keep' }
  const simulateFail = req.headers['x-simulate-fail'] === '1' || body._simulateFail === true;

  if (!items.length) return res.status(400).json({ code: 'EMPTY_SUBMISSION', error: '没有需要提交的改动' });
  if (items.length > 20000) return res.status(400).json({ code: 'TOO_LARGE', error: '单次提交行数超出限制（20000）' });

  const batchId = 'B' + crypto.randomBytes(6).toString('hex').toUpperCase();
  const clientBatchId = body.clientBatchId ? String(body.clientBatchId).slice(0, 64) : null;
  const createdAt = nowIso();
  const userName = req.user.name;

  try {
    db.exec('BEGIN IMMEDIATE');

    // 1) 逐行加载、鉴权、校验
    const planned = [];
    for (const item of items) {
      const rowId = Number(item.rowId);
      const baseVersion = Number(item.baseVersion);
      const row = getRowById.get(rowId);
      if (!row) {
        const e = new Error(`行 ${rowId} 不存在`); e.status = 404; throw e;
      }
      if (row.assignee_id !== req.user.id) {
        const e = new Error(`行 ${rowId} 不属于你的工作清单，不能提交`); e.status = 403; throw e;
      }
      const changes = buildChanges(row, item.changes); // 服务端二次校验
      planned.push({ rowId, baseVersion, row, changes, proposed: item.changes || {} });
    }

    // 2) 乐观锁冲突检测
    const conflicts = [];
    for (const p of planned) {
      const resolution = resolutions[String(p.rowId)] || resolutions[p.rowId];
      const isConflict = p.row.version !== p.baseVersion;
      if (isConflict && !resolution) {
        const editor = p.row.updated_by ? getUserById.get(p.row.updated_by) : null;
        conflicts.push({
          rowId: p.rowId,
          name: p.row.name,
          section: p.row.section,
          baseVersion: p.baseVersion,
          currentVersion: p.row.version,
          server: serializeRow(p.row),
          serverEditor: editor ? { id: editor.id, name: editor.name, team: editor.team } : null,
          serverUpdatedAt: p.row.updated_at,
          serverUpdatedAtText: fmtTime(p.row.updated_at),
          proposedChanges: p.changes // [{field,label,old,new}]
        });
      }
    }

    // 首次提交且存在未裁决冲突 → 不写任何数据，返回 409
    if (conflicts.length && Object.keys(resolutions).length === 0) {
      db.exec('ROLLBACK');
      return res.status(409).json({ code: 'CONFLICT', batchId, conflicts });
    }

    // 3) 应用裁决与正常改动
    let applied = 0;
    let kept = 0;
    const updatedRows = [];
    const updateStmt = db.prepare(
      `UPDATE rows SET width = ?, height = ?, cols = ?, font_size = ?, line_height = ?,
                       caption = ?, status = 'submitted', version = version + 1,
                       updated_by = ?, updated_at = ?
       WHERE id = ?`
    );

    for (const p of planned) {
      const resolution = resolutions[String(p.rowId)] || resolutions[p.rowId];
      const isConflict = p.row.version !== p.baseVersion;

      if (isConflict && resolution === 'keep') {
        // 本人选择保留服务器版本：丢弃该行本地改动，记一条审计
        kept++;
        insertChange.run(batchId, p.rowId, p.row.name, req.user.id, userName, 'keep',
          JSON.stringify(p.changes), createdAt);
        updatedRows.push(serializeRow(getRowById.get(p.rowId)));
        continue;
      }

      // 正常提交 或 冲突后选择覆盖（覆盖以本人值为准，版本在当前版本上 +1）
      const values = {
        width: p.row.width, height: p.row.height, cols: p.row.cols,
        fontSize: p.row.font_size, lineHeight: p.row.line_height, caption: p.row.caption
      };
      for (const ch of p.changes) values[ch.field] = ch.new;

      updateStmt.run(
        values.width, values.height, values.cols, values.fontSize, values.lineHeight, values.caption,
        req.user.id, createdAt, p.rowId
      );
      applied++;
      insertChange.run(
        batchId, p.rowId, p.row.name, req.user.id, userName,
        isConflict ? 'overwrite' : 'submit',
        JSON.stringify(p.changes), createdAt
      );
      updatedRows.push(serializeRow(getRowById.get(p.rowId)));
    }

    insertSubmission.run(batchId, clientBatchId, req.user.id, items.length, applied, kept, createdAt);

    // 演示用：模拟提交过程中服务端故障 → 已执行的写入全部回滚
    if (simulateFail) {
      throw new Error('SIMULATED_SERVER_FAILURE');
    }

    db.exec('COMMIT');
    res.json({
      ok: true,
      batchId,
      total: items.length,
      applied,
      kept,
      rows: updatedRows,
      submittedAt: createdAt,
      submittedAtText: fmtTime(createdAt)
    });
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* 事务可能已结束 */ }
    if (err.message === 'SIMULATED_SERVER_FAILURE') {
      console.warn('[submit] 模拟服务端失败，事务已回滚');
      return res.status(500).json({
        code: 'SIMULATED_FAILURE',
        error: '模拟的服务端提交失败：数据库事务已整体回滚，你的本地暂存未受影响，请直接重试。'
      });
    }
    console.error('[submit] 提交失败：', err.message);
    res.status(err.status || 500).json({
      code: 'SUBMIT_FAILED',
      error: err.status ? err.message : `提交失败并已整体回滚：${err.message}（本地暂存保留）`
    });
  }
});

/* ---------------- 提交批次列表 ---------------- */
app.get('/api/submissions', authRequired, (req, res) => {
  const scopeMine = req.query.mine === '1' || req.user.role === 'proofreader';
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(100, Number(req.query.pageSize) || 20);
  const where = scopeMine ? 'WHERE s.user_id = ?' : '';
  const params = scopeMine ? [req.user.id] : [];
  const total = db.prepare(`SELECT COUNT(*) AS n FROM submissions s ${where}`).get(...params).n;
  const rows = db
    .prepare(
      `SELECT s.*, u.name AS user_name, u.team AS user_team
       FROM submissions s JOIN users u ON u.id = s.user_id
       ${where}
       ORDER BY s.created_at DESC, s.id DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, pageSize, (page - 1) * pageSize)
    .map((s) => ({ ...s, created_at_text: fmtTime(s.created_at), reviewed_at_text: fmtTime(s.reviewed_at) }));
  res.json({ rows, total, page, pageSize });
});

/* ---------------- 变更/审计记录（谁在什么时候改过哪些行） ---------------- */
app.get('/api/changes', authRequired, (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(200, Number(req.query.pageSize) || 30);
  const { userId, rowId, action, q } = req.query;

  const conds = [];
  const params = [];
  // 校对员默认只看自己的记录；主编可看全部或按人筛选
  if (req.user.role === 'proofreader') {
    conds.push('c.user_id = ?');
    params.push(req.user.id);
  } else if (userId) {
    conds.push('c.user_id = ?');
    params.push(Number(userId));
  }
  if (rowId) { conds.push('c.row_id = ?'); params.push(Number(rowId)); }
  if (action) { conds.push('c.action = ?'); params.push(String(action)); }
  if (q) { conds.push('(c.row_name LIKE ? OR c.user_name LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }

  const where = conds.length ? 'WHERE ' + conds.join(' AND ') : '';
  const total = db.prepare(`SELECT COUNT(*) AS n FROM row_changes c ${where}`).get(...params).n;
  const rows = db
    .prepare(
      `SELECT c.* FROM row_changes c ${where}
       ORDER BY c.id DESC LIMIT ? OFFSET ?`
    )
    .all(...params, pageSize, (page - 1) * pageSize)
    .map((c) => ({
      ...c,
      created_at_text: fmtTime(c.created_at),
      changes: safeJson(c.changes_json)
    }));
  res.json({ rows, total, page, pageSize });
});

function safeJson(s) {
  try { return JSON.parse(s); } catch { return []; }
}

/* ---------------- 主编汇总与终审 ---------------- */
app.get('/api/summary', authRequired, roleRequired('chief'), (req, res) => {
  const statusCounts = db
    .prepare(`SELECT status, COUNT(*) AS n FROM rows GROUP BY status`)
    .all()
    .reduce((acc, r) => ({ ...acc, [r.status]: r.n }), {});
  const totalRows = db.prepare('SELECT COUNT(*) AS n FROM rows').get().n;

  const perProof = db
    .prepare(
      `SELECT u.id, u.name, u.username, u.team, u.title,
              COUNT(r.id) AS assigned,
              SUM(CASE WHEN r.status='pending' THEN 1 ELSE 0 END) AS pending,
              SUM(CASE WHEN r.status='submitted' THEN 1 ELSE 0 END) AS submitted,
              SUM(CASE WHEN r.status='approved' THEN 1 ELSE 0 END) AS approved,
              SUM(CASE WHEN r.status='returned' THEN 1 ELSE 0 END) AS returned
       FROM users u LEFT JOIN rows r ON r.assignee_id = u.id
       WHERE u.role='proofreader' GROUP BY u.id ORDER BY u.id`
    )
    .all();

  const perSection = db
    .prepare(
      `SELECT s.id, s.name, COUNT(r.id) AS total,
              SUM(CASE WHEN r.status IN ('submitted','approved') THEN 1 ELSE 0 END) AS done,
              SUM(CASE WHEN r.status='approved' THEN 1 ELSE 0 END) AS approved,
              SUM(CASE WHEN r.status='returned' THEN 1 ELSE 0 END) AS returned
       FROM sections s LEFT JOIN rows r ON r.section_id = s.id
       GROUP BY s.id ORDER BY s.sort`
    )
    .all();

  const batchStats = db
    .prepare(
      `SELECT status, COUNT(*) AS n, COALESCE(SUM(total_rows),0) AS rows_total
       FROM submissions GROUP BY status`
    )
    .all();

  const recentBatches = db
    .prepare(
      `SELECT s.*, u.name AS user_name, u.team AS user_team
       FROM submissions s JOIN users u ON u.id=s.user_id
       ORDER BY s.created_at DESC, s.id DESC LIMIT 15`
    )
    .all()
    .map((s) => ({ ...s, created_at_text: fmtTime(s.created_at), reviewed_at_text: fmtTime(s.reviewed_at) }));

  const recentChanges = db
    .prepare(`SELECT c.* FROM row_changes c ORDER BY c.id DESC LIMIT 25`)
    .all()
    .map((c) => ({ ...c, created_at_text: fmtTime(c.created_at), changes: safeJson(c.changes_json) }));

  // 最近 7 天活动量（按服务器本地日期聚合，与前端本地日期键对齐）
  const daily = db
    .prepare(
      `SELECT date(created_at, 'localtime') AS day, COUNT(*) AS n FROM row_changes
       WHERE date(created_at, 'localtime') >= date('now', 'localtime', '-6 days')
       GROUP BY date(created_at, 'localtime') ORDER BY day`
    )
    .all();

  res.json({
    totalRows,
    statusCounts: { pending: 0, submitted: 0, approved: 0, returned: 0, ...statusCounts },
    batchStats,
    perProof,
    perSection,
    recentBatches,
    recentChanges,
    daily
  });
});

/** 主编终审：通过 / 退回某个提交批次，联动更新该批涉及行的状态并写审计 */
app.post('/api/chief/review', authRequired, roleRequired('chief'), (req, res) => {
  const { batchId, decision, comment } = req.body || {};
  if (!batchId || !['approve', 'reject'].includes(decision)) {
    return res.status(400).json({ code: 'BAD_REQUEST', error: '参数应为 batchId 与 decision=approve|reject' });
  }
  const batch = db.prepare('SELECT * FROM submissions WHERE id = ?').get(batchId);
  if (!batch) return res.status(404).json({ code: 'NOT_FOUND', error: '提交批次不存在' });
  if (batch.status !== 'pending') {
    return res.status(409).json({ code: 'ALREADY_REVIEWED', error: `该批次已是「${batch.status === 'approved' ? '通过' : '退回'}」状态，不能重复终审` });
  }
  const createdAt = nowIso();
  const newStatus = decision === 'approve' ? 'approved' : 'returned';
  const rowIds = db
    .prepare(`SELECT DISTINCT row_id FROM row_changes WHERE submission_id = ? AND action IN ('submit','overwrite')`)
    .all(batchId)
    .map((r) => r.row_id);

  try {
    db.exec('BEGIN IMMEDIATE');
    db.prepare(
      `UPDATE submissions SET status=?, review_comment=?, reviewed_by=?, reviewed_at=? WHERE id=?`
    ).run(newStatus, comment ? String(comment).slice(0, 500) : null, req.user.id, createdAt, batchId);

    const targetStatus = decision === 'approve' ? 'approved' : 'returned';
    const updateRow = db.prepare('UPDATE rows SET status = ? WHERE id = ?');
    for (const rowId of rowIds) {
      updateRow.run(targetStatus, rowId);
      insertChange.run(
        batchId, rowId,
        db.prepare('SELECT name FROM rows WHERE id=?').get(rowId)?.name || `行${rowId}`,
        req.user.id, req.user.name,
        decision === 'approve' ? 'chief_approve' : 'chief_return',
        JSON.stringify([{ field: 'status', label: '修订状态', old: 'submitted', new: targetStatus }]),
        createdAt
      );
    }
    db.exec('COMMIT');
    res.json({ ok: true, batchId, status: newStatus, affectedRows: rowIds.length });
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* ignore */ }
    console.error('[review] 终审失败：', err);
    res.status(500).json({ code: 'REVIEW_FAILED', error: err.message });
  }
});

/* ---------------- 演示辅助：模拟“别的校样员”并发修改 ---------------- */
/**
 * 真实多端场景下，两名校对员可能先后打开同一行。本地单浏览器演示时，
 * 用此接口让另一名校对员对指定行做一次合法修改并产生新版本与审计记录，
 * 随后本人提交即触发 409 冲突流程。
 */
app.post('/api/demo/concurrent-edit', authRequired, roleRequired('proofreader'), (req, res) => {
  const rawIds = Array.isArray(req.body?.rowIds) ? req.body.rowIds.map(Number).filter(Boolean) : [];
  const ids = rawIds.slice(0, 5);
  if (!ids.length) return res.status(400).json({ code: 'BAD_REQUEST', error: '缺少 rowIds' });

  const others = db.prepare("SELECT * FROM users WHERE role='proofreader' AND id != ? ORDER BY RANDOM() LIMIT 1").get(req.user.id);
  if (!others) return res.status(500).json({ error: '没有其他校对员账号' });

  const tweaks = [
    { field: 'fontSize', values: [9, 9.5, 10, 10.5, 11, 12] },
    { field: 'cols', values: [1, 2, 3, 4] },
    { field: 'lineHeight', values: [13, 14, 15, 16, 17, 18] },
    { field: 'caption', values: [0, 30, 60, 120, 180, 240] },
    { field: 'width', values: [150, 155, 160, 165, 170] },
    { field: 'height', values: [220, 235, 240, 250, 270] }
  ];

  const createdAt = nowIso();
  const results = [];
  try {
    db.exec('BEGIN IMMEDIATE');
    const update = db.prepare(
      `UPDATE rows SET width=?, height=?, cols=?, font_size=?, line_height=?, caption=?,
                       version=version+1, updated_by=?, updated_at=? WHERE id=?`
    );
    for (const rowId of ids) {
      const row = getRowById.get(rowId);
      if (!row) continue;
      const tweak = tweaks[Number(rowId) % tweaks.length];
      const rule = FIELD_MAP[tweak.field];
      const candidates = tweak.values.filter((v) => Number(v) !== row[rule.column]);
      const nv = candidates[Math.floor(Math.random() * candidates.length)] ?? tweak.values[0];
      const values = {
        width: row.width, height: row.height, cols: row.cols,
        fontSize: row.font_size, lineHeight: row.line_height, caption: row.caption
      };
      values[tweak.field] = nv;
      update.run(values.width, values.height, values.cols, values.fontSize, values.lineHeight, values.caption,
        others.id, createdAt, rowId);
      insertChange.run(null, rowId, row.name, others.id, others.name, 'concurrent',
        JSON.stringify([{ field: tweak.field, label: rule.label, old: row[rule.column], new: nv }]),
        createdAt);
      results.push(serializeRow(getRowById.get(rowId)));
    }
    db.exec('COMMIT');
    res.json({ ok: true, editor: publicUser(others), rows: results, at: createdAt });
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* ignore */ }
    res.status(500).json({ code: 'CONCURRENT_FAILED', error: err.message });
  }
});

/* ---------------- 静态前端（生产/一体化运行） ---------------- */
if (fs.existsSync(WEB_DIST)) {
  app.use(express.static(WEB_DIST));
  app.get(/^\/(?!api).*/, (req, res) => {
    res.sendFile(path.join(WEB_DIST, 'index.html'));
  });
  console.log(`[server] 已托管前端构建产物：${WEB_DIST}`);
} else {
  app.get('/', (req, res) => {
    res.type('text').send('年鉴校样核对系统 API 运行中。前端开发请运行：npm run dev:web（Vite 5173）');
  });
}

app.use((err, req, res, next) => {
  console.error('[server] 未捕获错误：', err);
  res.status(500).json({ code: 'INTERNAL', error: err.message });
});

/* ---------------- 启动（默认 3001；被占用且未显式指定 PORT 时自动顺延） ---------------- */
function startListen(port, attempts = 12) {
  const server = app.listen(port, '127.0.0.1', () => {
    console.log(`[server] 年鉴版面校样核对系统接口已启动： http://127.0.0.1:${port}`);
    console.log(`[server] 数据库：${DB_PATH}`);
    if (fs.existsSync(WEB_DIST)) console.log(`[server] 前端产物由本服务直接托管（一体化模式）`);
  });
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE' && attempts > 1 && !process.env.PORT) {
      console.warn(`[server] 端口 ${port} 已被占用，尝试 ${port + 1}…`);
      startListen(port + 1, attempts - 1);
    } else {
      console.error('[server] 启动失败：', err);
      process.exit(1);
    }
  });
}
startListen(PORT);
