import { useMemo, useState } from 'react';
import { Routes, Route, NavLink, Navigate, useNavigate } from 'react-router-dom';
import { currentUser, setCurrentUser, TEAM } from './team.js';
import { useSyncState } from './lib/useSyncState.js';
import Login from './pages/Login.jsx';
import RecordList from './pages/RecordList.jsx';
import RecordForm from './pages/RecordForm.jsx';
import RecordDetail from './pages/RecordDetail.jsx';
import Conflicts from './pages/Conflicts.jsx';
import Admin from './pages/Admin.jsx';

export default function App() {
  const [user, setUser] = useState(() => currentUser());
  const sync = useSyncState(user);
  const navigate = useNavigate();

  const login = (u) => { setCurrentUser(u); setUser(u); navigate('/'); };
  const logout = () => { localStorage.removeItem('herb.user'); setUser(null); };

  const pendingCount = useMemo(() => sync.queue.length, [sync.queue]);

  if (!user) return <Login onLogin={login} team={TEAM} />;

  return (
    <>
      <div className="topbar">
        <span className="brand">🌿 普查采药记录</span>
        <NavLink to="/" end>记录</NavLink>
        <NavLink to="/conflicts">
          冲突{sync.openConflicts ? <span className="badge conflict" style={{ marginLeft: 6 }}>{sync.openConflicts}</span> : null}
        </NavLink>
        {user.role === 'admin' && <NavLink to="/admin">站长台</NavLink>}
        <span className="who">
          {user.name} · {sync.online ? '在线' : '离线'}
          {pendingCount > 0 && ` · 待同步 ${pendingCount}`}
        </span>
        <button className="small-btn ghost" style={{ color: '#fff', borderColor: 'rgba(255,255,255,.4)' }} onClick={logout}>
          切换
        </button>
      </div>
      {!sync.online && <div className="offline-banner">当前无信号：记录照常保存到本机，恢复网络后自动按顺序上传</div>}
      <div className="app-shell">
        <Routes>
          <Route path="/" element={<RecordList sync={sync} user={user} />} />
          <Route path="/new" element={<RecordForm user={user} sync={sync} />} />
          <Route path="/herbs/:herbUid" element={<RecordDetail user={user} sync={sync} />} />
          <Route path="/herbs/:herbUid/edit" element={<RecordForm user={user} sync={sync} />} />
          <Route path="/conflicts" element={<Conflicts user={user} sync={sync} />} />
          <Route path="/admin" element={user.role === 'admin' ? <Admin /> : <Navigate to="/" />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </div>
    </>
  );
}
