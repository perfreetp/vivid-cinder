-- 营区周界巡更 初始 schema（node:sqlite，TEXT 主键存 uuid）

CREATE TABLE IF NOT EXISTS sentinels (
  id            TEXT PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  salt          TEXT NOT NULL,
  name          TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('sentinel', 'duty')),
  squad         TEXT,
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS points (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  lat          REAL NOT NULL,
  lng          REAL NOT NULL,
  seq          INTEGER NOT NULL,
  is_key_site  INTEGER NOT NULL DEFAULT 0,
  created_at   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS shift_defs (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  start_hm   TEXT NOT NULL,  -- "08:00"
  end_hm     TEXT NOT NULL,  -- "20:00"，夜班跨天（如 20:00-08:00）由服务层处理
  active     INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS shift_instances (
  id            TEXT PRIMARY KEY,
  shift_def_id  TEXT NOT NULL REFERENCES shift_defs(id),
  date          TEXT NOT NULL,           -- 开班日期 YYYY-MM-DD
  start_at      TEXT NOT NULL,           -- 完整 ISO
  end_at        TEXT NOT NULL,
  UNIQUE (shift_def_id, date)
);

CREATE TABLE IF NOT EXISTS shift_instance_points (
  id                TEXT PRIMARY KEY,
  shift_instance_id TEXT NOT NULL REFERENCES shift_instances(id),
  point_id          TEXT NOT NULL REFERENCES points(id),
  seq               INTEGER NOT NULL,
  planned_at        TEXT NOT NULL,       -- 完整 ISO（支持夜班跨天）
  UNIQUE (shift_instance_id, point_id)
);

CREATE TABLE IF NOT EXISTS records (
  id                 TEXT PRIMARY KEY,
  client_id          TEXT NOT NULL UNIQUE,   -- 客户端 uuid，幂等键
  shift_instance_id  TEXT NOT NULL REFERENCES shift_instances(id),
  point_id           TEXT NOT NULL REFERENCES points(id),
  sentinel_id        TEXT NOT NULL REFERENCES sentinels(id),
  lat                REAL NOT NULL,
  lng                REAL NOT NULL,
  accuracy           REAL,
  ts                 INTEGER NOT NULL,       -- 打卡事件时间（客户端时钟，毫秒）
  note               TEXT,
  status             TEXT NOT NULL CHECK (status IN ('active', 'pending_conflict', 'superseded', 'merged')),
  record_type        TEXT NOT NULL CHECK (record_type IN ('normal', 'merged')),
  photo_path         TEXT,
  photo_size         INTEGER,
  server_received_at INTEGER NOT NULL,
  created_at         INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_records_point_shift ON records(point_id, shift_instance_id);
CREATE INDEX IF NOT EXISTS idx_records_ts ON records(ts);
CREATE INDEX IF NOT EXISTS idx_records_status ON records(status);
CREATE INDEX IF NOT EXISTS idx_records_sentinel ON records(sentinel_id);

-- 普通记录 1 行；merged 记录 2 行（两张照片都保留）
CREATE TABLE IF NOT EXISTS record_photos (
  id                 TEXT PRIMARY KEY,
  record_id          TEXT NOT NULL REFERENCES records(id),
  photo_path         TEXT NOT NULL,
  source_sentinel_id TEXT REFERENCES sentinels(id),
  source_record_id   TEXT REFERENCES records(id),
  seq                INTEGER NOT NULL DEFAULT 0
);

-- merged 关联两个哨兵；primary = 提供经纬度的当前哨兵
CREATE TABLE IF NOT EXISTS record_sentinels (
  record_id   TEXT NOT NULL REFERENCES records(id),
  sentinel_id TEXT NOT NULL REFERENCES sentinels(id),
  role        TEXT NOT NULL CHECK (role IN ('primary', 'secondary')),
  PRIMARY KEY (record_id, sentinel_id)
);

CREATE TABLE IF NOT EXISTS conflicts (
  id                   TEXT PRIMARY KEY,
  shift_instance_id    TEXT NOT NULL REFERENCES shift_instances(id),
  point_id             TEXT NOT NULL REFERENCES points(id),
  incoming_record_id   TEXT NOT NULL REFERENCES records(id),
  existing_record_id   TEXT NOT NULL REFERENCES records(id),
  window_minutes       INTEGER NOT NULL,
  status               TEXT NOT NULL CHECK (status IN ('open', 'resolved')),
  resolution           TEXT CHECK (resolution IS NULL OR resolution IN ('keep_mine', 'keep_theirs', 'merge')),
  merged_record_id     TEXT REFERENCES records(id),
  created_by           TEXT REFERENCES sentinels(id),
  created_at           INTEGER NOT NULL,
  resolved_at          INTEGER
);
CREATE INDEX IF NOT EXISTS idx_conflicts_status ON conflicts(status);

CREATE TABLE IF NOT EXISTS alarms (
  id             TEXT PRIMARY KEY,
  sentinel_id    TEXT NOT NULL REFERENCES sentinels(id),
  level          TEXT NOT NULL,
  type           TEXT NOT NULL,
  location_desc  TEXT,
  lat            REAL,
  lng            REAL,
  description    TEXT,
  photo_path     TEXT,
  status         TEXT NOT NULL CHECK (status IN ('open', 'acknowledged', 'closed')),
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_alarms_status ON alarms(status);

CREATE TABLE IF NOT EXISTS handovers (
  id                TEXT PRIMARY KEY,
  shift_instance_id TEXT REFERENCES shift_instances(id),
  from_sentinel_id  TEXT NOT NULL REFERENCES sentinels(id),
  to_sentinel_id    TEXT REFERENCES sentinels(id),
  summary_json      TEXT,
  checklist_json    TEXT,
  content           TEXT,
  created_at        INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS app_meta (
  key   TEXT PRIMARY KEY,
  value TEXT
);
