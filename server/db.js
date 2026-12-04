import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { mkdirSync } from 'node:fs'

const __dirname = dirname(fileURLToPath(import.meta.url))
mkdirSync(join(__dirname, 'data'), { recursive: true })

export const DB_PATH = join(__dirname, 'data', 'settlement.db')
export const db = new DatabaseSync(DB_PATH)

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS stations (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  type         TEXT NOT NULL,          -- 光伏 / 风电
  region       TEXT NOT NULL,
  capacity_mw  REAL NOT NULL,
  tariff       REAL NOT NULL           -- 结算电价 元/kWh
);

CREATE TABLE IF NOT EXISTS specialists (
  id    TEXT PRIMARY KEY,
  name  TEXT NOT NULL,
  role  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS batches (
  id     TEXT PRIMARY KEY,
  name   TEXT NOT NULL,
  month  TEXT NOT NULL,                -- YYYY-MM
  status TEXT NOT NULL DEFAULT 'draft' -- draft / submitted / settled
);

CREATE TABLE IF NOT EXISTS tasks (
  id          TEXT PRIMARY KEY,
  batch_id    TEXT NOT NULL,
  station_id  TEXT NOT NULL,
  node_type   TEXT NOT NULL,           -- declaration / meter_check / deviation_review / payment_confirm
  assignee_id TEXT,
  start_date  TEXT NOT NULL,           -- YYYY-MM-DD
  end_date    TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending', -- pending / doing / done
  row_index   INTEGER NOT NULL,
  FOREIGN KEY (batch_id)   REFERENCES batches(id),
  FOREIGN KEY (station_id) REFERENCES stations(id),
  FOREIGN KEY (assignee_id) REFERENCES specialists(id)
);

CREATE TABLE IF NOT EXISTS task_dependencies (
  task_id       TEXT NOT NULL,
  depends_on_id TEXT NOT NULL,
  PRIMARY KEY (task_id, depends_on_id),
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS settlement_data (
  id             TEXT PRIMARY KEY,
  batch_id       TEXT NOT NULL,
  station_id     TEXT NOT NULL,
  declared_mwh   REAL,                 -- 申报电量(万kWh), NULL = 未回填
  settled_mwh    REAL,                 -- 结算电量(万kWh)
  deviation_fee  REAL,                 -- 偏差电费(元)
  UNIQUE (batch_id, station_id)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id     TEXT,
  operator_id TEXT,
  operator_name TEXT,
  action      TEXT NOT NULL,           -- reschedule / resize / reassign / cascade / dependency_add / dependency_remove / status_change
  changed_at  TEXT NOT NULL,           -- ISO timestamp
  detail      TEXT,                    -- JSON 文本:变更说明
  before_json TEXT,
  after_json  TEXT
);

CREATE INDEX IF NOT EXISTS idx_tasks_batch   ON tasks(batch_id);
CREATE INDEX IF NOT EXISTS idx_tasks_station ON tasks(station_id);
CREATE INDEX IF NOT EXISTS idx_audit_task    ON audit_logs(task_id);
`)

export const NODE_TYPES = [
  { key: 'declaration',      name: '申报填报', color: '#1677ff', duration: 2 },
  { key: 'meter_check',      name: '电量核对', color: '#722ed1', duration: 2 },
  { key: 'deviation_review', name: '偏差复核', color: '#fa8c16', duration: 1 },
  { key: 'payment_confirm',  name: '支付确认', color: '#52c41a', duration: 2 },
]

// 同一结算批次、同一节点每天允许并行处理的任务上限（批次节点窗口容量）
export const NODE_CAPACITY = {
  declaration: 4,
  meter_check: 4,
  deviation_review: 3,
  payment_confirm: 2,
}
