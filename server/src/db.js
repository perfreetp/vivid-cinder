import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const DB_PATH = process.env.HERB_DB_PATH || new URL('../data/herb.db', import.meta.url).pathname;
mkdirSync(dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS herbs (
  herb_uid       TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  family         TEXT,
  genus          TEXT,
  habitat        TEXT,
  part           TEXT,
  photo_media_id TEXT,
  voice_media_id TEXT,
  current_rev    INTEGER NOT NULL DEFAULT 0,
  created_by     TEXT NOT NULL,
  created_at     TEXT NOT NULL,
  updated_by     TEXT,
  updated_at     TEXT
);

CREATE TABLE IF NOT EXISTS revisions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  herb_uid    TEXT NOT NULL REFERENCES herbs(herb_uid),
  rev         INTEGER NOT NULL,
  op_id       TEXT NOT NULL UNIQUE,
  actor_id    TEXT NOT NULL,
  actor_name  TEXT NOT NULL,
  device_id   TEXT,
  base_rev    INTEGER NOT NULL,
  fields      TEXT NOT NULL,
  resolved_conflict_id TEXT,
  created_at  TEXT NOT NULL,
  UNIQUE(herb_uid, rev)
);

CREATE TABLE IF NOT EXISTS conflicts (
  conflict_uid  TEXT PRIMARY KEY,
  herb_uid      TEXT NOT NULL,
  op_id         TEXT NOT NULL,
  actor_id      TEXT NOT NULL,
  base_rev      INTEGER NOT NULL,
  server_rev    INTEGER NOT NULL,
  fields        TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'open',
  created_at    TEXT NOT NULL,
  resolved_at   TEXT,
  resolved_by   TEXT,
  resolution    TEXT
);

CREATE TABLE IF NOT EXISTS idempotency (
  op_id       TEXT PRIMARY KEY,
  device_id   TEXT,
  result_type TEXT NOT NULL,
  result      TEXT NOT NULL,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS media (
  media_id   TEXT PRIMARY KEY,
  herb_uid   TEXT,
  mime_type  TEXT NOT NULL,
  size       INTEGER NOT NULL,
  kind       TEXT NOT NULL,
  uploaded_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS heartbeats (
  device_id   TEXT PRIMARY KEY,
  actor_id    TEXT NOT NULL,
  actor_name  TEXT NOT NULL,
  pending     INTEGER NOT NULL DEFAULT 0,
  conflicts   INTEGER NOT NULL DEFAULT 0,
  seen_at     TEXT NOT NULL
);
`);

export function nowIso() {
  return new Date().toISOString();
}

/**
 * 幂等包装：同一个 op_id 重放时直接返回首次处理结果，绝不产生重复记录。
 */
export function withIdempotency(opId, deviceId, fn) {
  if (opId) {
    const existing = db.prepare('SELECT result_type, result FROM idempotency WHERE op_id = ?').get(opId);
    if (existing) {
      return { replayed: true, status: existing.result_type, body: JSON.parse(existing.result) };
    }
  }
  const result = fn();
  if (opId) {
    db.prepare(
      'INSERT INTO idempotency (op_id, device_id, result_type, result, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(opId, deviceId || null, result.status, JSON.stringify(result.body), nowIso());
  }
  return { replayed: false, ...result };
}
