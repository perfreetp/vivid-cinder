import express from 'express';
import cors from 'cors';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { db, nowIso, withIdempotency } from './db.js';
import { pushOp, resolveConflict, pull, listConflicts, history } from './sync.js';

const MEDIA_DIR = process.env.HERB_MEDIA_DIR || new URL('../data/media', import.meta.url).pathname;
mkdirSync(MEDIA_DIR, { recursive: true });

const MIME_EXT = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
  'audio/webm': 'webm', 'audio/wav': 'wav', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a',
  'audio/ogg': 'ogg',
};

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true, time: nowIso() }));

  // ---------- 同步 ----------
  app.post('/api/sync/push', (req, res) => {
    const op = req.body;
    if (!op || !op.opId || !op.type || !op.herbUid || !op.actorId) {
      return res.status(400).json({ error: 'BAD_OP', message: 'opId/type/herbUid/actorId 必填' });
    }
    try {
      const result = pushOp(op, req.get('x-device-id') || op.deviceId);
      const status = Number(result.status);
      res.status(status).json({ ...result.body, replayed: result.replayed || result.body.replayed || false });
    } catch (err) {
      res.status(500).json({ error: 'SERVER_ERROR', message: err.message });
    }
  });

  app.post('/api/sync/conflicts/:uid/resolve', (req, res) => {
    const resolution = req.body;
    if (!resolution || !resolution.opId || !resolution.actorId || !resolution.actorName) {
      return res.status(400).json({ error: 'BAD_RESOLUTION' });
    }
    if (!['local', 'remote', 'manual'].includes(resolution.decision)) {
      return res.status(400).json({ error: 'BAD_DECISION' });
    }
    try {
      const result = resolveConflict(req.params.uid, resolution, req.get('x-device-id'));
      res.status(Number(result.status)).json(result.body);
    } catch (err) {
      res.status(500).json({ error: 'SERVER_ERROR', message: err.message });
    }
  });

  app.get('/api/sync/pull', (req, res) => {
    res.json(pull(Number(req.query.cursor || 0)));
  });

  // ---------- 媒体（原始二进制，幂等：mediaId 由客户端生成） ----------
  app.post('/api/media/:mediaId', express.raw({ type: () => true, limit: '60mb' }), (req, res) => {
    const mediaId = req.params.mediaId;
    const deviceId = req.get('x-device-id');
    const meta = {
      kind: req.query.kind === 'voice' ? 'voice' : 'photo',
      mimeType: req.get('content-type') || 'application/octet-stream',
      herbUid: req.query.herbUid || null,
      actorId: req.query.actorId || 'unknown',
    };
    try {
      const result = withIdempotency(`media:${mediaId}`, deviceId, () => {
        const ext = MIME_EXT[meta.mimeType] || 'bin';
        const file = `${MEDIA_DIR}/${mediaId}.${ext}`;
        if (!existsSync(file)) {
          writeFileSync(file, Buffer.from(req.body));
        }
        db.prepare(
          'INSERT INTO media (media_id, herb_uid, mime_type, size, kind, uploaded_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
        ).run(mediaId, meta.herbUid, meta.mimeType, req.body.length, meta.kind, meta.actorId, nowIso());
        return { status: 200, body: { mediaId, size: req.body.length, mimeType: meta.mimeType, kind: meta.kind } };
      });
      res.status(Number(result.status)).json(result.body);
    } catch (err) {
      if (String(err.code || err.message).includes('UNIQUE') || /UNIQUE constraint/.test(err.message)) {
        const row = db.prepare('SELECT media_id, size, mime_type, kind FROM media WHERE media_id = ?').get(mediaId);
        return res.status(200).json({ ...row, replayed: true });
      }
      res.status(500).json({ error: 'MEDIA_ERROR', message: err.message });
    }
  });

  app.get('/api/media/:mediaId', (req, res) => {
    const row = db.prepare('SELECT * FROM media WHERE media_id = ?').get(req.params.mediaId);
    if (!row) return res.status(404).json({ error: 'MEDIA_NOT_FOUND' });
    const ext = MIME_EXT[row.mime_type] || 'bin';
    const file = `${MEDIA_DIR}/${row.media_id}.${ext}`;
    if (!existsSync(file)) return res.status(410).json({ error: 'MEDIA_FILE_GONE' });
    res.setHeader('content-type', row.mime_type);
    res.send(Buffer.from(readFileSync(file)));
  });

  // ---------- 队员心跳：上报本机待同步/冲突条目数，供站长页面汇总 ----------
  app.post('/api/heartbeat', (req, res) => {
    const { deviceId, actorId, actorName, pending, conflicts } = req.body || {};
    if (!deviceId || !actorId) return res.status(400).json({ error: 'BAD_HEARTBEAT' });
    db.prepare(
      `INSERT INTO heartbeats (device_id, actor_id, actor_name, pending, conflicts, seen_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(device_id) DO UPDATE SET
         actor_id = excluded.actor_id, actor_name = excluded.actor_name,
         pending = excluded.pending, conflicts = excluded.conflicts, seen_at = excluded.seen_at`
    ).run(deviceId, actorId, actorName, pending || 0, conflicts || 0, nowIso());
    res.json({ ok: true });
  });

  // ---------- 药材与版本链 ----------
  app.get('/api/herbs', (_req, res) => {
    res.json(db.prepare('SELECT * FROM herbs ORDER BY created_at DESC').all());
  });

  app.get('/api/herbs/:uid/history', (req, res) => {
    const data = history(req.params.uid);
    if (!data) return res.status(404).json({ error: 'HERB_NOT_FOUND' });
    res.json(data);
  });

  // ---------- 站长管理 ----------
  app.get('/api/admin/stats', (_req, res) => {
    const members = db.prepare('SELECT * FROM heartbeats ORDER BY seen_at DESC').all();
    const openConflicts = db.prepare("SELECT COUNT(*) AS n FROM conflicts WHERE status = 'open'").get().n;
    const resolvedConflicts = db.prepare("SELECT COUNT(*) AS n FROM conflicts WHERE status = 'resolved'").get().n;
    const totalHerbs = db.prepare('SELECT COUNT(*) AS n FROM herbs').get().n;
    const totalRevisions = db.prepare('SELECT COUNT(*) AS n FROM revisions').get().n;
    const pendingTotal = members.reduce((s, m) => s + m.pending, 0);
    res.json({
      totalHerbs,
      totalRevisions,
      openConflicts,
      resolvedConflicts,
      pendingTotal,
      members: members.map((m) => ({
        deviceId: m.device_id,
        actorId: m.actor_id,
        actorName: m.actor_name,
        pending: m.pending,
        conflicts: m.conflicts,
        seenAt: m.seen_at,
      })),
    });
  });

  app.get('/api/admin/conflicts', (req, res) => {
    res.json(listConflicts(req.query.status || null));
  });

  app.get('/api/admin/revisions', (req, res) => {
    const limit = Math.min(Number(req.query.limit || 100), 500);
    const rows = db.prepare(
      `SELECT r.*, h.name AS herb_name FROM revisions r
       JOIN herbs h ON h.herb_uid = r.herb_uid
       ORDER BY r.id DESC LIMIT ?`
    ).all(limit);
    res.json(rows.map((r) => ({
      herbUid: r.herb_uid,
      herbName: r.herb_name,
      rev: r.rev,
      opId: r.op_id,
      actorId: r.actor_id,
      actorName: r.actor_name,
      deviceId: r.device_id,
      baseRev: r.base_rev,
      fields: JSON.parse(r.fields),
      resolvedConflictId: r.resolved_conflict_id,
      createdAt: r.created_at,
    })));
  });

  // 测试专用：清空服务端数据
  if (process.env.HERB_ALLOW_RESET === '1') {
    app.post('/api/admin/reset', (_req, res) => {
      for (const t of ['revisions', 'conflicts', 'idempotency', 'media', 'heartbeats', 'herbs']) {
        db.prepare(`DELETE FROM ${t}`).run();
      }
      rmSync(MEDIA_DIR, { recursive: true, force: true });
      mkdirSync(MEDIA_DIR, { recursive: true });
      res.json({ ok: true, resetAt: nowIso() });
    });
  }

  return app;
}
