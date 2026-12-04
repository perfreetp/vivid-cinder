import { Drawer, Tabs, Tag, Button, Empty, Typography, Badge } from 'antd'
import { AimOutlined } from '@ant-design/icons'
import { NODE_NAME } from '../api.js'

export default function ConflictDrawer({ open, onClose, groups = [], onLocate }) {
  const assigneeGroups = groups.filter((g) => g.type === 'assignee')
  const batchGroups = groups.filter((g) => g.type === 'batch')

  const renderGroup = (g, i) => (
    <div key={i} className="conflict-card">
      <div className="conflict-card-head">
        <Tag color={g.type === 'assignee' ? 'red' : 'volcano'}>
          {g.type === 'assignee'
            ? `专员占用冲突 · ${g.assigneeName}`
            : `批次容量超限 · ${NODE_NAME[g.nodeType]}`}
        </Tag>
        <Typography.Text strong style={{ color: '#cf1322' }}>
          重叠时段：{g.overlapStart} ~ {g.overlapEnd}
        </Typography.Text>
      </div>
      {g.type === 'batch' && (
        <div className="conflict-cap">
          当日并行 <b>{g.taskIds.length}</b> 项，节点容量上限 <b>{g.capacity}</b> 项
        </div>
      )}
      <ul className="conflict-task-list">
        {g.taskLabels.map((label, k) => (
          <li key={k}>
            <span>{label}</span>
            <Button
              size="small" type="link" icon={<AimOutlined />}
              onClick={() => { onLocate(g.taskIds[k]); onClose() }}
            >定位</Button>
          </li>
        ))}
      </ul>
    </div>
  )

  return (
    <Drawer
      title={<span>冲突清单 <Badge count={groups.length} style={{ backgroundColor: '#ff4d4f', marginLeft: 8 }} /></span>}
      width={560} open={open} onClose={onClose} destroyOnClose
    >
      <Tabs
        items={[
          {
            key: 'assignee',
            label: `专员重复占用（${assigneeGroups.length}）`,
            children: assigneeGroups.length
              ? assigneeGroups.map(renderGroup)
              : <Empty description="无专员占用冲突" />,
          },
          {
            key: 'batch',
            label: `批次容量超限（${batchGroups.length}）`,
            children: batchGroups.length
              ? batchGroups.map(renderGroup)
              : <Empty description="无批次容量冲突" />,
          },
        ]}
      />
    </Drawer>
  )
}
