import React, { useEffect, useState } from 'react'
import { Routes, Route, Navigate, NavLink } from 'react-router-dom'
import SecurityPage from './pages/SecurityPage'
import MaintainerPage from './pages/MaintainerPage'
import { onOnlineChange, isOnline } from './api'

function OnlineBadge() {
  const [online, setOnline] = useState(isOnline())
  useEffect(() => onOnlineChange(setOnline), [])
  return (
    <span className={online ? 'badge online' : 'badge offline'}>
      {online ? '● 接口已连接' : '● 连接断开，自动重连中…'}
    </span>
  )
}

export default function App() {
  return (
    <>
      <nav className="topnav">
        <span className="brand">要害部位安防核查清单系统</span>
        <NavLink to="/security">安全员端</NavLink>
        <NavLink to="/maintenance">维保方端</NavLink>
        <span className="spacer" />
        <OnlineBadge />
      </nav>
      <Routes>
        <Route path="/" element={<Navigate to="/security" replace />} />
        <Route path="/security" element={<SecurityPage />} />
        <Route path="/maintenance" element={<MaintainerPage />} />
      </Routes>
    </>
  )
}
