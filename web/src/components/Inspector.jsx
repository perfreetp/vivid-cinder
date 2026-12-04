import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../state/AppStore.jsx';
import { readImageFile, effectiveDpi } from '../lib/images.js';
import { resolveImageSrc } from '../state/viewModel.js';
import { fmtTime, Q } from '../lib/contract.js';

const STATUS_LABEL = {
  [Q.QUEUED]: '待发', [Q.SYNCING]: '回放中', [Q.SYNCED]: '已同步',
  [Q.CONFLICT]: '冲突待裁决', [Q.FAILED]: '失败待续传', [Q.REMOTE]: '线上值',
};

function FieldStatus({ pageNo, field }) {
  const { fieldIndex } = useApp();
  const fr = fieldIndex.get(`${pageNo}::${field}`);
  if (!fr) return <span className="badge b-gray">基线 · 未改动</span>;
  if (fr.item) {
    const st = fr.status || fr.item.status;
    const cls = st === Q.CONFLICT ? 'b-conflict' : st === Q.SYNCED ? 'b-synced' : st === Q.FAILED ? 'b-failed' : st === Q.REMOTE ? 'b-remote' : 'b-queued';
    return <span className={`badge ${cls} b-dot`}>{STATUS_LABEL[st] || st}{fr.item.seq ? ` · #${fr.item.seq}` : ''}</span>;
  }
  return <span className="badge b-synced">线上 v{fr.version ?? 0}</span>;
}

function HistoryList({ pageNo, field }) {
  const { fields } = useApp();
  const rec = fields.find((f) => f.key === `${pageNo}::${field}`);
  const history = rec?.history ?? [];
  if (!history.length && rec?.origin !== 'server') return null;
  return (
    <div className="version-history">
      <div className="hint" style={{ fontWeight: 700 }}>本地字段版本（按页序号 + 字段记录）</div>
      {[...history].reverse().slice(0, 6).map((h) => (
        <div className="vh-item" key={h.rev}>
          <b>v{h.rev}</b><span>{fmtTime(h.at)}</span>
          <span>队列 #{h.seq} · {STATUS_LABEL[h.status] || h.status}</span>
        </div>
      ))}
      {!history.length && <div className="vh-item"><span>当前为服务端基线版本 v{rec?.version ?? 0}</span></div>}
    </div>
  );
}

/* ---------------- 开本 ---------------- */
const FORMAT_PRESETS = [
  { label: '大16开', widthMm: 210, heightMm: 285 },
  { label: '正度16开', widthMm: 185, heightMm: 260 },
  { label: '大32开', widthMm: 140, heightMm: 203 },
  { label: '正32开', widthMm: 130, heightMm: 184 },
  { label: 'A4', widthMm: 210, heightMm: 297 },
];

