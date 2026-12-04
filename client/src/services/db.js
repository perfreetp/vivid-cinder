import { openDB } from 'idb';
import { DB_NAME, DB_VERSION, STORES } from '../utils/constants.js';

let dbPromise;

export function getDB() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion, _newVersion, tx) {
        // 版本升级只追加 store/索引，不修改既有定义
        if (oldVersion < 1) {
          const meta = db.createObjectStore(STORES.META, { keyPath: 'key' });

          const records = db.createObjectStore(STORES.RECORDS, { keyPath: 'id' });
          records.createIndex('by_status', 'status');
          records.createIndex('by_status_created', ['status', 'createdAt']);
          records.createIndex('by_point_shift', ['pointId', 'shiftInstanceId']);
          records.createIndex('by_createdAt', 'createdAt');

          const conflicts = db.createObjectStore(STORES.CONFLICTS, { keyPath: 'id' });
          conflicts.createIndex('by_status', 'status');
          conflicts.createIndex('by_receivedAt', 'receivedAt');

          const points = db.createObjectStore(STORES.POINTS, { keyPath: 'id' });
          points.createIndex('by_seq', 'seq');

          db.createObjectStore(STORES.SHIFT_PLANS, { keyPath: 'shiftInstanceId' });

          const alarms = db.createObjectStore(STORES.ALARMS, { keyPath: 'id' });
          alarms.createIndex('by_status', 'status');
          alarms.createIndex('by_createdAt', 'createdAt');

          const handovers = db.createObjectStore(STORES.HANDOVERS, { keyPath: 'id' });
          handovers.createIndex('by_createdAt', 'createdAt');

          // 确保 meta 参与同一升级事务
          void meta;
          void tx;
        }
      },
    });
  }
  return dbPromise;
}
