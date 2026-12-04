import { formatClock } from '../../utils/time.js';
import EmptyState from '../common/EmptyState.jsx';

const META = {
  missed: { label: '漏打', cls: 'missed' },
  late: { label: '迟到', cls: 'late' },
  done: { label: '已打', cls: 'done' },
  pending: { label: '待打', cls: 'pending' },
};

export default function MissedList({ points }) {
  const missed = points.filter((p) => p.status === 'missed');
  return (
    <div>
      <div className="miss-summary">
        <span className="miss-count miss-missed">{missed.length}</span>
        <span>个点位漏打超过 15 分钟（标红）</span>
      </div>
      {points.length === 0 ? (
        <EmptyState title="暂无班次计划" />
      ) : (
        <ul className="miss-list">
          {points.map((p) => (
            <li key={p.pointId} className={`miss-item ${META[p.status].cls}`}>
              <span className="miss-seq">{p.seq}</span>
              <span className="miss-name">
                {p.pointName}
                {p.isKeySite && <em className="key-tag"> 要害</em>}
              </span>
              <span className="miss-planned">{formatClock(p.plannedAt)}</span>
              <span className={`miss-status ${META[p.status].cls}`}>{META[p.status].label}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
