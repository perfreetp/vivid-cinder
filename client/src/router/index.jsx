import { lazy, Suspense } from 'react';
import { createBrowserRouter, RouterProvider, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import AppShell from '../components/layout/AppShell.jsx';
import Spinner from '../components/common/Spinner.jsx';

const LoginPage = lazy(() => import('../pages/LoginPage.jsx'));
const PatrolPage = lazy(() => import('../pages/patrol/PatrolPage.jsx'));
const AlarmPage = lazy(() => import('../pages/alarm/AlarmPage.jsx'));
const HandoverPage = lazy(() => import('../pages/handover/HandoverPage.jsx'));
const DutyDashboardPage = lazy(() => import('../pages/duty/DutyDashboardPage.jsx'));

function RequireAuth({ children, role }) {
  const { user, ready } = useAuth();
  if (!ready) return <Spinner fullPage label="加载登录态…" />;
  if (!user) return <Navigate to="/login" replace />;
  if (role && user.role !== role) return <Navigate to={user.role === 'duty' ? '/duty' : '/patrol'} replace />;
  return children;
}

const withSuspense = (node) => <Suspense fallback={<Spinner fullPage />}>{node}</Suspense>;

const router = createBrowserRouter([
  { path: '/login', element: withSuspense(<LoginPage />) },
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <Navigate to="/patrol" replace /> },
      { path: 'patrol', element: withSuspense(<RequireAuth role="sentinel"><PatrolPage /></RequireAuth>) },
      { path: 'alarm', element: withSuspense(<RequireAuth role="sentinel"><AlarmPage /></RequireAuth>) },
      { path: 'handover', element: withSuspense(<RequireAuth role="sentinel"><HandoverPage /></RequireAuth>) },
      { path: 'duty', element: withSuspense(<RequireAuth role="duty"><DutyDashboardPage /></RequireAuth>) },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]);

export function AppRouter() {
  return <RouterProvider router={router} />;
}
