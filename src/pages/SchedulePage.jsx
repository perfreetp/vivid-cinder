import { useMemo, useState, useCallback, useRef } from 'react'
import {
  Row, Col, Select, Button, Space, Card, Badge, App, Input, Segmented, Statistic,
} from 'antd'
import { WarningOutlined, ReloadOutlined } from '@ant-design/icons'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api, NODE_NAME } from '../api.js'
import VirtualGantt from '../components/VirtualGantt.jsx'
import TaskDrawer from '../components/TaskDrawer.jsx'
import ConflictDrawer from '../components/ConflictDrawer.jsx'

export default function SchedulePage({ meta }) {
  const qc = useQueryClient()
  const { message, modal } = App.useApp()
  const batches = meta?.batches || []
  const [batchId, setBatchId] = useState('B202612')
  const [keyword, setKeyword] = useState('')
  const [nodeFilter, setNodeFilter] = useState('all')
  const [regionFilter, setRegionFilter] = useState('all')
  const [selected, setSelected] = useState(null)
  const [conflictOpen, setConflictOpen] = useState(false)
  const [locateSignal, setLocateSignal] = useState(null)
  const locateFn = useRef(null)

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['tasks', batchId],
    queryFn: () => api.tasks(batchId),
  })

  const capacity = meta?.capacity || {}
  const allTasks = data?.tasks || []
  const redSet = useMemo(() => new Set((data?.conflicts || []).map((c) => c.taskId)), [data])

  const visibleTasks = useMemo(() => allTasks.filter((t) => {
    if (keyword && !t.station_name.includes(keyword.trim())) return false
    if (nodeFilter !== 'all' && t.node_type !== nodeFilter) return false
    if (regionFilter !== 'all' && t.region !== regionFilter) return false
    return true
  }), [allTasks, keyword, nodeFilter, regionFilter])

  const rescheduleMut = useMutation({
    mutationFn: ({ id, start, end, mode }) => api.reschedule(id, {
      start_date: start, end_date: end, mode,
    }),
    onSuccess: (resp) => {
      qc.setQueryData(['tasks', batchId], (old) => {
        if (!old) return old
        const map = new Map(resp.changed.map((c) => [c.id, c]))
        return {
          ...old,
          tasks: old.tasks.map((t) => (map.has(t.id) ? { ...t, ...map.get(t.id) } : t)),
          conflicts: resp.conflicts,
          conflictGroups: resp.conflictGroups,
        }
      })
      const cascaded = resp.changed.length - 1
      message.success(cascaded
        ? `改期成功，${cascaded} 个下游依赖任务已自动顺延重算`
        : '改期成功')
      if (resp.conflictGroups?.length) {
        message.warning(`当前存在 ${resp.conflictGroups.length} 组排期冲突，请查看冲突清单`)
      }
    },
    onError: (e) => message.error(e.message),
  })

  const depMut = useMutation({
    mutationFn: ({ from, to }) => api.addDependency(from, to),
    onSuccess: (resp) => {
      message.success(`依赖已建立，${resp.changed.length} 个任务完成级联重算`)
      qc.invalidateQueries({ queryKey: ['tasks', batchId] })
      qc.invalidateQueries({ queryKey: ['audit'] })
    },
    onError: (e) => modal.error({ title: '建立依赖失败', content: e.message }),
  })

  const registerLocate = useCallback((fn) => { locateFn.current = fn }, [])
  const handleLocate = useCallback((taskId) => setLocateSignal({ taskId, ts: Date.now() }), [])

  const conflictGroups = data?.conflictGroups || []
  const redCount = redSet.size
  const doneCount = allTasks.filter((t) => t.status === 'done').length

  return (
    <Space direction="vertical" size={12} style={{ width: '100%' }}>
      <Card size="small" styles={{ body: { padding: '12px 16px' } }}>
        <Row gutter={[12, 12]} align="middle">
          <Col>
            <Select
              style={{ width: 200 }} value={batchId} onChange={setBatchId}
              options={batches.map((b) => ({
                value: b.id,
                label: `${b.name}（${b.status === 'settled' ? '已结算' : b.status === 'submitted' ? '已提交' : '在办'}）`,
              }))}
            />
          </Col>
          <Col>
            <Input.Search
              allowClear placeholder="搜索电站名称" style={{ width: 180 }}
              value={keyword} onChange={(e) => setKeyword(e.target.value)} />
          </Col>
          <Col>
            <Select
              style={{ width: 140 }} value={regionFilter} onChange={setRegionFilter}
              options={[{ value: 'all', label: '全部区域' },
                ...[...new Set(allTasks.map((t) => t.region))].map((r) => ({ value: r, label: r }))]}
            />
          </Col>
          <Col>
            <Segmented
              value={nodeFilter} onChange={setNodeFilter}
              options={[{ value: 'all', label: '全部节点' },
                ...Object.entries(NODE_NAME).map(([k, v]) => ({ value: k, label: v }))]}
            />
          </Col>
          <Col flex="auto" style={{ textAlign: 'right' }}>
            <Space size={20}>
              <Statistic title="任务总数" value={allTasks.length} valueStyle={{ fontSize: 18 }} />
              <Statistic title="已完成" value={doneCount} valueStyle={{ fontSize: 18, color: '#52c41a' }} />
              <Badge count={redCount} size="small" offset={[6, -2]}>
                <Button
                  danger={conflictGroups.length > 0}
                  icon={<WarningOutlined />}
                  onClick={() => setConflictOpen(true)}
                >
                  冲突清单（{conflictGroups.length} 组）
                </Button>
              </Badge>
              <Button icon={<ReloadOutlined />} loading={isFetching} onClick={() => refetch()}>刷新</Button>
            </Space>
          </Col>
        </Row>
      </Card>

      <Card size="small" styles={{ body: { padding: 0, height: 'calc(100vh - 218px)', overflow: 'hidden' } }}>
        <VirtualGantt
          tasks={visibleTasks}
          dependencies={data?.dependencies || []}
          serverRed={[...redSet]}
          capacity={capacity}
          selectedId={selected?.id}
          onSelect={setSelected}
          locateSignal={locateSignal}
          registerLocate={registerLocate}
          onReschedule={(id, start, end, mode) => rescheduleMut.mutate({ id, start, end, mode })}
          onAddDependency={(from, to) => depMut.mutate({ from, to })}
        />
      </Card>

      <TaskDrawer task={selected} meta={meta} onClose={() => setSelected(null)} />
      <ConflictDrawer
        open={conflictOpen}
        groups={conflictGroups}
        onClose={() => setConflictOpen(false)}
        onLocate={handleLocate}
      />
    </Space>
  )
}
