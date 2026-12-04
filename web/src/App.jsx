import React from 'react';
import { useApp } from './state/AppStore.jsx';
import { useHashRoute } from './lib/route.js';
import TopBar from './components/TopBar.jsx';
import ToastHost from './components/Toast.jsx';
import EditorView from './components/EditorView.jsx';
import SyncView from './components/SyncView.jsx';
import CheckView from './components/CheckView.jsx';
import ExportView from './components/ExportView.jsx';

export default function App() {
  const { ready, toasts } = useApp();
  const { route, navigate } = useHashRoute();

  if (!ready) {
    return (
      <div className="boot-loading">
        <span className="spin" />
        <div>正在打开墨册采编工作台（加载 IndexedDB 与本地队列）…</div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <TopBar route={route} navigate={navigate} />
      <main className="main">
        {route.name === 'editor' && <EditorView route={route} />}
        {route.name === 'sync' && <SyncView />}
        {route.name === 'check' && <CheckView navigate={navigate} />}
        {route.name === 'export' && <ExportView navigate={navigate} />}
        {!['editor', 'sync', 'check', 'export'].includes(route.name) && <EditorView route={route} />}
      </main>
      <ToastHost toasts={toasts} />
    </div>
  );
}
