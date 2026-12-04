import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const ROOT_DIR = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(ROOT_DIR, 'data');
export const UPLOAD_DIR = path.join(ROOT_DIR, 'uploads');
export const DB_FILE = path.join(DATA_DIR, 'patrol.db');
export const DIST_DIR = path.resolve(ROOT_DIR, '..', 'client', 'dist');

export const config = {
  port: Number(process.env.PORT || 4000),
  tokenSecret: process.env.TOKEN_SECRET || 'dev-patrol-secret-change-me',
  tokenTtlHours: Number(process.env.TOKEN_TTL_HOURS || 12),
  conflictWindowMinutes: Number(process.env.CONFLICT_WINDOW_MINUTES || 10),
  dedupWindowMinutes: Number(process.env.DEDUP_WINDOW_MINUTES || 5),
  missGraceMinutes: Number(process.env.MISS_GRACE_MINUTES || 15),
  appVersion: process.env.APP_VERSION || '1.0.0',
};
