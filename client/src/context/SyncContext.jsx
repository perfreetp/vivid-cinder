import { createContext, useContext, useEffect, useState, useSyncExternalStore, useCallback } from 'react';
import * as engine from '../services/syncEngine.js';
import { conflictRepo } from '../services/conflictRepo.js';
import { useAuth } from './AuthContext.jsx';

const SyncContext = createContext(null);

function subscribeEngine(fn) {
  return engine.subscribe(() => fn());
}

export function SyncProvider({ children }) {
  const { token } = useAuth();
  const [openConflicts, setOpenConflicts] = useState([]);

  const syncState = useSyncExternalStore(
    subscribeEngine,
    engine.getState,
    engine.getState
  );

  const refreshConflicts = useCallback(async () => {
    setOpenConflicts(await conflictRepo.listOpen());
  }, []);

  // 登录态决定引擎生命周期；引擎在 Provider 层，业务页面卸载不影响同步
  useEffect(() => {
    if (token) {
      engine.startEngine();
      refreshConflicts();
      const timer = setInterval(refreshConflicts, 5_000);
      return () => {
        engine.stopEngine();
        clearInterval(timer);
      };
    }
  }, [token, refreshConflicts]);

  const syncNow = useCallback(() => engine.drain(), []);

  const resolveConflict = useCallback(
    async (localRecordId, conflictId, decision) => {
      const result = await engine.resolveConflict(localRecordId, conflictId, decision);
      await refreshConflicts();
      return result;
    },
    [refreshConflicts]
  );

  return (
    <SyncContext.Provider
      value={{
        online: syncState.online,
        isSyncing: syncState.isSyncing,
        lastSyncAt: syncState.lastSyncAt,
        queueCounts: syncState.queueCounts,
        openConflicts,
        refreshConflicts,
        syncNow,
        resolveConflict,
      }}
    >
      {children}
    </SyncContext.Provider>
  );
}

export function useSync() {
  const ctx = useContext(SyncContext);
  if (!ctx) throw new Error('useSync 必须在 SyncProvider 内使用');
  return ctx;
}