function FormatCard({ page }) {
  const { submitEdit, toast } = useApp();
  const cur = page.format || { widthMm: 210, heightMm: 285, label: '大16开 · 210×285mm' };
  const [w, setW] = useState(cur.widthMm);
  const [h, setH] = useState(cur.heightMm);
  const [preset, setPreset] = useState(FORMAT_PRESETS.find((p) => p.widthMm === cur.widthMm && p.heightMm === cur.heightMm)?.label || '自定义');
  useEffect(() => { setW(cur.widthMm); setH(cur.heightMm); setPreset(FORMAT_PRESETS.find((p) => p.widthMm === cur.widthMm && p.heightMm === cur.heightMm)?.label || '自定义'); }, [page.pageNo, cur.widthMm, cur.heightMm]);

  const save = async () => {
    const ww = Number(w), hh = Number(h);
    if (!ww || !hh || ww < 50 || hh < 50) { toast('请输入合理的开本尺寸（mm）', 'error'); return; }
    const p = FORMAT_PRESETS.find((x) => x.widthMm === ww && x.heightMm === hh);
    const value = {
      preset: p ? `preset-${p.label}` : 'custom',
      label: p ? `${p.label} · ${ww}×${hh}mm` : `自定义开本 · ${ww}×${hh}mm`,
      widthMm: ww, heightMm: hh,
    };
    await submitEdit({ pageNo: page.pageNo, field: 'format', value, summary: value.label });
    toast(`P${page.pageNo} 开本改动已记入队列`, 'success');
  };

  return (
    <div className="insp-section">
      <div className="insp-title"><span className="ico">📐</span>开本（成品尺寸）<span className="spacer"><FieldStatus pageNo={page.pageNo} field="format" /></span></div>
      <div className="preset-row" style={{ marginBottom: 10 }}>
        {FORMAT_PRESETS.map((p) => (
          <button key={p.label} type="button" className={`preset-chip${preset === p.label ? ' active' : ''}`}
            onClick={() => { setPreset(p.label); setW(p.widthMm); setH(p.heightMm); }}>{p.label}</button>
        ))}
        <button type="button" className={`preset-chip${preset === '自定义' ? ' active' : ''}`} onClick={() => setPreset('自定义')}>自定义</button>
      </div>
      <div className="input-row">
        <div className="field" style={{ marginBottom: 8 }}><label>宽 mm</label><input className="input" type="number" value={w} onChange={(e) => { setW(e.target.value); setPreset('自定义'); }} /></div>
        <div className="field" style={{ marginBottom: 8 }}><label>高 mm</label><input className="input" type="number" value={h} onChange={(e) => { setH(e.target.value); setPreset('自定义'); }} /></div>
      </div>
      <button className="btn btn-primary btn-block btn-sm" onClick={save}>记录开本改动并入队</button>
      <HistoryList pageNo={page.pageNo} field="format" />
    </div>
  );
}

/* ---------------- 纸张克重 ---------------- */
const PAPER_GRADES = [105, 128, 157, 200, 250, 300];
const FINISHES = ['光面', '哑光', '覆哑膜', '特种纸'];

function PaperCard({ page }) {
  const { submitEdit, toast } = useApp();
  const cur = page.paper || { grammage: 157, name: '铜版纸', finish: '光面', label: '157g 光面铜版纸' };
  const [grammage, setGrammage] = useState(cur.grammage || 157);
  const [name, setName] = useState(cur.name || '铜版纸');
  const [finish, setFinish] = useState(cur.finish || '光面');
  useEffect(() => { setGrammage(cur.grammage || 157); setName(cur.name || '铜版纸'); setFinish(cur.finish || '光面'); }, [page.pageNo, cur.label]);

  const save = async () => {
    const g = Number(grammage);
    if (!g || g < 40 || g > 500) { toast('请输入合理的纸张克重（g/㎡）', 'error'); return; }
    const value = { grammage: g, name: name || '铜版纸', finish, label: `${g}g ${name || '铜版纸'}（${finish}）` };
    await submitEdit({ pageNo: page.pageNo, field: 'paper', value, summary: value.label });
    toast(`P${page.pageNo} 纸张克重改动已记入队列`, 'success');
  };

  return (
    <div className="insp-section">
      <div className="insp-title"><span className="ico">📄</span>纸张克重 / 工艺<span className="spacer"><FieldStatus pageNo={page.pageNo} field="paper" /></span></div>
      <div className="preset-row" style={{ marginBottom: 10 }}>
        {PAPER_GRADES.map((g) => (
          <button key={g} type="button" className={`preset-chip${Number(grammage) === g ? ' active' : ''}`} onClick={() => { setGrammage(g); if (g === 200) setName('哑粉纸'); else if (g >= 250) setName('铜版纸'); }}>{g}g</button>
        ))}
      </div>
      <div className="input-row">
        <div className="field" style={{ marginBottom: 8, flex: 1 }}><label>克重 g/㎡</label><input className="input" type="number" value={grammage} onChange={(e) => setGrammage(e.target.value)} /></div>
        <div className="field" style={{ marginBottom: 8, flex: 1.4 }}><label>纸种</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="铜版纸/哑粉纸/特种纸" /></div>
      </div>
      <div className="field" style={{ marginBottom: 10 }}><label>表面处理</label>
        <select className="input" value={finish} onChange={(e) => setFinish(e.target.value)}>
          {FINISHES.map((f) => <option key={f} value={f}>{f}</option>)}
        </select>
      </div>
      <button className="btn btn-primary btn-block btn-sm" onClick={save}>记录纸张改动并入队</button>
      <HistoryList pageNo={page.pageNo} field="paper" />
    </div>
  );
}

