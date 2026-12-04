import { useQuery } from '@tanstack/react-query';
import { api } from '../api';
import { useApp } from '../store';

export default function AdjustmentsPage() {
  const { routeId } = useApp();
  const adjQ = useQuery({
    queryKey: ['adjustments', routeId],
    queryFn: () => api(`/adjustments?routeId=${routeId}`),
    enabled: !!routeId,
  });

  const list = adjQ.data || [];

  return (
    <div className="page-card">
      <div className="page-head">
        <h2>调整记录</h2>
      </div>
      {adjQ.isLoading && <div className="loading">加载中…</div>}
      {!adjQ.isLoading && list.length === 0 && <div className="empty">当前路线暂无调整记录</div>}
      <div className="adj-list">
        {list.map((a) => (
          <div className="adj-item" key={a.id}>
            <div className="adj-head">
              <span className="adj-operator">{a.operator}</span>
              <span className="adj-time">{new Date(a.time).toLocaleString('zh-CN')}</span>
            </div>
            <div className="adj-reason">{a.reason}</div>
            <div className="adj-meta">
              <span>直接调整 {a.changedCount} 项</span>
              <span>连锁顺延 {a.cascadedCount} 项</span>
              <span>受影响共 {a.affectedCount} 项</span>
              <span>最晚结束 {a.latestEndText}</span>
              {a.conflictCount > 0 && <span className="tag tag-warn">遗留冲突 {a.conflictCount} 处</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
