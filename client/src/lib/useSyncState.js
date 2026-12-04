import { useEffect, useState, useCallback } from 'react';
import { syncEngine } from './sync.js';
import { getOutboxOrdered } from './idb.js';
import { idbGetAll, STORES } from './idb.js';

/** 同步引擎状态 + 发件箱/冲突实时刷新（任何引擎事件都触发重查） */
export function useSyncState(user) {
  const [state, setState] = useState({ online: navigator.onLine, running: false, queue: [], conflicts: [] });

  const refresh = useCallback(async () => {
    const [queue, conflicts] = await Promise.all([
      getOutboxOrdered(),
      idbGetAll(STORES.CONFLICTS),
    ]);
    setState((s) => ({
      ...s,
      ...syncEngine.snapshot(),
      queue,
      conflicts,
      openConflicts: conflicts.filter((c) => c.status === 'open').length,
    }));
  }, []);

  useEffect(() => {
    refresh();
    const unsub = syncEngine.subscribe(() => refresh());
    const iv = setInterval(refresh, 4000); // 兜底轮询，覆盖其他标签页/窗口的变更
    return () => { unsub(); clearInterval(iv); };
  }, [refresh]);

  useEffect(() => {
    if (user) {
      syncEngine.start(user);
      return () => syncEngine.stop();
    }
  }, [user]);

  return { ...state, refresh, engine: syncEngine };
}
