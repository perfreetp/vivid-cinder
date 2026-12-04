import { Drawer, Descriptions, Select, Button, Tag, Space, Popconfirm, Timeline, Typography, message } from 'antd'
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api, NODE_NAME, ACTION_META, fmtTime } from '../api.js'

const STATUS_OPTIONS = [
  { value: 'pending', label: '待办' },
  { value: 'doing', label: '进行中' },
  { value: 'done', label: '已完成' },
]

export default function TaskDrawer({ task, meta, onClose }) {
  const qc = useQueryClient()
  const batchId = task?.batch_id

  const { data: sched } = useQuery({
    queryKey: ['tasks', batchId], queryFn: () => api.tasks(batchId), enabled: !!task,
  })
  const { data: auditData } = useQuery({
    queryKey: ['audit', 'task', task?.id],
    queryFn: () => api.audit({ taskId: task.id, limit: 50 }),
    enabled: !!task,
    refetchInterval: 10000,
  })

  const assigneeMut = useMutation({
    mutationFn: (v) => api.setAssignee(task.id, v),
    onSuccess: () => { message.success('专员已改派'); qc.invalidateQueries({ queryKey: ['tasks'] }) },
  })
  const statusMut = useMutation({
    mutationFn: (v) => api.setStatus(task.id, v),
    onSuccess: () => { message.success('状态已更新'); qc.invalidateQueries({ queryKey: ['tasks'] }) },
  })
  const depMut = useMutation({
    mutationFn: ({ depId }) => api.removeDependency(task.id, depId),
    onSuccess: () => { message.success('依赖已移除'); qc.invalidateQueries({ queryKey: ['tasks'] }) },
  })

  if (!task) return null
  const deps = sched?.dependencies || []
  const preds = deps.filter((d) => d.task_id === task.id).map((d) => sched.tasks.find((t) => t.id === d.depends_on_id)).filter(Boolean)
  const succs = deps.filter((d) => d.depends_on_id === task.id).map((d) => sched.tasks.find((t) => t.id === d.task_id)).filter(Boolean)
  const taskConflicts = (sched?.conflictGroups || []).filter((g) => g.taskIds.includes(task.id))

  return (
    <Drawer
      title={`${task.station_name} · ${NODE_NAME[task.node_type]}`}
      width={520} open={!!task} onClose={onClose} destroyOnClose
    >
      <Descriptions column={1} size="small" bordered>
        <Descriptions.Item label="所属批次">{task.batch_name}</Descriptions.Item>
        <Descriptions.Item label="计划起止">
          {task.start_date} ~ {task.end_date}（{Math.round((new Date(task.end_date) - new Date(task.start_date)) / 86400000) + 1} 天）
        </Descriptions.Item>
        <Descriptions.Item label="负责专员">
          <Select
            size="small" style={{ width: 200 }} value={task.assignee_id}
            options={(meta?.specialists || []).map((s) => ({ value: s.id, label: `${s.name}（${s.role}）` }))}
            loading={assigneeMut.isPending}
            onChange={(v) => assigneeMut.mutate(v)}
          />
        </Descriptions.Item>
        <Descriptions.Item label="任务状态">
          <Select
            size="small" style={{ width: 140 }} value={task.status} options={STATUS_OPTIONS}
            loading={statusMut.isPending}
            onChange={(v) => statusMut.mutate(v)}
          />
        </Descriptions.Item>
      </Descriptions>

      <Typography.Title level={5} style={{ marginTop: 20 }}>冲突情况</Typography.Title>
      {taskConflicts.length === 0 ? <Tag color="success">无冲突</Tag> : taskConflicts.map((g, i) => (
        <div key={i} style={{ marginBottom: 6 }}>
          <Tag color={g.type === 'assignee' ? 'red' : 'volcano'}>
            {g.type === 'assignee'
              ? `专员冲突：${g.assigneeName} 在 ${g.overlapStart} ~ ${g.overlapEnd} 被重复占用`
              : `批次容量超限：${NODE_NAME[g.nodeType]} 并行 ${g.taskIds.length} 项（上限 ${g.capacity}），${g.overlapStart}`}
          </Tag>
        </div>
      ))}

      <Typography.Title level={5} style={{ marginTop: 20 }}>依赖关系</Typography.Title>
      <Space direction="vertical" style={{ width: '100%' }}>
        <div>
          <Typography.Text type="secondary">前置任务（本任务须等其结束）：</Typography.Text>
          {preds.length === 0 && <Tag>无</Tag>}
          {preds.map((p) => (
            <Tag key={p.id} color="purple" style={{ marginBottom: 4 }}>
              {p.station_name} · {NODE_NAME[p.node_type]}（{p.end_date}）
              <Popconfirm title="移除该依赖？" onConfirm={() => depMut.mutate({ depId: p.id })}>
                <DeleteOutlined style={{ marginLeft: 6, color: '#ff4d4f' }} />
              </Popconfirm>
            </Tag>
          ))}
        </div>
        <div>
          <Typography.Text type="secondary">下游任务（顺延联动）：</Typography.Text>
          {succs.length === 0 && <Tag>无</Tag>}
          {succs.map((p) => (
            <Tag key={p.id} color="geekblue" style={{ marginBottom: 4 }}>
              {p.station_name} · {NODE_NAME[p.node_type]}（{p.start_date}）
            </Tag>
          ))}
        </div>
        <Typography.Paragraph type="secondary" style={{ fontSize: 12, marginBottom: 0 }}>
          <PlusOutlined /> 也可以在甘特图上按住任务条右侧的小圆点，拖到另一个任务上快速建立依赖。
        </Typography.Paragraph>
      </Space>

      <Typography.Title level={5} style={{ marginTop: 20 }}>变更记录</Typography.Title>
      <Timeline
        items={(auditData?.logs || []).map((log) => {
          const m = ACTION_META[log.action] || { label: log.action, color: 'default' }
          const detail = log.detail ? JSON.parse(log.detail) : null
          return {
            color: m.color,
            children: (
              <div>
                <Tag color={m.color}>{m.label}</Tag>
                <b>{log.operator_name}</b>
                <span style={{ color: '#999', marginLeft: 8 }}>{fmtTime(log.changed_at)}</span>
                {detail?.reason && <div style={{ color: '#666', fontSize: 12 }}>{detail.reason}</div>}
                {log.before_json && (
                  <div style={{ fontSize: 12, color: '#999', marginTop: 2 }}>
                    前：{log.before_json} → 后：{log.after_json}
                  </div>
                )}
              </div>
            ),
          }
        })}
      />
    </Drawer>
  )
}
