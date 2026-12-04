import { useState } from 'react'
import {
  Card, Row, Col, Statistic, Progress, Select, Space, Table, Tag, Empty, Button,
} from 'antd'
import {
  WarningOutlined, CheckCircleOutlined, ClockCircleOutlined, TeamOutlined, FileExclamationOutlined,
} from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { api, NODE_NAME } from '../api.js'

const NODE_COLOR = {
  declaration: '#1677ff', meter_check: '#722ed1',
  deviation_review: '#fa8c16', payment_confirm: '#52c41a',
}

export default function DashboardPage({ meta }) {
  const [batchId, setBatchId] = useState('B202612')
  const navigate = useNavigate()

  const { data } = useQuery({ queryKey: ['dashboard', batchId], queryFn: () => api.dashboard(batchId), refetchInterval: 15000 })
  const { data: sched } = useQuery({ queryKey: ['tasks', batchId], queryFn: () => api.tasks(batchId) })

  // 专员负载
  const load = (() => {
    const map = new Map()
    for (const t of sched?.tasks || []) {
      if (!t.assignee_id) continue
      if (!map.has(t.assignee_id)) map.set(t.assignee_id, { id: t.assignee_id, name: t.assignee_name, total: 0, done: 0, overlap: 0 })
      const x = map.get(t.assignee_id)
      x.total++
      if (t.status === 'done') x.done++
    }
    const redTaskIds = new Set((sched?.conflictGroups || []).filter((g) => g.type === 'assignee').flatMap((g) => g.taskIds))
    for (const t of sched?.tasks || []) {
      if (redTaskIds.has(t.id)) map.get(t.assignee_id) && map.get(t.assignee_id).overlap++
    }
    return [...map.values()].sort((a, b) => b.total - a.total)
  })()

  const missingRows = (() => {
    const g = (sched?.conflictGroups || []).filter((x) => x.type === 'batch')
    return g.slice(0, 8).map((x, i) => ({ key: i, node: NODE_NAME[x.nodeType], time: `${x.overlapStart} ~ ${x.overlapEnd}`, count: x.taskIds.length, cap: x.capacity }))
  })()

  return (
    <Space direction="vertical" size={12} style={{ width: '100%' }}>
      <Card size="small" styles={{ body: { padding: '12px 16px' } }}>
        <Space>
          <span>统计批次：</span>
          <Select
            style={{ width: 240 }} value={batchId} onChange={setBatchId}
            options={(meta?.batches || []).map((b) => ({ value: b.id, label: b.name }))}
          />
        </Space>
      </Card>

      <Row gutter={12}>
        <Col span={6}>
          <Card>
            <Statistic title="排程任务总数" value={data?.taskTotal ?? 0} prefix={<ClockCircleOutlined />} />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic
              title="完成 / 进行中"
              value={data?.done ?? 0}
              suffix={`/ ${data?.taskTotal ?? 0}`}
              valueStyle={{ color: '#52c41a' }}
              prefix={<CheckCircleOutlined />}
            />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic
              title="排期冲突组"
              value={data?.conflictGroups ?? 0}
              valueStyle={{ color: (data?.conflictGroups ?? 0) ? '#ff4d4f' : '#52c41a' }}
              prefix={<WarningOutlined />}
              suffix={<span style={{ fontSize: 13 }}>（专员 {data?.assigneeConflicts ?? 0} / 批次 {data?.batchConflicts ?? 0}）</span>}
            />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic
              title="申报电量缺失电站"
              value={data?.missingDeclared ?? 0}
              valueStyle={{ color: (data?.missingDeclared ?? 0) ? '#fa8c16' : '#52c41a' }}
              prefix={<FileExclamationOutlined />}
            />
          </Card>
        </Col>
      </Row>

      <Row gutter={12}>
        <Col span={12}>
          <Card title="四个节点完成进度" size="small">
            <Space direction="vertical" size={14} style={{ width: '100%' }}>
              {(data?.byNode || []).map((n) => {
                const pct = n.total ? Math.round((n.done / n.total) * 100) : 0
                return (
                  <div key={n.node}>
                    <Row justify="space-between" style={{ marginBottom: 4 }}>
                      <Col><Tag color={NODE_COLOR[n.node]}>{n.name}</Tag></Col>
                      <Col>{n.done} / {n.total}（{pct}%）</Col>
                    </Row>
                    <Progress percent={pct} strokeColor={NODE_COLOR[n.node]} showInfo={false} size="small" />
                  </div>
                )
              })}
            </Space>
          </Card>
        </Col>
        <Col span={12}>
          <Card
            title={<span><TeamOutlined /> 专员任务负载（含冲突占用）</span>} size="small"
            extra={<Button type="link" size="small" onClick={() => navigate('/schedule')}>去排程页处理</Button>}
          >
            <Table
              size="small" rowKey="id" pagination={false}
              dataSource={load}
              columns={[
                { title: '专员', dataIndex: 'name', width: 90 },
                { title: '任务数', dataIndex: 'total', width: 80, align: 'right' },
                {
                  title: '完成率', width: 130,
                  render: (_, r) => <Progress type="circle" size={34} percent={r.total ? Math.round((r.done / r.total) * 100) : 0} />,
                },
                {
                  title: '冲突占用任务', dataIndex: 'overlap',
                  render: (v) => v ? <Tag color="red">{v} 项需改派</Tag> : <Tag color="success">无</Tag>,
                },
              ]}
            />
          </Card>
        </Col>
      </Row>

      <Card title="批次容量超限时段（前 8 项）" size="small">
        {missingRows.length === 0 ? <Empty description="无容量超限" /> : (
          <Table
            size="small" rowKey="key" pagination={false} dataSource={missingRows}
            columns={[
              { title: '节点', dataIndex: 'node', render: (v) => <Tag color="volcano">{v}</Tag> },
              { title: '超限时段', dataIndex: 'time' },
              { title: '实际并行 / 容量上限', render: (_, r) => <b style={{ color: '#cf1322' }}>{r.count} / {r.cap}</b> },
            ]}
          />
        )}
      </Card>
    </Space>
  )
}
