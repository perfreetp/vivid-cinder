import { useState } from 'react'
import { Card, Table, Select, Space, Input, Button, Tag, Typography } from 'antd'
import { ReloadOutlined, SearchOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { api, ACTION_META, NODE_NAME, fmtTime } from '../api.js'

const nodeLabel = (id) => {
  if (!id) return '批次级操作'
  const m = id.match(/_([a-z_]+)$/)
  return m ? NODE_NAME[m[1]] || id : id
}

export default function AuditPage() {
  const [action, setAction] = useState()
  const [operator, setOperator] = useState()
  const [batchId, setBatchId] = useState('B202612')
  const [keyword, setKeyword] = useState('')
  const [applied, setApplied] = useState({ action: undefined, operator: undefined, batchId: 'B202612' })

  const { data: meta } = useQuery({ queryKey: ['meta'], queryFn: api.meta })
  const { data, isFetching, refetch } = useQuery({
    queryKey: ['audit', applied],
    queryFn: () => api.audit({ batchId: applied.batchId, limit: 300 }),
  })

  const logs = (data?.logs || []).filter((l) => {
    if (applied.action && l.action !== applied.action) return false
    if (applied.operator && l.operator_id !== applied.operator) return false
    if (keyword) {
      const hay = `${l.operator_name} ${l.detail || ''} ${l.before_json || ''} ${l.after_json || ''} ${l.task_id || ''}`
      if (!hay.includes(keyword.trim())) return false
    }
    return true
  })

  const columns = [
    { title: '时间', dataIndex: 'changed_at', width: 175, render: (v) => <span style={{ whiteSpace: 'nowrap' }}>{fmtTime(v)}</span> },
    { title: '操作人', dataIndex: 'operator_name', width: 90, render: (v) => <b>{v}</b> },
    {
      title: '操作类型', dataIndex: 'action', width: 130,
      render: (v) => {
        const m = ACTION_META[v] || { label: v, color: 'default' }
        return <Tag color={m.color}>{m.label}</Tag>
      },
    },
    { title: '关联任务', dataIndex: 'task_id', width: 260, render: (v) => v || <Typography.Text type="secondary">—</Typography.Text> },
    {
      title: '变更说明', dataIndex: 'detail',
      render: (v, r) => {
        const detail = v ? JSON.parse(v) : null
        return (
          <Space direction="vertical" size={2}>
            {detail?.reason && <span>{detail.reason}</span>}
            {detail?.note && <span>{detail.note}</span>}
            {detail?.batchId && <span>批次 {detail.batchId}，缺失 {detail.missingCount} 座，结果：{detail.passed ? '通过' : '拦截'}</span>}
            {detail?.dependsOnId && <span>依赖对象：{detail.dependsOnId}</span>}
            {detail?.mode && <span>方式：{detail.mode === 'resize' ? '拉长/缩短工期' : '拖动改期'}</span>}
            {!detail && r.before_json == null && <Typography.Text type="secondary">无附加说明</Typography.Text>}
          </Space>
        )
      },
    },
    {
      title: '变更前 → 变更后', width: 340,
      render: (_, r) => (
        <Space direction="vertical" size={0} style={{ fontSize: 12 }}>
          {r.before_json && <span style={{ color: '#999' }}>前：{r.before_json}</span>}
          {r.after_json && <span style={{ color: '#1677ff' }}>后：{r.after_json}</span>}
          {!r.before_json && !r.after_json && <Typography.Text type="secondary">—</Typography.Text>}
        </Space>
      ),
    },
  ]

  return (
    <Space direction="vertical" size={12} style={{ width: '100%' }}>
      <Card size="small" styles={{ body: { padding: '12px 16px' } }}>
        <Space wrap>
          <Select
            style={{ width: 200 }} placeholder="结算批次" value={batchId} onChange={setBatchId}
            options={(meta?.batches || []).map((b) => ({ value: b.id, label: b.name }))}
          />
          <Select
            allowClear style={{ width: 170 }} placeholder="操作类型" value={action} onChange={setAction}
            options={Object.entries(ACTION_META).map(([k, v]) => ({ value: k, label: v.label }))}
          />
          <Select
            allowClear style={{ width: 150 }} placeholder="操作人" value={operator} onChange={setOperator}
            options={(meta?.specialists || []).map((s) => ({ value: s.id, label: s.name }))}
          />
          <Input
            allowClear style={{ width: 220 }} placeholder="搜索任务ID / 说明 / 变更内容"
            value={keyword} onChange={(e) => setKeyword(e.target.value)}
          />
          <Button
            type="primary" icon={<SearchOutlined />}
            onClick={() => { setApplied({ action, operator, batchId }); refetch() }}
          >查询</Button>
          <Button icon={<ReloadOutlined />} loading={isFetching} onClick={() => refetch()}>刷新</Button>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            每 15 秒自动同步最新变更
          </Typography.Text>
        </Space>
      </Card>

      <Card size="small" styles={{ body: { padding: 0 } }}>
        <Table
          rowKey="id"
          size="small"
          columns={columns}
          dataSource={logs}
          loading={isFetching}
          scroll={{ x: 1200, y: 'calc(100vh - 250px)' }}
          pagination={{ pageSize: 50, showSizeChanger: false, showTotal: (t) => `共 ${t} 条变更记录` }}
          refetchOnWindowFocus
        />
      </Card>
      <AutoRefresh refetch={refetch} />
    </Space>
  )
}

function AutoRefresh({ refetch }) {
  useQuery({
    queryKey: ['audit-tick'],
    queryFn: async () => { await refetch(); return 1 },
    refetchInterval: 15000,
  })
  return null
}
