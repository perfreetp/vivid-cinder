import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { listRecords } from '../lib/records.js';
import SyncQueue from '../components/SyncQueue.jsx';

const TABS = [
  { key: 'all', label: '全部' },
  { key: 'pending', label: '待同步' },
  { key: 'synced', label: '已同步' },
];

export default function RecordList({ sync, user }) {
  const [records, setRecords] = useState([]);
  const [tab, setTab] = useState('all');

  useEffect(() => { listRecords().then(setRecords); }, [sync.queue, sync.conflicts, sync.lastSyncAt]);

  const filtered = useMemo(() => {
    if (tab === 'pending') return records.filter((r) => r.dirty || r.pendingOps > 0);
    if (tab === 'synced') return records.filter((r) => !r.dirty && r.pendingOps === 0);
    return records;
  }, [records, tab]);

  const conflictHerbs = new Set(sync.conflicts.filter((c) => c.status === 'open').map((c) => c.herbUid));

  return (
    <>
      <div className="row between" style={{ marginTop: 14 }}>
        <h1>我的野外记录（{records.length}）</h1>
        <Link className="btn" to="/new" data-testid="new-record">＋ 新建采集记录</Link>
      </div>

      <SyncQueue queue={sync.queue} engine={sync.engine} compact />

      <div className="tabs">
        {TABS.map((t) => (
          <button key={t.key} className={tab === t.key ? 'active' : ''} onClick={() => setTab(t.key)}>
            {t.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 && (
        <div className="empty card">
          {tab === 'pending' ? '没有待同步记录' : '暂无记录，点击右上角「新建采集记录」开始野外录入'}
        </div>
      )}

      {filtered.map((r) => (
        <Link key={r.herbUid} to={`/herbs/${r.herbUid}`} className="list-item" style={{ color: 'inherit' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h3>{r.name || '未命名药材'}</h3>
            <div className="small muted">
              {[r.family, r.genus].filter(Boolean).join(' · ') || '未填科属'}
            </div>
            <div className="meta">
              {conflictHerbs.has(r.herbUid) && <span className="badge conflict">有冲突待裁决</span>}
              {r.pendingOps > 0 || r.dirty ? (
                <span className="badge pending" data-testid={`pending-${r.herbUid}`}>
                  待同步{r.pendingOps ? ` · ${r.pendingOps} 条` : ''}
                </span>
              ) : (
                <span className="badge synced">已同步 · v{r.syncedRev}</span>
              )}
              <span className="small muted">最近编辑：{r.lastEditByName} · {fmt(r.updatedAt)}</span>
            </div>
          </div>
          <span className="muted">›</span>
        </Link>
      ))}
    </>
  );
}

function fmt(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