/* ---------------- 图片替换 ---------------- */
function ImageBlockEditor({ page, block }) {
  const { submitEdit, toast } = useApp();
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const img = block.image || {};
  const src = resolveImageSrc(img);
  const dpi = img.dpi ?? effectiveDpi(img.widthPx, img.heightPx, block.w, block.h);
  const low = dpi != null && dpi < 300;

  const onPick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const meta = await readImageFile(file);
      const calcDpi = effectiveDpi(meta.widthPx, meta.heightPx, block.w, block.h);
      const value = {
        blockId: block.id, fileName: meta.fileName, mime: meta.mime,
        widthPx: meta.widthPx, heightPx: meta.heightPx, dpi: calcDpi,
        dataUrl: meta.dataUrl,
      };
      await submitEdit({
        pageNo: page.pageNo, field: `img:${block.id}`, kind: 'set', value,
        summary: `替换图片「${block.name}」→ ${meta.fileName}（${meta.widthPx}×${meta.heightPx}，约 ${calcDpi}dpi）`,
        blockName: block.name, blob: meta.blob,
      });
      toast(`图片替换已记录（${calcDpi}dpi），断网也已存入本地`, calcDpi < 300 ? 'warn' : 'success', 4600);
    } catch (err) {
      toast(err.message || '图片读取失败', 'error');
    } finally { setBusy(false); }
  };

  return (
    <div className="insp-section">
      <div className="insp-title"><span className="ico">🖼</span>图片替换 · {block.name}<span className="spacer"><FieldStatus pageNo={page.pageNo} field={`img:${block.id}`} /></span></div>
      <div className="thumb-box">
        {src ? <img src={src} alt={block.name} /> : <span className="muted">无图片</span>}
      </div>
      <div className="thumb-meta">
        <span className="badge b-gray">{img.fileName || '—'}</span>
        <span className="badge b-gray">{img.widthPx ?? '?'}×{img.heightPx ?? '?'}</span>
        <span className={`badge ${low ? 'b-red dpi-warn' : 'b-synced'}`}>{dpi != null ? `约 ${dpi} dpi` : 'DPI 未知'}</span>
        <span className="badge b-gray">框 {block.w}×{block.h}mm</span>
      </div>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={onPick} />
      <button className="btn btn-accent btn-block btn-sm" onClick={() => fileRef.current?.click()} disabled={busy}>
        {busy ? <><span className="spin" /> 读取图片中…</> : '选择新图片替换（本地计算 DPI）'}
      </button>
      {low && <div className="hint" style={{ color: 'var(--red)', marginTop: 7 }}>⚠ 该图按当前框尺寸低于 300dpi，校验页会红框标出；请更换更高像素原图。</div>}
      <HistoryList pageNo={page.pageNo} field={`img:${block.id}`} />
    </div>
  );
}

/* ---------------- 文案改动 ---------------- */
function TextBlockEditor({ page, block }) {
  const { submitEdit, toast } = useApp();
  const [text, setText] = useState(block.text || '');
  useEffect(() => { setText(block.text || ''); }, [block.id, block.text]);
  const dirty = text !== (block.text || '');

  const save = async () => {
    await submitEdit({
      pageNo: page.pageNo, field: `txt:${block.id}`, kind: 'set',
      value: { blockId: block.id, text },
      summary: `文案改动「${block.name}」（${text.length} 字）`,
      blockName: block.name,
    });
    toast(`文案改动已记入队列：${block.name}`, 'success');
  };

  return (
    <div className="insp-section">
      <div className="insp-title"><span className="ico">✎</span>文案改动 · {block.name}<span className="spacer"><FieldStatus pageNo={page.pageNo} field={`txt:${block.id}`} /></span></div>
      <textarea className="input" rows={9} value={text} onChange={(e) => setText(e.target.value)} placeholder="输入修改后的文案…" />
      <div className="hint" style={{ display: 'flex', justifyContent: 'space-between', margin: '6px 0 8px' }}>
        <span>{dirty ? '● 有未记录的编辑' : '与当前生效文案一致'}</span><span>{text.length} 字</span>
      </div>
      <button className="btn btn-primary btn-block btn-sm" onClick={save} disabled={!dirty}>记录文案改动并入队</button>
      <HistoryList pageNo={page.pageNo} field={`txt:${block.id}`} />
    </div>
  );
}

