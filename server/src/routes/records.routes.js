import { Router } from 'express';
import fs from 'node:fs';
import { db } from '../db/sqlite.js';
import { authRequired } from '../middleware/auth.js';
import { uploadPhoto, uploadErrorHandler, resolveUploadPath } from '../middleware/upload.js';
import { badRequest } from '../middleware/error.js';
import { ingestRecord, serializeRecord } from '../services/conflict.service.js';

const router = Router();

router.post('/', authRequired, uploadPhoto, uploadErrorHandler, (req, res, next) => {
  try {
    const f = req.body;
    const required = ['clientId', 'pointId', 'shiftInstanceId', 'lat', 'lng', 'ts'];
    for (const key of required) {
      if (f[key] === undefined || f[key] === '') throw badRequest(`缺少字段 ${key}`);
    }
    if (!req.file) throw badRequest('现场照片必填', 'PHOTO_REQUIRED');

    const result = ingestRecord({ fields: f, file: req.file, sentinelId: req.user.id });
    res.status(result.httpStatus).json(result.body);
  } catch (e) {
    next(e);
  }
});

router.get('/', authRequired, (req, res) => {
  const { shiftInstanceId, sentinelId } = req.query;
  let where = "status IN ('active', 'merged')";
  const params = [];
  if (shiftInstanceId) {
    where += ' AND shift_instance_id = ?';
    params.push(shiftInstanceId);
  }
  if (sentinelId) {
    where += ' AND sentinel_id = ?';
    params.push(sentinelId);
  }
  const rows = db.prepare(`SELECT * FROM records WHERE ${where} ORDER BY ts ASC`).all(...params);
  res.json(rows.map(serializeRecord));
});

/** 鉴权后读取现场照片（含 merged 记录的任意来源照片） */
router.get('/:id/photo', authRequired, (req, res) => {
  const record = db.prepare('SELECT photo_path FROM records WHERE id = ?').get(req.params.id);
  if (!record || !record.photo_path) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: '照片不存在' } });
  }
  const filePath = resolveUploadPath(record.photo_path);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: '照片文件缺失' } });
  }
  res.sendFile(filePath);
});

/** merged 记录按序号取照片（record_photos 中的任意一张） */
router.get('/:id/photos/:seq', authRequired, (req, res) => {
  const row = db
    .prepare('SELECT photo_path FROM record_photos WHERE record_id = ? AND seq = ?')
    .get(req.params.id, Number(req.params.seq));
  if (!row) return res.status(404).json({ error: { code: 'NOT_FOUND', message: '照片不存在' } });
  const filePath = resolveUploadPath(row.photo_path);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: '照片文件缺失' } });
  }
  res.sendFile(filePath);
});

export default router;
