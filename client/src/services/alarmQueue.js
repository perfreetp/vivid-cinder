import { getDB } from '../services/db.js';
import { api } from './api.js';
import { STORES } from '../utils/constants.js';
import { uuid } from '../utils/id.js';

/** 报警本地队列：离线先存 IDB，联网 drain 到 /api/alarms */
export const alarmQueue = {
  async add(input, sentinelId) {
    const db = await getDB();
    const record = {
      id: uuid(),
      sentinelId,
      ...input,
      status: 'queued',
      createdAt: Date.now(),
    };
    await db.put(STORES.ALARMS, record);
    return record;
  },

  async listLocal() {
    const db = await getDB();
    return db.getAllFromIndex(STORES.ALARMS, 'by_createdAt');
  },

  async drain(sentinelId) {
    if (!navigator.onLine) return;
    const db = await getDB();
    const pending = await db.getAllFromIndex(STORES.ALARMS, 'by_status', 'queued');
    for (const item of pending) {
      try {
        await api.createAlarm({
          sentinelId,
          level: item.level,
          type: item.type,
          locationDesc: item.locationDesc,
          lat: item.lat,
          lng: item.lng,
          description: item.description,
        });
        item.status = 'synced';
        item.updatedAt = Date.now();
        await db.put(STORES.ALARMS, item);
      } catch {
        break; // 网络类错误留给下次触发
      }
    }
  },
};
