import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getRecord, getLocalRevisions, rollbackToRevision, FIELD_LABELS } from '../lib/records.js';
import { getMedia } from '../lib/records.js';
import { idbGetAll, STORES } from '../lib/idb.js';
import { syncEngine } from '../lib/sync.js';

export default function RecordDetail({ user }) {
  const { herbUid } = useParams();
  const [rec, setRec] = useState(null);
  const [revs, setRevs] = useState([]);
  const [conflicts, setConflicts] = useState([]);
  const [photoUrl, setPhotoUrl] = useState(null);
  const [voiceUrl, setVoiceUrl] = useState(null);
  const [busy, setBusy] = useState(false);

  async function reload() {
    const [r, localRevs, allConflicts] = await Promise.all([
      getRecord(herbUid), getLocalRevisions(herbUid), idbGetAll(STORES.CONFLICTS),
    ]);
    setRec(r);
    setRevs(localRevs);
    setConflicts(allConflicts.filter((c) => c.herbUid === herbUid));
    const photo = r?.photoMediaId ? await getMedia(r.photoMediaId) : null;
    const voice = r?.voiceMediaId ? await getMedia(r.voiceMediaId) : null;
    setPhotoUrl(photo ? URL.createObjectURL(photo.blob) : (r?.photoMediaId && navigator.onLine ? `/api/media/${r.photoMediaId}` : null));
    setVoiceUrl(voice ? URL.createObjectURL(voice.blob) : (r?.voiceMediaId && navigator.onLine ? `/api/media/${r.voiceMediaId}` : null));
  }

  useEffect(() => {
    reload();
    // 同步回写（含冲突裁决）后自动刷新本页，避免界面停留在旧的待同步状态
    const unsub = syncEngine.subscribe(() => reload());
    return () => unsub();
  }, [herbUid]);

  async function rollback(rev) {
    if (!window.confirm(`确认把记录回退到本地 v${rev} 的内容？将生成一个新版本并进入同步队列。`)) return;
    setBusy(true);
    try {
      await rollbackToRevision(herbUid, rev, user);
      await reload();
    } finally { setBusy(false); }
  }

  if (!rec) return <div className="empty card">加载中…</div>;

  return (
    <>
      <div className="card" style={{ marginTop: 16 }}>
        <div className="row between">
          <h1>{rec.name || '未命名药材'}</h1>
          <Link className="btn small-btn" to={`/herbs/${herbUid}/edit`}>编辑</Link>
        </div>
        <div className="meta" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '8px 0' }}>
          {rec.dirty || rec.pendingOps > 0
            ? <span className="badge pending">待同步（本地 v{rec.localRev} / 云端 v{rec.syncedRev}）</span>
            : <span className="badge synced">已同步 · 云端 v{rec.syncedRev}</span>}
          {conflicts.some((c) => c.status === 'open') && <Link className="badge conflict" to="/conflicts">有冲突待裁决 →</Link>}
        </div>
        <table>
          <tbody>
            {['family', 'genus', 'habitat', 'part'].map((f) => (
              <tr key={f}><th style={{ width: 110 }}>{FIELD_LABELS[f]}</th><td>{rec[f] || <span className="muted">未填写</span>}</td></tr>
            ))}
          </tbody>
        </table>
        {photoUrl && (
          <div style={{ marginTop: 10 }}>
            <div className="small muted">{FIELD_LABELS.photoMediaId}</div>
            <img src={photoUrl} alt="药材照片" style={{ maxWidth: 260, borderRadius: 10, border: '1px solid var(--line)' }} />
          </div>
        )}
        {voiceUrl && (
          <div style={{ marginTop: 10 }}>
            <div className="small muted">{FIELD_LABELS.voiceMediaId}</div>
            <audio controls src={voiceUrl} />
          </div>
        )}
      </div>

      <div className="card">
        <h2>本机版本链（{revs.length} 个版本）</h2>
        <p className="small muted">每次野外保存都会生成一个本地版本，可按时间回退；回退本身也是一个新版本，历史不会被抹掉。</p>
        {revs.length === 0 && <div className="empty">暂无本地修订（该记录由其他队员创建并同步到此机）</div>}
        <div className="timeline">
          {[...revs].reverse().map((r) => (
            <div className="node" key={r.rev} data-testid={`rev-${r.rev}`}>
              <div className="row between">
                <strong>本地 v{r.rev}</strong>
                <span className="small muted">{fmt(r.createdAt)} · {r.actorName}</span>
              </div>
              {Object.entries(r.changes).map(([field, ch]) => (
                <code className="change-chip" key={field}>
                  {FIELD_LABELS[field] || field}：<del>{display(ch.from)}</del> → <ins>{display(ch.to)}</ins>
                </code>
              ))}
              {r.rev !== revs[revs.length - 1].rev && (
                <button className="small-btn ghost" disabled={busy} onClick={() => rollback(r.rev)} data-testid={`rollback-${r.rev}`}>
                  回退到此版本
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function display(v) {
  if (v === null || v === undefined || v === '') return '（空）';
  if (String(v).endsWith('MediaId')) return '[媒体]';
  return String(v);
}

function fmt(iso) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
