import React, { useMemo, useState } from 'react';
import Calendar, { buildWeekRange } from './components/Calendar.jsx';
import AssignmentForm from './components/AssignmentForm.jsx';
import { useMeta, useAssignments, useAssignmentMutations } from './hooks.js';
import { api } from './api.js';
import { TIME_ZONES, RESERVE_TZ, loadTz, saveTz } from './timezones.js';
import { addZonedDays, fmtDay, toZonedParts } from '../../shared/time.js';
import { expandAssignments } from '../../shared/recurrence.js';
import { TASK_TYPES, RESOURCE_GROUPS } from '../../shared/config.js';

export default function App() {
  const meta = useMeta();
  const assignmentsQ = useAssignments();
  const { create, update, remove } = useAssignmentMutations();

  const [timeZone, setTimeZone] = useState(loadTz);
  const [weekAnchor, setWeekAnchor] = useState(() => Date.now());
  const [formState, setFormState] = useState(null); // { mode, initial }
  const [serverError, setServerError] = useState(null);
  const [notice, setNotice] = useState('');

  const resources = meta.data?.resources || [];
  const assignments = assignmentsQ.data || [];

  // 周窗口与重复展开锚定保护区时区（数据语义固定，不随显示时区漂移）
  const range = useMemo(() => buildWeekRange(weekAnchor, RESERVE_TZ), [weekAnchor]);
  const weekOccurrences = useMemo(
    () => expandAssignments(assignments, range.start, range.end, RESERVE_TZ),
    [assignments, range.start, range.end],
  );

  const flash = (msg) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 3500);
  };

  const changeTz = (tz) => {
    setTimeZone(tz);
    saveTz(tz);
  };

  // 日历拖拽结束后的快速更新（重复安排只改主安排时间会整体平移，这里按片段语义处理）
  const handleQuickUpdate = (occ, patch) => {
    const a = occ.assignment;
    if (occ.recurring && !occ.master) {
      // 非主片段：把该天排除（日期键按保护区时区），并在目标资源/时间新建一条单次日程
      const dayKey = fmtDay(occ.start, RESERVE_TZ);
      update.mutate(
        { id: a.id, data: { ...a, exDates: [...(a.exDates || []), dayKey] } },
        {
          onSuccess: () => create.mutate({
            resourceId: patch.resourceId,
            taskType: a.taskType,
            title: `${a.title}（调整）`,
            startUtc: patch.startUtc,
            endUtc: patch.endUtc,
            fields: { ...a.fields },
            recurrence: null,
            exDates: [],
          }, { onSuccess: () => flash('已将该重复片段改为单独安排，原系列当天不再占用') }),
        },
      );
      return;
    }
    update.mutate(
      { id: a.id, data: { ...a, ...patch } },
      { onSuccess: () => flash(patch.resourceId !== a.resourceId ? '已更换资源并更新时间' : '已更新时间') },
    );
  };

  const handleDeleteOccurrence = (occ) => {
    const a = occ.assignment;
    if (occ.recurring && !occ.master) {
      const dayKey = fmtDay(occ.start, RESERVE_TZ);
      update.mutate(
        { id: a.id, data: { ...a, exDates: [...(a.exDates || []), dayKey] } },
        { onSuccess: () => flash(`已取消 ${dayKey} 的重复片段，系列其他日期保留`) },
      );
      return;
    }
    if (a.recurrence && occ.master && !window.confirm('这是一条重复安排的主记录，删除将移除整个系列，确定？')) return;
    remove.mutate(a.id, { onSuccess: () => flash('安排已删除') });
  };

  const handleSubmit = (payload, ctx) => {
    setServerError(null);
    const id = formState?.initial?.occurrence?.assignment?.id || formState?.initial?.id || null;
    const opts = {
      onSuccess: async () => {
        await api.clearDraft(ctx.draftKey).catch(() => {});
        setFormState(null);
        flash(id ? '修改已保存' : '巡护安排已创建');
      },
      onError: (err) => setServerError(err),
    };
    if (id) update.mutate({ id, data: payload }, opts);
    else create.mutate(payload, opts);
  };

  const groupedResources = useMemo(() => RESOURCE_GROUPS.map((g) => ({
    ...g,
    items: resources.filter((r) => r.group === g.key),
  })), [resources]);

  // 日历按“组 -> 资源”顺序铺行
  const orderedResources = useMemo(
    () => groupedResources.flatMap((g) => g.items),
    [groupedResources],
  );

  return (
    <div className="app">
      <header className="topbar">
        <div>
          <h1>保护区巡护力量调度系统</h1>
          <p className="sub">资源占用日历 · 拖拽排班 · 冲突与合规实时校验</p>
        </div>
        <div className="topbar-right">
          <label className="tz-select">
            显示时区
            <select value={timeZone} onChange={(e) => changeTz(e.target.value)}>
              {TIME_ZONES.map((z) => <option key={z.value} value={z.value}>{z.label}</option>)}
            </select>
          </label>
          <button type="button" className="btn-ghost"
            onClick={() => { if (window.confirm('重置为演示种子数据？')) api.reset().then(() => assignmentsQ.refetch()); }}>
            重置演示数据
          </button>
          <button type="button" className="btn-primary"
            onClick={() => setFormState({ mode: 'create', initial: null })}>
            + 新建安排
          </button>
        </div>
      </header>

      <section className="toolbar">
        <div className="week-nav">
          <button type="button" className="btn-icon"
            onClick={() => setWeekAnchor(addZonedDays(range.start, -7, RESERVE_TZ))}>‹ 上周</button>
          <strong>
            {fmtDay(range.start, timeZone)} ~ {fmtDay(addZonedDays(range.end, -1, RESERVE_TZ), timeZone)}
          </strong>
          <button type="button" className="btn-icon"
            onClick={() => setWeekAnchor(addZonedDays(range.start, 7, RESERVE_TZ))}>下周 ›</button>
          <button type="button" className="btn-ghost" onClick={() => setWeekAnchor(Date.now())}>本周</button>
        </div>
        <div className="legend">
          {TASK_TYPES.map((t) => (
            <span key={t.key} className="legend-item">
              <i className="legend-dot" style={{ background: t.color }} />{t.label}
            </span>
          ))}
          <span className="legend-item"><i className="legend-dot legend-conflict" />冲突</span>
          <span className="legend-item"><i className="legend-dot legend-warning" />合规预警</span>
        </div>
      </section>

      {notice && <div className="notice">{notice}</div>}
      {(assignmentsQ.isLoading || meta.isLoading) && <div className="loading">加载中…</div>}
      {assignmentsQ.isError && <div className="server-error">安排加载失败：{assignmentsQ.error.message}</div>}

      {!meta.isLoading && (
        <Calendar
          resources={orderedResources}
          assignments={assignments}
          timeZone={timeZone}
          reserveTz={RESERVE_TZ}
          weekAnchor={weekAnchor}
          onOpenForm={(initial) => setFormState({
            mode: initial?.occurrence ? 'edit' : 'create',
            initial,
          })}
          onQuickUpdate={handleQuickUpdate}
          onDeleteOccurrence={handleDeleteOccurrence}
        />
      )}

      <section className="side-panels">
        <GroupStatus groups={groupedResources} occurrences={weekOccurrences} timeZone={timeZone} />
        <WeekList occurrences={weekOccurrences} timeZone={timeZone}
          onOpen={(occ) => setFormState({ mode: 'edit', initial: { occurrence: occ } })} />
      </section>

      {formState && (
        <AssignmentForm
          mode={formState.mode}
          initial={formState.initial}
          resources={orderedResources}
          allOccurrences={weekOccurrences}
          timeZone={timeZone}
          reserveTz={RESERVE_TZ}
          onClose={() => setFormState(null)}
          onSubmit={handleSubmit}
          serverError={serverError}
        />
      )}
    </div>
  );
}