/* ---------------- 批注 ---------------- */
function AnnotationPanel({ page, pendingPin, onArm, onCancelPin, onSavePin }) {
  const [text, setText] = useState('');
  useEffect(() => { if (pendingPin) setText(''); }, [pendingPin]);
  const anns = page.annotations || [];

  return (
    <div className="insp-section">
      <div className="insp-title"><span className="ico">📌</span>现场批注<span className="spacer"><span className="badge b-gray">{anns.length} 条</span></span></div>
      <button className="btn btn-tea btn-block btn-sm" onClick={onArm}>
        {pendingPin ? '请在左侧版面点击批注位置…' : '＋ 在版面上添加批注'}
      </button>
      {pendingPin && (
        <div style={{ marginTop: 10, border: '1px solid var(--line-strong)', borderRadius: 9, padding: 10, background: 'var(--panel-2)' }}>
          <div className="hint" style={{ marginBottom: 6 }}>批注点坐标：x {pendingPin.x.toFixed(1)} / y {pendingPin.y.toFixed(1)} mm（相对裁切线）</div>
          <textarea className="input" rows={3} autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="记录印厂/客户现场意见，例如：此处加出血、图片换高清、标题改字…" />
          <div className="input-row" style={{ marginTop: 8 }}>
            <button className="btn btn-accent btn-sm" style={{ flex: 1 }} disabled={!text.trim()} onClick={() => onSavePin(text.trim())}>保存批注并入队</button>
            <button className="btn btn-sm" onClick={onCancelPin}>取消</button>
          </div>
        </div>
      )}
      <div style={{ marginTop: 10 }}>
        {anns.length === 0 && <div className="hint">本页暂无批注。点击上方按钮后在版面任意位置落点。</div>}
        {anns.map((a, i) => (
          <div className="ann-item" key={a.id} style={{ borderLeftColor: a.color || '#c0392b' }}>
            <div className="ann-head">
              <span className="ann-pin-num" style={{ background: a.color || '#c0392b' }}>{i + 1}</span>
              <span>{a.author || '采编'}</span>
              <span className="muted">{fmtTime(a.at)}</span>
              {a._pending && <span className="badge b-queued">本地待发</span>}
              {a._conflict && <span className="badge b-conflict">冲突</span>}
            </div>
            <div className="ann-text">{a.text}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Inspector({ page, checkResult, selectedBlockId, annotateMode, onArmAnnotate, pendingPin, onCancelPin, onSavePin }) {
  const selected = (page.blocks || []).find((b) => b.id === selectedBlockId) || null;
  return (
    <aside className="panel inspector">
      <FormatCard page={page} />
      <PaperCard page={page} />
      {selected?.type === 'image' && <ImageBlockEditor page={page} block={selected} />}
      {selected?.type === 'text' && <TextBlockEditor page={page} block={selected} />}
      {!selected && (
        <div className="insp-section">
          <div className="hint" style={{ padding: '4px 2px' }}>
            在左侧版面点击任意图文块，可替换图片或修改文案；也可直接修改上方开本与纸张克重。所有记录在断网时进入 IndexedDB 待发队列。
          </div>
        </div>
      )}
      <AnnotationPanel
        page={page}
        pendingPin={pendingPin}
        onArm={onArmAnnotate}
        onCancelPin={onCancelPin}
        onSavePin={onSavePin}
      />
    </aside>
  );
}
