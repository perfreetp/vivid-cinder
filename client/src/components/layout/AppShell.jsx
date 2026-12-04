import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSync } from '../../context/SyncContext.jsx';
import ConflictDialog from '../conflicts/ConflictDialog.jsx';
import UpdatePrompt from '../update/UpdatePrompt.jsx';

const SENTINEL_TABS = [
  { to: '/patrol', label: '巡更打卡', icon: '📍' },
  { to: '/alarm', label: '报警处置', icon: '🚨' },
  { to: '/handover', label: '交接班', icon: '🔁' },
];

export default function AppShell() {
  const { user, logout } = useAuth();
  const { online, queueCounts } = useSync();
  const navigate = useNavigate();
  const tabs = user.role === 'duty' ? [{ to: '/duty', label: '值班看板', icon: '🖥️' }] : SENTINEL_TABS;
  const unsynced = queueCounts.queued + queueCounts.syncing + queueCounts.conflict + queueCounts.failed;

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-main">
          <strong>营区周界巡更</strong>
          <span className={`net-dot ${online ? 'online' : 'offline'}`}>
            {online ? '在线' : '离线'}
          </span>
        </div>
        <div className="app-header-user">
          <span>{user.name}（{user.role === 'duty' ? '值班员' : '哨兵'}）</span>
          <button
            className="btn-link"
            onClick={() => {
              logout();
              navigate('/login');
            }}
          >
            退出
          </button>
        </div>
      </header>

      <main className="app-content">
        <Outlet />
      </main>

      <nav className="tab-bar">
        {tabs.map((t) => (
          <NavLink key={t.to} to={t.to} className={({ isActive }) => `tab-item${isActive ? ' active' : ''}`}>
            <span className="tab-icon">{t.icon}</span>
            <span className="tab-label">{t.label}</span>
            {t.to === '/patrol' && unsynced > 0 && <span className="tab-badge">{unsynced}</span>}
          </NavLink>
        ))}
      </nav>

      <ConflictDialog />
      <UpdatePrompt />
    </div>
  );
}