function GroupStatus({ groups, occurrences, timeZone }) {
  return (
    <div className="panel">
      <h3>本周资源占用</h3>
      {groups.map((g) => (
        <div key={g.key} className="group-block">
          <h4>{g.label}</h4>
          {g.items.map((r) => {
            const mine = occurrences.filter((o) => o.assignment.resourceId === r.id);
            return (
              <div key={r.id} className="resource-line">
                <span className={`cal-dot cal-dot-${r.group}`} />
                <span className="resource-line-name">{r.name}</span>
                <span className="resource-line-count">{mine.length} 段</span>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function WeekList({ occurrences, timeZone, onOpen }) {
  const sorted = [...occurrences].sort((a, b) => a.start - b.start);
  return (
    <div className="panel panel-wide">
      <h3>本周安排清单（{sorted.length} 个占用片段）</h3>
      <div className="week-list">
        {sorted.map((o) => {
          const cfg = TASK_TYPES.find((t) => t.key === o.assignment.taskType);
          const p = toZonedParts(o.start, timeZone);
          return (
            <button type="button" key={o.occurrenceId} className="week-list-item"
              onClick={() => onOpen(o)}>
              <i className="legend-dot" style={{ background: cfg.color }} />
              <span className="wl-day">{p.month}/{p.day}</span>
              <span className="wl-time">{`${pad(p.hour)}:${pad(p.minute)}`}</span>
              <span className="wl-title">{o.assignment.title || cfg.label}</span>
              {o.recurring && <em className="cal-repeat-tag">重复</em>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function pad(n) { return String(n).padStart(2, '0'); }
