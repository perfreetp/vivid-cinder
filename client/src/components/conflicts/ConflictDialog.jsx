import { useEffect, useMemo, useState } from 'react';
import { useSync } from '../../context/SyncContext.jsx';
import { usePatrol } from '../../context/PatrolContext.jsx';
import RecordCompareCard from './RecordCompareCard.jsx';

const DECISIONS = [
  { value: 'keep_mine', label: '保留我的', desc: '对方记录作废' },
  { value: 'keep_theirs', label: '保留对方', desc: '我的记录作废' },
  { value: 'merge', label: '合并成一条', desc: '两张照片都留，时间取较早' },
];

/** 全局冲突弹窗：挂在 AppShell，任意业务页都能逐条弹出裁决 */
export default function ConflictDialog() {
  const { openConflicts, resolveConflict } = useSync();
  const { records, refreshRecords } = usePatrol();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const conflict = openConflicts[0] || null;

  const localRecord = useMemo(() => {
    if (!conflict) return null;
    return records.find((r) => r.id === conflict.localRecordId) || null;
  }, [conflict, records]);

  useEffect(() => {
    setError(null);
  }, [conflict?.id]);

  if (!conflict) return null;

  const handleDecide = async (decision) => {
    setSubmitting(true);
    setError(null);
    try {
      await resolveConflict(conflict.localRecordId, conflict.id, decision);
      await refreshRecords();
    } catch (e) {
      setError(e.message || '裁决回写失败，请重试');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-mask" role="dialog" aria-modal="true">
      <div className="modal conflict-modal">
        <h3>⚠️ 同点位打卡冲突</h3>
        <p className="conflict-tip">
          另一名哨兵在 {conflict.windowMinutes} 分钟窗口内也打卡了该点位，请核对后选择处理方式
          （{openConflicts.length} 条待处理，这是第 1 条）
        </p>

        <div className="compare-grid">
          <RecordCompareCard title="我的打卡" tone="mine" brief={conflict.mine} localBlob={localRecord?.photoBlob} />
          <RecordCompareCard title="对方打卡" tone="theirs" brief={conflict.theirs} />
        </div>

        {error && <p className="form-error">{error}</p>}

        <div className="decision-row">
          {DECISIONS.map((d) => (
            <button
              key={d.value}
              className="btn btn-decision"
              disabled={submitting}
              onClick={() => handleDecide(d.value)}
            >
              <span className="decision-label">{d.label}</span>
              <span className="decision-desc">{d.desc}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
