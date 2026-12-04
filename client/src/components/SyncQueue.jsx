import { FIELD_LABELS } from '../lib/records.js';

const STATUS_TEXT = {
  queued: '排队等待',
  'uploading-media': '上传媒体中',
  uploading: '上传记录中',
  failed: '上传失败',
  waiting: '等待网络',
};

/** 发件箱：逐条显示上传进度、失败原因，支持手动重试 */
export default function SyncQueue({ queue, engine, compact }) {
  if (!queue.length) return null;
  return (
    <div className="card" data-testid="sync-queue">
      <div className="row between">
        <h2>待同步队列（{queue.length}）</h2>
        <button className="small-btn secondary" onClick={() => engine.retryAll()}>全部重试</button>
      </div>
      {queue.slice(0, compact ? 5 : 20).map((op) => (
        <div key={op.opId} style={{ padding: '8px 0', borderTop: '1px solid var(--line)' }}>
          <div className="row between small">
            <span>
              <strong>{op.fields?.name || op.herbUid.slice(0, 8)}</strong>
              {' · '}{op.type === 'create' ? '新建' : '修改'} · {op.actorName}
            </span>
            <span className={`badge ${op.status === 'failed' ? 'failed' : 'pending'}`}>
              {STATUS_TEXT[op.status] || op.status}
            </span>
          </div>
          {(op.status === 'uploading' || op.status === 'uploading-media') && (
            <div className="progress"><i style={{ width: `${op.progress || 0}%` }} /></div>
          )}
          {op.status === 'failed' && (
            <>
              <div className="progress failed"><i style={{ width: '100%' }} /></div>
              <div className="error-text">失败原因：{op.error}（已尝试 {op.attempts} 次）</div>
              <button className="small-btn" style={{ marginTop: 6 }} onClick={() => engine.retryOp(op.opId)}>
                重试本条
              </button>
            </>
          )}
          {compact && Object.keys(op.fields || {}).length > 0 && (
            <div className="small muted">字段：{Object.keys(op.fields).map((f) => FIELD_LABELS[f] || f).join('、')}</div>
          )}
        </div>
      ))}
      {compact && queue.length > 5 && <div className="small muted">…还有 {queue.length - 5} 条</div>}
    </div>
  );
}
