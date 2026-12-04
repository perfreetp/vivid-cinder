import { getDB } from './db.js';
import { STORES } from '../utils/constants.js';

export const conflictRepo = {
  async upsert(conflict) {
    const db = await getDB();
    const existing = await db.get(STORES.CONFLICTS, conflict.id);
    await db.put(STORES.CONFLICTS, {
      ...(existing || {}),
      ...conflict,
      localRecordId: existing?.localRecordId ?? conflict.localRecordId,
      receivedAt: existing?.receivedAt ?? Date.now(),
    });
  },

  async listOpen() {
    const rows = await (await getDB()).getAllFromIndex(STORES.CONFLICTS, 'by_status', 'open');
    return rows.sort((a, b) => a.receivedAt - b.receivedAt);
  },

  async markResolved(id) {
    const db = await getDB();
    const row = await db.get(STORES.CONFLICTS, id);
    if (!row) return;
    row.status = 'resolved';
    row.resolvedAt = Date.now();
    await db.put(STORES.CONFLICTS, row);
  },
};
