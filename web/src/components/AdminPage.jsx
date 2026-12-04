import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, device, shortDeviceId } from '../lib/client.js'
import { go } from '../lib/router.js'
import HerbGlyph, { toneBackground } from './HerbGlyph.jsx'
import { MODEL_KINDS, modelLabel, anchorsForCase, PRESETS } from '../three/herbModels.js'
import { ARScene } from '../three/ARScene.js'
import { ChunkedUpload, default as AudioUploadField } from './UploadWidgets.jsx'

function MiniModel({ caseData }) {
  const hostRef = useRef(null)
  const sceneRef = useRef(null)
  useEffect(() => {
    const scene = new ARScene(hostRef.current, { autoRotate: true })
    sceneRef.current = scene
    return () => scene.dispose()
  }, [])
  const sig = `${caseData?.modelKind}|${caseData?.modelUrl || ''}`
  useEffect(() => {
    let alive = true
    if (caseData && sceneRef.current) {
      sceneRef.current.loadCase(caseData).catch(() => {})
    }
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig])
  return (
    <div className="model-preview" ref={hostRef}>
      <span className="mp-hint">拖动旋转 · 滚轮 / 双指缩放</span>
    </div>
  )
}

function ToastStack({ toasts }) {
  return (
    <div className="toast-stack">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.type}`}>
          {t.type === 'success'
            ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
            : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" /></svg>}
          {t.msg}
        </div>
      ))}
    </div>
  )
}

const TYPE_META = {
  listen: { label: '收听', cls: 'listen' },
  checkin: { label: '打卡', cls: 'checkin' },
  recognize: { label: '识别', cls: 'recognize' }
}
const ACTION_LABEL = {
  play: '开始播放', progress: '收听进度', pause: '暂停', ended: '本段完成', complete: '完成',
  checkin: '打卡成功', recognize_success: '识别成功', recognize_fail: '识别失败', seek: '跳转'
}

export default function AdminPage() {
  const [tab, setTab] = useState('cases')
  const [meta, setMeta] = useState(null)
  const [list, setList] = useState([])
  const [listLoading, setListLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [draft, setDraft] = useState(null)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [toasts, setToasts] = useState([])
  const [syncAt, setSyncAt] = useState('—')
  const [records, setRecords] = useState([])
  const [recordsLoading, setRecordsLoading] = useState(false)
  const [recordFilter, setRecordFilter] = useState('')
  const toastId = useRef(0)
  const syncSince = useRef(Date.now())

  const toast = useCallback((msg, type = 'success') => {
    const id = ++toastId.current
    setToasts((t) => [...t, { id, msg, type }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3600)
  }, [])

  useEffect(() => { api.meta().then(setMeta).catch(() => {}) }, [])
  const loadList = useCallback(async () => {
    setListLoading(true)
    try {
      const data = await api.cases({ page: 1, pageSize: 50 })
      setList(data.items)
    } finally { setListLoading(false) }
  }, [])
  useEffect(() => { loadList() }, [loadList])

  // 同步状态心跳
  useEffect(() => {
    const t = setInterval(async () => {
      try {
        const s = await api.sync(syncSince.current - 5000)
        syncSince.current = s.serverTime
        setSyncAt(new Date(s.serverTime).toLocaleTimeString('zh-CN', { hour12: false }))
        if (s.changes?.length) loadList()
      } catch { /* ignore */ }
    }, 5000)
    return () => clearInterval(t)
  }, [loadList])

  const selectCase = useCallback(async (id) => {
    setSelectedId(id)
    setDraft(null); setDirty(false)
    try {
      const detail = await api.caseDetail(id)
      setDraft(detail)
    } catch (err) { toast(err.message || '加载失败', 'error') }
  }, [toast])

  const update = useCallback((patch) => {
    setDraft((d) => d && { ...d, ...patch })
    setDirty(true)
  }, [])
  const updateSeg = useCallback((i, patch) => {
    setDraft((d) => {
      if (!d) return d
      const segments = d.segments.map((s, j) => j === i ? { ...s, ...patch } : s)
      return { ...d, segments }
    })
    setDirty(true)
  }, [])

  const save = async () => {
    if (!draft) return
    setSaving(true)
    try {
      const { case: saved } = await api.updateCase(draft.id, draft)
      setDraft(saved); setDirty(false)
      setList((prev) => prev.map((it) => it.id === saved.id ? { ...it, version: saved.version, updatedAt: saved.updatedAt, modelKind: saved.modelKind, modelUrl: saved.modelUrl } : it))
      toast(`「${saved.name}」已保存并推送到参观者端（v${saved.version}）`)
    } catch (err) {
      toast('保存失败：' + (err.message || err), 'error')
    } finally { setSaving(false) }
  }

  const addSegment = () => {
    if (!draft) return
    const anchors = anchorsForCase(draft)
    update({ segments: [...draft.segments, {
      id: `${draft.id}-s${draft.segments.length + 1}`,
      title: `第 ${draft.segments.length + 1} 段`,
      annotationId: anchors[0]?.id || '',
      duration: 0, script: '', audioUrl: ''
    }] })
  }
  const removeSegment = (i) => {
    if (draft.segments.length <= 1) { toast('每个展柜至少保留一段讲解', 'error'); return }
    update({ segments: draft.segments.filter((_, j) => j !== i) })
  }

  // 收听记录
  const loadRecords = useCallback(async () => {
    setRecordsLoading(true)
    try { const r = await api.records(); setRecords(r.items || []) } catch { /* ignore */ }
    finally { setRecordsLoading(false) }
  }, [])
  useEffect(() => {
    if (tab !== 'records') return
    loadRecords()
    const t = setInterval(loadRecords, 5000)
    return () => clearInterval(t)
  }, [tab, loadRecords])

  const filteredList = useMemo(() => {
    const kw = search.trim().toLowerCase()
    if (!kw) return list
    return list.filter((c) => [c.name, c.pinyin, c.latin, c.tagline].join(' ').toLowerCase().includes(kw))
  }, [list, search])

  const filteredRecords = useMemo(() => {
    const kw = recordFilter.trim().toLowerCase()
    if (!kw) return records
    return records.filter((r) => [r.deviceId, r.caseName, r.segmentTitle, r.device?.model].join(' ').toLowerCase().includes(kw))
  }, [records, recordFilter])

  const recordStats = useMemo(() => {
    const devices = new Set(records.map((r) => r.deviceId))
    const checkins = records.filter((r) => r.type === 'checkin').length
    const listens = records.filter((r) => r.type === 'listen' && (r.action === 'ended' || r.action === 'progress' || r.action === 'play')).length
    return { total: records.length, devices: devices.size, checkins, listens }
  }, [records])

  const effectiveAnchors = draft ? anchorsForCase(draft) : []

  return (
    <div className="paper-bg" style={{ minHeight: '100dvh' }}>
      <header className="site-header">
        <div className="container inner">
          <button className="brand" onClick={() => go('/')} style={{ textAlign: 'left' }}>
            <span className="brand-mark">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 20A7 7 0 0 1 4 13c0-6 7-9 16-9 0 9-3 16-9 16z" /><path d="M4 20c4-6 8-8 12-10" /></svg>
            </span>
            <div className="brand-text">
              <div className="brand-title">讲解员维护台</div>
              <div className="brand-sub">展柜模型 · 讲解重录 · 收听记录</div>
            </div>
          </button>
          <div className="header-spacer" />
          <span className="device-pill" style={{ display: 'inline-flex' }}>
            <span className="dev-id">{shortDeviceId()}</span>
            <span>维护终端 · {device.model}</span>
          </span>
          <button className="btn btn-ghost btn-sm" onClick={() => go('/')}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M12 19l-7-7 7-7" /></svg>
            参观者端
          </button>
        </div>
      </header>

      <div className="container admin-topbar">
        <div className="admin-tabs">
          <button className={`admin-tab ${tab === 'cases' ? 'active' : ''}`} onClick={() => setTab('cases')}>展柜维护</button>
          <button className={`admin-tab ${tab === 'records' ? 'active' : ''}`} onClick={() => setTab('records')}>收听记录</button>
        </div>
        <div className="header-spacer" />
        <span className="sync-status"><span className="sync-dot" />模拟服务在线 · 参观者端 6 秒自动同步 · {syncAt}</span>
      </div>

      <main className="container">
        {tab === 'cases' ? (
          <div className="admin-layout">
            {/* 左：展柜列表 */}
            <aside className="admin-side">
              <div className="search-box" style={{ flex: 'none' }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></svg>
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="搜索展柜…" aria-label="搜索展柜" />
              </div>
              <div className="admin-card-list">
                <div className="acl-head">
                  <span>全部展柜（{list.length}）</span>
                  {listLoading && <span className="spinner dark" style={{ width: 15, height: 15, borderWidth: 2 }} />}
                </div>
                <div className="acl-scroll">
                  {filteredList.map((c) => (
                    <button key={c.id} className={`acl-item ${selectedId === c.id ? 'active' : ''}`} onClick={() => selectCase(c.id)}>
                      <span className="acl-glyph" style={{ background: toneBackground(c.coverTone) }}><HerbGlyph kind={c.modelKind} /></span>
                      <span className="acl-info">
                        <span className="acl-name">{c.name} <span className="acl-ver">v{c.version}</span></span>
                        <span className="acl-meta">{meta?.halls.find((h) => h.id === c.hallId)?.shortName} · {c.segCount} 段{c.modelUrl ? ' · 自定义GLB' : ''}</span>
                      </span>
                    </button>
                  ))}
                  {!listLoading && filteredList.length === 0 && <div style={{ padding: 24, textAlign: 'center', color: 'var(--ink-faint)', fontSize: 13 }}>无匹配展柜</div>}
                </div>
              </div>
            </aside>

            {/* 右：编辑器 */}
            <section className="admin-main">
              {!draft ? (
                <div className="panel"><div className="panel-body" style={{ textAlign: 'center', padding: '70px 24px', color: 'var(--ink-faint)' }}>
                  <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ margin: '0 auto 14px', opacity: .5 }}><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" /><path d="M3.3 7L12 12l8.7-5M12 22V12" /></svg>
                  从左侧选择一个展柜，即可更换三维模型、重录分段讲解并绑定标注点。
                </div></div>
              ) : (
                <>
                  {/* 基本信息 */}
                  <div className="panel">
                    <div className="panel-head">
                      <h2>{draft.name} · 展柜维护</h2>
                      <span className="ph-sub">{draft.id} · 当前版本 v{draft.version} · 更新于 {new Date(draft.updatedAt).toLocaleString('zh-CN', { hour12: false })}</span>
                    </div>
                    <div className="panel-body">
                      <div className="form-grid">
                        <div className="field"><label>药材名称 <span className="req">*</span></label><input type="text" value={draft.name} onChange={(e) => update({ name: e.target.value })} /></div>
                        <div className="field"><label>拼音</label><input type="text" value={draft.pinyin} onChange={(e) => update({ pinyin: e.target.value })} /></div>
                        <div className="field"><label>拉丁名</label><input type="text" value={draft.latin} onChange={(e) => update({ latin: e.target.value })} /></div>
                        <div className="field"><label>典籍出处</label><input type="text" value={draft.dynasty} onChange={(e) => update({ dynasty: e.target.value })} /></div>
                        <div className="field full"><label>一句话标签</label><input type="text" value={draft.tagline} onChange={(e) => update({ tagline: e.target.value })} /></div>
                        <div className="field full"><label>展馆卡片摘要</label><textarea value={draft.summary} onChange={(e) => update({ summary: e.target.value })} /></div>
                        <div className="field"><label>性味</label><input type="text" value={draft.nature} onChange={(e) => update({ nature: e.target.value })} /></div>
                        <div className="field"><label>归经</label><input type="text" value={draft.meridian} onChange={(e) => update({ meridian: e.target.value })} /></div>
                        <div className="field full"><label>功效（用、逗号分隔）</label><input type="text" value={(draft.effects || []).join('、')} onChange={(e) => update({ effects: e.target.value.split(/[、,，]/).map((s) => s.trim()).filter(Boolean) })} /></div>
                        <div className="field full"><label>详情介绍</label><textarea rows={4} value={draft.description} onChange={(e) => update({ description: e.target.value })} /></div>
                      </div>
                    </div>
                  </div>

                  {/* 模型 */}
                  <div className="panel">
                    <div className="panel-head"><h2>三维药材模型</h2><span className="ph-sub">选择内置程序化模型，或上传 .glb 模型文件（支持分块续传）</span></div>
                    <div className="panel-body">
                      <div className="model-layout">
                        <MiniModel caseData={draft} />
                        <div>
                          <div className="model-picker">
                            {MODEL_KINDS.map((k) => (
                              <button key={k} type="button" className={`model-option ${!draft.modelUrl && draft.modelKind === k ? 'active' : ''}`}
                                onClick={() => update({ modelKind: k, modelUrl: null })} title={modelLabel(k)}>
                                <HerbGlyph kind={k} />
                                <span>{modelLabel(k)}</span>
                              </button>
                            ))}
                          </div>
                          <div className="model-upload-row">
                            <div style={{ flex: '1 1 320px', minWidth: 260 }}>
                              <ChunkedUpload kind="model" accept=".glb,model/gltf-binary" buttonLabel="上传自定义 GLB 模型"
                                onUploaded={(r) => { update({ modelUrl: r.url }); toast('模型上传完成，预览已切换') }} />
                            </div>
                            <div className="model-current" style={{ flex: '1 1 220px' }}>
                              当前：{draft.modelUrl
                                ? <><code>{draft.modelUrl}</code>（自定义模型，标注点使用通用锚点，可在下方分段中重新绑定）</>
                                : <>内置模型 <code>{PRESETS[draft.modelKind]?.label || draft.modelKind}</code>，含 {effectiveAnchors.length} 个标注点</>}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 分段讲解 */}
                  <div className="panel">
                    <div className="panel-head">
                      <h2>分段讲解与标注绑定</h2>
                      <span className="ph-sub">每段对应模型上一个标注点；播放时标注点亮起并跟随进度</span>
                      <span style={{ flex: 1 }} />
                      <button className="btn btn-ghost btn-sm" onClick={addSegment}>＋ 新增分段</button>
                    </div>
                    <div className="panel-body">
                      <div className="seg-editor-list">
                        {draft.segments.map((s, i) => (
                          <div key={s.id} className="seg-editor">
                            <div className="seg-editor-head">
                              <span className="seg-num">{i + 1}</span>
                              <input className="seg-title" value={s.title} onChange={(e) => updateSeg(i, { title: e.target.value })} aria-label="分段标题" />
                              <select value={s.annotationId} onChange={(e) => updateSeg(i, { annotationId: e.target.value })} style={{ padding: '6px 10px', borderRadius: 8, border: '1.5px solid var(--line)', background: '#fffdf7', fontSize: 13, maxWidth: 200 }}>
                                <option value="">未绑定（按顺序对应）</option>
                                {effectiveAnchors.map((a) => <option key={a.id} value={a.id}>标注：{a.label}</option>)}
                              </select>
                              <input type="number" min="0" step="0.1" value={s.duration || ''} placeholder="时长(秒)"
                                onChange={(e) => updateSeg(i, { duration: Number(e.target.value) || 0 })}
                                style={{ width: 92, padding: '6px 9px', borderRadius: 8, border: '1.5px solid var(--line)', fontSize: 13 }} aria-label="分段时长" />
                              <button className="btn btn-ghost btn-sm" onClick={() => removeSegment(i)} title="删除该段">删除</button>
                            </div>
                            <div className="seg-editor-body">
                              <div className="field">
                                <label>讲解词（参观者端以字幕展示）</label>
                                <textarea rows={2} value={s.script} onChange={(e) => updateSeg(i, { script: e.target.value })} />
                              </div>
                              <AudioUploadField
                                audioUrl={s.audioUrl}
                                segmentTitle={s.title}
                                onUploaded={(url, duration) => updateSeg(i, { audioUrl: url, ...(duration ? { duration: Math.round(duration * 10) / 10 } : {}) })}
                              />
                              {s.audioUrl?.startsWith('/media/seed/') && (
                                <button type="button" className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }}
                                  onClick={() => updateSeg(i, { audioUrl: `/media/seed/${draft.id}-${s.id}.wav` })}>
                                  恢复为内置样例讲解
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* 保存栏 */}
                  <div className="save-bar">
                    <span className={`save-state ${dirty ? 'dirty' : ''}`}>{dirty ? '● 有未保存的修改' : `已与服务端同步（v${draft.version}）`}</span>
                    <span className="spacer" />
                    <button className="btn btn-ghost" onClick={() => go(`/ar/${draft.id}`)}>在参观者端预览</button>
                    <button className="btn btn-primary" disabled={saving || !dirty} onClick={save}>
                      {saving ? <><span className="spinner" />保存中…</> : <>保存并同步到参观者端</>}
                    </button>
                  </div>
                </>
              )}
            </section>
          </div>
        ) : (
          /* ---------------- 收听记录 ---------------- */
          <section style={{ paddingBottom: 60 }}>
            <div className="records-summary">
              <div className="stat-card"><span className="num">{recordStats.total}</span><span className="lbl">行为记录<br />总条数</span></div>
              <div className="stat-card"><span className="num jade">{recordStats.devices}</span><span className="lbl">收听设备<br />（不同手机）</span></div>
              <div className="stat-card"><span className="num gold">{recordStats.checkins}</span><span className="lbl">打卡<br />次数</span></div>
              <div className="stat-card"><span className="num" style={{ color: 'var(--cinnabar-deep)' }}>{recordStats.listens}</span><span className="lbl">分段播放<br />事件</span></div>
            </div>
            <div className="records-toolbar">
              <div className="search-box" style={{ flex: '1 1 260px', maxWidth: 360 }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></svg>
                <input value={recordFilter} onChange={(e) => setRecordFilter(e.target.value)} placeholder="按设备号 / 展柜 / 分段 / 机型筛选…" />
              </div>
              <button className="btn btn-ghost btn-sm" onClick={loadRecords}>{recordsLoading ? '刷新中…' : '立即刷新'}</button>
              <span className="sync-status"><span className="sync-dot" />每 5 秒自动刷新</span>
            </div>
            <div className="records-table-wrap">
              <table className="records">
                <thead>
                  <tr><th>时间</th><th>设备</th><th>展柜</th><th>讲解分段</th><th>类型</th><th>动作 / 进度</th></tr>
                </thead>
                <tbody>
                  {filteredRecords.map((r) => (
                    <tr key={r.id || `${r.serverTs}-${r.deviceId}-${r.segmentId}-${r.action}`}>
                      <td className="mono" style={{ whiteSpace: 'nowrap' }}>{new Date(r.serverTs || r.ts).toLocaleString('zh-CN', { hour12: false })}</td>
                      <td>
                        <div className="mono">{r.deviceId}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--ink-faint)' }}>{r.device?.model || r.device?.ua || '未知机型'}</div>
                      </td>
                      <td style={{ fontWeight: 700 }}>{r.caseName || r.caseId}</td>
                      <td>{r.segmentTitle || '—'}</td>
                      <td><span className={`rec-type ${TYPE_META[r.type]?.cls || 'listen'}`}>{TYPE_META[r.type]?.label || r.type}</span></td>
                      <td>
                        <span>{ACTION_LABEL[r.action] || r.action || '—'}</span>
                        {r.position != null && r.type === 'listen' && (
                          <span className="mono" style={{ color: 'var(--ink-faint)', marginLeft: 8 }}>
                            {Math.round(r.position)}s{r.duration ? ` / ${Math.round(r.duration)}s` : ''}
                          </span>
                        )}
                        {r.note && <div style={{ fontSize: 11.5, color: 'var(--ink-faint)' }}>{r.note}</div>}
                      </td>
                    </tr>
                  ))}
                  {!recordsLoading && filteredRecords.length === 0 && (
                    <tr><td colSpan={6} style={{ textAlign: 'center', padding: 44, color: 'var(--ink-faint)' }}>
                      暂无记录。参观者在 AR 页收听讲解、识别成功打卡后，这里会显示「哪台设备、什么时间、收听了哪一段」。
                    </td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
      <ToastStack toasts={toasts} />
    </div>
  )
}
