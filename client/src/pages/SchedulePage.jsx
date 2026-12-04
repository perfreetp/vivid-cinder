import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import { useApp } from '../store';
import Timeline, { fmtMin } from '../components/Timeline';

const TYPE_COLORS = { tower: '#2e7d32', checkpoint: '#e65100', patrol: '#5e35b1' };

const addDays = (dateStr, n) => {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + n);
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

export default function SchedulePage() {
  const { routeId, user } = useApp();
  const qc = useQueryClient();
  const [date, setDate] = useState(null);
  const [view, setView] = useState('post'); // post=塔台视图 / member=队员视图
  const [selected, setSelected] = useState(new Set());
  const [draft, setDraft] = useState({}); // 拖动中的临时位置 {id:{start,end}}
  const [preview, setPreview] = useState(null); // {changes, result}
  const [reason, setReason] = useState('');

  const metaQ = useQuery({ queryKey: ['meta'], queryFn: () => api('/meta') });
  const curDate = date ?? metaQ.data?.baseDate;
  const maxDate = metaQ.data ? addDays(metaQ.data.baseDate, metaQ.data.days - 1) : null;

  const schedQ = useQuery({
    queryKey: ['schedules', routeId, curDate],
    queryFn: () => api(`/schedules?routeId=${routeId}&date=${curDate}`),
    enabled: !!routeId && !!curDate,
  });
  const postsQ = useQuery({
    queryKey: ['posts', routeId],
    queryFn: () => api(`/posts?routeId=${routeId}`),
    enabled: !!routeId,
  });
  const membersQ = useQuery({
    queryKey: ['members', routeId],
    queryFn: () => api(`/members?routeId=${routeId}`),
    enabled: !!routeId,
  });

  const postsById = useMemo(() => new Map((postsQ.data || []).map((p) => [p.id, p])), [postsQ.data]);
  const membersById = useMemo(() => new Map((membersQ.data || []).map((m) => [m.id, m])), [membersQ.data]);

  // 拖动中的临时位置覆盖服务端数据
  const items = useMemo(() => {
    if (!schedQ.data) return [];
    return schedQ.data.schedules.map((s) => (draft[s.id] ? { ...s, ...draft[s.id] } : s));
  }, [schedQ.data, draft]);

  const conflictIds = useMemo(
    () => new Set((schedQ.data?.conflicts || []).flatMap((c) => c.ids)),
    [schedQ.data]
  );

  const dayOffset = useMemo(() => {
    if (!metaQ.data || !curDate) return 0;
    return Math.round((new Date(curDate + 'T00:00:00') - new Date(metaQ.data.baseDate + 'T00:00:00')) / 86400000) * 1440;
  }, [metaQ.data, curDate]);

  const rows = useMemo(() => {
    if (view === 'post') {
      return (postsQ.data || []).map((p) => ({ key: p.id, label: p.name, sub: p.typeName }));
    }
    const ids = new Set(items.map((s) => s.memberId));
    return (membersQ.data || [])
      .filter((m) => ids.has(m.id))
      .map((m) => ({ key: m.id, label: m.name, sub: `${m.role} · ${m.team}` }));
  }, [view, postsQ.data, membersQ.data, items]);

  const rowKeyOf = (s) => (view === 'post' ? s.postId : s.memberId);
  const labelOf = (s) =>
    view === 'post' ? membersById.get(s.memberId)?.name || s.memberId : postsById.get(s.postId)?.name || s.postId;
  const colorOf = (s) => TYPE_COLORS[postsById.get(s.postId)?.type] || '#456';

  // ---- 变更流程：拖动/批量 → 服务端预演（重算+冲突校验）→ 确认落库 ----
  const previewMut = useMutation({
    mutationFn: (changes) => api('/schedules/preview', { method: 'POST', body: { routeId, changes } }),
  });
  const commitMut = useMutation({
    mutationFn: (payload) => api('/schedules/commit', { method: 'POST', body: payload }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['schedules'] });
      qc.invalidateQueries({ queryKey: ['adjustments'] });
      setDraft({});
      setSelected(new Set());
      setPreview(null);
      setReason('');
    },
  });
  const lockMut = useMutation({
    mutationFn: ({ id, locked }) => api(`/schedules/${id}/lock`, { method: 'POST', body: { locked } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['schedules'] }),
  });

  const applyDraft = (changes) =>
    setDraft((prev) => {
      const next = { ...prev };
      for (const [id, v] of Object.entries(changes)) next[id] = { ...(next[id] || {}), ...v };
      return next;
    });

  const requestPreview = async (changes) => {
    try {
      const result = await previewMut.mutateAsync(changes);
      setPreview({ changes, result });
    } catch (e) {
      alert('预演失败：' + e.message);
      setDraft({});
    }
  };

  const toggleSelect = (e, id) => {
    setSelected((prev) => {
      const next = new Set(e.ctrlKey || e.metaKey ? prev : []);
      if (e.ctrlKey || e.metaKey ? prev.has(id) : false) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // 多选整体前移/后移
  const nudge = (delta) => {
    const changes = items
      .filter((s) => selected.has(s.id))
      .map((s) => ({ id: s.id, start: s.start + delta, end: s.end + delta }));
    if (!changes.length) return;
    applyDraft(Object.fromEntries(changes.map((c) => [c.id, { start: c.start, end: c.end }])));
    requestPreview(changes);
  };

  const conflicts = schedQ.data?.conflicts || [];

  return (
    <div className="schedule-page">
      <div className="toolbar">
        <div className="date-nav">
          <button className="btn" disabled={!metaQ.data || curDate <= metaQ.data.baseDate} onClick={() => setDate(addDays(curDate, -1))}>
            ◀ 前一天
          </button>
          <input
            type="date"
            value={curDate || ''}
            min={metaQ.data?.baseDate}
            max={maxDate || undefined}
            onChange={(e) => setDate(e.target.value)}
          />
          <button className="btn" disabled={!maxDate || curDate >= maxDate} onClick={() => setDate(addDays(curDate, 1))}>
            后一天 ▶
          </button>
        </div>
        <div className="view-toggle">
          <button className={view === 'post' ? 'active' : ''} onClick={() => setView('post')}>
            塔台视图
          </button>
          <button className={view === 'member' ? 'active' : ''} onClick={() => setView('member')}>
            队员视图
          </button>
        </div>
        {selected.size > 0 && (
          <div className="batch-bar">
            已选 {selected.size} 项
            <button className="btn" onClick={() => nudge(-15)}>
              ◀ 整体前移 15 分钟
            </button>
            <button className="btn" onClick={() => nudge(15)}>
              整体后移 15 分钟 ▶
            </button>
            <button className="btn btn-ghost" onClick={() => setSelected(new Set())}>
              清除选择
            </button>
          </div>
        )}
        <div className="legend">
          <span style={{ color: TYPE_COLORS.tower }}>■</span> 瞭望塔
          <span style={{ color: TYPE_COLORS.checkpoint }}>■</span> 路口卡口
          <span style={{ color: TYPE_COLORS.patrol }}>■</span> 巡护线段
          <span className="legend-hint">拖动条改时间 · 拖两端改时长 · Ctrl+点击多选 · 🔒 锁定不参与重算</span>
        </div>
      </div>

      {conflicts.length > 0 && (
        <div className="conflict-banner">
          <strong>⚠ 当前排程存在 {conflicts.length} 处冲突：</strong>
          <ul>
            {conflicts.map((c) => (
              <li key={c.key}>{c.message}</li>
            ))}
          </ul>
        </div>
      )}

      {schedQ.isLoading && <div className="loading">排程加载中…</div>}
      {schedQ.isError && <div className="error-text">加载失败：{schedQ.error.message}</div>}
      {schedQ.data && (
        <Timeline
          rows={rows}
          items={items}
          rowKeyOf={rowKeyOf}
          labelOf={labelOf}
          colorOf={colorOf}
          dayOffset={dayOffset}
          conflictIds={conflictIds}
          selected={selected}
          onToggleSelect={toggleSelect}
          onToggleLock={(s) => lockMut.mutate({ id: s.id, locked: !s.locked })}
          onDraft={applyDraft}
          onCommitChanges={requestPreview}
        />
      )}

      {preview && (
        <div className="modal-mask" onClick={() => !commitMut.isPending && (setPreview(null), setDraft({}))}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>确认调整</h2>
            <div className="impact-grid">
              <div className="impact-item">
                <div className="impact-num">{preview.result.directCount}</div>
                <div className="impact-label">直接调整</div>
              </div>
              <div className="impact-item">
                <div className="impact-num">{preview.result.cascadedCount}</div>
                <div className="impact-label">依赖连锁顺延</div>
              </div>
              <div className="impact-item">
                <div className="impact-num">{preview.result.affectedCount}</div>
                <div className="impact-label">受影响安排总数</div>
              </div>
              <div className="impact-item">
                <div className="impact-num small">{preview.result.latestEndText}</div>
                <div className="impact-label">最晚结束时间</div>
              </div>
            </div>

            {preview.result.conflicts.length > 0 && (
              <div className="modal-warning">
                <strong>⚠ 调整后存在 {preview.result.conflicts.length} 处冲突：</strong>
                <ul>
                  {preview.result.conflicts.slice(0, 8).map((c) => (
                    <li key={c.key}>{c.message}</li>
                  ))}
                  {preview.result.conflicts.length > 8 && <li>… 共 {preview.result.conflicts.length} 处</li>}
                </ul>
              </div>
            )}
            {preview.result.violations.length > 0 && (
              <div className="modal-warning lock-warning">
                <strong>🔒 {preview.result.violations.length} 条锁定安排阻挡了顺延：</strong>
                <ul>
                  {preview.result.violations.slice(0, 5).map((v, i) => (
                    <li key={i}>{v.message}</li>
                  ))}
                </ul>
              </div>
            )}

            <label className="reason-label">
              调整原因（必填，将记入调整记录）
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="例如：接防火办通知，午后风口塔加强值守，东段巡护顺延"
              />
            </label>
            <div className="modal-operator">操作人：{user.name}（{user.role}）</div>
            {commitMut.isError && <div className="error-text">{commitMut.error.message}</div>}
            <div className="modal-actions">
              <button
                className="btn"
                disabled={commitMut.isPending}
                onClick={() => {
                  setPreview(null);
                  setDraft({});
                }}
              >
                取消
              </button>
              <button
                className="btn btn-primary"
                disabled={!reason.trim() || commitMut.isPending}
                onClick={() => commitMut.mutate({ routeId, changes: preview.changes, reason: reason.trim() })}
              >
                {commitMut.isPending ? '提交中…' : '确认调整并记录'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
