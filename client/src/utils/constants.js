export const DB_NAME = 'patrol-app-db';
export const DB_VERSION = 1;

export const STORES = {
  META: 'meta',
  RECORDS: 'records',
  CONFLICTS: 'conflicts',
  POINTS: 'points',
  SHIFT_PLANS: 'shiftPlans',
  ALARMS: 'alarms',
  HANDOVERS: 'handovers',
};

// 记录队列状态
export const STATUS = {
  QUEUED: 'queued',
  SYNCING: 'syncing',
  SYNCED: 'synced',
  CONFLICT: 'conflict',
  FAILED: 'failed',
};

export const META_KEYS = {
  SELECTED_POINT: 'selectedPointId',
  ACTIVE_SHIFT: 'activeShiftInstanceId',
  SERVER_VERSION: 'serverVersion',
  LAST_SYNC: 'lastSyncAt',
};

export const MAX_PHOTO_BYTES = 200 * 1024;
export const SYNC_INTERVAL_MS = 30_000;
export const VERSION_POLL_MS = 60_000;
