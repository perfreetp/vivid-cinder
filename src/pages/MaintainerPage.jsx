import React, { useEffect, useState } from 'react'
import { useMaintainerStore } from '../store/maintainerStore'
import { STATUSES, TEAMS } from '../constants'

// 现场照片：读取 → 预览压缩（最长边 1280，JPEG 0.7）→ 提交
function compressImage(file, maxDim = 1280, quality = 0.7) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(img.width * scale)
      canvas.height = Math.round(img.height * scale)
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
      URL.revokeObjectURL(url)
      resolve(canvas.toDataURL('image/jpeg', quality))
    }
    img.onerror = reject
    img.src = url
  })
}

export default function MaintainerPage() {
  const {
    team, buildings, items, total, page, pageSize, status, checkedBy, loading, toast,
    setTeam, setStatus, setPage, setCheckedBy, load, loadTeams, check,
  } = useMaintainerStore()
  const [preview, setPreview] = useState(null) // {row, dataUrl, sizeKb}

  useEffect(() => {
    loadTeams().then(() => load())
  }, [])
  useEffect(() => {
    load()
  }, [team, page, status])

  const totalPages = Math.max(1, Math.ceil(total / pageSize))

  async function onPickPhoto(row, file) {
    if (!file) return
    try {
      const dataUrl = await compressImage(file)
      setPreview({ row, dataUrl, sizeKb: Math.round((dataUrl.length * 3) / 4 / 1024) })
    } catch {
      useMaintainerStore.getState().showToast('照片读取失败')
    }
  }

  return (
    <div className="page">
      <div className="toolbar">
        <label>
          维保方
          <select value={team} onChange={(e) => setTeam(e.target.value)}>
            {Object.keys(TEAMS).map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <span className="muted">负责楼栋：{buildings.join('、') || '…'}</span>
        <label>
          状态
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">全部</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label>
          核查人
          <input value={checkedBy} onChange={(e) => setCheckedBy(e.target.value)} style={{ width: 100 }} />
        </label>
        <span className="spacer" />
        <span className="muted">共 {total} 条</span>
        <button disabled={page <= 1} onClick={() => setPage(page - 1)}>上一页</button>
        <span>{page} / {totalPages}</span>
        <button disabled={page >= totalPages} onClick={() => setPage(page + 1)}>下一页</button>
      </div>

      <div className="maint-table-wrap">
        <table className="maint-table">
          <thead>
            <tr>
              <th>部位编号</th><th>楼栋</th><th>房间</th><th>设备类型</th><th>责任人</th>
              <th>上次检查日期</th><th>状态</th><th>已核查</th><th>现场照片</th>
            </tr>
          </thead>
          <tbody>
            {items.map((r) => (
              <tr key={r.id} className={r.maintChecked ? 'checked' : ''}>
                <td>{r.id}</td>
                <td>{r.building}</td>
                <td>{r.room}</td>
                <td>{r.deviceType}</td>
                <td>{r.owner}</td>
                <td>{r.lastCheckDate}</td>
                <td><span className={`status s-${r.status}`}>{r.status}</span></td>
                <td>
                  <input
                    type="checkbox"
                    checked={r.maintChecked}
                    onChange={(e) => check(r.id, e.target.checked)}
                  />
                  {r.maintChecked && <span className="muted"> {r.maintCheckedBy}</span>}
                </td>
                <td>
                  <label className="upload-btn">
                    上传照片
                    <input
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={(e) => onPickPhoto(r, e.target.files[0])}
                    />
                  </label>
                  {r.photos.map((p) => (
                    <a key={p.path} href={p.path} target="_blank" rel="noreferrer">
                      <img className="thumb" src={p.path} alt="现场照片" />
                    </a>
                  ))}
                </td>
              </tr>
            ))}
            {!loading && items.length === 0 && (
              <tr><td colSpan={9} className="center muted">当前条件下没有数据</td></tr>
            )}
          </tbody>
        </table>
        {loading && <div className="center muted">加载中…</div>}
      </div>

      {preview && (
        <div className="modal-mask">
          <div className="modal narrow">
            <h3>照片预览（已压缩至约 {preview.sizeKb} KB）</h3>
            <img className="preview" src={preview.dataUrl} alt="预览" />
            <div className="modal-actions">
              <button
                className="primary"
                onClick={async () => {
                  const ok = await check(preview.row.id, true, preview.dataUrl)
                  if (ok) setPreview(null)
                }}
              >
                确认上传并标记已核查
              </button>
              <button onClick={() => setPreview(null)}>取消</button>
            </div>
          </div>
        </div>
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
