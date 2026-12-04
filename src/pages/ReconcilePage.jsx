import { useState } from 'react'
import {
  Card, Row, Col, Statistic, Table, Button, Space, Select, Tag, App, Input, Segmented, Alert,
} from 'antd'
import {
  CheckCircleOutlined, CloseCircleOutlined, WarningOutlined, SendOutlined, ReloadOutlined,
} from '@ant-design/icons'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api, NODE_NAME } from '../api.js'

export default function ReconcilePage({ meta }) {
  const qc = useQueryClient()
  const { message, modal } = App.useApp()
  const [batchId, setBatchId] = useState('B202612')
  const [view, setView] = useState('all')
  const [keyword, setKeyword] = useState('')

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['settlement', batchId],
    queryFn: () => api.settlement(batchId),
  })

  const submitMut = useMutation({
    mutationFn: () => api.submitBatch(batchId),
    onSuccess: (resp) => {
      message.success(resp.message)
      qc.invalidateQueries({ queryKey: ['meta'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
    },
    onError: (e) => {
      const missing = e.body?.missing || []
      modal.error({
        title: '提交被拦截：申报电量未全部回填',
        width: 680,
        content: (
          <div>
            <Alert
              type="error" showIcon
              message={`仍有 ${missing.length} 座电站的申报电量缺失，不允许提交到核对环节`}
              style={{ marginBottom: 12 }}
            />
            <Table
              size="small" pagination={{ pageSize: 8 }}
              rowKey="station_id"
              dataSource={missing}
              columns={[
                { title: '电站编号', dataIndex: 'station_id', width: 100 },
                { title: '电站名称', dataIndex: 'station_name' },
                { title: '类型', dataIndex: 'type', width: 80 },
                { title: '区域', dataIndex: 'region', width: 80 },
              ]}
            />
          </div>
        ),
      })
    },
  })

  const rows = data?.rows || []
  const summary = data?.summary
  const filtered = rows.filter((r) => {
    if (keyword && !r.station_name.includes(keyword.trim())) return false
    if (view === 'mismatch' && !(r.qtyMismatch || r.feeMismatch)) return false
    if (view === 'incomplete' && !r.incomplete) return false
    if (view === 'ok' && (r.qtyMismatch || r.feeMismatch || r.incomplete)) return false
    return true
  })

  const num = (v, digits = 1) => (v == null ? <Tag color="default">未回填</Tag> : v.toLocaleString('zh-CN', { maximumFractionDigits: digits, minimumFractionDigits: digits }))
  const money = (v) => (v == null ? <Tag color="default">未回填</Tag> : `${v.toLocaleString('zh-CN', { maximumFractionDigits: 1 })} 元`)

  const columns = [
    { title: '电站', dataIndex: 'station_name', fixed: 'left', width: 180,
      render: (v, r) => <Space direction="vertical" size={0}><b>{v}</b><span style={{ color: '#999', fontSize: 12 }}>{r.station_id} · {r.type} · {r.region}</span></Space> },
    { title: '容量(MW)', dataIndex: 'capacity_mw', width: 95, align: 'right' },
    { title: '电价(元/kWh)', dataIndex: 'tariff', width: 105, align: 'right', render: (v) => v.toFixed(3) },
    {
      title: '申报电量(万kWh)', dataIndex: 'declared_mwh', width: 140, align: 'right',
      render: (v, r) => (
        <span className={r.incomplete ? 'cell-missing' : r.qtyMismatch ? 'cell-warn' : ''}>
          {num(v)}
        </span>
      ),
    },
    {
      title: '结算电量(万kWh)', dataIndex: 'settled_mwh', width: 140, align: 'right',
      render: (v, r) => (
        <span className={r.incomplete ? 'cell-missing' : r.qtyMismatch ? 'cell-warn' : ''}>
          {num(v)}
        </span>
      ),
    },
    {
      title: '电量差额', dataIndex: 'qtyDiff', width: 110, align: 'right',
      render: (v, r) => r.qtyDiff == null ? '—' : (
        <Tag color={r.qtyMismatch ? 'warning' : 'default'}>
          {r.qtyDiff > 0 ? '+' : ''}{r.qtyDiff}
        </Tag>
      ),
    },
    {
      title: '偏差电费(元)', dataIndex: 'deviation_fee', width: 140, align: 'right',
      render: (v, r) => (
        <span className={r.incomplete ? 'cell-missing' : r.feeMismatch ? 'cell-warn' : ''}>
          {money(v)}
        </span>
      ),
    },
    {
      title: '期望偏差电费', dataIndex: 'expectedFee', width: 140, align: 'right',
      render: (v, r) => v == null ? '—' : money(v),
    },
    {
      title: '电费差额', dataIndex: 'feeDiff', width: 120, align: 'right',
      render: (v, r) => r.feeDiff == null ? '—' : (
        <Tag color={r.feeMismatch ? 'warning' : 'default'}>
          {r.feeDiff > 0 ? '+' : ''}{r.feeDiff}
        </Tag>
      ),
    },
    {
      title: '核对结论', width: 150, fixed: 'right',
      render: (_, r) => {
        if (r.incomplete) return <Tag icon={<CloseCircleOutlined />} color="default">数据未回填完整</Tag>
        if (r.qtyMismatch || r.feeMismatch) {
          return <Tag icon={<WarningOutlined />} color="warning">
            {[r.qtyMismatch && '电量不一致', r.feeMismatch && '电费不一致'].filter(Boolean).join('；')}
          </Tag>
        }
        return <Tag icon={<CheckCircleOutlined />} color="success">比对一致</Tag>
      },
    },
  ]

  return (
    <Space direction="vertical" size={12} style={{ width: '100%' }}>
      <Card size="small" styles={{ body: { padding: '12px 16px' } }}>
        <Row gutter={12} align="middle">
          <Col>
            <Select
              style={{ width: 220 }} value={batchId} onChange={setBatchId}
              options={(meta?.batches || []).map((b) => ({
                value: b.id,
                label: `${b.name}（${b.status === 'settled' ? '已结算' : b.status === 'submitted' ? '已提交' : '在办'}）`,
              }))}
            />
          </Col>
          <Col><Input.Search allowClear placeholder="搜索电站" style={{ width: 180 }} value={keyword} onChange={(e) => setKeyword(e.target.value)} /></Col>
          <Col>
            <Segmented
              value={view} onChange={setView}
              options={[
                { value: 'all', label: `全部 ${summary?.total ?? ''}` },
                { value: 'mismatch', label: `不一致 ${summary?.qtyMismatch ?? ''}` },
                { value: 'incomplete', label: `未回填 ${summary?.incomplete ?? ''}` },
                { value: 'ok', label: '一致' },
              ]}
            />
          </Col>
          <Col flex="auto" style={{ textAlign: 'right' }}>
            <Space>
              <Button icon={<ReloadOutlined />} loading={isFetching} onClick={() => refetch()}>重新比对</Button>
              <Button
                type="primary" danger={summary?.incomplete > 0}
                icon={<SendOutlined />}
                loading={submitMut.isPending}
                onClick={() => submitMut.mutate()}
              >
                提交到核对环节（校验申报完整性）
              </Button>
            </Space>
          </Col>
        </Row>
      </Card>

      {summary && (
        <Row gutter={12}>
          <Col span={4}><Card><Statistic title="比对电站" value={summary.total} /></Card></Col>
          <Col span={4}><Card><Statistic title="未回填完整" value={summary.incomplete} valueStyle={{ color: summary.incomplete ? '#8c8c8c' : '#52c41a' }} /></Card></Col>
          <Col span={4}><Card><Statistic title="电量不一致" value={summary.qtyMismatch} valueStyle={{ color: summary.qtyMismatch ? '#faad14' : '#52c41a' }} /></Card></Col>
          <Col span={4}><Card><Statistic title="电费不一致" value={summary.feeMismatch} valueStyle={{ color: summary.feeMismatch ? '#faad14' : '#52c41a' }} /></Card></Col>
          <Col span={4}><Card size="small"><Statistic title="申报电量合计(万kWh)" value={summary.declaredSum} /></Card></Col>
          <Col span={4}><Card size="small"><Statistic title="结算电量合计(万kWh)" value={summary.settledSum} /></Card></Col>
        </Row>
      )}

      {data && (
        <Alert
          style={{ marginBottom: 0 }}
          type={summary?.incomplete ? 'warning' : 'info'}
          showIcon
          message={`比对规则：电量差额 = 结算电量 − 申报电量，容差 ±${data.tolerance.qty} 万kWh；期望偏差电费 = 电量差额 × 10000 × 电价，与填报偏差电费差异超过 ±${data.tolerance.fee} 元即标黄。共 ${summary.qtyMismatch + summary.feeMismatch} 项异常已高亮。`}
        />
      )}

      <Card size="small" styles={{ body: { padding: 0 } }}>
        <Table
          rowKey="id"
          size="small"
          columns={columns}
          dataSource={filtered}
          scroll={{ x: 1380, y: 'calc(100vh - 470px)' }}
          pagination={{ pageSize: 50, showSizeChanger: false, showTotal: (t) => `共 ${t} 条` }}
          rowClassName={(r) => (r.incomplete ? 'row-incomplete' : r.qtyMismatch || r.feeMismatch ? 'row-warn' : '')}
        />
      </Card>
    </Space>
  )
}
