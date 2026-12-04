import React, { useEffect, useMemo, useRef, useState } from 'react'
import { COLUMNS, ROW_H, TOTAL_WIDTH, validateValue } from '../constants'

const OVERSCAN = 8

// 虚拟滚动表格：冻结左右列、框选、双击编辑、Excel 粘贴
export default function Grid({ rows, staged, selection, setSelection, onStageCells, showToast }) {
  const ref = useRef(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewH, setViewH] = useState(500)
  const [editing, setEditing] = useState(null) // {r, c, value}
  const dragAnchor = useRef(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setViewH(el.clientHeight))
    ro.observe(el)
    setViewH(el.clientHeight)
    return () => ro.disconnect()
  }, [])

  const start = Math.max(0, Math.floor(scrollTop / ROW_H) - OVERSCAN)
  const end = Math.min(rows.length, Math.ceil((scrollTop + viewH) / ROW_H) + OVERSCAN)

  const sel = useMemo(
    () =>
      selection && {
        r1: Math.min(selection.r1, selection.r2),
        r2: Math.max(selection.r1, selection.r2),
        c1: Math.min(selection.c1, selection.c2),
        c2: Math.max(selection.c1, selection.c2),
      },
    [selection]
  )

  function cellValue(row, key) {
    const s = staged[row.id]
    return s && key in s.changes ? s.changes[key] : row[key]
  }

  function commitEdit() {
    setEditing((ed) => {
      if (!ed) return null
      const col = COLUMNS[ed.c]
      const row = rows[ed.r]
      if (row && col.editable) {
        const v = validateValue(col.key, ed.value)
        if (v.ok) {
          if (String(v.value) !== String(cellValue(row, col.key))) {
            onStageCells([{ row, key: col.key, value: v.value }])
          }
        } else {
          showToast(`第 ${ed.r + 1} 行「${col.title}」值“${ed.value}”格式不正确，未暂存`)
        }
      }
      return null
    })
  }

  function handleMouseDown(e, r, c) {
    if (e.button !== 0) return
    commitEdit()
    dragAnchor.current = { r, c }
    setSelection({ r1: r, c1: c, r2: r, c2: c })
    const up = () => {
      dragAnchor.current = null
      window.removeEventListener('mouseup', up)
    }
    window.addEventListener('mouseup', up)
  }

  function handleMouseEnter(r, c) {
    if (dragAnchor.current) {
      setSelection({ r1: dragAnchor.current.r, c1: dragAnchor.current.c, r2: r, c2: c })
    }
  }

  // Excel 粘贴：TSV 解析，逐行校验，格式不对的行号汇总提示
  function handlePaste(e) {
    const text = e.clipboardData?.getData('text/plain')
    if (!text || !sel) return
    e.preventDefault()
    commitEdit()
    const matrix = text
      .replace(/\r/g, '')
      .replace(/\n+$/, '')
      .split('\n')
      .map((l) => l.split('\t'))
    const edits = []
    const badRows = new Set()
    matrix.forEach((cols, i) => {
      const r = sel.r1 + i
      if (r >= rows.length) return
      cols.forEach((raw, j) => {
        const c = sel.c1 + j
        if (c >= COLUMNS.length) return
        const col = COLUMNS[c]
        if (!col.editable) return
        const v = validateValue(col.key, raw)
        if (v.ok) edits.push({ row: rows[r], key: col.key, value: v.value })
        else if (String(raw).trim() !== '') badRows.add(r + 1)
      })
    })
    if (edits.length) onStageCells(edits)
    const bad = [...badRows].sort((a, b) => a - b)
    showToast(
      `已暂存 ${edits.length} 处粘贴修改` +
        (bad.length
          ? `；格式不正确已跳过的行号：${bad.slice(0, 20).join('、')}${bad.length > 20 ? ' 等' : ''}`
          : '')
    )
  }

  const visible = []
  for (let r = start; r < end; r++) {
    const row = rows[r]
    const stagedRow = staged[row.id]
    visible.push(
      <div className="grid-row" key={row.id} style={{ top: ROW_H + r * ROW_H, width: TOTAL_WIDTH }}>
        {COLUMNS.map((col, c) => {
          const isSel = sel && r >= sel.r1 && r <= sel.r2 && c >= sel.c1 && c <= sel.c2
          const isStaged = !!(stagedRow && col.key in stagedRow.changes)
          const cls =
            'cell' +
            (col.sticky ? ` sticky-${col.sticky}` : '') +
            (isSel ? ' sel' : '') +
            (isStaged ? ' staged' : '')
          const style = { width: col.width }
          if (col.sticky === 'left') style.left = col.left
          if (col.sticky === 'right') style.right = 0
          const isEditing = editing && editing.r === r && editing.c === c
          return (
            <div
              key={col.key}
              className={cls}
              style={style}
              onMouseDown={(e) => handleMouseDown(e, r, c)}
              onMouseEnter={() => handleMouseEnter(r, c)}
              onDoubleClick={() => {
                if (col.editable) setEditing({ r, c, value: cellValue(row, col.key) })
              }}
            >
              {isEditing ? (
                <input
                  className="cell-editor"
                  autoFocus
                  value={editing.value}
                  onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                  onBlur={commitEdit}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitEdit()
                    if (e.key === 'Escape') setEditing(null)
                  }}
                />
              ) : (
                String(cellValue(row, col.key) ?? '')
              )}
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <div
      className="grid"
      ref={ref}
      tabIndex={0}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      onPaste={handlePaste}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setEditing(null)
      }}
    >
      <div className="grid-inner" style={{ height: ROW_H + rows.length * ROW_H, width: TOTAL_WIDTH }}>
        <div className="grid-header" style={{ width: TOTAL_WIDTH, height: ROW_H }}>
          {COLUMNS.map((col) => {
            const style = { width: col.width }
            if (col.sticky === 'left') style.left = col.left
            if (col.sticky === 'right') style.right = 0
            return (
              <div key={col.key} className={'cell header-cell' + (col.sticky ? ` sticky-${col.sticky}` : '')} style={style}>
                {col.title}
              </div>
            )
          })}
        </div>
        {visible}
      </div>
    </div>
  )
}
