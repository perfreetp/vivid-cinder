import { useCallback, useEffect, useState } from 'react';
import { apiGet } from '../lib/api.js';
import { FIELD_LABELS } from '../lib/records.js';

export default function Admin() {
  const [stats, setStats] = useState(null);
  const [conflicts, setConflicts] = useState([]);
  const [revisions, setRevisions] = useState([]);
  const [detail, setDetail] = useState(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    if (!navigator.onLine) { setErr('管理页需要联网读取服务端数据'); return; }
    setErr('');
    try {
      const [s, c, r] = await Promise.all([
        apiGet('/api/admin/stats'),
        apiGet('/api/admin/conflicts'),
        apiGet('/api/admin/revisions?limit=200'),
      ]);
      setStats(s); setConflicts(c); setRevisions(r);
    } catch (e) { setErr('加载失败：' + e.message); }
  }, []);

  useEffect(() => { load(); const iv = setInterval(load, 10_000); return () => clearInterval(iv); }, [load]);

  async function openHistory(herbUid, herbName) {
    const data = await apiGet(`/api/herbs/${herbUid}/history`);
    setDetail({ herbUid, herbName, ...data });
  }

  if (err) return <div className="card" style={{ marginTop: 16 }}><div className="error-text">{err}</div><button onClick={load} style={{ marginTop: 8 }}>重试</button></div>;
  if (!stats) return <div className="empty card" style={{ marginTop: 16 }}>加载中…</div>;

  return (
    <>
      <div className="row between" style={{ marginTop: 16 }}>
        <h1>普查站站长台</h1>
        <button className="small-btn secondary" onClick={load}>刷新</button>
      </div>

      <div className="stat-grid">
        <div className="stat"><div className="num">{stats.totalHerbs}</div><div className="lbl">药材记录总数</div></div>
        <div className="stat"><div className="num">{stats.totalRevisions}</div><div className="lbl">历史提交总数</div></div>
        <div className="stat"><div className="num" style={{ color: 'var(--amber)' }}>{stats.pendingTotal}</div><div className="lbl">全队待同步条目</div></div>
        <div className="stat"><div className="num" style={{ color: 'var(--red)' }}>{stats.openConflicts}</div><div className="lbl">待裁决冲突</div></div>
        <div className="stat"><div className="num">{stats.resolvedConflicts}</div><div className="lbl">已裁决冲突</div></div>
      </div>

      <div className="card">
        <h2>各队员同步状态（心跳）</h2>
        <table>
          <thead><tr><th>队员</th><th>设备</th><th>待同步条目</th><th>本机冲突</th><th>最近心跳</th></tr></thead>
          <tbody>
            {stats.members.length === 0 && <tr><td colSpan={5} className="empty">暂无队员上报，采集员登录并联网后自动出现</td></tr>}
            {stats.members.map((m) => (
              <tr key={m.deviceId} data-testid={`member-${m.actorId}`}>
                <td><strong>{m.actorName}</strong><div className="small muted">{m.actorId}</div></td>
                <td className="small">{m.deviceId}</td>
                <td>{m.pending > 0 ? <span className="badge pending">{m.pending}</span> : <span className="badge synced">0</span>}</td>
                <td>{m.conflicts > 0 ? <span className="badge conflict">{m.conflicts}</span> : 0}</td>
                <td className="small">{fmt(m.seenAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>冲突条目（{conflicts.length}）</h2>
        <table>
          <thead><tr><th>药材</th><th>冲突字段</th><th>发起人</th><th>状态</th><th>裁决留痕</th></tr></thead>
          <tbody>
            {conflicts.length === 0 && <tr><td colSpan={5} className="empty">暂无冲突</td></tr>}
            {conflicts.map((c) => (
              <tr key={c.conflictUid} data-testid={`admin-conflict-${c.conflictUid}`}>
                <td><a onClick={() => openHistory(c.herbUid, c.herbUid.slice(0, 8))}>{c.herbUid.slice(0, 8)}</a></td>
                <td className="small">{Object.keys(c.conflicts || {}).map((f) => FIELD_LABELS[f] || f).join('、')}</td>
                <td className="small">{c.actorId}</td>
                <td>{c.status === 'open' ? <span className="badge conflict">待裁决</span> : <span className="badge synced">已裁决</span>}</td>
                <td className="small">
                  {c.resolution ? `${c.resolution.arbiterName} · ${decisionText(c.resolution.decision)} · ${fmt(c.resolvedAt)}` : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>历史提交（最近 {revisions.length} 条）</h2>
        <table>
          <thead><tr><th>药材</th><th>版本</th><th>操作人</th><th>变更字段</th><th>时间</th><th></th></tr></thead>
          <tbody>
            {revisions.map((r) => (
              <tr key={`${r.herbUid}-${r.rev}`} data-testid={`rev-row-${r.herbUid}-${r.rev}`}>
                <td className="small">{r.herbName || r.herbUid.slice(0, 8)}</td>
                <td>v{r.rev} <span className="small muted">(base v{r.baseRev})</span></td>
                <td>{r.actorName}<div className="small muted">{r.deviceId}</div></td>
                <td className="small">{Object.keys(r.fields).map((f) => FIELD_LABELS[f] || f).join('、')}</td>
                <td className="small">{fmt(r.createdAt)}</td>
                <td><button className="small-btn ghost" onClick={() => openHistory(r.herbUid, r.herbName)}>明细</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {detail && <DetailDrawer detail={detail} onClose={() => setDetail(null)} />}
    </>
  );
}

function DetailDrawer({ detail, onClose }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} data-testid="history-drawer">
        <div className="row between">
          <h2>{detail.herb?.name || detail.herbName} · 完整版本链</h2>
          <button className="small-btn ghost" onClick={onClose}>关闭</button>
        </div>
        <div className="small muted">编号 {detail.herbUid} · 当前云端 v{detail.herb?.currentRev}</div>
        <div className="timeline" style={{ marginTop: 14 }}>
          {detail.revisions.map((r) => (
            <div className="node" key={r.rev}>
              <div className="row between">
                <strong>v{r.rev}</strong>
                <span className="small muted">{fmt(r.createdAt)} · {r.actorName}（{r.deviceId}）</span>
              </div>
              {r.resolvedConflictId && <span className="badge info">冲突裁决提交</span>}
              {Object.entries(r.changes).map(([f, ch]) => (
                <code className="change-chip" key={f}>
                  {FIELD_LABELS[f] || f}：<del>{show(ch.from)}</del> → <ins>{show(ch.to)}</ins>
                </code>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function show(v) { return v === null || v === undefined || v === '' ? '（空）' : String(v); }
function fmt(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function decisionText(d) { return { local: '保留本机', remote: '保留云端', manual: '手工合并' }[d] || d; }
