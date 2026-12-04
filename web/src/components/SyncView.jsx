import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../state/AppStore.jsx';
import { syncEngine } from '../sync/engine.js';
import { Q, fieldLabel, shortKey, fmtTime, fmtDateTime, valueSummary } from '../lib/contract.js';
import { resolveImageSrc } from '../state/viewModel.js';

function ValueView({ field, value }) {
  if (value === null || value === undefined) return <span className="muted">（空 / 无）</span>;
  if (String(field).startsWith('img:')) {
    const src = resolveImageSrc(value);
    return (
      <div>
        {src && <img src={src} alt="字段值" />}
        <div className="tiny mono">{value.fileName} · {value.widthPx}×{value.heightPx}px · {value.dpi ?? '?'}dpi</div>
        {value.url && <div className="tiny muted">线上文件：{value.url}</div>}
      </div>
    );
  }
  if (String(field).startsWith('txt:') || String(field).startsWith('ann:')) {
    return <pre>{value.text || JSON.stringify(value, null, 2)}</pre>;
  }
  if (field === 'format' || field === 'paper') return <pre>{value.label || JSON.stringify(value, null, 2)}</pre>;
  return <pre>{JSON.stringify(value, null, 2)}</pre>;
}

function ConflictCard({ item, busy, onResolve }) {
  const { pages } = useApp();
  const blockName = useMemo(() => {
    const m = {};
    for (const p of pages) for (const b of p.blocks || []) m[b.id] = b.name;
    return m;
  }, [pages]);
  const c = item.conflict;
  return (
    <div className="conflict-card">
      <div className="conflict-head">
        <span className="badge b-conflict b-dot">冲突 · 暂停回放</span>
        <b>#{item.seq} · 第 {item.pageNo} 页 · {fieldLabel(item.field, (id) => blockName[id])}</b>
        <span className="muted tiny" style={{ marginLeft: 'auto' }}>本地记录 {fmtTime(item.createdAt)} · 幂等键 {shortKey(item.idempotencyKey)}</span>
      </div>
      <div className="diff-grid">
        <div className="diff-col local">
          <header>◆ 本地值（{item.author} 在现场记录，基线 v{c.baseVersion}）</header>
          <div className="diff-body"><ValueView field={item.field} value={item.value} /></div>
        </div>
        <div className="diff-col remote">
          <header>◆ 线上值（{c.server.updatedBy || '他人'} · v{c.server.version} · {fmtTime(c.server.updatedAt)}）</header>
          <div className="diff-body"><ValueView field={item.field} value={c.server.value} /></div>
        </div>
      </div>
      <div className="diff-actions">
        <button className="btn btn-accent" disabled={busy} onClick={() => onResolve(item.id, 'local')}>
          {busy === item.id ? <span className="spin" /> : '⇐'} 保留本地值并继续
        </button>
        <button className="btn btn-tea" disabled={busy} onClick={() => onResolve(item.id, 'remote')}>
          采用线上值并继续 {busy === item.id ? <span className="spin" /> : '⇒'}
        </button>
      </div>
      <div className="hint" style={{ marginTop: 8 }}>裁决会以最新线上版本为基线提交；选择后自动回放队列中后面的条目。若裁决期间线上又被修改，会刷新对比供你重选。</div>
    </div>
  );
}

const FILTERS = [
  { k: 'all', label: '全部' },
  { k: 'active', label: '待处理' },
  { k: 'conflict', label: '冲突' },
  { k: 'done', label: '已完成' },
];

