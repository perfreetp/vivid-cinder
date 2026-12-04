import { useSyncExternalStore } from 'react';
import { subscribe, getState } from '../services/syncEngine.js';

export function useOnline() {
  return useSyncExternalStore(subscribe, getState, getState).online;
}

export function useQueueCount() {
  const state = useSyncExternalStore(subscribe, getState, getState);
  const c = state.queueCounts;
  // 未同步 = 排队中 + 同步中 + 冲突待裁决 + 失败
  return c.queued + c.syncing + c.conflict + c.failed;
}
