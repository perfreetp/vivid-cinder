import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { usePatrol } from '../../context/PatrolContext.jsx';
import { useSync } from '../../context/SyncContext.jsx';
import { api } from '../../services/api.js';
import EmptyState from '../../components/common/EmptyState.jsx';
import { formatDateTime } from '../../utils/time.js';

const CHECKLIST_ITEMS = ['对讲机', '警棍', '强光手电', '巡更终端', '门禁钥匙', '应急医药包'];

export default function HandoverPage() {
  const { user } = useAuth();
  const { records, shiftPlan } = usePatrol();
  const { queueCounts, openConflicts } = useSync();

  const [sentinels, setSentinels] = useState([]);
  const [toSentinelId, setToSentinelId] = useState('');
  const [checks, setChecks] = useState(() => Object.fromEntries(CHECKLIST_ITEMS.map((i) => [i, false])));
  const [content, setContent] = useState('');
  const [history, setHistory] = useState([]);
  const [error, setError] = useState(null);
  const [ok, setOk] = useState(null);

  // 本班漏打估算（本地视角，标注以服务端为准）
  const localMissEstimate = useMemo(() => {
    const planned = shiftPlan?.points || [];
    const donePointIds = new Set(records.map((r) => r.pointId));
    const now = Date.now();
    return planned.filter((p) => !donePointIds.has(p.pointId) && new Date(p.plannedAt).getTime() + 15 * 60_000 < now);
  }, [records, shiftPlan]);

  useEffect(() => {
    api.sentinels().then(setSentinels).catch(() => {});
    api.handovers().then(setHistory).catch(() => {});
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    const checklist = Object.entries(checks).map(([name, checked]) => ({ name, checked }));
    if (!content && checklist.every((c) => !c.checked)) {
      setError('请填写交接备注或勾选装备清单');
      return;
    }
    try {
      await api.createHandover({
        shiftInstanceId: shiftPlan?.instance.id,
        toSentinelId: toSentinelId || null,
        summary: {
          unsynced: queueCounts.queued + queueCounts.syncing + queueCounts.failed,
          openConflicts: openConflicts.length,
          localMissEstimate: localMissEstimate.length,
        },
        checklist,
        content,
      });
      setOk('交接班记录已提交');
      setContent('');
      setHistory(await api.handovers());
    } catch (err) {
      setError(err.message);
    }
  };

  const checkedCount = Object.values(checks).filter(Boolean).length;

  return (
    <div className="page-stack">
      <section className="panel">
        <h2>交接班</h2>
        <div className="summary-grid">
          <div className="summary-cell">
            <span className="summary-num">{queueCounts.queued + queueCounts.syncing + queueCounts.failed}</span>
            <span className="muted">未同步条数</span>
          </div>
          <div className="summary-cell">
            <span className="summary-num">{openConflicts.length}</span>
            <span className="muted">未裁决冲突</span>
          </div>
          <div className="summary-cell">
            <span className="summary-num warn">{localMissEstimate.length}</span>
            <span className="muted">本地估算漏打*</span>
          </div>
        </div>
        <p className="muted small">* 本地估算仅供交接参考，漏打判定以服务端 15 分钟规则为准。</p>
      </section>

      <section className="panel">
        <h3>装备交接清单（{checkedCount}/{CHECKLIST_ITEMS.length}）</h3>
        <div className="checklist">
          {CHECKLIST_ITEMS.map((item) => (
            <label key={item} className="check-item">
              <input
                type="checkbox"
                checked={checks[item]}
                onChange={(e) => setChecks({ ...checks, [item]: e.target.checked })}
              />
              {item}
            </label>
          ))}
        </div>

        <form onSubmit={submit} className="form-stack">
          <label>
            接班哨兵
            <select value={toSentinelId} onChange={(e) => setToSentinelId(e.target.value)}>
              <option value="">（未指定）</option>
              {sentinels.filter((s) => s.id !== user.id).map((s) => (
                <option key={s.id} value={s.id}>{s.name}（{s.squad}）</option>
              ))}
            </select>
          </label>
          <label>
            交接备注
            <textarea rows={4} value={content} onChange={(e) => setContent(e.target.value)} placeholder="本班情况、未办事项、装备状态…" />
          </label>
          {error && <p className="form-error">{error}</p>}
          {ok && <p className="form-ok">{ok}</p>}
          <button className="btn btn-primary btn-block">提交交接班</button>
        </form>
      </section>

      <section className="panel">
        <h3>历史交接</h3>
        {history.length === 0 ? (
          <EmptyState title="暂无交接班记录" />
        ) : (
          <ul className="simple-list">
            {history.map((h) => (
              <li key={h.id} className="handover-row">
                <div>
                  <strong>{formatDateTime(h.created_at)}</strong>
                  {h.checklist && <span className="muted"> · 装备 {h.checklist.filter((c) => c.checked).length} 项</span>}
                </div>
                {h.content && <p>{h.content}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
