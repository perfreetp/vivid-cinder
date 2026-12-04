import { DatabaseSync } from 'node:sqlite'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const dataDir = path.join(__dirname, 'data')
fs.mkdirSync(dataDir, { recursive: true })

export const db = new DatabaseSync(path.join(dataDir, 'phototherapy.db'))

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id    INTEGER PRIMARY KEY,
  name  TEXT NOT NULL,
  role  TEXT NOT NULL CHECK (role IN ('tech','doctor','admin'))
);

CREATE TABLE IF NOT EXISTS cabins (
  id   INTEGER PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS patients (
  id        INTEGER PRIMARY KEY,
  name      TEXT NOT NULL,
  gender    TEXT NOT NULL,
  age       INTEGER NOT NULL,
  doctor_id INTEGER NOT NULL REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS courses (
  id             INTEGER PRIMARY KEY,
  patient_id     INTEGER NOT NULL REFERENCES patients(id),
  body_part      TEXT NOT NULL,
  total_sessions INTEGER NOT NULL,
  start_date     TEXT NOT NULL,
  default_dose   REAL NOT NULL,
  status         TEXT NOT NULL DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS sessions (
  id             INTEGER PRIMARY KEY,
  course_id      INTEGER NOT NULL REFERENCES courses(id),
  seq            INTEGER NOT NULL,
  cabin_id       INTEGER NOT NULL REFERENCES cabins(id),
  date           TEXT NOT NULL,
  start_min      INTEGER NOT NULL,
  duration_min   INTEGER NOT NULL,
  status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done')),
  dose           REAL,
  reaction_grade INTEGER,
  reaction_flag  INTEGER NOT NULL DEFAULT 0,
  reviewed       INTEGER NOT NULL DEFAULT 0,
  note           TEXT NOT NULL DEFAULT '',
  carried        INTEGER NOT NULL DEFAULT 0,
  done_at        TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_date  ON sessions(date, cabin_id);
CREATE INDEX IF NOT EXISTS idx_sessions_course ON sessions(course_id, seq);

CREATE TABLE IF NOT EXISTS photos (
  id         INTEGER PRIMARY KEY,
  patient_id INTEGER NOT NULL REFERENCES patients(id),
  body_part  TEXT NOT NULL,
  taken_at   TEXT NOT NULL,
  hue        INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_photos_patient ON photos(patient_id);

CREATE TABLE IF NOT EXISTS summaries (
  id           INTEGER PRIMARY KEY,
  date         TEXT NOT NULL UNIQUE,
  submitted_by INTEGER NOT NULL REFERENCES users(id),
  stats        TEXT NOT NULL,
  submitted_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS carry_log (
  id         INTEGER PRIMARY KEY,
  course_id  INTEGER NOT NULL,
  from_month TEXT NOT NULL,
  count      INTEGER NOT NULL,
  ran_at     TEXT NOT NULL
);
`)

// 皮肤反应分级阈值: >= 3 级需要复核并标黄
export const REACTION_THRESHOLD = 3

export const DAY_START = 8 * 60    // 08:00
export const DAY_END = 18 * 60     // 18:00
export const SNAP = 5              // 5 分钟吸附

export function todayStr(d = new Date()) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d) + n * 86400000)
  return t.toISOString().slice(0, 10)
}

export function diffDays(a, b) {
  const pa = a.split('-').map(Number)
  const pb = b.split('-').map(Number)
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000)
}
