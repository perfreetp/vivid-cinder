import React, { useEffect, useMemo, useState } from 'react'
import Grid from '../components/Grid'
import ConflictModal from '../components/ConflictModal'
import { useSecurityStore, selectStagedCount } from '../store/securityStore'
import { COLUMNS, STATUSES, BUILDINGS, validateValue } from '../constants'
import { apiFetch } from '../api'

function csvEscape(v) {
  const s = String(v ?? '')
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export default function SecurityPage() {
  const {
    rows, loading, loadProgress, operator, filters, staged, conflicts, committing, toast,
    loadAll, setFilter, setOperator, stageCells, clearStaged, commit, resolveConflicts, showToast,
  } = useSecurityStore()
  const stagedCount = useSecurityStore(selectStagedCount)
  const [selection, setSelection] = useState(null)
  const [assignValue, setAssignValue] = useState('')
  const [outage, setOutage] = useState(false)

  useEffect(() => {
    loadAll()
    apiFetch('/api/admin/outage').then((r) => setOutage(r.outage)).catch(() => {})
  }, [])

  const filtered = useMemo(
    () =>
      rows.filter(
        (r) =>
          (!filters.status || r.status === filters.status) &&
          (!filters.building || r.building === filters.building) &&
          (!filters.dateFrom || r.lastCheckDate >= filters.dateFrom) &&
          (!filters.dateTo || r.lastCheckDate <= filters.dateTo)
      ),
    [rows, filters]
  )

  const selRect = useMemo(
    () =>
      selection && {
        r1: Math.min(selection.r1, selection.r2),
        r2: Math.max(selection.r1, selection.r2),
        c1: Math.min(selection.c1, selection.c2),
        c2: Math.max(selection.c1, selection.c2),
      },
    [selection]
  )
  const selCellCount = selRect
    ? (selRect.r2 - selRect.r1 + 1) * (selRect.c2 - selRect.c1 + 1)
    : 0

  // 框选区域批量赋同一值
  function applyAssign() {
    if (!selRect || selCellCount < 1) return
    const edits = []
    const badRows = new Set()
    for (let r = selRect.r1; r <= selRect.r2; r++) {
      for (let c = selRect.c1; c <= selRect.c2; c++) {
        const col = COLUMNS[c]
        if (!col.editable) continue
        const v = validateValue(col.key, assignValue)
        if (v.ok) edits.push({ row: filtered[r], key: col.key, value: v.value })
        else badRows.add(r + 1)
      }
    }
    if (edits.length) stageCells(edits)
    const bad = [...badRows].sort((a, b) => a - b)
    showToast(
      `已暂存 ${edits.length} 处修改` +
        (bad.length ? `；值“${assignValue}”不适用于行：${bad.slice(0, 20).join('、')}` : '')
    )
    setAssignValue('')
  }

  // 导出当前筛选视图（含暂存改动）为 CSV
  function exportCsv() {
    const header = COLUMNS.map((c) => c.title).join(',')
    const lines = filtered.map((row) =>
      COLUMNS.map((c) => {
        const s = staged[row.id]
        const v = s && c.key in s.changes ? s.changes[c.key] : row[c.key]
        return csvEscape(v)
      }).join(',')
    )
    const blob = new Blob(['﻿' + [header, ...lines].join('\n')], {
      type: 'text/csv;charset=utf-8',
    })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `安防核查清单_${new Date().toISOString().slice(0, 10)}_${filtered.length}行.csv`
    a.click()
    URL.revokeObjectURL(a.href)
    showToast(`已导出当前视图 ${filtered.length} 行`)
  }

  async function toggleOutage() {
    const r = await apiFetch('/api/admin/outage', {
      method: 'POST',
      body: JSON.stringify({ on: !outage }),
    })
    setOutage(r.outage)
    showToast(r.outage ? '已开启模拟断线（接口将返回 503，前端自动重连）' : '已恢复连接')
  }

  if (loading) {
    return <div className="page center">正在从接口服务加载清单… {loadProgress} / 40000</div>
  }

  return (
    <div className="page">
      <div className="toolbar">
        <label>
          状态
          <select value={filters.status} onChange={(e) => setFilter({ status: e.target.value })}>
            <option value="">全部</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label>
          楼栋
          <select value={filters.building} onChange={(e) => setFilter({ building: e.target.value })}>
            <option value="">全部</option>
            {BUILDINGS.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        </label>
        <label>
          检查日期从
          <input type="date" value={filters.dateFrom} onChange={(e) => setFilter({ dateFrom: e.target.value })} />
        </label>
        <label>
          至
          <input type="date" value={filters.dateTo} onChange={(e) => setFilter({ dateTo: e.target.value })} />
        </label>
        <span className="muted">当前视图 {filtered.length} 行</span>
        <button onClick={exportCsv}>导出当前视图 CSV</button>
        <span className="spacer" />
        <label>
          经办人
          <input value={operator} onChange={(e) => setOperator(e.target.value)} style={{ width: 90 }} />
        </label>
        <button onClick={toggleOutage} className={outage ? 'danger' : ''}>
          {outage ? '恢复连接' : '模拟断线'}
        </button>
      </div>

      <div className="toolbar staging">
        <span className={stagedCount ? 'staged-badge' : 'muted'}>
          本地暂存 {stagedCount} 处（{Object.keys(staged).length} 行）
        </span>
        <button className="primary" disabled={!stagedCount || committing} onClick={commit}>
          {committing ? '提交中…' : '统一提交'}
        </button>
        <button disabled={!stagedCount} onClick={clearStaged}>放弃暂存</button>
        <span className="spacer" />
        {selRect && selCellCount > 1 && (
          <>
            <span className="muted">已框选 {selCellCount} 个单元格</span>
            <input
              placeholder="输入要赋的值，回车应用"
              value={assignValue}
              onChange={(e) => setAssignValue(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && applyAssign()}
            />
            <button onClick={applyAssign}>应用到选中区</button>
          </>
        )}
        <span className="muted hint">双击单元格编辑 · 按住拖动框选 · 可直接粘贴 Excel 区域</span>
      </div>

      <Grid
        rows={filtered}
        staged={staged}
        selection={selection}
        setSelection={setSelection}
        onStageCells={stageCells}
        showToast={showToast}
      />

      {conflicts.length > 0 && (
        <ConflictModal
          conflicts={conflicts}
          onResolve={resolveConflicts}
          onClose={() => useSecurityStore.setState({ conflicts: [] })}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
