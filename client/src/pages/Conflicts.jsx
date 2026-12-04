import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { idbGetAll, idbPut, STORES } from '../lib/idb.js';
import { FIELD_LABELS } from '../lib/records.js';
import { syncEngine } from '../lib/sync.js';

export default function Conflicts({ user, sync }) {
  const [conflicts, setConflicts] = useState([]);
  const [tab, setTab] = useState('open');
  const [working, setWorking] = useState(null);

  async function reload() {
    setConflicts(await idbGetAll(STORES.CONFLICTS));
  }
  useEffect(() => { reload(); }, [sync.conflicts]);

  const shown = useMemo(
    () => conflicts.filter((c) => (tab === 'open' ? c.status === 'open' : c.status === 'resolved')).sort((a, b) => b.createdAt?.localeCompare(a.createdAt || '')),
    [conflicts, tab]
  );

  return (
    <>
      <h1 style={{ marginTop: 16 }}>同步冲突</h1>
      <div className="tabs">
        <button className={tab === 'open' ? 'active' : ''} onClick={() => setTab('open')}>
          待裁决（{conflicts.filter((c) => c.status === 'open').length}）
        </button>
        <button className={tab === 'resolved' ? 'active' : ''} onClick={() => setTab('resolved')}>
          裁决留痕（{conflicts.filter((c) => c.status === 'resolved').length}）
        </button>
      </div>

      {shown.length === 0 && <div className="empty card">暂无{tab === 'open' ? '待裁决冲突' : '裁决记录'}</div>}

      {shown.map((c) => (
        <ConflictCard key={c.conflictUid} conflict={c} user={user}
          onStart={() => setWorking(c.conflictUid)} busy={working === c.conflictUid}
          onDone={async (updated) => { await idbPut(STORES.CONFLICTS, updated); await reload(); setWorking(null); sync.engine.heartbeat(); }} />
      ))}
    </>
  );
}

function ConflictCard({ conflict, user, onDone, onStart, busy }) {
  const fieldNames = Object.keys(conflict.conflicts || {});
  const [decision, setDecision] = useState('local');
  const [manual, setManual] = useState({});
  const [err, setErr] = useState('');
  const resolved = conflict.status === 'resolved';

  async function submit() {
    setErr('');
    if (decision === 'manual') {
      for (const f of fieldNames) {
        if (!(f in manual) || manual[f] === '') { setErr(`请填写「${FIELD_LABELS[f]}」的手工合并值`); return; }
      }
    }
    onStart();
    try {
      const result = await syncEngine.resolveConflict(conflict.conflictUid, decision, manual, user);
      await onDone({ ...conflict, status: 'resolved', resolution: result.resolution });
    } catch (e) {
      setErr(e.body?.error ? `提交失败：${e.body.error}（云端可能又有新版本，请刷新后重试）` : `提交失败：${e.message}`);
    }
  }

  return (
    <div className="card" data-testid={`conflict-${conflict.conflictUid}`}>
      <div className="row between">
        <h2>
          <Link to={`/herbs/${conflict.herbUid}`}>药材 {conflict.herbUid.slice(0, 8)}</Link>
          的字段冲突
        </h2>
        {resolved
          ? <span className="badge synced">已于 {fmt(conflict.resolution?.at)} 由 {conflict.resolution?.arbiterName} 裁决（{decisionText(conflict.resolution?.decision)}）</span>
          : <span className="badge conflict">待裁决</span>}
      </div>
      <div className="small muted" style={{ marginBottom: 8 }}>
        基于共同版本 v{conflict.baseRev}，云端已前进到 v{conflict.serverRev}；
        自动合并字段：{Object.keys(conflict.autoMerged || {}).map((f) => FIELD_LABELS[f] || f).join('、') || '无'}
      </div>

      <table className="diff-table">
        <thead>
          <tr><th style={{ width: 110 }}>字段</th><th>共同旧值</th><th>本机新值（{user.name}）</th><th>云端新值（对方）</th></tr>
        </thead>
        <tbody>
          {fieldNames.map((f) => {
            const d = conflict.conflicts[f];
            return (
              <tr key={f}>
                <td><strong>{FIELD_LABELS[f] || f}</strong></td>
                <td className="base">{show(d.base)}</td>
                <td className="local">
                  {show(d.local)}
                  {d.remoteChange && <div className="small muted">云端由 {d.remoteChange.actorName} 于 {fmt(d.remoteChange.at)} 修改</div>}
                </td>
                <td className="remote">{show(d.remote)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {!resolved && (
        <div style={{ marginTop: 12 }}>
          <h3>裁决方式</h3>
          <div className="pill-actions">
            <button className={decision === 'local' ? '' : 'secondary'} onClick={() => setDecision('local')} data-testid="decide-local">
              保留本机（所有冲突字段取本机值）
            </button>
            <button className={decision === 'remote' ? '' : 'secondary'} onClick={() => setDecision('remote')} data-testid="decide-remote">
              保留云端（放弃本机冲突字段）
            </button>
            <button className={decision === 'manual' ? '' : 'secondary'} onClick={() => setDecision('manual')} data-testid="decide-manual">
              手工合并
            </button>
          </div>

          {decision === 'manual' && (
            <div style={{ marginTop: 10 }} data-testid="manual-fields">
              {fieldNames.map((f) => (
                <label className="field" key={f}>
                  <span className="lbl">{FIELD_LABELS[f] || f} 的合并后取值</span>
                  <input
                    value={manual[f] ?? ''}
                    placeholder={`本机：${show(conflict.conflicts[f].local)} ｜ 云端：${show(conflict.conflicts[f].remote)}`}
                    onChange={(e) => setManual((m) => ({ ...m, [f]: e.target.value }))}
                    data-testid={`manual-${f}`}
                  />
                </label>
              ))}
            </div>
          )}

          {err && <div className="error-text">{err}</div>}
          <div className="small muted" style={{ margin: '8px 0' }}>
            提交后服务端会记录裁决人（{user.name}）与裁决时间，合并结果写回本机并生成新版本。
          </div>
          <button onClick={submit} disabled={busy} data-testid="submit-resolution">
            {busy ? '提交裁决中…' : '提交裁决'}
          </button>
        </div>
      )}
    </div>
  );
}

function show(v) {
  if (v === null || v === undefined || v === '') return <span className="muted">（空）</span>;
  return String(v);
}
function fmt(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function decisionText(d) {
  return { local: '保留本机', remote: '保留云端', manual: '手工合并' }[d] || d;
}
