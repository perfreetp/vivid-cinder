import Badge from '../common/Badge.jsx';
import { STATUS } from '../../utils/constants.js';

const STATUS_META = {
  [STATUS.QUEUED]: { label: '待同步', tone: 'warning' },
  [STATUS.SYNCING]: { label: '同步中', tone: 'info' },
  [STATUS.SYNCED]: { label: '已同步', tone: 'success' },
  [STATUS.CONFLICT]: { label: '待裁决', tone: 'danger' },
  [STATUS.FAILED]: { label: '失败', tone: 'danger' },
};

/** 单个点位卡：三态（已打卡/当前选中/待打卡）+ 本地记录状态 */
export default function PointCard({ point, plannedAt, records, selected, onSelect, onRetry }) {
  const pointRecords = records.filter((r) => r.pointId === point.id);
  const latest = pointRecords[pointRecords.length - 1];
  const done = pointRecords.some((r) => r.status === STATUS.SYNCED || r.status === STATUS.QUEUED || r.status === STATUS.SYNCING);

  return (
    <div
      className={`point-card${selected ? ' selected' : ''}${done ? ' done' : ''}`}
      onClick={() => onSelect(point.id)}
    >
      <div className="point-seq">{point.seq}</div>
      <div className="point-info">
        <div className="point-name">
          {point.name}
          {point.isKeySite && <Badge tone="danger">要害</Badge>}
        </div>
        <div className="point-planned">计划 {new Date(plannedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</div>
        {latest && (
          <div className="point-record">
            <Badge tone={STATUS_META[latest.status]?.tone || 'neutral'}>
              {STATUS_META[latest.status]?.label || latest.status}
            </Badge>
            {latest.status === STATUS.FAILED && (
              <button
                className="btn-link"
                onClick={(e) => {
                  e.stopPropagation();
                  onRetry(latest.id);
                }}
              >
                重试
              </button>
            )}
            {latest.lastError && latest.status === STATUS.FAILED && (
              <span className="point-error" title={latest.lastError}>！</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
