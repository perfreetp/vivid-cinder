import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { ChunkUploader, formatBytes, probeAudioDuration } from '../lib/uploader.js'

/**
 * 通用分块上传控件：进度可见 / 可暂停 / 失败后从断点继续 / 可注入一次模拟断网。
 * 通过 ref.uploadFile(file) 也可由外部（如录音完成）触发上传。
 */
export const ChunkedUpload = forwardRef(function ChunkedUpload({
  kind = 'other',
  accept,
  buttonLabel = '选择文件上传',
  onUploaded,
  initialSimulate = false
}, ref) {
  const [ui, setUi] = useState('idle') // idle | uploading | paused | error | done
  const [snap, setSnap] = useState({ percent: 0, loaded: 0, total: 0, chunksDone: 0, chunksTotal: 0 })
  const [errorMsg, setErrorMsg] = useState('')
  const [doneUrl, setDoneUrl] = useState('')
  const [fileName, setFileName] = useState('')
  const [simulate, setSimulate] = useState(initialSimulate)
  const fileInputRef = useRef(null)
  const uploaderRef = useRef(null)
  const simulateRef = useRef(simulate)
  simulateRef.current = simulate

  const runUpload = useCallback(async (file) => {
    setFileName(file.name)
    setErrorMsg(''); setDoneUrl('')
    const uploader = new ChunkUploader(file, {
      kind,
      onProgress: (s) => setSnap(s),
      onState: (st) => {
        if (st.state === 'uploading') setUi('uploading')
        else if (st.state === 'paused') setUi('paused')
        else if (st.state === 'error') { setUi('error'); setErrorMsg(st.error || '上传中断') }
        else if (st.state === 'done') setUi('done')
      },
      armSimulateFailure: simulateRef.current
    })
    uploaderRef.current = uploader
    setUi('uploading')
    try {
      const result = await uploader.start()
      let duration = 0
      if (kind === 'audio') duration = await probeAudioDuration(file)
      setDoneUrl(result.url)
      onUploaded?.({ ...result, duration, file })
    } catch (err) {
      // 错误状态已由 onState 写入；兜底
      setUi((u) => (u === 'done' ? u : 'error'))
      setErrorMsg(err.message || '上传失败')
    }
  }, [kind, onUploaded])

  useImperativeHandle(ref, () => ({
    uploadFile: (file) => runUpload(file),
    reset: () => { setUi('idle'); setSnap({ percent: 0, loaded: 0, total: 0, chunksDone: 0, chunksTotal: 0 }); setErrorMsg(''); setDoneUrl(''); setFileName('') }
  }), [runUpload])

  useEffect(() => () => { uploaderRef.current?.pause() }, [])

  const onPick = (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) runUpload(file)
  }
  const resume = () => {
    if (!uploaderRef.current) return
    setErrorMsg(''); setUi('uploading')
    uploaderRef.current.start().catch((err) => { setUi('error'); setErrorMsg(err.message) })
  }
  const pause = () => uploaderRef.current?.pause()

  const widgetClass = `upload-widget ${ui === 'uploading' ? 'uploading' : ui === 'done' ? 'done' : ui === 'error' ? 'error' : ''}`

  return (
    <div className={widgetClass}>
      <div className="uw-actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => fileInputRef.current?.click()} disabled={ui === 'uploading'}>
          {ui === 'uploading' ? <span className="spinner dark" /> : (
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="M17 8l-5-5-5 5" /><path d="M12 3v12" /></svg>
          )}
          {buttonLabel}
        </button>
        <input ref={fileInputRef} type="file" accept={accept} hidden onChange={onPick} />
        {ui === 'uploading' && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={pause}>暂停</button>
        )}
        {ui === 'error' && (
          <button type="button" className="btn btn-primary btn-sm" onClick={resume}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M23 4v6h-6" /><path d="M1 20v-6h6" /><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" /></svg>
            从断点继续
          </button>
        )}
        <label className="uw-sim" title="勾选后，下一个分块将被服务端模拟为网络失败，用于演示断点续传">
          <input type="checkbox" checked={simulate} onChange={(e) => setSimulate(e.target.checked)} disabled={ui === 'uploading'} />
          模拟一次网络中断
        </label>
      </div>

      {fileName && (
        <div className="uw-file">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /></svg>
          <span className="uw-name">{fileName}</span>
          <span className="uw-size">{formatBytes(snap.total)}</span>
        </div>
      )}

      {(ui === 'uploading' || ui === 'paused' || ui === 'error') && (
        <>
          <div className={`uw-progress ${ui === 'error' ? 'error' : ''}`}><i style={{ width: `${snap.percent}%` }} /></div>
          <div className="uw-meta">
            <span>分块 <b>{snap.chunksDone}/{snap.chunksTotal || '?'}</b> · 已传 <b>{snap.percent}%</b></span>
            <span>{formatBytes(snap.loaded)} / {formatBytes(snap.total)}</span>
          </div>
        </>
      )}

      {ui === 'paused' && <div className="uw-error-msg" style={{ color: 'var(--gold-deep,#8a6428)' }}>⏸ 已暂停，断点保存在服务端，可随时继续</div>}
      {ui === 'error' && <div className="uw-error-msg">⚠ {errorMsg} —— 已保留 {snap.chunksDone}/{snap.chunksTotal} 个分块，点击「从断点继续」</div>}
      {ui === 'done' && (
        <div className="uw-done-msg">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
          上传完成，已合并为 {doneUrl}
        </div>
      )}
    </div>
  )
})

