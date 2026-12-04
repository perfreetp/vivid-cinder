// SQLite 数据层（Node 内置 node:sqlite，无需原生编译）
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const SERVER_DIR = __dirname;
export const DATA_DIR = path.join(__dirname, 'data');
export const UPLOAD_DIR = path.join(__dirname, 'uploads');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(path.join(UPLOAD_DIR, 'ops'), { recursive: true });
fs.mkdirSync(path.join(UPLOAD_DIR, 'seed'), { recursive: true });

export const DB_PATH = path.join(DATA_DIR, 'moceshu.db');

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS catalog (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  client TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  created_at TEXT,
  finalized_at TEXT
);
CREATE TABLE IF NOT EXISTS pages (
  page_no INTEGER PRIMARY KEY,
  catalog_id TEXT NOT NULL,
  title TEXT,
  kicker TEXT,
  trim_w_mm REAL NOT NULL,
  trim_h_mm REAL NOT NULL,
  bleed_mm REAL NOT NULL DEFAULT 3,
  grid_json TEXT NOT NULL,
  blocks_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS field_state (
  page_no INTEGER NOT NULL,
  field TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 0,
  value_json TEXT,
  client_id TEXT,
  author TEXT,
  op_key TEXT,
  updated_at TEXT,
  PRIMARY KEY (page_no, field)
);
CREATE TABLE IF NOT EXISTS ops (
  idempotency_key TEXT PRIMARY KEY,
  resolution_key TEXT,
  conflict_of TEXT,
  client_id TEXT,
  author TEXT,
  page_no INTEGER,
  field TEXT,
  kind TEXT,
  outcome TEXT,
  base_version INTEGER,
  value_json TEXT,
  summary TEXT,
  created_at TEXT,
  applied_at TEXT
);
CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  op_key TEXT,
  page_no INTEGER,
  field TEXT,
  filename TEXT,
  mime TEXT,
  bytes INTEGER,
  url TEXT,
  created_at TEXT
);
`;

export function openDatabase() {
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  return db;
}

export function stateRow(row) {
  if (!row) return null;
  return {
    pageNo: row.page_no,
    field: row.field,
    version: row.version,
    value: row.value_json ? JSON.parse(row.value_json) : null,
    clientId: row.client_id ?? null,
    author: row.author ?? null,
    opKey: row.op_key ?? null,
    updatedAt: row.updated_at ?? null,
  };
}

export function getFieldState(db, pageNo, field) {
  return db.prepare('SELECT * FROM field_state WHERE page_no=? AND field=?').get(pageNo, field);
}

export function listFieldStates(db) {
  return db.prepare('SELECT * FROM field_state ORDER BY page_no, field').all().map(stateRow);
}

export function getOp(db, key) {
  return db.prepare('SELECT * FROM ops WHERE idempotency_key=?').get(key);
}

export function listOps(db, limit = 500) {
  return db.prepare('SELECT * FROM ops ORDER BY applied_at ASC, rowid ASC LIMIT ?').all(limit);
}

export function valueSummary(field, value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.slice(0, 80);
  if (field === 'format') return value.label || `${value.widthMm}×${value.heightMm}mm`;
  if (field === 'paper') return value.label || `${value.grammage}g ${value.name || ''}`;
  if (field.startsWith('img:')) return `${value.fileName || 'image'}（${value.widthPx}×${value.heightPx}，${value.dpi ?? '?'}dpi）`;
  if (field.startsWith('txt:')) return String(value.text || '').replace(/\s+/g, ' ').slice(0, 80);
  if (field.startsWith('ann:')) return `批注：${String(value.text || '').slice(0, 60)}`;
  try { return JSON.stringify(value).slice(0, 80); } catch { return ''; }
}

/** 在事务内应用一条字段变更（调用方已完成幂等与冲突判定） */
export function applyFieldOp(db, op, newVersion) {
  const now = new Date().toISOString();
  const valueJson = JSON.stringify(op.value ?? null);
  const summary = valueSummary(op.field, op.value);
  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO field_state (page_no, field, version, value_json, client_id, author, op_key, updated_at)
      VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT(page_no, field) DO UPDATE SET
        version=excluded.version,
        value_json=excluded.value_json,
        client_id=excluded.client_id,
        author=excluded.author,
        op_key=excluded.op_key,
        updated_at=excluded.updated_at
    `).run(
      op.pageNo, op.field, newVersion, valueJson,
      op.clientId ?? null, op.author ?? null, op.idempotencyKey, now,
    );
    db.prepare(`
      INSERT INTO ops (idempotency_key, resolution_key, conflict_of, client_id, author, page_no, field,
                       kind, outcome, base_version, value_json, summary, created_at, applied_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run(
      op.idempotencyKey,
      op.resolutionKey ?? null,
      op.conflictOf ?? null,
      op.clientId ?? null,
      op.author ?? null,
      op.pageNo,
      op.field,
      op.kind ?? 'set',
      op.outcome ?? 'applied',
      op.baseVersion ?? 0,
      valueJson,
      summary,
      op.createdAt ?? now,
      now,
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return {
    pageNo: op.pageNo,
    field: op.field,
    version: newVersion,
    value: op.value ?? null,
    clientId: op.clientId ?? null,
    author: op.author ?? null,
    opKey: op.idempotencyKey,
    updatedAt: now,
  };
}
