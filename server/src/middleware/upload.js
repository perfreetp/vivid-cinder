import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { UPLOAD_DIR } from '../config.js';

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = file.mimetype === 'image/png' ? '.png' : '.jpg';
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

export const uploadPhoto = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('仅支持图片文件'));
  },
}).single('photo');

/** multer 错误转统一错误体 */
export function uploadErrorHandler(err, req, res, next) {
  if (err instanceof multer.MulterError || err.message === '仅支持图片文件') {
    return res.status(400).json({ error: { code: 'UPLOAD_ERROR', message: err.message } });
  }
  next(err);
}

export function resolveUploadPath(relName) {
  return path.join(UPLOAD_DIR, relName);
}
