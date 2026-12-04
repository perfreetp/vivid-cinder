import React, { createContext, useContext, useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { idb } from '../lib/idb.js';
import { api, ApiError } from '../api/client.js';
import { syncEngine } from '../sync/engine.js';
import { buildFieldIndex } from './viewModel.js';
import { uuid } from '../lib/contract.js';

const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);

export function AppProvider({ children }) {
  const [ready, setReady] = useState(false);
  const [pages, setPages] = useState([]);
  const [fields, setFields] = useState([]);
  const [catalog, setCatalog] = useState(null);
  const [snap, setSnap] = useState(() => syncEngine.snapshot());
  const [tick, setTick] = useState(0);
  const [browserOnline, setBrowserOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [toasts, setToasts] = useState([]);
  const toastSeq = useRef(0);

  const toast = useCallback((message, kind = 'info', ms = 3600) => {
    const id = ++toastSeq.current;
    setToasts((t) => [...t, { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), ms);
  }, []);

  const reloadLocal = useCallback(async () => {
    const [p, f] = await Promise.all([idb.all('pages'), idb.all('fields')]);
    setPages(p.sort((a, b) => a.pageNo - b.pageNo));
    setFields(f);
    setTick((t) => t + 1);
  }, []);

  const hydrateFromServer = useCallback(async (opts = {}) => {
    try {
      const boot = await api.bootstrap();
      setCatalog(boot.catalog);
      // 版面缓存整体替换为服务端最新
      await idb.bulkSet('pages', boot.pages);
      // 字段状态水合，保留本地版本历史 history/rev
      const existing = await idb.all('fields');
      const histByKey = new Map(existing.map((f) => [f.key, f]));
      const records = boot.fieldStates.map((s) => {
        const old = histByKey.get(`${s.pageNo}::${s.field}`);
        return {
          key: `${s.pageNo}::${s.field}`,
          pageNo: s.pageNo,
          field: s.field,
          value: s.value,
          version: s.version,
          updatedBy: s.author,
          updatedAt: s.updatedAt,
          origin: 'server',
          localDirty: false,
          rev: old?.rev ?? 0,
          history: old?.history ?? [],
        };
      });
      await idb.bulkSet('fields', records);
      await reloadLocal();
      if (!opts.silent) toast('已从接口服务拉取最新画册数据', 'success');
      return boot;
    } catch (e) {
      if (!opts.silent) toast(`拉取线上数据失败：${e.message}（已使用本地缓存，可离线工作）`, 'warn', 5200);
      return null;
    }
  }, [reloadLocal, toast]);

  useEffect(() => {
    let unsub = null;
    (async () => {
      await syncEngine.init();
      unsub = syncEngine.subscribe((s) => {
        setSnap(s);
        reloadLocal();
      });
      await reloadLocal();
      setReady(true);
      await hydrateFromServer({ silent: true });
    })();
    const onOn = () => setBrowserOnline(true);
    const onOff = () => setBrowserOnline(false);
    window.addEventListener('online', onOn);
    window.addEventListener('offline', onOff);
    return () => { unsub?.(); window.removeEventListener('online', onOn); window.removeEventListener('offline', onOff); };
  }, [hydrateFromServer, reloadLocal]);

  const fieldIndex = useMemo(() => buildFieldIndex(fields, snap.queue), [fields, snap.queue, tick]);

  /** 记录一条字段改动并入队（离线优先），同时写本地按页+字段的版本历史 */
  const submitEdit = useCallback(async ({ pageNo, field, kind = 'set', value, summary, blockName, blob, baseVersion, baseValue }) => {
    const key = `${pageNo}::${field}`;
    const rec = await idb.get('fields', key);
    const bv = baseVersion ?? rec?.version ?? 0;
    const bval = baseValue !== undefined ? baseValue : (rec?.value ?? null);
    const item = await syncEngine.enqueue({ pageNo, field, kind, value, baseVersion: bv, baseValue: bval, summary, blockName });
    if (blob) await idb.set('blobs', { id: item.id, blob, name: value?.fileName || 'image.png', mime: value?.mime || blob.type });
    const history = rec?.history ?? [];
    const rev = (rec?.rev ?? 0) + 1;
    history.push({ rev, at: item.createdAt, seq: item.seq, id: item.id, status: item.status, summary: summary ?? null });
    await idb.set('fields', {
      key, pageNo, field, value, version: rec?.version ?? 0,
      updatedBy: syncEngine.author, updatedAt: item.createdAt, origin: 'local', localDirty: true, rev, history,
    });
    await reloadLocal();
    return item;
  }, [reloadLocal]);

  const addAnnotation = useCallback(async (pageNo, ann) => {
    const full = {
      id: ann.id || `ann-local-${uuid().slice(0, 10)}`,
      pageNo,
      xMm: Math.round(ann.xMm * 10) / 10,
      yMm: Math.round(ann.yMm * 10) / 10,
      text: ann.text,
      author: syncEngine.author,
      color: ann.color || '#c0392b',
      at: new Date().toISOString(),
    };
    const item = await submitEdit({
      pageNo, field: `ann:${full.id}`, kind: 'annotation',
      value: full, summary: `批注：${full.text.slice(0, 40)}`,
    });
    toast(`批注已记入 #${item.seq} 待发队列`, 'success');
    return full;
  }, [submitEdit, toast]);

  const resolveConflict = useCallback(async (itemId, decision) => {
    try {
      await syncEngine.resolveConflict(itemId, decision);
      await reloadLocal();
      toast(decision === 'local' ? '已保留本地值，继续回放后续队列' : '已采用线上值，继续回放后续队列', 'success');
    } catch (e) {
      toast(e.message || '裁决失败', 'error', 5200);
      await reloadLocal();
    }
  }, [reloadLocal, toast]);

  /** 一键冲突演练：先让“周敏”抢先改 P4 纸张，再把本地改动入队 → 回放必现 409 */
  const runConflictDrill = useCallback(async () => {
    if (!syncEngine.isOnline()) { toast('请先关闭“模拟断网”并确保服务可达', 'warn'); return; }
    try {
      await api.demoRemoteEdit({ pageNo: 4, field: 'paper' });
      toast('已模拟同事周敏抢先修改第 4 页纸张', 'info');
      await submitEdit({
        pageNo: 4, field: 'paper', kind: 'set',
        value: { grammage: 157, name: '铜版纸', finish: '光面', label: '157g 光面铜版纸（现场改回）' },
        summary: 'P4 纸张改为 157g 光面铜版',
      });
      syncEngine.kick();
      toast('本地改动已入队并开始回放，将与线上版本冲突', 'warn', 5200);
    } catch (e) {
      toast(`冲突演练失败：${e.message}`, 'error', 5200);
    }
  }, [submitEdit, toast]);

  const finalizeCatalog = useCallback(async () => {
    try {
      const res = await api.finalize(syncEngine.author);
      setCatalog(res.catalog);
      toast('整册已定稿，可导出改动清单与带批注版面预览', 'success', 5000);
      return res.catalog;
    } catch (e) {
      if (e instanceof ApiError && e.kind === 'NETWORK') toast('当前离线，无法定稿；请先联网同步完队列', 'error', 5200);
      else toast(`定稿失败：${e.message}`, 'error', 5200);
      return null;
    }
  }, [toast]);

  const setAuthor = useCallback(async (name) => { await syncEngine.setAuthor(name); }, []);
  const setForceOffline = useCallback(async (on) => { await syncEngine.setForceOffline(on); }, []);
  const retryFailed = useCallback(() => { syncEngine.retryFailed(); }, []);
  const clearCompleted = useCallback(async () => { await syncEngine.clearCompleted(); await reloadLocal(); }, [reloadLocal]);
  const resetLocal = useCallback(async () => { await syncEngine.resetAll(); await idb.clear('pages'); await idb.clear('fields'); await reloadLocal(); toast('本地数据已重置，将重新从服务端引导', 'info'); hydrateFromServer({ silent: true }); }, [reloadLocal, hydrateFromServer, toast]);

  const online = browserOnline && !snap.forceOffline;

  const value = {
    ready, pages, fields, catalog, snap, fieldIndex, tick,
    online, browserOnline, toasts, toast,
    hydrateFromServer, submitEdit, addAnnotation, resolveConflict,
    runConflictDrill, finalizeCatalog, setAuthor, setForceOffline,
    retryFailed, clearCompleted, resetLocal,
  };
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
