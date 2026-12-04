import { formatDateTime } from '../../utils/time.js';
import { formatLatLng } from '../../utils/geo.js';
import Badge from '../common/Badge.jsx';
import EmptyState from '../common/EmptyState.jsx';

export default function TrackTimeline({ track }) {
  if (!track.length) return <EmptyState title="暂无已同步轨迹" hint="哨兵同步完成后这里才会出现记录" />;
  return (
    <ol className="timeline">
      {track.map((t, idx) => (
        <li key={t.recordId} className={`timeline-item type-${t.recordType}`}>
          <div className="timeline-dot">{idx + 1}</div>
          <div className="timeline-body">
            <div className="timeline-head">
              <strong>{t.pointName}</strong>
              {t.recordType === 'merged' && <Badge tone="warning">合并</Badge>}
            </div>
            <p className="muted">{formatDateTime(t.ts)}</p>
            <p>哨兵：{t.sentinels.map((s) => `${s.name}${s.role === 'primary' ? '(主)' : ''}`).join('、')}</p>
            <p className="muted">坐标：{formatLatLng(t.lat, t.lng)} · 照片 {t.photos?.length || 0} 张</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
