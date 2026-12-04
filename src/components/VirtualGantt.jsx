import { useMemo, useRef, useState, useEffect, useCallback, memo } from 'react'
import { Tooltip } from 'antd'
import dayjs from 'dayjs'
import { D, addDays, diffDays, durDays, previewCascade, previewConflicts } from '../scheduleUtils.js'
import { NODE_NAME } from '../api.js'

const ROW_H = 44
const HEADER_H = 38
const LEFT_W = 218
const BUFFER = 6

const STATUS_LABEL = { pending: '待办', doing: '进行中', done: '已完成' }
const STATUS_COLOR = { pending: '#bfbfbf', doing: '#1677ff', done: '#52c41a' }

/** 把日期换算成像素坐标 */
function useTimeScale(tasks, dayWidth) {
  return useMemo(() => {
    const starts = tasks.map((t) => t.start_date).sort()
    const ends = tasks.map((t) => t.end_date).sort()
    const min = addDays(starts[0] || dayjs().format('YYYY-MM-DD'), -2)
    const max = addDays(ends[ends.length - 1] || min, 3)
    const days = diffDays(min, max) + 1
    const xOf = (date) => diffDays(min, date) * dayWidth
    const dateAt = (x) => addDays(min, Math.round(x / dayWidth))
    return { min, max, days, width: days * dayWidth, xOf, dateAt }
  }, [tasks, dayWidth])
}

const GanttBar = memo(function GanttBar({
  t, scale, dayWidth, conflicted, cascade, dimmed, onPointerDown, onAnchorDown, onSelect, selected,
}) {
  const left = scale.xOf(t.start_date)
  const width = Math.max(durDays(t.start_date, t.end_date) * dayWidth - 3, 10)
  const node = t.node_type
  const palette = {
    declaration: '#1677ff', meter_check: '#722ed1',
    deviation_review: '#fa8c16', payment_confirm: '#52c41a',
  }
  const color = palette[node]
  return (
    <div
      data-task-id={t.id}
      onPointerDown={(e) => onPointerDown(e, t)}
      onClick={(e) => { e.stopPropagation(); onSelect(t) }}
      className="gantt-bar"
      style={{
        left, width, top: 8, height: ROW_H - 16,
        background: conflicted ? '#fff2f0' : color,
        border: conflicted ? '2px solid #ff4d4f' : `1px solid ${color}`,
        boxShadow: conflicted ? '0 0 0 2px rgba(255,77,79,.25)' : selected ? `0 0 0 2px ${color}55` : 'none',
        outline: cascade ? '2px dashed #722ed1' : 'none',
        outlineOffset: 1,
        opacity: dimmed ? 0.45 : 1,
        cursor: 'grab',
      }}
    >
      <span className="gantt-bar-text" style={{ color: conflicted ? '#cf1322' : '#fff' }}>
        {NODE_NAME[node]} · {t.assignee_name || '未派单'}
      </span>
      <i className="gantt-status-dot" style={{ background: STATUS_COLOR[t.status] }} title={STATUS_LABEL[t.status]} />
      {/* 拉长手柄 */}
      <span
        className="gantt-resize-handle"
        onPointerDown={(e) => onPointerDown(e, t, 'resize')}
      />
      {/* 依赖锚点：拖出连线连到别的任务 */}
      <span
        className="gantt-anchor"
        title="按住拖到下游任务上建立依赖"
        onPointerDown={(e) => onAnchorDown(e, t)}
      />
    </div>
  )
})