export default function SyncView() {
  const {
    snap, online, setAuthor, setForceOffline, retryFailed, clearCompleted,
    runConflictDrill, resolveConflict, hydrateFromServer, resetLocal, toast,
  } = useApp();
  const [authorDraft, setAuthorDraft] = useState(snap.author);
  const [filter, setFilter] = useState('all');
  const [busyId, setBusyId] = useState(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const logRef = useRef(null);

  useEffect(() => { setAuthorDraft(snap.author); }, [snap.author]);
  useEffect(() => { if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight; }, [snap.logs.length]);

  const conflicts = snap.queue.filter((i) => i.status === Q.CONFLICT);
  const counts = snap.counts;
  const doneCount = counts.synced + counts.remote;
  const progress = snap.queue.length ? Math.round((doneCount / snap.queue.length) * 100) : 100;

  const { pages } = useApp();
  const nameOf = (field) => {
    const id = field.split(':')[1];
    if (!id) return '';
    for (const p of pages) { const b = (p.blocks || []).find((x) => x.id === id); if (b) return b.name; }
    return id;
  };

  const rows = useMemo(() => {
    let list = [...snap.queue].sort((a, b) => a.seq - b.seq);
    if (filter === 'active') list = list.filter((i) => [Q.QUEUED, Q.SYNCING, Q.FAILED].includes(i.status));
    if (filter === 'conflict') list = list.filter((i) => i.status === Q.CONFLICT);
    if (filter === 'done') list = list.filter((i) => [Q.SYNCED, Q.REMOTE].includes(i.status));
    return list;
  }, [snap.queue, filter]);

  const onResolve = async (id, decision) => {
    setBusyId(id);
    await resolveConflict(id, decision);
    setBusyId(null);
  };

  const copyKey = async (key) => {
    try { await navigator.clipboard.writeText(key); toast('幂等键已复制', 'success', 1600); }
    catch { toast('复制失败，请手动选择', 'warn'); }
  };

  const onReset = async () => {
    if (!confirmReset) { setConfirmReset(true); setTimeout(() => setConfirmReset(false), 3500); return; }
    await resetLocal();
    setConfirmReset(false);
  };

  return (
    <div className="view">
      <div className="sync-grid">
        {/* 左：控制与状态 */}
        <div className="sync-left">
          <div className="panel panel-pad">
            <div className="panel-title"><span className="bar" />回放状态</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <span className={`badge ${snap.running ? 'b-syncing b-dot' : conflicts.length ? 'b-conflict b-dot' : online ? 'b-synced b-dot' : 'b-failed b-dot'}`} style={{ fontSize: 13, padding: '5px 12px' }}>
                {snap.running ? '正在逐条回放…' : conflicts.length ? `${conflicts.length} 条冲突待裁决` : online ? (counts.pending ? `${counts.pending} 条待发` : '队列已清空') : '离线 · 本地待命'}
              </span>
              {snap.lastSyncAt && <span className="tiny muted" style={{ marginLeft: 'auto' }}>最近完成 {fmtTime(snap.lastSyncAt)}</span>}
            </div>
            <div className="progress-track" style={{ marginBottom: 6 }}><div className="progress-fill" style={{ width: `${progress}%` }} /></div>
            <div className="tiny muted" style={{ marginBottom: 12 }}>队列进度：已落地 {doneCount} / {snap.queue.length} 条（按创建顺序 #seq）</div>
            <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(3,1fr)', gap: 8, marginBottom: 12 }}>
              <div className="stat-card" style={{ padding: '9px 11px' }}><span className="num" style={{ fontSize: 20 }}>{counts.queued}</span><span className="lbl">待发</span></div>
              <div className="stat-card red" style={{ padding: '9px 11px' }}><span className="num" style={{ fontSize: 20 }}>{counts.conflict}</span><span className="lbl">冲突</span></div>
              <div className="stat-card amber" style={{ padding: '9px 11px' }}><span className="num" style={{ fontSize: 20 }}>{counts.failed}</span><span className="lbl">失败</span></div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button className="btn btn-primary" onClick={() => syncEngine.kick()} disabled={snap.running || !online}>
                {snap.running ? <><span className="spin" /> 回放中…</> : '⇅ 立即按顺序回放'}
              </button>
              <div className="input-row">
                <button className="btn btn-sm" style={{ flex: 1 }} onClick={retryFailed} disabled={!counts.failed || snap.running}>重试失败项（{counts.failed}）</button>
                <button className="btn btn-sm" style={{ flex: 1 }} onClick={() => hydrateFromServer()}>拉取线上数据</button>
              </div>
              <button className="btn btn-accent btn-sm" onClick={runConflictDrill} disabled={!online}>🧪 一键演练：同事抢先改 P4 纸张 → 制造冲突</button>
              <div className="input-row">
                <button className="btn btn-ghost btn-sm" style={{ flex: 1 }} onClick={clearCompleted} disabled={!doneCount}>清理已完成记录（{doneCount}）</button>
                <button className={`btn btn-sm ${confirmReset ? 'btn-accent' : 'btn-ghost'}`} onClick={onReset}>{confirmReset ? '再点一次确认重置' : '重置本地数据'}</button>
              </div>
            </div>
          </div>

          <div className="panel panel-pad">
            <div className="panel-title"><span className="bar" />网络与采编身份</div>
            <div className="switch-row">
              <div>
                <b style={{ fontSize: 13.5 }}>模拟断网</b>
                <div className="hint">开启后所有同步请求在本地拦截，可演练离线录入与回网续传</div>
              </div>
              <label className="switch"><input type="checkbox" checked={snap.forceOffline} onChange={(e) => setForceOffline(e.target.checked)} /><span className="track" /></label>
            </div>
            <div className="field" style={{ marginTop: 12 }}>
              <label>采编人姓名（随每条改动上报）</label>
              <div className="input-row">
                <input className="input" value={authorDraft} onChange={(e) => setAuthorDraft(e.target.value)} placeholder="你的姓名" />
                <button className="btn btn-sm" onClick={() => { setAuthor(authorDraft.trim() || '未署名采编'); toast('采编身份已更新', 'success'); }}>保存</button>
              </div>
            </div>
            <div className="kv-line"><span className="muted">本地客户端 ID</span><span className="mono">{snap.clientId}</span></div>
            <div className="kv-line"><span className="muted">浏览器网络</span><b>{navigator.onLine ? 'online' : 'offline'}</b></div>
            <div className="kv-line"><span className="muted">同步策略</span><b>创建顺序 · 幂等键 · 断点续传</b></div>
          </div>

          <div className="panel panel-pad">
            <div className="panel-title"><span className="bar" />机制说明</div>
            <ul className="hint" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.9 }}>
              <li>断网时每条改动先写 IndexedDB 并进入待发队列，本地按「页序号 + 字段」记录版本。</li>
              <li>每条队列项携带本地生成的 UUID 幂等键；断网重试/续传复用同一键，接口重放不重复写。</li>
              <li>联网后按 #seq 逐条回放；中途断网，已确认位置与状态持久化，恢复后从最早未完成条续传。</li>
              <li>同页同字段被他人先改（线上版本领先）返回 409，在此逐字段对比并选择保留哪份。</li>
            </ul>
          </div>
        </div>

        {/* 右：冲突 + 队列 + 日志 */}
        <div>
          {conflicts.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              {conflicts.map((it) => (
                <ConflictCard key={it.id} item={it} busy={busyId} onResolve={onResolve} />
              ))}
            </div>
          )}

          <div className="panel" style={{ marginBottom: 14 }}>
            <div className="panel-pad" style={{ paddingBottom: 10, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <div className="panel-title" style={{ margin: 0 }}><span className="bar" />待发 / 回放队列</div>
              <div className="pill-group" style={{ marginLeft: 'auto' }}>
                {FILTERS.map((f) => (
                  <button key={f.k} className={filter === f.k ? 'active' : ''} onClick={() => setFilter(f.k)}>{f.label}</button>
                ))}
              </div>
            </div>
            <div className="queue-scroll">
              <table className="queue-table">
                <thead><tr>
                  <th style={{ width: 46 }}>#</th><th style={{ width: 132 }}>时间</th><th style={{ width: 190 }}>页 / 字段</th>
                  <th>改动摘要</th><th style={{ width: 110 }}>采编</th><th style={{ width: 120 }}>状态</th><th style={{ width: 150 }}>幂等键 / 操作</th>
                </tr></thead>
                <tbody>
                  {rows.length === 0 && (
                    <tr><td colSpan={7}><div className="empty"><div className="big">🗂</div>当前筛选下没有队列条目</div></td></tr>
                  )}
                  {rows.map((it) => (
                    <tr key={it.id} className={it.status === Q.CONFLICT ? 'row-conflict' : ''}>
                      <td className="mono"><b>{it.seq}</b></td>
                      <td className="tiny muted">{fmtTime(it.createdAt)}</td>
                      <td>
                        <div><b>P{it.pageNo}</b> · {fieldLabel(it.field, nameOf)}</div>
                        {it.blockName && <div className="tiny muted ellipsis" style={{ maxWidth: 180 }}>{it.blockName}</div>}
                      </td>
                      <td className="tiny">{it.summary || valueSummary(it.field, it.value)}
                        {it.lastError && <div className="row-err">⚠ {it.lastError}</div>}
                        {it.note && <div className="tiny muted">{it.note}</div>}
                      </td>
                      <td className="tiny">{it.author}</td>
                      <td><span className={`badge b-${it.status.replace('resolved-remote', 'remote')} b-dot`}>{STATUS_TEXT[it.status] || it.status}{it.attempts > 1 && it.status !== Q.SYNCED ? ` ×${it.attempts}` : ''}</span></td>
                      <td>
                        <div className="key-cell">
                          <span className="mono ellipsis" style={{ maxWidth: 104 }} title={it.idempotencyKey}>{shortKey(it.idempotencyKey)}</span>
                          <button className="key-copy" title="复制完整幂等键" onClick={() => copyKey(it.idempotencyKey)}>⧉</button>
                          {it.status === Q.FAILED && <button className="btn btn-xs btn-accent" onClick={() => syncEngine.retryItem(it.id)}>续传</button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="panel panel-pad">
            <div className="panel-title"><span className="bar" />回放事件日志</div>
            <div className="log-console" ref={logRef}>
              {snap.logs.length === 0 && <div className="log-line"><span className="lt">--:--:--</span><span className="lm">暂无事件，开始录入后这里会显示逐条回放过程。</span></div>}
              {snap.logs.map((l, i) => (
                <div key={i} className={`log-line lvl-${l.level}`}>
                  <span className="lt">{new Date(l.t).toLocaleTimeString('zh-CN', { hour12: false })}</span>
                  <span className="lm">{l.message}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const STATUS_TEXT = {
  [Q.QUEUED]: '待发', [Q.SYNCING]: '同步中', [Q.SYNCED]: '已同步',
  [Q.CONFLICT]: '冲突', [Q.FAILED]: '失败', [Q.REMOTE]: '采用线上',
};