/** 讲解音频字段：当前音频试听 + 麦克风重录 + 文件分块上传（带续传） */
export default function AudioUploadField({ audioUrl, segmentTitle, onUploaded }) {
  const uploadRef = useRef(null)
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const recorderRef = useRef(null)
  const chunksRef = useRef([])
  const streamRef = useRef(null)
  const timerRef = useRef(null)

  useEffect(() => () => {
    clearInterval(timerRef.current)
    streamRef.current?.getTracks().forEach((t) => t.stop())
  }, [])

  const stopRecording = useCallback(() => {
    try { recorderRef.current?.stop() } catch { /* ignore */ }
  }, [])

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported?.(m)) || ''
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
      recorderRef.current = rec
      chunksRef.current = []
      rec.ondataavailable = (e) => { if (e.data.size) chunksRef.current.push(e.data) }
      rec.onstop = () => {
        const type = rec.mimeType || 'audio/webm'
        const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm'
        const blob = new Blob(chunksRef.current, { type })
        const file = new File([blob], `讲解-${segmentTitle || 'segment'}-${Date.now()}.${ext}`, { type })
        stream.getTracks().forEach((t) => t.stop())
        setRecording(false)
        clearInterval(timerRef.current)
        uploadRef.current?.uploadFile(file)
      }
      rec.start(250)
      setRecording(true); setSeconds(0)
      timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000)
    } catch (err) {
      alert('无法访问麦克风：' + (err.message || err) + '。可改用「上传音频文件」。')
    }
  }

  return (
    <div className="seg-audio-box">
      <div className="seg-audio-current">
        <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ink-soft)', flex: 'none' }}>当前讲解：</span>
        {audioUrl
          ? <audio key={audioUrl} src={audioUrl} controls preload="metadata" />
          : <span style={{ fontSize: 12.5, color: 'var(--danger)' }}>尚未设置音频</span>}
      </div>
      <div className="audio-actions">
        {recording ? (
          <>
            <button type="button" className="btn rec-btn recording btn-sm" onClick={stopRecording}>
              <span className="spinner" style={{ width: 12, height: 12, borderWidth: 2 }} />
              停止并上传
            </button>
            <span className="rec-timer">{String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}</span>
            <span style={{ fontSize: 12, color: 'var(--danger)', fontWeight: 700 }}>● 正在录制…</span>
          </>
        ) : (
          <button type="button" className="btn btn-jade btn-sm" onClick={startRecording}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><path d="M12 19v4M8 23h8" /></svg>
            录制本段讲解
          </button>
        )}
      </div>
      <ChunkedUpload
        ref={uploadRef}
        kind="audio"
        accept="audio/*"
        buttonLabel="或上传音频文件（MP3/WAV/M4A/WebM）"
        onUploaded={(r) => onUploaded?.(r.url, r.duration)}
      />
    </div>
  )
}
