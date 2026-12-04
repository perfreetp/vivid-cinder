/**
 * SQLite 数据库连接与表结构。
 * 使用 Node 22.5+ 内置的 node:sqlite（Node 26 无需 flag），零原生编译依赖。
 */
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const SERVER_ROOT = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(SERVER_ROOT, 'data');
export const DB_PATH = process.env.YYB_DB_PATH || path.join(DATA_DIR, 'yearbook.db');

fs.mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('chief','proofreader')),
      title TEXT,
      team TEXT
    );

    CREATE TABLE IF NOT EXISTS sections (
      id INTEGER PRIMARY KEY,
      name TEXT UNIQUE NOT NULL,
      sort INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS rows (
      id INTEGER PRIMARY KEY,
      section_id INTEGER NOT NULL REFERENCES sections(id),
      name TEXT NOT NULL,
      width REAL NOT NULL,
      height REAL NOT NULL,
      cols INTEGER NOT NULL,
      font_size REAL NOT NULL,
      line_height REAL NOT NULL,
      caption INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','submitted','approved','returned')),
      version INTEGER NOT NULL DEFAULT 1,
      assignee_id INTEGER NOT NULL REFERENCES users(id),
      updated_by INTEGER REFERENCES users(id),
      updated_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_rows_assignee ON rows(assignee_id, id);
    CREATE INDEX IF NOT EXISTS idx_rows_section ON rows(section_id);
    CREATE INDEX IF NOT EXISTS idx_rows_status ON rows(status);

    CREATE TABLE IF NOT EXISTS submissions (
      id TEXT PRIMARY KEY,
      client_batch_id TEXT UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id),
      total_rows INTEGER NOT NULL,
      applied_count INTEGER NOT NULL DEFAULT 0,
      kept_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','approved','returned')),
      review_comment TEXT,
      reviewed_by INTEGER REFERENCES users(id),
      reviewed_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_submissions_user ON submissions(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_submissions_status ON submissions(status);

    CREATE TABLE IF NOT EXISTS row_changes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      submission_id TEXT,
      row_id INTEGER NOT NULL,
      row_name TEXT NOT NULL,
      user_id INTEGER NOT NULL,
      user_name TEXT NOT NULL,
      action TEXT NOT NULL,
      changes_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_changes_row ON row_changes(row_id);
    CREATE INDEX IF NOT EXISTS idx_changes_user_time ON row_changes(user_id, id DESC);
    CREATE INDEX IF NOT EXISTS idx_changes_time ON row_changes(id DESC);
  `);
}

/** 把 rows 表记录序列化为前端使用的驼峰结构 */
export function serializeRow(r) {
  if (!r) return null;
  return {
    id: r.id,
    sectionId: r.section_id,
    section: r.section || null,
    name: r.name,
    width: r.width,
    height: r.height,
    cols: r.cols,
    fontSize: r.font_size,
    lineHeight: r.line_height,
    caption: r.caption,
    status: r.status,
    version: r.version,
    assigneeId: r.assignee_id,
    updatedBy: r.updated_by,
    updatedByName: r.updated_by_name || null,
    updatedAt: r.updated_at
  };
}

export const ROW_SELECT = `
  SELECT r.*, s.name AS section, u.name AS updated_by_name
  FROM rows r
  JOIN sections s ON s.id = r.section_id
  LEFT JOIN users u ON u.id = r.updated_by
`;

export function closeDb() {
  try { db.close(); } catch { /* ignore */ }
}