export default function VirtualGantt({
  tasks, dependencies, serverRed, capacity, onReschedule, onAddDependency,
  selectedId, onSelect, locateSignal, registerLocate,
}) {
  const [dayWidth, setDayWidth] = useState(34)
  const scrollRef = useRef(null)
  const leftScrollRef = useRef(null)
  const [scroll, setScroll] = useState({ top: 0, left: 0 })
  const [preview, setPreview] = useState(null) // 拖动中的本地预览
  const [linking, setLinking] = useState(null) // 连依赖中 {from, x1, y1, x2, y2}
  const [flashId, setFlashId] = useState(null)
  const dragRef = useRef(null)
  const rafRef = useRef(0)

  const scale = useTimeScale(tasks, dayWidth)

  // ---- 行模型：每个 row_index 一行（一座电站）----
  const rows = useMemo(() => {
    const map = new Map()
    for (const t of tasks) {
      if (!map.has(t.row_index)) {
        map.set(t.row_index, { row: t.row_index, stationId: t.station_id, stationName: t.station_name, type: t.station_type, tasks: [] })
      }
      map.get(t.row_index).tasks.push(t)
    }
    return [...map.values()].sort((a, b) => a.row - b.row)
  }, [tasks])

  // ---- 应用拖动预览后的任务数组 ----
  const effectiveTasks = useMemo(() => {
    if (!preview) return tasks
    return tasks.map((t) => (preview.overrides[t.id] ? { ...t, ...preview.overrides[t.id] } : t))
  }, [tasks, preview])

  const localRed = useMemo(() => {
    if (!preview) return new Set()
    return previewConflicts(effectiveTasks, capacity).taskIds
  }, [preview, effectiveTasks, capacity])

  const cascadeIds = useMemo(() => {
    if (!preview) return new Set()
    return new Set(Object.keys(preview.overrides).filter((id) => id !== preview.movedId))
  }, [preview])

  const redSet = preview ? localRed : new Set(serverRed || [])
  const totalH = rows.length * ROW_H

  // ---- 滚动与虚拟窗口 ----
  const onScroll = useCallback((e) => {
    const el = e.target
    setScroll((s) => ({ ...s, top: el.scrollTop, ...(el === scrollRef.current ? { left: el.scrollLeft } : {}) }))
    if (el === scrollRef.current && leftScrollRef.current && leftScrollRef.current.scrollTop !== el.scrollTop) {
      leftScrollRef.current.scrollTop = el.scrollTop
    }
    if (el === leftScrollRef.current && scrollRef.current && scrollRef.current.scrollTop !== el.scrollTop) {
      scrollRef.current.scrollTop = el.scrollTop
    }
  }, [])

  const viewportH = scrollRef.current?.clientHeight || 600
  const startRow = Math.max(0, Math.floor(scroll.top / ROW_H) - BUFFER)
  const endRow = Math.min(rows.length, Math.ceil((scroll.top + viewportH) / ROW_H) + BUFFER)
  const visibleRows = rows.slice(startRow, endRow)

  // ---- 定位到指定任务（冲突清单跳转）----
  const locate = useCallback((taskId) => {
    const t = tasks.find((x) => x.id === taskId)
    if (!t || !scrollRef.current) return
    const h = scrollRef.current.clientHeight
    scrollRef.current.scrollTop = Math.max(t.row_index * ROW_H - h / 2, 0)
    setFlashId(taskId)
    window.clearTimeout(locate._timer)
    locate._timer = window.setTimeout(() => setFlashId(null), 1800)
  }, [tasks])
  useEffect(() => { registerLocate?.(locate) }, [locate, registerLocate])
  useEffect(() => {
    if (locateSignal?.taskId) locate(locateSignal.taskId)
  }, [locateSignal, locate])

  // ---- 拖动 / 拉长 ----
  const beginDrag = (e, t, mode = 'move') => {
    if (e.button !== 0) return
    if (mode === 'move') e.currentTarget.setPointerCapture?.(e.pointerId)
    e.stopPropagation()
    dragRef.current = {
      mode, taskId: t.id, startX: e.clientX,
      origStart: t.start_date, origEnd: t.end_date, moved: false,
    }
    const moveH = (ev) => {
      const dg = dragRef.current
      if (!dg) return
      const dx = ev.clientX - dg.startX
      if (Math.abs(dx) < 4 && !dg.moved) return
      dg.moved = true
      cancelAnimationFrame(rafRef.current)
      rafRef.current = requestAnimationFrame(() => {
        const shift = Math.round(dx / dayWidth)
        let ns, ne
        if (dg.mode === 'move') {
          ns = addDays(dg.origStart, shift)
          ne = addDays(dg.origEnd, shift)
        } else {
          ns = dg.origStart
          ne = addDays(dg.origEnd, shift)
          if (dayjs(ne).isBefore(dayjs(ns))) ne = ns
        }
        const { dates } = previewCascade(tasks, dependencies, dg.taskId, ns, ne)
        const overrides = Object.fromEntries(dates)
        setPreview({ movedId: dg.taskId, mode: dg.mode, overrides, ghostText: `${ns} ~ ${ne}` })
        setLinking((l) => l ? { ...l, cursorX: ev.clientX, cursorY: ev.clientY } : l)
      })
    }
    const upH = (ev) => {
      window.removeEventListener('pointermove', moveH)
      window.removeEventListener('pointerup', upH)
      const dg = dragRef.current
      dragRef.current = null
      if (dg?.moved) {
        const final = preview?.overrides[dg.taskId]
        if (final) onReschedule(dg.taskId, final.start_date, final.end_date, dg.mode)
      }
      setPreview(null)
    }
    window.addEventListener('pointermove', moveH)
    window.addEventListener('pointerup', upH)
  }

  // ---- 连依赖 ----
  const beginLink = (e, t) => {
    e.stopPropagation()
    const barEl = e.currentTarget.parentElement
    const wrapRect = scrollRef.current.getBoundingClientRect()
    const barRect = barEl.getBoundingClientRect()
    // 坐标系：内容坐标（含已滚动偏移），SVG 已绝对定位在 HEADER_H 之下，故 Y 再减表头
    const x1 = barRect.right - wrapRect.left + scroll.left
    const y1 = barRect.top - wrapRect.top + barRect.height / 2 + scroll.top - HEADER_H
    setLinking({ from: t.id, x1, y1, x2: x1, y2: y1 })

    const moveH = (ev) => {
      const wr = scrollRef.current.getBoundingClientRect()
      setLinking((l) => l && {
        ...l,
        x2: ev.clientX - wr.left + scroll.left,
        y2: ev.clientY - wr.top + scroll.top - HEADER_H,
      })
    }
    const upH = (ev) => {
      window.removeEventListener('pointermove', moveH)
      window.removeEventListener('pointerup', upH)
      const target = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-task-id]')
      const toId = target?.getAttribute('data-task-id')
      setLinking(null)
      if (toId && toId !== t.id) onAddDependency(t.id, toId)
    }
    window.addEventListener('pointermove', moveH)
    window.addEventListener('pointerup', upH)
  }

  // ---- 依赖连线（贝塞尔）----
  const depLines = useMemo(() => {
    const byId = new Map(effectiveTasks.map((t) => [t.id, t]))
    return dependencies.map((dep) => {
      const a = byId.get(dep.depends_on_id)
      const b = byId.get(dep.task_id)
      if (!a || !b) return null
      const x1 = scale.xOf(a.end_date) + dayWidth - 2
      const y1 = a.row_index * ROW_H + ROW_H / 2 // SVG 自身已下移 HEADER_H
      const x2 = scale.xOf(b.start_date) + 2
      const y2 = b.row_index * ROW_H + ROW_H / 2
      const cx = Math.max(x1 + 14, (x1 + x2) / 2)
      return { key: `${dep.depends_on_id}->${dep.task_id}`, d: `M${x1},${y1} C${cx},${y1} ${cx},${y2} ${x2},${y2}`, x2, y2, to: b.id, from: a.id }
    }).filter(Boolean)
  }, [dependencies, effectiveTasks, scale, dayWidth])

  // ---- 日期表头 / 周末底纹 ----
  const headerDays = useMemo(() => {
    const firstCol = Math.max(0, Math.floor(scroll.left / dayWidth) - 2)
    const count = Math.ceil((scrollRef.current?.clientWidth || 800) / dayWidth) + 4
    return Array.from({ length: Math.min(count, scale.days - firstCol) }, (_, i) => firstCol + i)
  }, [scroll.left, dayWidth, scale.days])

  const todayX = scale.xOf(dayjs().format('YYYY-MM-DD'))

  return (
    <div className="gantt-wrap">
      <div className="gantt-toolbar">
        <span className="gantt-zoom-label">日列宽</span>
        <input type="range" min={22} max={64} value={dayWidth} onChange={(e) => setDayWidth(Number(e.target.value))} />
        <span className="gantt-legend">
          <i className="legend-dot" style={{ background: '#ff4d4f' }} />冲突
          <i className="legend-dot" style={{ background: '#722ed1', marginLeft: 12 }} />级联顺延
          <i className="legend-dot" style={{ background: '#1677ff', marginLeft: 12 }} />拖动/拉长
          <em style={{ marginLeft: 16, color: '#888' }}>提示：拖动条身改期，拖右缘调工期，拖右侧小圆点连依赖</em>
        </span>
      </div>

      <div className="gantt-body">
        {/* 左侧电站列表（与右侧共享纵向滚动）*/}
        <div className="gantt-left" style={{ width: LEFT_W }}>
          <div style={{ height: HEADER_H }} className="gantt-left-header">电站 / 批次行（共 {rows.length} 行）</div>
          <div ref={leftScrollRef} onScroll={onScroll} className="gantt-left-scroll" style={{ height: `calc(100% - ${HEADER_H}px)` }}>
            <div style={{ height: totalH, position: 'relative' }}>
              {visibleRows.map((r) => (
                <div key={r.row} className="gantt-left-row" style={{
                  top: (r.row - startRow) * ROW_H, height: ROW_H,
                  position: 'absolute', width: '100%',
                  background: flashId && r.tasks.some((t) => t.id === flashId) ? '#fffbe6' : undefined,
                }}>
                  <div className="gantt-station-name">{r.stationName}</div>
                  <div className="gantt-station-meta">{r.type} · {r.tasks[0].region}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 右侧时间轴 */}
        <div ref={scrollRef} onScroll={onScroll} className="gantt-scroll">
          <div style={{ width: scale.width, height: HEADER_H + totalH, position: 'relative' }}>
            {/* 表头（随横向滚动，纵向吸顶）*/}
            <div className="gantt-header" style={{ position: 'sticky', top: 0, zIndex: 6, width: scale.width, height: HEADER_H }}>
              {headerDays.map((i) => {
                const date = addDays(scale.min, i)
                const dow = dayjs(date).day()
                return (
                  <div key={date} className="gantt-header-cell" style={{
                    left: i * dayWidth, width: dayWidth,
                    color: dow === 0 || dow === 6 ? '#fa541c' : undefined,
                  }}>
                    <span>{date.slice(5)}</span>
                    <em>{['日', '一', '二', '三', '四', '五', '六'][dow]}</em>
                  </div>
                )
              })}
            </div>

            {/* 网格 + 周末底纹（仅可见区）*/}
            <div className="gantt-grid" style={{ top: HEADER_H }}>
              {headerDays.map((i) => {
                const date = addDays(scale.min, i)
                const dow = dayjs(date).day()
                return <div key={date} style={{
                  position: 'absolute', left: i * dayWidth, top: 0, width: dayWidth, height: totalH,
                  background: dow === 0 || dow === 6 ? 'rgba(250,84,28,.05)' : 'transparent',
                  borderRight: '1px solid #f0f0f0',
                }} />
              })}
              {todayX >= 0 && todayX <= scale.width && (
                <div className="gantt-today" style={{ left: todayX, height: totalH }} />
              )}
            </div>

            {/* 依赖连线 */}
            <svg className="gantt-svg" width={scale.width} height={totalH} style={{ top: HEADER_H }}>
              {depLines.map((l) => (
                <path key={l.key} d={l.d} className="gantt-dep-path" />
              ))}
              {linking && (
                <path d={`M${linking.x1},${linking.y1} L${linking.x2},${linking.y2}`}
                  className="gantt-dep-path linking" />
              )}
            </svg>

            {/* 任务条（虚拟渲染）*/}
            <div className="gantt-rows" style={{ top: HEADER_H }}>
              {visibleRows.flatMap((r) =>
                r.tasks.map((t) => (
                  <div key={t.id} style={{ position: 'absolute', top: (t.row_index - startRow) * ROW_H, left: 0, width: scale.width, height: ROW_H }}>
                    <Tooltip title={preview?.movedId === t.id ? preview.ghostText : `${NODE_NAME[t.node_type]}｜${t.start_date} ~ ${t.end_date}｜${t.assignee_name || '未派单'}｜${STATUS_LABEL[t.status]}`}>
                      <GanttBar
                        t={t} scale={scale} dayWidth={dayWidth}
                        conflicted={redSet.has(t.id)}
                        cascade={cascadeIds.has(t.id)}
                        selected={selectedId === t.id || flashId === t.id}
                        dimmed={false}
                        onPointerDown={beginDrag}
                        onAnchorDown={beginLink}
                        onSelect={(x) => onSelect(x)}
                      />
                    </Tooltip>
                  </div>
                ))
              )}
            </div>

            {/* 拖动浮动提示 */}
            {preview && (
              <div className="gantt-drag-tip" style={{
                left: Math.max(scroll.left + 12, scale.xOf(preview.overrides[preview.movedId].start_date)),
                top: scroll.top + HEADER_H + 8,
              }}>
                <b>{preview.mode === 'resize' ? '工期调整' : '拖动改期'}</b>：{preview.ghostText}
                {Object.keys(preview.overrides).length > 1 &&
                  <em>，{Object.keys(preview.overrides).length - 1} 个下游任务自动顺延</em>}
                {localRed.size > 0 && <em className="warn">；产生 {localRed.size} 个冲突任务</em>}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
