import { lazy, Suspense, useEffect } from 'react';
import { Routes, Route, NavLink, Navigate, Outlet, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import { useApp } from './store';

// 三个模块按需加载
const SchedulePage = lazy(() => import('./pages/SchedulePage'));
const MembersPage = lazy(() => import('./pages/MembersPage'));
const AdjustmentsPage = lazy(() => import('./pages/AdjustmentsPage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));

function RequireAuth({ children }) {
  const { user } = useApp();
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

function Layout() {
  const { user, logout, routeId, pickRoute } = useApp();
  const navigate = useNavigate();
  const routesQ = useQuery({ queryKey: ['routes'], queryFn: () => api('/routes') });

  // 未选路线时默认选第一条
  useEffect(() => {
    if (!routeId && routesQ.data?.length) pickRoute(routesQ.data[0].id);
  }, [routesQ.data, routeId, pickRoute]);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">🌲 森林防火巡护值守排程系统</div>
        <nav className="main-nav">
          <NavLink to="/schedule">排程</NavLink>
          <NavLink to="/members">队员档案</NavLink>
          <NavLink to="/adjustments">调整记录</NavLink>
        </nav>
        <div className="header-right">
          <label className="route-picker">
            巡护路线
            <select value={routeId} onChange={(e) => pickRoute(e.target.value)}>
              {(routesQ.data || []).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <span className="user-chip" title={user.role}>
            {user.name}
          </span>
          <button
            className="btn btn-ghost"
            onClick={() => {
              logout();
              navigate('/login');
            }}
          >
            退出
          </button>
        </div>
      </header>
      <main className="app-main">
        <Suspense fallback={<div className="loading">模块加载中…</div>}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<div className="loading">加载中…</div>}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          element={
            <RequireAuth>
              <Layout />
            </RequireAuth>
          }
        >
          <Route path="/" element={<Navigate to="/schedule" replace />} />
          <Route path="/schedule" element={<SchedulePage />} />
          <Route path="/members" element={<MembersPage />} />
          <Route path="/adjustments" element={<AdjustmentsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/schedule" replace />} />
      </Routes>
    </Suspense>
  );
}
