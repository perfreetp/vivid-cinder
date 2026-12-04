import { getDB } from './db.js';
import { api } from './api.js';
import { STORES } from '../utils/constants.js';

/**
 * 参考数据（点位、班次计划）：在线 NetworkFirst 拉取并回写 IDB，
 * 离线直接读 IDB 缓存，保证无信号也能渲染点位列表。
 */
export const referenceData = {
  async loadPoints() {
    try {
      const points = await api.points();
      const db = await getDB();
      const tx = db.transaction(STORES.POINTS, 'readwrite');
      await Promise.all(points.map((p) => tx.store.put(p)));
      await tx.done;
      return points;
    } catch {
      const cached = await (await getDB()).getAllFromIndex(STORES.POINTS, 'by_seq');
      if (cached.length) return cached;
      throw new Error('点位数据未缓存，离线状态下请先联网加载一次');
    }
  },

  async loadActiveInstance(date) {
    try {
      const data = await api.activeInstance(date);
      await (await getDB()).put(STORES.SHIFT_PLANS, data);
      return data;
    } catch {
      const db = await getDB();
      const all = await db.getAll(STORES.SHIFT_PLANS);
      if (all.length) return all.sort((a, b) => b.instance.id.localeCompare(a.instance.id))[0];
      throw new Error('班次数据未缓存，离线状态下请先联网加载一次');
    }
  },
};
