import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { saveRecord, getRecord, FIELDS, FIELD_LABELS } from '../lib/records.js';
import MediaCapture from '../components/MediaCapture.jsx';

export default function RecordForm({ user }) {
  const { herbUid } = useParams();
  const isEdit = Boolean(herbUid);
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', family: '', genus: '', habitat: '', part: '', photoMediaId: null, voiceMediaId: null });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (isEdit) getRecord(herbUid).then((rec) => { if (rec) setForm({ ...pick(rec) }); });
  }, [herbUid, isEdit]);

  function pick(rec) {
    const out = {};
    for (const f of FIELDS) out[f] = rec[f] ?? (f.endsWith('MediaId') ? null : '');
    return out;
  }

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    if (!form.name.trim()) { setErr('药材名称必填'); return; }
    setSaving(true);
    setErr('');
    try {
      const result = await saveRecord({ ...form, herbUid }, user);
      navigate(`/herbs/${result.herbUid}`);
    } catch (e2) {
      setErr(e2.message);
      setSaving(false);
    }
  }

  return (
    <form className="card" onSubmit={submit} style={{ marginTop: 16 }} data-testid="record-form">
      <h1>{isEdit ? '编辑药材记录' : '新建采集记录'}</h1>
      <p className="small muted">
        录入立即保存在本机 IndexedDB 并标记「待同步」；无信号时可连续录入，恢复网络后自动按顺序上传。
      </p>

      <label className="field">
        <span className="lbl">{FIELD_LABELS.name} *</span>
        <input value={form.name} onChange={set('name')} placeholder="如：金银花" data-testid="input-name" />
      </label>
      <div className="grid2">
        <label className="field">
          <span className="lbl">{FIELD_LABELS.family}</span>
          <input value={form.family} onChange={set('family')} placeholder="如：忍冬科" data-testid="input-family" />
        </label>
        <label className="field">
          <span className="lbl">{FIELD_LABELS.genus}</span>
          <input value={form.genus} onChange={set('genus')} placeholder="如：忍冬属" data-testid="input-genus" />
        </label>
      </div>
      <label className="field">
        <span className="lbl">{FIELD_LABELS.habitat}（生长环境）</span>
        <textarea value={form.habitat} onChange={set('habitat')} placeholder="如：海拔 800m 向阳山坡灌丛，土壤偏砂质" data-testid="input-habitat" />
      </label>
      <label className="field">
        <span className="lbl">{FIELD_LABELS.part}（采摘部位）</span>
        <input value={form.part} onChange={set('part')} placeholder="如：花蕾、带叶嫩枝" data-testid="input-part" />
      </label>

      <label className="field">
        <span className="lbl">{FIELD_LABELS.photoMediaId}</span>
        <MediaCapture kind="photo" herbUid={herbUid} actorId={user.actorId} value={form.photoMediaId}
          onChange={(mediaId) => setForm((f) => ({ ...f, photoMediaId: mediaId }))} />
      </label>
      <label className="field">
        <span className="lbl">{FIELD_LABELS.voiceMediaId}</span>
        <MediaCapture kind="voice" herbUid={herbUid} actorId={user.actorId} value={form.voiceMediaId}
          onChange={(mediaId) => setForm((f) => ({ ...f, voiceMediaId: mediaId }))} />
      </label>

      {err && <div className="error-text">{err}</div>}
      <div className="row" style={{ marginTop: 16 }}>
        <button type="submit" disabled={saving} data-testid="save-record">
          {saving ? '保存中…' : '保存到本机'}
        </button>
        <button type="button" className="ghost" onClick={() => navigate(-1)}>取消</button>
      </div>
    </form>
  );
}
