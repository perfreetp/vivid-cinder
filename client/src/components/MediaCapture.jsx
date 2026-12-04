import { useEffect, useRef, useState } from 'react';
import { v4 as uuid } from 'uuid';
import { saveMedia, getMedia } from '../lib/records.js';

/**
 * 照片/语音采集：野外无网时直接存 IndexedDB（Blob），
 * 同步阶段由同步引擎先传媒体再传记录，mediaId 本机预生成保证稳定。
 */
export default function MediaCapture({ herbUid, kind, actorId, value, onChange }) {
  const fileRef = useRef(null);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState('');
  const [previewUrl, setPreviewUrl] = useState(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);

  useEffect(() => {
    let url = null;
    let revoked = false;
    (async () => {
      if (!value) return setPreviewUrl(null);
      const local = await getMedia(value);
      if (local) {
        url = URL.createObjectURL(local.blob);
        if (!revoked) setPreviewUrl(url);
      } else if (navigator.onLine) {
        setPreviewUrl(`/api/media/${value}`);
      }
    })();
    return () => { revoked = true; if (url) URL.revokeObjectURL(url); };
  }, [value]);

  async function handleFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const mediaId = uuid();
    await saveMedia(mediaId, file, { kind, herbUid: herbUid || null, mimeType: file.type, actorId, uploaded: false });
    onChange(mediaId);
  }

  async function startRecording() {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (ev) => ev.data.size && chunksRef.current.push(ev.data);
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' });
        if (!blob.size) return;
        const mediaId = uuid();
        await saveMedia(mediaId, blob, { kind: 'voice', herbUid: herbUid || null, mimeType: blob.type, actorId, uploaded: false });
        onChange(mediaId);
      };
      mr.start();
      recorderRef.current = mr;
      setRecording(true);
    } catch (err) {
      setError('无法访问麦克风：' + err.message);
    }
  }

  function stopRecording() {
    recorderRef.current?.stop();
    setRecording(false);
  }

  if (kind === 'photo') {
    return (
      <div>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={handleFile} />
        <div className="row">
          <button type="button" className="secondary small-btn" onClick={() => fileRef.current?.click()}>
            {value ? '重新拍照/选图' : '拍照或选图'}
          </button>
          {value && <button type="button" className="danger small-btn" onClick={() => onChange(null)}>移除照片</button>}
        </div>
        {previewUrl && <img className="thumb" style={{ width: 140, height: 140, marginTop: 8 }} src={previewUrl} alt="药材照片" />}
        {error && <div className="error-text">{error}</div>}
      </div>
    );
  }

  return (
    <div>
      <div className="voice-line">
        {!recording ? (
          <button type="button" className="secondary small-btn" onClick={startRecording}>● 开始录音</button>
        ) : (
          <button type="button" className="danger small-btn" onClick={stopRecording}>■ 停止并保存</button>
        )}
        {recording && <span className="badge conflict">录音中…</span>}
        {value && !recording && (
          <>
            <audio controls src={previewUrl || ''} style={{ maxWidth: 260 }} />
            <button type="button" className="danger small-btn" onClick={() => onChange(null)}>删除语音</button>
          </>
        )}
      </div>
      {error && <div className="error-text">{error}</div>}
    </div>
  );
}
