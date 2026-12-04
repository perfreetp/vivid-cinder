import { useEffect, useMemo, useState } from 'react';
import { usePatrol } from '../../context/PatrolContext.jsx';
import { useSync } from '../../context/SyncContext.jsx';
import PointCard from '../../components/patrol/PointCard.jsx';
import PhotoCapture from '../../components/patrol/PhotoCapture.jsx';
import QueueBadge from '../../components/patrol/QueueBadge.jsx';
import Spinner from '../../components/common/Spinner.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import { getCurrentPosition } from '../../services/geolocation.js';
import { formatDateTime } from '../../utils/time.js';
import { formatLatLng } from '../../utils/geo.js';

export default function PatrolPage() {
  const { points, shiftPlan, selectedPointId, records, loading, loadError, selectPoint, addCheckIn, retryFailed } =
    usePatrol();
  const { online, isSyncing, lastSyncAt, syncNow } = useSync();

  const [photo, setPhoto] = useState(null); // {blob,url}
  const [coords, setCoords] = useState(null);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState(null);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [okMsg, setOkMsg] = useState(null);

  const plannedPoints = shiftPlan?.points || [];
  const selectedPoint = useMemo(
    () => points.find((p) => p.id === selectedPointId) || plannedPoints.find((p) => p.pointId === selectedPointId),
    [points, plannedPoints, selectedPointId]
  );
  const selectedPlanned = plannedPoints.find((p) => p.pointId === selectedPointId);

  useEffect(() => {
    setPhoto(null);
    setCoords(null);
    setLocError(null);
    setNote('');
    setOkMsg(null);
  }, [selectedPointId]);

  if (loading) return <Spinner fullPage label="加载点位与班次…" />;
  if (loadError) return <EmptyState title="参考数据加载失败" hint={loadError} />;

  const locate = async () => {
    setLocating(true);
    setLocError(null);
    try {
      setCoords(await getCurrentPosition());
    } catch (e) {
      setLocError(e.message);
    } finally {
      setLocating(false);
    }
  };

  const submit = async () => {
    if (!selectedPointId) return setLocError('请先选择点位');
    if (!photo) return setLocError('请先拍摄现场照片');
    if (!coords) return setLocError('请先获取定位（经纬度为必填）');
    setSubmitting(true);
    setLocError(null);
    try {
      await addCheckIn({ pointId: selectedPointId, photoBlob: photo.blob, coords, note });
      setOkMsg(`已入队：${selectedPoint?.name || ''} · ${formatDateTime(Date.now())}`);
      setPhoto(null);
      setNote('');
      // 自动前进到下一个未打卡点位
      const idx = plannedPoints.findIndex((p) => p.pointId === selectedPointId);
      const next = plannedPoints.slice(idx + 1).find((p) =>
        !records.some((r) => r.pointId === p.pointId)
      );
      if (next) await selectPoint(next.pointId);
    } catch (e) {
      setLocError(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="patrol-page">
      <section className="panel patrol-head">
        <div>
          <h2>巡更打卡</h2>
          <p className="muted">
            班次 {shiftPlan?.instance.date} · {plannedPoints.length} 个点位 ·{' '}
            {online ? '联网中' : '离线模式（记录先存本地）'}
          </p>
        </div>
        <QueueBadge />
      </section>

      <section className="panel">
        <h3>点位顺序</h3>
        <div className="point-list">
          {plannedPoints.map((p) => (
            <PointCard
              key={p.pointId}
              point={{ id: p.pointId, name: p.name, seq: p.seq, isKeySite: p.isKeySite }}
              plannedAt={p.plannedAt}
              records={records}
              selected={p.pointId === selectedPointId}
              onSelect={selectPoint}
              onRetry={retryFailed}
            />
          ))}
        </div>
      </section>

      <section className="panel checkin-panel">
        <h3>当前点位：{selectedPoint?.name || '未选择'}</h3>
        {selectedPlanned && (
          <p className="muted">
            计划时间 {new Date(selectedPlanned.plannedAt).toLocaleString('zh-CN', { hour: '2-digit', minute: '2-digit', month: '2-digit', day: '2-digit' })}
            {selectedPoint?.isKeySite && <span className="key-tag"> 要害部位</span>}
          </p>
        )}

        <PhotoCapture onCaptured={setPhoto} disabled={submitting} />

        <div className="locate-row">
          <button type="button" className="btn btn-outline" onClick={locate} disabled={locating || submitting}>
            {locating ? '定位中…' : coords ? '重新定位' : '获取经纬度'}
          </button>
          {coords && (
            <span className="coords-text">
              📍 {formatLatLng(coords.lat, coords.lng)}
              {coords.accuracy != null && `（±${Math.round(coords.accuracy)}m）`}
            </span>
          )}
        </div>

        <textarea
          className="note-input"
          placeholder="备注（可选）"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
        />

        {locError && <p className="form-error">{locError}</p>}
        {okMsg && <p className="form-ok">{okMsg}</p>}

        <button className="btn btn-primary btn-block" onClick={submit} disabled={submitting || locating}>
          {submitting ? '入队中…' : '打卡入队'}
        </button>

        <div className="sync-row">
          <button className="btn btn-outline btn-sm" onClick={syncNow} disabled={isSyncing || !online}>
            {isSyncing ? '同步中…' : '立即同步'}
          </button>
          <span className="muted">
            上次同步：{lastSyncAt ? formatDateTime(lastSyncAt) : '从未'}
          </span>
        </div>
      </section>

      {records.length > 0 && (
        <section className="panel">
          <h3>本地队列（{records.length}）</h3>
          <ul className="queue-list">
            {[...records].reverse().map((r) => (
              <li key={r.id} className="queue-item">
                <span>{points.find((p) => p.id === r.pointId)?.name || r.pointId.slice(0, 6)}</span>
                <span className="muted">{formatDateTime(r.ts)}</span>
                <span className={`queue-status status-${r.status}`}>{r.status}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
