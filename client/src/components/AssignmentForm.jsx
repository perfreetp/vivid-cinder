import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  toLocalInputValue, fromLocalInputValue, fmtRange,
} from '../../../shared/time.js';
import { endOfMonthLocal, WEEKDAY_LABELS } from '../../../shared/recurrence.js';
import {
  validateAssignmentData, complianceChecks, findOverlaps,
  MIN_RESPONSE_MINUTES,
} from '../../../shared/validation.js';
import { getTaskConfig, genEventCode } from '../../../shared/config.js';
import { api } from '../api.js';

const AUTOSAVE_MS = 30_000;

function emptyForm(timeZone) {
  return {
    id: null,
    resourceId: '',
    taskType: '',
    title: '',
    startInput: '',
    endInput: '',
    fields: {},
    recurrenceEnabled: false,
    weekdays: [1, 3, 5],
    untilInput: '',
    exDates: [],
  };
}

export default function AssignmentForm({
  mode, initial, resources, allOccurrences, timeZone, reserveTz, onClose, onSubmit, serverError,
}) {
  const draftKey = initial?.id ? `assignment-form:${initial.id}` : 'assignment-form:new';
  const [form, setForm] = useState(() => buildInitial(initial, timeZone));
  const [errors, setErrors] = useState({});
  const [draftStatus, setDraftStatus] = useState('');
  const [restored, setRestored] = useState(false);
  const formRef = useRef(form);
  formRef.current = form;
  const dirtyRef = useRef(false);
  const tzRef = useRef(timeZone);
  tzRef.current = timeZone;

  const cfg = getTaskConfig(form.taskType);

  // ---- 进入时尝试恢复草稿 ----
  // 从日历拖出的显式预设优先；仅“空白新建/编辑”才恢复草稿，避免冲掉拖拽的起止时间
  const hasPreset = !!initial?.preset;
  useEffect(() => {
    if (hasPreset) return;
    let alive = true;
    api.getDraft(draftKey).then((d) => {
      if (!alive || !d?.data) return;
      const draft = d.data;
      // 只恢复同一编辑对象的草稿
      if ((draft.id || null) !== (formRef.current.id || null)) return;
      setForm((prev) => {
        // 草稿保存时若处于别的时区，先把挂钟输入值换算到当前时区（UTC 瞬时保持不变）
        if (draft._tz && draft._tz !== tzRef.current) {
          const c = (v) => (v ? toLocalInputValue(fromLocalInputValue(v, draft._tz), tzRef.current) : v);
          return {
            ...prev, ...draft,
            startInput: c(draft.startInput),
            endInput: c(draft.endInput),
            untilInput: c(draft.untilInput),
          };
        }
        return { ...prev, ...draft };
      });
      setRestored(true);
      setDraftStatus(`已恢复 ${new Date(d.updatedAt).toLocaleTimeString()} 自动保存的草稿`);
    }).catch(() => {});
    return () => { alive = false; };
  }, [draftKey, hasPreset]);

  // ---- 30 秒自动存草稿 ----
  useEffect(() => {
    const timer = setInterval(() => {
      if (!dirtyRef.current) return;
      persistDraft(formRef.current);
    }, AUTOSAVE_MS);
    const onHide = () => { if (dirtyRef.current) persistDraft(formRef.current); };
    window.addEventListener('pagehide', onHide);
    return () => {
      clearInterval(timer);
      window.removeEventListener('pagehide', onHide);
    };
  }, [draftKey]);

  // ---- 时区切换：datetime-local 的挂钟值重新按新时区解释，保持 UTC 不变 ----
  const prevTz = useRef(timeZone);
  useEffect(() => {
    if (prevTz.current === timeZone) return;
    setForm((prev) => {
      const startUtc = fromLocalInputValue(prev.startInput, prevTz.current);
      const endUtc = fromLocalInputValue(prev.endInput, prevTz.current);
      const untilUtc = prev.untilInput ? fromLocalInputValue(prev.untilInput, prevTz.current) : null;
      return {
        ...prev,
        startInput: startUtc ? toLocalInputValue(startUtc, timeZone) : prev.startInput,
        endInput: endUtc ? toLocalInputValue(endUtc, timeZone) : prev.endInput,
        untilInput: untilUtc ? toLocalInputValue(untilUtc, timeZone) : prev.untilInput,
      };
    });
    prevTz.current = timeZone;
  }, [timeZone]);

  function persistDraft(snapshot) {
    api.saveDraft(draftKey, { ...snapshot, _tz: tzRef.current })
      .then((rec) => {
        dirtyRef.current = false;
        setDraftStatus(`草稿已于 ${new Date(rec.updatedAt).toLocaleTimeString()} 自动保存`);
      })
      .catch(() => setDraftStatus('草稿保存失败（接口不可用）'));
  }

  const patch = (p) => {
    dirtyRef.current = true;
    setForm((prev) => ({ ...prev, ...p }));
  };
  const patchField = (key, value) => {
    dirtyRef.current = true;
    setForm((prev) => ({ ...prev, fields: { ...prev.fields, [key]: value } }));
  };

  const switchTaskType = (taskType) => {
    const nextCfg = getTaskConfig(taskType);
    const fields = {};
    for (const f of nextCfg.fields) {
      fields[f.key] = form.fields[f.key] ?? (f.type === 'number' ? '' : '');
    }
    // 应急核查：自动带出事件编号与响应时限
    if (nextCfg.autoFill) {
      if (nextCfg.autoFill.eventCode === 'gen') fields.eventCode = genEventCode();
      if (nextCfg.autoFill.responseSlaMinutes) {
        fields.responseSlaMinutes = fields.responseSlaMinutes || nextCfg.autoFill.responseSlaMinutes;
      }
    }
    patch({ taskType, fields });
  };

  // ---- 派生 UTC 与实时校验 ----
  const startUtc = fromLocalInputValue(form.startInput, timeZone);
  const endUtc = fromLocalInputValue(form.endInput, timeZone);
  const untilUtc = form.recurrenceEnabled && form.untilInput
    ? fromLocalInputValue(form.untilInput, timeZone)
    : null;

  const previewData = {
    resourceId: form.resourceId,
    taskType: form.taskType,
    startUtc: startUtc ?? NaN,
    endUtc: endUtc ?? NaN,
    fields: form.fields,
    recurrence: form.recurrenceEnabled
      ? { weekdays: form.weekdays, untilUtc: untilUtc ?? NaN }
      : null,
  };

  const validation = useMemo(
    () => (cfg ? validateAssignmentData(previewData, cfg) : { fieldErrors: {}, hardErrors: [], valid: false }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [form, cfg, startUtc, endUtc, untilUtc],
  );

  // 合规判定锚定保护区时区（22:00 是保护区当地时刻），与显示时区无关
  const warnings = useMemo(
    () => (startUtc && endUtc ? complianceChecks(startUtc, endUtc, reserveTz) : []),
    [startUtc, endUtc, reserveTz],
  );

  const overlaps = useMemo(() => {
    if (!startUtc || !endUtc || endUtc <= startUtc || !form.resourceId) return [];
    return findOverlaps(
      { assignmentId: form.id || '__new__', resourceId: form.resourceId, start: startUtc, end: endUtc },
      allOccurrences,
    );
  }, [startUtc, endUtc, form.resourceId, form.id, allOccurrences]);

  const toggleWeekday = (n) => {
    dirtyRef.current = true;
    setForm((prev) => ({
      ...prev,
      weekdays: prev.weekdays.includes(n)
        ? prev.weekdays.filter((x) => x !== n)
        : [...prev.weekdays, n].sort(),
    }));
  };

  const setUntilMonthEnd = () => {
    dirtyRef.current = true;
    const anchor = startUtc || Date.now();
    setForm((prev) => ({ ...prev, untilInput: toLocalInputValue(endOfMonthLocal(anchor, reserveTz), timeZone) }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setErrors(validation.fieldErrors);
    if (!validation.valid) return; // 硬校验拦住提交
    const { _tz, ...cleanForm } = form; // _tz 仅用于跨时区恢复草稿，不提交
    const payload = {
      resourceId: cleanForm.resourceId,
      taskType: cleanForm.taskType,
      title: cleanForm.title || cfg.label,
      startUtc,
      endUtc,
      fields: cleanForm.fields,
      recurrence: cleanForm.recurrenceEnabled
        ? { weekdays: cleanForm.weekdays, untilUtc }
        : null,
      exDates: cleanForm.exDates,
    };
    onSubmit(payload, { draftKey, keepOpen: false });
  };

  const saveDraftNow = () => persistDraft(formRef.current);
  const discardDraft = async () => {
    await api.clearDraft(draftKey).catch(() => {});
    setRestored(false);
    setDraftStatus('草稿已丢弃');
  };

  const err = (key) => errors[key] && <div className="field-error">{errors[key]}</div>;

  return (
    <div className="modal-mask" onPointerDown={onClose}>
      <div className="modal" onPointerDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{mode === 'edit' ? '编辑巡护安排' : '新建巡护安排'}</h3>
          <button type="button" className="btn-icon" onClick={onClose}>×</button>
        </div>

        {restored && (
          <div className="draft-banner">
            {draftStatus}
            <button type="button" className="btn-link" onClick={discardDraft}>丢弃草稿</button>
          </div>
        )}
        {!restored && draftStatus && <div className="draft-banner is-ok">{draftStatus}</div>}

        <form onSubmit={handleSubmit} className="assignment-form">
          <div className="form-grid">
            <label className="field span-2">
              <span className="field-label">任务类型 *</span>
              <div className="seg">
                {['routine', 'emergency', 'maintenance'].map((k) => {
                  const c = getTaskConfig(k);
                  return (
                    <button
                      type="button"
                      key={k}
                      className={`seg-item ${form.taskType === k ? 'is-active' : ''}`}
                      style={form.taskType === k ? { borderColor: c.color, color: c.color } : undefined}
                      onClick={() => switchTaskType(k)}
                    >{c.label}</button>
                  );
                })}
              </div>
            </label>

            <label className="field span-2">
              <span className="field-label">安排标题</span>
              <input value={form.title} onChange={(e) => patch({ title: e.target.value })}
                placeholder={cfg ? `默认：${cfg.label}` : '选完任务类型自动带出'} />
            </label>

            <label className="field">
              <span className="field-label">巡护资源 *</span>
              <select value={form.resourceId} onChange={(e) => patch({ resourceId: e.target.value })}>
                <option value="">请选择</option>
                {['guard', 'vehicle', 'drone'].map((g) => (
                  <optgroup key={g} label={{ guard: '巡护员', vehicle: '巡护车辆', drone: '无人机' }[g]}>
                    {resources.filter((r) => r.group === g).map((r) => (
                      <option key={r.id} value={r.id}>{r.name}（{r.title}）</option>
                    ))}
                  </optgroup>
                ))}
              </select>
              {err('resourceId')}
            </label>

            <label className="field">
              <span className="field-label">当地时间（{timeZone}）</span>
              <span className="field-static">{startUtc && endUtc ? fmtRange(startUtc, endUtc, timeZone) : '—'}</span>
            </label>

            <label className="field">
              <span className="field-label">开始时间 *</span>
              <input type="datetime-local" value={form.startInput}
                onChange={(e) => patch({ startInput: e.target.value })} />
              {err('startUtc')}
            </label>

            <label className="field">
              <span className="field-label">结束时间 *</span>
              <input type="datetime-local" value={form.endInput}
                onChange={(e) => patch({ endInput: e.target.value })} />
              {err('endUtc')}
            </label>
          </div>

          {cfg && (
            <div className="type-fields">
              <h4>{cfg.label}字段（由配置驱动）</h4>
              <div className="form-grid">
                {cfg.fields.map((f) => (
                  <label key={f.key} className={`field ${f.type === 'textarea' ? 'span-2' : ''}`}>
                    <span className="field-label">
                      {f.label}{f.required ? ' *' : ''}
                      {f.hint && <em className="field-hint">{f.hint}</em>}
                    </span>
                    {f.type === 'textarea' ? (
                      <textarea rows={2} value={form.fields[f.key] ?? ''}
                        onChange={(e) => patchField(f.key, e.target.value)}
                        placeholder={f.placeholder || ''} />
                    ) : f.type === 'select' ? (
                      <select value={form.fields[f.key] ?? ''} onChange={(e) => patchField(f.key, e.target.value)}>
                        <option value="">请选择</option>
                        {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                    ) : (
                      <input type={f.type === 'number' ? 'number' : 'text'}
                        readOnly={f.readonly}
                        value={form.fields[f.key] ?? ''}
                        placeholder={f.placeholder || ''}
                        onChange={(e) => patchField(f.key, e.target.value)} />
                    )}
                    {f.key === 'eventCode' && (
                      <button type="button" className="btn-link"
                        onClick={() => patchField('eventCode', genEventCode())}>重新生成编号</button>
                    )}
                    {err(`fields.${f.key}`)}
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="recurrence-box">
            <label className="check-line">
              <input type="checkbox" checked={form.recurrenceEnabled}
                onChange={(e) => patch({ recurrenceEnabled: e.target.checked })} />
              <span>按周重复（例行巡线）</span>
            </label>
            {form.recurrenceEnabled && (
              <div className="recurrence-detail">
                <div className="wd-row">
                  {WEEKDAY_LABELS.map((w) => (
                    <button type="button" key={w.num}
                      className={`wd-chip ${form.weekdays.includes(w.num) ? 'is-active' : ''}`}
                      onClick={() => toggleWeekday(w.num)}>{w.label}</button>
                  ))}
                  {err('recurrence.weekdays')}
                </div>
                <div className="until-row">
                  <label className="field">
                    <span className="field-label">重复截止 *</span>
                    <input type="datetime-local" value={form.untilInput}
                      onChange={(e) => patch({ untilInput: e.target.value })} />
                    {err('recurrence.untilUtc')}
                  </label>
                  <button type="button" className="btn-ghost" onClick={setUntilMonthEnd}>重复到本月底</button>
                </div>
              </div>
            )}
          </div>

          <LiveChecks warnings={warnings} overlaps={overlaps} timeZone={timeZone}
            slaValue={form.fields.responseSlaMinutes} />

          {serverError && (
            <div className="server-error">
              服务端拒绝保存：{serverError.message}
              {serverError.payload?.hardErrors?.length > 0 && (
                <ul>{serverError.payload.hardErrors.map((m, i) => <li key={i}>{m}</li>)}</ul>
              )}
            </div>
          )}

          <div className="modal-foot">
            <span className="autosave-note">每 30 秒自动保存草稿{draftStatus ? ` · ${draftStatus}` : ''}</span>
            <div>
              <button type="button" className="btn-ghost" onClick={saveDraftNow}>立即存草稿</button>
              <button type="button" className="btn-ghost" onClick={onClose}>取消</button>
              <button type="submit" className="btn-primary" disabled={!cfg}>
                {mode === 'edit' ? '保存修改' : '创建安排'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

function LiveChecks({ warnings, overlaps, timeZone, slaValue }) {
  const slaBad = slaValue !== undefined && slaValue !== '' && Number(slaValue) < MIN_RESPONSE_MINUTES;
  if (!warnings.length && !overlaps.length && !slaBad) {
    return <div className="live-checks is-ok">实时校验：暂未发现问题</div>;
  }
  return (
    <div className="live-checks">
      {slaBad && <div className="check-item is-error">响应时限 {slaValue} 分钟，少于 {MIN_RESPONSE_MINUTES} 分钟，无法提交</div>}
      {warnings.map((w) => (
        <div key={w.code} className="check-item is-warn">⚠ {w.message}（合规提示，可保存但需调整）</div>
      ))}
      {overlaps.map((c) => (
        <div key={c.occurrence.occurrenceId} className="check-item is-error">
          与「{c.occurrence.assignment.title}」时间重叠（{fmtRange(c.occurrence.start, c.occurrence.end, timeZone)}）
        </div>
      ))}
    </div>
  );
}

function buildInitial(initial, timeZone) {
  const base = emptyForm(timeZone);
  if (!initial) return base;
  if (initial.preset) {
    // 日历拖出的新建预设
    return {
      ...base,
      resourceId: initial.preset.resourceId || '',
      startInput: toLocalInputValue(initial.preset.startUtc, timeZone),
      endInput: toLocalInputValue(initial.preset.endUtc, timeZone),
    };
  }
  if (initial.occurrence) {
    // 从日历片段打开：编辑主安排（重复片段带 exDates 由外层处理）
    const a = initial.occurrence.assignment;
    return {
      ...base,
      id: a.id,
      resourceId: a.resourceId,
      taskType: a.taskType,
      title: a.title || '',
      startInput: toLocalInputValue(a.startUtc, timeZone),
      endInput: toLocalInputValue(a.endUtc, timeZone),
      fields: { ...a.fields },
      recurrenceEnabled: !!a.recurrence,
      weekdays: a.recurrence?.weekdays || [1, 3, 5],
      untilInput: a.recurrence ? toLocalInputValue(a.recurrence.untilUtc, timeZone) : '',
      exDates: [...(a.exDates || [])],
    };
  }
  return base;
}
