import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { referenceData } from '../services/referenceData.js';
import { queueRepo } from '../services/queueRepo.js';
import { getMeta, setMeta } from '../services/metaRepo.js';
import { getDB } from '../services/db.js';
import { scheduleDrain } from '../services/syncEngine.js';
import { uuid } from '../utils/id.js';
import { STATUS, STORES, META_KEYS } from '../utils/constants.js';
import { useAuth } from './AuthContext.jsx';

const PatrolContext = createContext(null);

export function PatrolProvider({ children }) {
  const { user } = useAuth();
  const [points, setPoints] = useState([]);
  const [shiftPlan, setShiftPlan] = useState(null);
  const [selectedPointId, setSelectedPointIdState] = useState(null);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const readyRef = useRef(false);

  const refreshRecords = useCallback(async () => {
    setRecords(await queueRepo.all());
  }, []);

  // 启动：恢复选中点位 + 加载参考数据（离线走缓存）
  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const savedPoint = await getMeta(META_KEYS.SELECTED_POINT);
        if (savedPoint) setSelectedPointIdState(savedPoint);
        const [pts, plan] = await Promise.all([
          referenceData.loadPoints(),
          referenceData.loadActiveInstance(),
        ]);
        setPoints(pts);
        setShiftPlan(plan);
        if (!savedPoint && pts.length) {
          setSelectedPointIdState(pts[0].id);
          await setMeta(META_KEYS.SELECTED_POINT, pts[0].id);
        }
        await setMeta(META_KEYS.ACTIVE_SHIFT, plan.instance.id);
        await refreshRecords();
      } catch (e) {
        setLoadError(e.message);
      } finally {
        readyRef.current = true;
        setLoading(false);
      }
    })();
  }, [refreshRecords]);

  const selectPoint = useCallback(async (id) => {
    setSelectedPointIdState(id);
    await setMeta(META_KEYS.SELECTED_POINT, id); // 持久化：切模块/刷新后仍在原点位
  }, []);

  /** 打卡：压缩后的照片 Blob + 坐标 + 时间戳入本地队列 */
  const addCheckIn = useCallback(
    async ({ pointId, photoBlob, coords, note }) => {
      const now = Date.now();
      const record = {
        id: uuid(),
        pointId,
        shiftInstanceId: shiftPlan.instance.id,
        sentinelId: user?.id,
        lat: coords.lat,
        lng: coords.lng,
        accuracy: coords.accuracy ?? null,
        ts: now,
        tsIso: new Date(now).toISOString(),
        note: note || '',
        photoBlob,
        photoMime: photoBlob.type,
        photoSize: photoBlob.size,
        status: STATUS.QUEUED,
        serverRecordId: null,
        conflictId: null,
        retryCount: 0,
        lastError: null,
        nextAttemptAt: 0,
        createdAt: now,
        updatedAt: now,
      };
      await queueRepo.add(record);
      await refreshRecords();
      scheduleDrain();
      return record;
    },
    [shiftPlan, refreshRecords, user]
  );

  const retryFailed = useCallback(
    async (id) => {
      await queueRepo.retry(id);
      await refreshRecords();
      scheduleDrain(200);
    },
    [refreshRecords]
  );

  const reloadReference = useCallback(async () => {
    const [pts, plan] = await Promise.all([
      referenceData.loadPoints(),
      referenceData.loadActiveInstance(),
    ]);
    setPoints(pts);
    setShiftPlan(plan);
  }, []);

  const value = {
    points,
    shiftPlan,
    selectedPointId,
    records,
    loading,
    loadError,
    selectPoint,
    addCheckIn,
    retryFailed,
    refreshRecords,
    reloadReference,
  };

  return <PatrolContext.Provider value={value}>{children}</PatrolContext.Provider>;
}

export function usePatrol() {
  const ctx = useContext(PatrolContext);
  if (!ctx) throw new Error('usePatrol 必须在 PatrolProvider 内使用');
  return ctx;
}

/** 报警/交接班本地队列辅助（与巡更同套状态机思路，简化为独立 store） */
export async function addLocalAlarm(alarm) {
  const db = await getDB();
  await db.put(STORES.ALARMS, { ...alarm, createdAt: Date.now() });
}
