import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom'
import { Layout, Menu, Select, Typography, Space } from 'antd'
import {
  ScheduleOutlined, AuditOutlined, FileSearchOutlined, DashboardOutlined, UserOutlined,
} from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { api, getOperatorId, setOperatorId } from './api.js'
import SchedulePage from './pages/SchedulePage.jsx'
import ReconcilePage from './pages/ReconcilePage.jsx'
import AuditPage from './pages/AuditPage.jsx'
import DashboardPage from './pages/DashboardPage.jsx'

const { Header, Sider, Content } = Layout

const MENU = [
  { key: '/schedule', icon: <ScheduleOutlined />, label: '排程甘特' },
  { key: '/reconcile', icon: <FileSearchOutlined />, label: '结算核对' },
  { key: '/audit', icon: <AuditOutlined />, label: '变更审计' },
  { key: '/dashboard', icon: <DashboardOutlined />, label: '数据看板' },
]

export default function App() {
  const navigate = useNavigate()
  const location = useLocation()
  const { data: meta } = useQuery({ queryKey: ['meta'], queryFn: api.meta })
  const [operatorId, setOp] = useState(getOperatorId())

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Header style={{
        display: 'flex', alignItems: 'center', paddingInline: 20,
        background: '#001529', gap: 16,
      }}>
        <Typography.Title level={4} style={{ color: '#fff', margin: 0, whiteSpace: 'nowrap' }}>
          新能源电站月度结算排程与核对系统
        </Typography.Title>
        <Space style={{ marginLeft: 'auto', color: '#ccc' }}>
          <UserOutlined />
          <span style={{ fontSize: 13 }}>当前操作员</span>
          <Select
            size="small"
            value={operatorId}
            style={{ width: 150 }}
            options={(meta?.specialists || []).map((s) => ({
              value: s.id, label: `${s.name}（${s.role}）`,
            }))}
            onChange={(v) => { setOperatorId(v); setOp(v) }}
          />
        </Space>
      </Header>
      <Layout>
        <Sider width={170} theme="light">
          <Menu
            mode="inline"
            selectedKeys={[location.pathname]}
            items={MENU}
            style={{ height: '100%', borderRight: 0, paddingTop: 8 }}
            onClick={({ key }) => navigate(key)}
          />
        </Sider>
        <Content style={{ padding: 16, background: '#f5f6f8', overflow: 'hidden' }}>
          <Routes>
            <Route path="/" element={<Navigate to="/schedule" replace />} />
            <Route path="/schedule" element={<SchedulePage meta={meta} />} />
            <Route path="/reconcile" element={<ReconcilePage meta={meta} />} />
            <Route path="/audit" element={<AuditPage />} />
            <Route path="/dashboard" element={<DashboardPage meta={meta} />} />
          </Routes>
        </Content>
      </Layout>
    </Layout>
  )
}
