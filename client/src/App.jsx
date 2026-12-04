import React from 'react';
import { AuthProvider } from './context/AuthContext.jsx';
import { PatrolProvider } from './context/PatrolContext.jsx';
import { SyncProvider } from './context/SyncContext.jsx';
import { AppRouter } from './router/index.jsx';

export default function App() {
  // Provider 位于 Router 之外：业务页卸载只卸载 UI，Context 与同步引擎持续存活
  return (
    <AuthProvider>
      <PatrolProvider>
        <SyncProvider>
          <AppRouter />
        </SyncProvider>
      </PatrolProvider>
    </AuthProvider>
  );
}
