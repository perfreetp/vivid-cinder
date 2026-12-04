import React from 'react';
import { useApp } from '../state/AppStore.jsx';
import { syncEngine } from '../sync/engine.js';
import { Q } from '../lib/contract.js';

const TABS = [
  { name: 'editor', label: '采编工作台', icon: '✎' },
  { name: 'sync', label: '同步中心', icon: '⇅' },
  { name: 'check', label: '印前校验', icon: '⊞' },
  { name: 'export', label: '定稿导出', icon: '⤓' },
];

export default function TopBar({ route, navigate }) {
  const { snap, online, browserOnline } = useApp();
  const conflictCount = snap.queue.filter((i) => i.status === Q.CONFLICT).length;
  const pendingCount = snap.queue.filter((i) => [Q.QUEUED, Q.SYNCING, Q.FAILED].includes(i.status)).length;

  const connClass = snap.forceOffline ? 'sim' : online ? '' : 'offline';
  const connText = snap.forceOffline ? '模拟断网' : browserOnline ? (online ? '在线 · 自动同步' : '离线') : '浏览器离线';

  return (
    <header className="topbar">
      <div className="brand">
        <div className="brand-mark" aria-hidden>
          <svg viewBox="0 0 64 64">
            <rect x="14" y="13" width="36" height="38" rx="3" fill="#f7f1e1" />
            <rect x="14" y="13" width="7" height="38" rx="2" fill="#8e2a1e" />
            <g stroke="#b83a2a" strokeWidth="2.6" strokeLinecap="round">
              <line x1="29" y1="21" x2="29" y2="43" /><line x1="37" y1="21" x2="37" y2="43" /><line x1="45" y1="21" x2="45" y2="43" />
            </g>
          </svg>
        </div>
        <div className="brand-text">
          <h1>墨册 · 品牌画册外勤采编系统</h1>
          <small>FIELD EDITING · OFFLINE FIRST · IDEMPOTENT SYNC</small>
        </div>
      </div>

      <nav className="nav-tabs">
        {TABS.map((t) => (
          <button
            key={t.name}
            className={`nav-tab${route.name === t.name ? ' active' : ''}`}
            onClick={() => navigate(`/${t.name}`)}
          >
            <span aria-hidden>{t.icon}</span>
            <span className="nav-label">{t.label}</span>
            {t.name === 'sync' && conflictCount > 0 && <span className="tab-count">{conflictCount}</span>}
            {t.name === 'sync' && conflictCount === 0 && pendingCount > 0 && <span className="tab-count warn">{pendingCount}</span>}
          </button>
        ))}
      </nav>

      <div className="topbar-right">
        <span className={`conn-pill ${connClass}`} title="网络状态与离线模拟">
          <span className="dot" />
          <span className="conn-text">{connText}</span>
        </span>
        <button
          className="btn btn-sm"
          onClick={() => syncEngine.kick()}
          disabled={snap.running || !online}
          title={online ? '立即按队列顺序回放' : '当前离线，联网后自动续传'}
        >
          {snap.running ? <span className="spin" /> : '⇅'} 立即同步
        </button>
      </div>
    </header>
  );
}
