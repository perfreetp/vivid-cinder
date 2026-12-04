import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, tracker, device, loadViewState, saveViewState } from '../lib/client.js'
import { go } from '../lib/router.js'
import { ARScene } from '../three/ARScene.js'
import { anchorsForCase } from '../three/herbModels.js'
import HerbGlyph from './HerbGlyph.jsx'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
function fmtTime(s) {
  if (!Number.isFinite(s) || s < 0) return '00:00'
  const m = Math.floor(s / 60), ss = Math.floor(s % 60)
  return `${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
}

function ArIcon({ name, size = 20 }) {
  const paths = {
    back: <path d="M19 12H5M12 19l-7-7 7-7" />,
    refresh: <><path d="M23 4v6h-6" /><path d="M1 20v-6h6" /><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" /></>,
    play: <path d="M6 4l14 8-14 8V4z" fill="currentColor" stroke="none" />,
    pause: <><rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none" /><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none" /></>,
    alert: <><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><path d="M12 9v4M12 17h.01" /></>,
    chevron: <path d="M6 9l6 6 6-6" />,
    camera: <><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" /><circle cx="12" cy="13" r="4" /></>,
    check: <path d="M20 6L9 17l-5-5" />,
    signal: <><path d="M2 20h.01M7 20v-4M12 20v-8M17 20V8M22 20V4" /></>
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
}

/** 无摄像头时的模拟取景画面（博物馆展柜 + 聚光 + 尘埃） */
function SimulatedBackdrop() {
  const dust = useMemo(() => Array.from({ length: 14 }, (_, i) => ({
    left: `${(i * 37) % 100}%`, delay: `${(i * 0.7) % 6}s`, dur: `${7 + (i % 5)}s`, size: 2 + (i % 3)
  })), [])
  return (
    <div className="ar-camera-fallback" aria-hidden="true">
      <div className="fallback-spot" />
      <div className="fallback-cabinet" />
      <div className="fallback-dust">
        {dust.map((d, i) => <span key={i} style={{ left: d.left, width: d.size, height: d.size, animationDelay: d.delay, animationDuration: d.dur }} />)}
      </div>
    </div>
  )
}

function evaluateAngle(angle) {
  if (angle < 14) return { ok: false, reason: '手机与展柜近乎平行，取景中展柜特征不足，识别置信度过低。', tip: '请将手机抬起，与展柜保持 25°–60° 的俯角，并让药材位于取景框中央。' }
  if (angle > 70) return { ok: false, reason: '俯角过大（接近垂直俯拍），展柜标签与模型透视严重变形。', tip: '请稍微放平手机，保持 25°–60° 俯角、正对展柜后再试。' }
  return { ok: true }
}

export default function ARPage({ caseId }) {
  const [caseData, setCaseData] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [scan, setScan] = useState('running') // running | arm | ok | fail
  const [scanProgress, setScanProgress] = useState(0)
  const [scanStage, setScanStage] = useState('')
  const [failInfo, setFailInfo] = useState(null)
  const [angle, setAngle] = useState(40)
  const [camState, setCamState] = useState('requesting') // requesting | on | denied
  const [anchorList, setAnchorList] = useState([])
  const [expanded, setExpanded] = useState(false)
  const [toast, setToast] = useState('')

  const [segIndex, setSegIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [curTime, setCurTime] = useState(0)
  const [segDur, setSegDur] = useState(0)
  const [doneSegs, setDoneSegs] = useState({})

  const hostRef = useRef(null)
  const videoRef = useRef(null)
  const audioRef = useRef(null)
  const cardRef = useRef(null)
  const dockRef = useRef(null)
  const sceneRef = useRef(null)
  const markerRefs = useRef(new Map())
  const ringRefs = useRef(new Map())
  const progressRef = useRef(0)
  const activeAnchorRef = useRef('')
  const angleRef = useRef(angle)
  const scanToken = useRef(0)
  const modelLoadedRef = useRef(false)
  const lastReportRef = useRef(0)
  const pendingSeekRef = useRef(null)
  const restoreRef = useRef(null)
  const toastTimer = useRef(null)
  const caseRef = useRef(null)
  angleRef.current = angle
  caseRef.current = caseData

  const segments = caseData?.segments || []

  const showToast = useCallback((msg) => {
    setToast(msg)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(''), 2600)
  }, [])

  // ---------- 拉取展柜详情 + 恢复设备进度 ----------
  useEffect(() => {
    let alive = true
    setCaseData(null); setLoadError(''); setScan('running'); setScanProgress(0); setFailInfo(null)
    modelLoadedRef.current = false
    api.caseDetail(caseId).then(async (c) => {
      if (!alive) return
      setCaseData(c)
      setAnchorList(anchorsForCase(c))
      try {
        const p = await api.progress()
        const detail = p.detail?.[caseId]?.segments || {}
        const restoredDone = {}
        let restoreIdx = 0, restorePos = 0, found = false
        c.segments.forEach((s, i) => {
          const st = detail[s.id]
          if (st?.completed) restoredDone[s.id] = true
          else if (st?.maxPos && !found) { restoreIdx = i; restorePos = st.maxPos; found = true }
        })
        setDoneSegs(restoredDone)
        restoreRef.current = { index: restoreIdx, pos: restorePos }
        setSegIndex(restoreIdx)
        setSegDur(c.segments[restoreIdx]?.duration || 0)
      } catch { /* 进度服务不可用时忽略 */ }
    }).catch((err) => { if (alive) setLoadError(err.message || '展柜数据加载失败') })
    return () => { alive = false }
  }, [caseId])

  // ---------- 相机 ----------
  useEffect(() => {
    let stream = null
    let cancelled = false
    async function startCamera() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('no getUserMedia')
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false
        })
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return }
        const v = videoRef.current
        if (v) { v.srcObject = stream; await v.play().catch(() => {}) }
        setCamState('on')
      } catch (err) {
        console.warn('[AR] 相机不可用，使用模拟取景画面：', err?.message)
        if (!cancelled) setCamState('denied')
      }
    }
    startCamera()
    return () => { cancelled = true; stream?.getTracks().forEach((t) => t.stop()) }
  }, [])

  // ---------- 覆盖层 DOM 逐帧投影（直接写样式，避免 60fps React 渲染） ----------
  const updateOverlays = useCallback((data) => {
    for (const pt of data.anchors) {
      const el = markerRefs.current.get(pt.id)
      if (el) {
        el.style.transform = `translate(${pt.x}px, ${pt.y}px) translate(-50%, -50%)`
        el.style.opacity = pt.visible ? '1' : '0'
      }
      const ring = ringRefs.current.get(pt.id)
      if (ring) {
        const C = 2 * Math.PI * 15.5
        const active = pt.id === activeAnchorRef.current
        ring.style.strokeDasharray = `${C}`
        ring.style.strokeDashoffset = `${C * (1 - (active ? progressRef.current : 0))}`
        ring.style.opacity = active ? '1' : '0'
      }
    }
    const card = cardRef.current
    if (card && data.center) {
      const cw = card.offsetWidth || 300
      const ch = card.offsetHeight || 180
      const w = data.width, h = data.height
      const dockH = dockRef.current?.offsetHeight || 150
      const cx = clamp(data.center.x, cw / 2 + 10, w - cw / 2 - 10)
      const minY = 74
      const maxY = h - dockH - ch - 8
      let y = data.top.y - ch - 16
      if (y < minY) y = data.center.y + 44
      y = clamp(y, minY, Math.max(minY, maxY))
      card.style.transform = `translate3d(${cx - cw / 2}px, ${y}px, 0)`
    }
  }, [])

  // ---------- Three 场景（挂载一次） ----------
  useEffect(() => {
    if (!hostRef.current) return
    const scene = new ARScene(hostRef.current, {
      onFrame: updateOverlays,
      autoRotate: true,
      onViewChange: (v) => { if (caseRef.current) saveViewState(caseRef.current.id, { view: v }) }
    })
    sceneRef.current = scene
    if (typeof window !== 'undefined') window.__arScene = scene
    return () => { scene.dispose(); sceneRef.current = null; if (typeof window !== 'undefined') window.__arScene = null }
  }, [updateOverlays])

  // ---------- 识别流程 ----------
  const runRecognition = useCallback(async () => {
    const c = caseRef.current
    if (!c) return
    const token = ++scanToken.current
    setScan('running'); setScanProgress(6); setFailInfo(null); setScanStage('正在唤醒相机与识别引擎…')
    await sleep(420); if (token !== scanToken.current) return
    setScanProgress(36); setScanStage('提取展柜轮廓与药材特征…')
    await sleep(680); if (token !== scanToken.current) return
    setScanProgress(70); setScanStage('与三维药材模型库匹配…')
    await sleep(720); if (token !== scanToken.current) return
    const q = evaluateAngle(angleRef.current)
    setScanProgress(94); setScanStage(q.ok ? '置信度 97% · 模型匹配成功' : '置信度过低 · 无法确定展柜')
    await sleep(420); if (token !== scanToken.current) return
    if (!q.ok) {
      setScan('fail'); setFailInfo(q)
      tracker.track({ type: 'recognize', caseId: c.id, action: 'recognize_fail', note: `angle=${angleRef.current}` })
      return
    }
    setScanProgress(100)
    if (!modelLoadedRef.current) {
      setScanStage('正在加载三维药材模型…')
      try {
        const res = await sceneRef.current?.loadCase(c)
        if (token !== scanToken.current) return
        setAnchorList(res?.usedFallback ? anchorsForCase({ ...c, modelUrl: null }) : anchorsForCase(c))
        const saved = loadViewState(c.id)
        if (saved?.view) sceneRef.current?.setView(saved.view)
        modelLoadedRef.current = true
      } catch (err) {
        console.error(err)
        showToast('模型加载异常，已切换为内置模型')
        const res = await sceneRef.current?.loadCase({ ...c, modelUrl: null })
        setAnchorList(anchorsForCase({ ...c, modelUrl: null }))
        modelLoadedRef.current = true
      }
    }
    setScan('ok')
    tracker.track({ type: 'checkin', caseId: c.id, action: 'checkin', device: device.model })
    tracker.track({ type: 'recognize', caseId: c.id, action: 'recognize_success', note: `angle=${angleRef.current},device=${device.model}` })
    showToast(`识别成功 · ${c.name}模型已加载`)
  }, [showToast])

  // 详情到达后自动开始首次识别
  useEffect(() => {
    if (caseData && scan === 'running' && scanProgress === 0) {
      runRecognition()
    }
    // 仅在 caseData 首次到达时触发
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caseData])

  // 维护端同步：讲解员在维护台改了本展柜（换模型/重录/文案）后，AR 页自动热更新
  const lastSyncRef = useRef(Date.now())
  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const s = await api.sync(lastSyncRef.current - 5000)
        lastSyncRef.current = s.serverTime
        if (s.changes?.some((ch) => ch.id === caseId)) {
          const fresh = await api.caseDetail(caseId)
          const old = caseRef.current
          setCaseData(fresh)
          if (fresh.modelKind !== old?.modelKind || fresh.modelUrl !== old?.modelUrl) {
            const res = await sceneRef.current?.loadCase(fresh)
            setAnchorList(res?.usedFallback ? anchorsForCase({ ...fresh, modelUrl: null }) : anchorsForCase(fresh))
          } else {
            setAnchorList(anchorsForCase(fresh))
          }
          showToast('讲解员已更新本展柜（模型 / 讲解）')
        }
      } catch { /* 服务未就绪时静默 */ }
    }, 7000)
    return () => clearInterval(timer)
  }, [caseId, showToast])

  // 初始化音频 src（恢复段，并把上次收听位置作为起始 seek）
  useEffect(() => {
    const audio = audioRef.current
    const c = caseRef.current
    if (audio && c && segments[segIndex]) {
      audio.src = segments[segIndex].audioUrl
      audio.preload = 'metadata'
      setSegDur(segments[segIndex].duration || 0)
      if (restoreRef.current?.pos) pendingSeekRef.current = restoreRef.current.pos
      restoreRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caseData])

  // ---------- 分段 ↔ 标注点映射（模型切换后锚点可能不同，按序兜底） ----------
  const segAnchorId = useCallback((seg, i) => {
    if (anchorList.some((a) => a.id === seg.annotationId)) return seg.annotationId
    return anchorList[i % Math.max(1, anchorList.length)]?.id || ''
  }, [anchorList])

  const anchorToSeg = useMemo(() => {
    const m = new Map()
    segments.forEach((s, i) => { const id = segAnchorId(s, i); if (id && !m.has(id)) m.set(id, i) })
    return m
  }, [segments, segAnchorId])

  const activeAnchorId = segments[segIndex] ? segAnchorId(segments[segIndex], segIndex) : ''
  useEffect(() => {
    activeAnchorRef.current = activeAnchorId
    sceneRef.current?.setActiveAnchor(activeAnchorId)
  }, [activeAnchorId])

  // ---------- 播放控制 ----------
  const report = useCallback((action, extra = {}) => {
    const seg = segments[segIndex]
    if (!seg || !caseData) return
    tracker.track({
      type: 'listen', caseId: caseData.id, segmentId: seg.id, action,
      position: Number(audioRef.current?.currentTime || curTime) || 0,
      duration: Number(audioRef.current?.duration || segDur || seg.duration) || 0,
      ...extra
    })
  }, [segments, segIndex, caseData, segDur, curTime])

  const playSegment = useCallback((i, seekPos = null) => {
    const c = caseRef.current
    const audio = audioRef.current
    const seg = segments[i]
    if (!c || !seg || !audio) return
    setSegIndex(i)
    setCurTime(0); progressRef.current = 0
    pendingSeekRef.current = seekPos
    audio.src = seg.audioUrl
    audio.currentTime = 0
    audio.play().then(() => setPlaying(true)).catch(() => { setPlaying(false); showToast('音频播放被浏览器拦截，请点击播放按钮') })
    tracker.track({ type: 'listen', caseId: c.id, segmentId: seg.id, action: 'play', position: 0, duration: seg.duration })
    lastReportRef.current = Date.now()
  }, [segments, showToast])

  const togglePlay = useCallback(() => {
    const audio = audioRef.current
    if (!audio || !caseData) return
    if (!audio.src) { playSegment(segIndex); return }
    if (audio.paused) {
      audio.play().then(() => setPlaying(true)).catch(() => showToast('无法播放音频'))
    } else {
      audio.pause()
    }
  }, [audioRef, caseData, segIndex, playSegment, showToast])

  const onTimeUpdate = () => {
    const audio = audioRef.current
    if (!audio) return
    const t = audio.currentTime || 0
    const d = audio.duration || segDur || segments[segIndex]?.duration || 0
    setCurTime(t)
    progressRef.current = d ? clamp(t / d, 0, 1) : 0
    const now = Date.now()
    if (now - lastReportRef.current > 2000) {
      lastReportRef.current = now
      report('progress')
    }
  }
  const onLoadedMeta = () => {
    const audio = audioRef.current
    if (!audio) return
    if (Number.isFinite(audio.duration) && audio.duration > 0) setSegDur(audio.duration)
    if (pendingSeekRef.current != null) {
      try { audio.currentTime = Math.min(pendingSeekRef.current, (audio.duration || 999) - 0.2) } catch { /* ignore */ }
      pendingSeekRef.current = null
    }
  }
  const onEnded = () => {
    const seg = segments[segIndex]
    if (seg) {
      setDoneSegs((prev) => ({ ...prev, [seg.id]: true }))
      tracker.track({ type: 'listen', caseId: caseData?.id, segmentId: seg.id, action: 'ended', position: seg.duration || segDur, duration: seg.duration || segDur })
    }
    progressRef.current = 1
    if (segIndex < segments.length - 1) {
      playSegment(segIndex + 1)
    } else {
      setPlaying(false); setCurTime(segDur || segments[segIndex]?.duration || 0)
      showToast('本展柜讲解已全部播放完成')
      tracker.flush()
    }
  }
  const onPause = () => {
    const audio = audioRef.current
    if (audio?.ended) return
    setPlaying(false)
    report('pause')
  }

  // 统一时间轴
  const offsets = useMemo(() => {
    let t = 0
    return segments.map((s) => { const o = t; t += s.duration || 0; return o })
  }, [segments])
  const totalDur = offsets.length ? offsets[offsets.length - 1] + (segments[segments.length - 1]?.duration || 0) : 0
  const overallTime = offsets[segIndex] + Math.min(curTime, segDur || segments[segIndex]?.duration || 0)
  const overallPct = totalDur ? clamp((overallTime / totalDur) * 100, 0, 100) : 0

  const seekOverall = (e) => {
    const track = e.currentTarget
    const rect = track.getBoundingClientRect()
    const ratio = clamp((e.clientX - rect.left) / rect.width, 0, 1)
    const t = ratio * totalDur
    let idx = segments.length - 1
    for (let i = 0; i < segments.length; i++) {
      const d = segments[i].duration || 0
      if (t < offsets[i] + d || i === segments.length - 1) { idx = i; break }
    }
    const local = clamp(t - offsets[idx], 0, segments[idx].duration || 0)
    playSegment(idx, local)
  }

  const onMarkerClick = (anchorId) => {
    const idx = anchorToSeg.get(anchorId)
    if (idx != null) { playSegment(idx); showToast(`跳转到分段：${segments[idx].title}`) }
  }

  // 卸载：停音频、上报、释放
  useEffect(() => () => {
    audioRef.current?.pause()
    tracker.flush()
    clearTimeout(toastTimer.current)
  }, [])

  // 保存视图（拖拽结束也由 ARScene 回调；这里额外在离开时保存当前相机）
  useEffect(() => () => {
    const v = sceneRef.current?.getView()
    if (v && caseId) saveViewState(caseId, { view: v })
  }, [caseId])

  if (loadError) {
    return (
      <div className="paper-bg" style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: 24 }}>
        <div className="panel" style={{ maxWidth: 420, padding: 28, textAlign: 'center' }}>
          <div className="fail-icon" style={{ margin: '0 auto 12px' }}><ArIcon name="alert" size={28} /></div>
          <h2 style={{ fontSize: 20, marginBottom: 8 }}>展柜数据加载失败</h2>
          <p style={{ color: 'var(--ink-faint)', fontSize: 14, marginBottom: 18 }}>{loadError}（请确认本地模拟服务已启动）</p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
            <button className="btn btn-ghost" onClick={() => go('/')}>返回展馆</button>
            <button className="btn btn-primary" onClick={() => location.reload()}>重新加载</button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="ar-root">
      <video ref={videoRef} className="ar-camera" playsInline muted autoPlay />
      {camState !== 'on' && <SimulatedBackdrop />}
      <div className="ar-canvas-host" ref={hostRef} />
      <span className="camera-badge">{camState === 'on' ? '● 相机画面' : '未检测到摄像头 · 模拟取景画面'}</span>

      {/* 3D 锚点的屏幕投影按钮 */}
      <div className="marker-layer">
        {anchorList.map((a) => (
          <div
            key={a.id}
            ref={(el) => { if (el) markerRefs.current.set(a.id, el); else markerRefs.current.delete(a.id) }}
            className={`anchor-marker ${activeAnchorId === a.id && scan === 'ok' ? 'active' : ''}`}
            style={{ opacity: 0 }}
          >
            <button className="anchor-dot" aria-label={`标注点 ${a.label}`} onClick={() => onMarkerClick(a.id)}>
              <svg className="anchor-progress-ring" viewBox="0 0 36 36" ref={(el) => { if (el) ringRefs.current.set(a.id, el) }}>
                <circle cx="18" cy="18" r="15.5" />
              </svg>
            </button>
            <span className="anchor-label">{a.label}</span>
          </div>
        ))}
      </div>

      {/* 跟随模型的标签信息卡 */}
      {caseData && (
        <div ref={cardRef} className={`ar-info-card ${expanded ? 'expanded' : ''}`}>
          <div className="ic-head" onClick={() => setExpanded((v) => !v)} role="button" tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter') setExpanded((v) => !v) }}>
            <div className="ic-title-row">
              <span className="ic-name">{caseData.name}</span>
              <span className="seal seal-sm ic-seal">本草</span>
            </div>
            <div className="ic-pinyin">{caseData.pinyin} · {caseData.latin}</div>
            <div className="ic-tagline">{caseData.tagline}</div>
            <div className="ic-summary">{caseData.summary}</div>
            <button className="ic-toggle" onClick={(e) => { e.stopPropagation(); setExpanded((v) => !v) }}>
              {expanded ? '收起详情' : '详情：性味归经 · 功效'} <ArIcon name="chevron" size={15} />
            </button>
          </div>
          {expanded && (
            <div className="ic-detail">
              <dl className="ic-nature"><dt>性味</dt><dd>{caseData.nature}</dd></dl>
              <dl className="ic-nature"><dt>归经</dt><dd>{caseData.meridian}</dd></dl>
              <div className="ic-effects">{(caseData.effects || []).map((ef) => <span key={ef} className="tag">{ef}</span>)}</div>
              <div className="ic-desc">{caseData.description}</div>
            </div>
          )}
        </div>
      )}

      {/* 顶栏 */}
      <div className="ar-topbar">
        <button className="ar-icon-btn" aria-label="返回展馆" onClick={() => go('/')}><ArIcon name="back" /></button>
        <div className="ar-title">
          <div className="at-name">{caseData?.name || 'AR 识药'}<span style={{ fontSize: 11, color: 'var(--gold-light)', fontWeight: 600 }}>{caseData?.dynasty}</span></div>
          <div className="at-sub">{device.model} · 设备 {device.id.slice(-6)}</div>
        </div>
        <div className="ar-top-actions">
          {scan === 'ok' && (
            <button className="ar-icon-btn" aria-label="重新识别" title="重新识别（保留当前位置）" onClick={() => setScan('arm')}>
              <ArIcon name="refresh" size={19} />
            </button>
          )}
        </div>
      </div>

      {/* 识别 / 角度校准 / 失败重试 遮罩 */}
      {scan !== 'ok' && (
        <div className="scan-layer">
          {scan === 'fail' && failInfo ? (
            <div className="fail-card" role="alert">
              <div className="fail-icon"><ArIcon name="alert" size={30} /></div>
              <h3>识别失败，请换个角度重试</h3>
              <p className="fail-reason">{failInfo.reason}</p>
              <ul className="fail-tips">
                <li>📷 让药材展柜完整出现在取景框中央，避免反光与遮挡</li>
                <li>📐 调整手机俯仰角度至 25°–60°，保持画面清晰</li>
                <li>📱 不同机型摄像头与陀螺仪灵敏度不同，可小幅移动后重新对准</li>
              </ul>
              <div className="fail-keep"><ArIcon name="check" size={14} />已保留上次的模型视角、分段与播放位置</div>
              <div className="fail-actions">
                <button className="btn btn-ghost btn-dark" onClick={() => go('/')}>返回展馆</button>
                <button className="btn btn-primary" onClick={() => setScan('arm')}>调整角度重试</button>
              </div>
            </div>
          ) : (
            <>
              <div className="scan-frame">
                <span className="scan-corner tl" /><span className="scan-corner tr" />
                <span className="scan-corner bl" /><span className="scan-corner br" />
                <span className="scan-line" />
                <span className="scan-reticle-center" />
              </div>
              <div className="scan-status">
                <h3>{scan === 'arm' ? '对准药材展柜' : '正在识别药材…'}</h3>
                <p>{scan === 'arm' ? '拖动下方滑块模拟/校准摆放角度，然后开始识别' : scanStage}</p>
                {scan === 'running' && (
                  <>
                    <div className="scan-progress"><i style={{ width: `${scanProgress}%` }} /></div>
                    <div className="scan-stage">{scanStage}</div>
                  </>
                )}
              </div>
              <div className="angle-panel">
                <div className="angle-row">
                  <ArIcon name="signal" size={16} />
                  <span>摆放角度</span>
                  <input
                    className="angle-slider" type="range" min="0" max="90" value={angle}
                    onChange={(e) => setAngle(Number(e.target.value))}
                    aria-label="模拟手机摆放角度"
                    style={{ background: 'linear-gradient(90deg,#d05a48 0 15.5%,#a9803f 15.5% 31%,#6f9e7e 31% 78%,#a9803f 78% 90%,#d05a48 90% 100%)' }}
                  />
                  <span className="angle-val">{angle}°</span>
                </div>
                <div className="angle-hint">绿色区间 <b>25°–60°</b> 为最佳识别角度 · 演示环境可用滑块模拟不同机型/摆放</div>
              </div>
              <div className="scan-actions">
                <button className="btn btn-ghost btn-dark" onClick={() => go('/')}>返回展馆</button>
                {scan === 'arm' && (
                  <button className="btn btn-primary" onClick={runRecognition}><ArIcon name="camera" size={17} />开始识别</button>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* 底部讲解播放器 */}
      {scan === 'ok' && caseData && segments.length > 0 && (
        <div className="audio-dock" ref={dockRef}>
          <div className="audio-panel">
            <div className="ap-main">
              <button className="ap-play" aria-label={playing ? '暂停' : '播放'} onClick={togglePlay}>
                <ArIcon name={playing ? 'pause' : 'play'} size={22} />
              </button>
              <div className="ap-timeline">
                <div className="ap-chapter-line">
                  <span className="ap-chapter-name">第 {segIndex + 1} 段 · {segments[segIndex]?.title}</span>
                  <span className="ap-time">{fmtTime(curTime)} / {fmtTime(segDur || segments[segIndex]?.duration)}</span>
                </div>
                <div className="timeline-track" onClick={seekOverall} role="slider" aria-label="讲解时间轴" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(overallPct)}>
                  <div className="timeline-segs">
                    {segments.map((s, i) => (
                      <div key={s.id} className={`timeline-seg ${doneSegs[s.id] ? 'done' : ''} ${i === segIndex ? 'current' : ''}`}
                        style={{ width: `${totalDur ? ((s.duration || 0) / totalDur) * 100 : 0}%` }} />
                    ))}
                  </div>
                  <div className="timeline-playhead" style={{ left: `${overallPct}%` }} />
                </div>
              </div>
            </div>
            <div className="ap-script">{segments[segIndex]?.script}</div>
            <div className="ap-chapters">
              {segments.map((s, i) => (
                <button key={s.id} className={`ap-chapter ${i === segIndex ? 'active' : ''} ${doneSegs[s.id] ? 'done' : ''}`} onClick={() => playSegment(i)}>
                  <span className="ch-idx">{doneSegs[s.id] ? <ArIcon name="check" size={11} /> : i + 1}</span>
                  {s.title}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <audio
        ref={audioRef}
        onTimeUpdate={onTimeUpdate}
        onLoadedMetadata={onLoadedMeta}
        onEnded={onEnded}
        onPause={onPause}
        playsInline
        preload="metadata"
      />
      {toast && <div className="ar-toast" role="status">{toast}</div>}
    </div>
  )
}
