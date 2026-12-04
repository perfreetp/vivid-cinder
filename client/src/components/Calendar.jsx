import React, { useMemo, useRef, useState, useCallback, useEffect } from 'react';
import {
  HOUR_MS, MINUTE_MS,
  startOfDayInZone, addZonedDays, toZonedParts, zonedWallToUtc,
  fmtTime, fmtDay, offsetLabel,
} from '../../../shared/time.js';
import { expandAssignments, WEEKDAY_LABELS } from '../../../shared/recurrence.js';
import { complianceChecks, findOverlaps } from '../../../shared/validation.js';
import { getTaskConfig } from '../../../shared/config.js';

const GRID_MIN = 30;
const ROW_H = 64;
const LABEL_W = 168;
const HOUR_W = 56;
const DAY_W = HOUR_W * 24;

const ISO_WD = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
const weekdayLabel = (n) => WEEKDAY_LABELS.find((w) => w.num === n)?.label || '';
const pct = (v) => `${(v * 100).toFixed(4)}%`;

// 日历周窗口：锚定日期所在当地周的周一 00:00，共 7 天
export function buildWeekRange(anchorUtc, timeZone) {
  const dayStart = startOfDayInZone(anchorUtc, timeZone);
  const iso = ISO_WD[toZonedParts(dayStart, timeZone).weekday];
  const monday = addZonedDays(dayStart, -(iso - 1), timeZone);
  return {
    start: monday,
    end: addZonedDays(monday, 7, timeZone),
    days: Array.from({ length: 7 }, (_, i) => addZonedDays(monday, i, timeZone)),
  };
}

export default function Calendar({
  resources, assignments, timeZone, reserveTz, weekAnchor, onOpenForm, onQuickUpdate, onDeleteOccurrence,
}) {
  // 数据语义（周窗口、重复展开、网格对齐、合规）锚定保护区时区；timeZone 仅用于文本渲染
  const range = useMemo(() => buildWeekRange(weekAnchor, reserveTz), [weekAnchor, reserveTz]);
  const rangeMs = range.end - range.start;

  const occurrences = useMemo(
    () => expandAssignments(assignments, range.start, range.end, reserveTz),
    [assignments, range.start, range.end, reserveTz],
  );

  const rowsRef = useRef(null);
  const dragRef = useRef(null);
  const [drag, setDrag] = useState(null);
  const [tipPos, setTipPos] = useState(null);

  // 回调放进 ref，保证 window 级监听里拿到的永远是最新函数
  const cbRef = useRef({ onOpenForm, onQuickUpdate });
  cbRef.current = { onOpenForm, onQuickUpdate };

  const timeAtClientX = useCallback((clientX) => {
    const rect = rowsRef.current.getBoundingClientRect();
    const x = Math.min(Math.max(clientX - rect.left, 0), rect.width);
    const utc = range.start + (x / rect.width) * rangeMs;
    const p = toZonedParts(utc, reserveTz);
    const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    const snappedWall = Math.round(wall / (GRID_MIN * MINUTE_MS)) * (GRID_MIN * MINUTE_MS);
    return zonedWallToUtc(snappedWall, reserveTz);
  }, [range.start, rangeMs, reserveTz]);

  const rowAtClientY = useCallback((clientY) => {
    const rect = rowsRef.current.getBoundingClientRect();
    const idx = Math.min(Math.max(Math.floor((clientY - rect.top) / ROW_H), 0), resources.length - 1);
    return resources[idx]?.id || null;
  }, [resources]);

  const finishDrag = useCallback(() => {
    const prev = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    setTipPos(null);
    if (!prev) return;
    if (prev.mode === 'create') {
      cbRef.current.onOpenForm({
        preset: { resourceId: prev.resourceId, startUtc: prev.start, endUtc: prev.end },
      });
      return;
    }
    const moved = prev.resourceId !== prev.origin.resourceId
      || prev.start !== prev.origin.start || prev.end !== prev.origin.end;
    if (moved) {
      cbRef.current.onQuickUpdate(prev.occ, {
        resourceId: prev.resourceId, startUtc: prev.start, endUtc: prev.end,
      });
    }
  }, []);

  const onPointerMove = useCallback((e) => {
    const prev = dragRef.current;
    if (!prev) return;
    const t = timeAtClientX(e.clientX);
    const resourceId = rowAtClientY(e.clientY) || prev.resourceId;
    let start = prev.start;
    let end = prev.end;

    if (prev.mode === 'create') {
      start = prev.origin.start;
      end = Math.max(t, start + GRID_MIN * MINUTE_MS);
    } else if (prev.mode === 'move') {
      const delta = t - prev.origin.pointerStart;
      start = prev.origin.start + delta;
      end = prev.origin.end + delta;
      if (end > range.end) { const d = end - range.end; start -= d; end -= d; }
      if (start < range.start) { const d = range.start - start; start += d; end += d; }
    } else if (prev.mode === 'resize-start') {
      end = prev.origin.end;
      start = Math.min(t, end - GRID_MIN * MINUTE_MS);
    } else if (prev.mode === 'resize-end') {
      start = prev.origin.start;
      end = Math.max(t, start + GRID_MIN * MINUTE_MS);
    }

    const next = { ...prev, start, end, resourceId };
    dragRef.current = next;
    setDrag(next);
    setTipPos({ x: e.clientX, y: e.clientY });
  }, [timeAtClientX, rowAtClientY, range.start, range.end]);

  useEffect(() => {
    if (!drag) return undefined;
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', finishDrag, { once: true });
    window.addEventListener('pointercancel', finishDrag, { once: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
    };
  }, [drag !== null, onPointerMove, finishDrag]); // eslint-disable-line react-hooks/exhaustive-deps

  const startDrag = (state) => {
    dragRef.current = state;
    setDrag(state);
  };

  const onRowPointerDown = (e, resourceId) => {
    if (e.button !== 0 || e.target.closest('.cal-block')) return;
    const start = timeAtClientX(e.clientX);
    startDrag({
      mode: 'create',
      resourceId,
      start,
      end: start + GRID_MIN * MINUTE_MS,
      origin: { start },
    });
  };

  const onBlockPointerDown = (e, occ, mode) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    startDrag({
      mode,
      resourceId: occ.assignment.resourceId,
      start: occ.start,
      end: occ.end,
      occ,
      origin: {
        start: occ.start, end: occ.end, resourceId: occ.assignment.resourceId,
        pointerStart: timeAtClientX(e.clientX),
      },
    });
  };

  const dragCheck = useMemo(() => {
    if (!drag) return null;
    const target = {
      assignmentId: drag.occ?.assignmentId || '__draft__',
      resourceId: drag.resourceId, start: drag.start, end: drag.end,
    };
    return {
      conflicts: findOverlaps(target, occurrences),
      warnings: complianceChecks(drag.start, drag.end, reserveTz),
    };
  }, [drag, occurrences, reserveTz]);

  const leftPct = (utc) => ((utc - range.start) / rangeMs) * 100;
  const widthPct = (s, e) => Math.max(((e - s) / rangeMs) * 100, 0.4);

  return (
    <div className="cal">
      <div className="cal-header" style={{ paddingLeft: LABEL_W }}>
        {range.days.map((d, i) => {
          const p = toZonedParts(d, timeZone);
          return (
            <div key={i} className="cal-day-head" style={{ width: DAY_W }}>
              <span className="cal-date">{p.month}/{p.day} {weekdayLabel(ISO_WD[p.weekday])}</span>
            </div>
          );
        })}
      </div>

      <div className="cal-scroll">
        <div className="cal-body">
          <div className="cal-label-col" style={{ width: LABEL_W }}>
            {resources.map((r) => (
              <div key={r.id} className="cal-row-label" style={{ height: ROW_H }}>
                <span className={`cal-dot cal-dot-${r.group}`} />
                <div>
                  <div className="cal-res-name">{r.name}</div>
                  <div className="cal-res-title">{r.title}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="cal-rows" ref={rowsRef}>
            {resources.map((r) => (
              <div
                key={r.id}
                className="cal-row"
                style={{ height: ROW_H }}
                onPointerDown={(e) => onRowPointerDown(e, r.id)}
              >
                <GridLayer />
                {occurrences
                  .filter((o) => o.assignment.resourceId === r.id)
                  .map((o) => (
                    <ScheduleBlock
                      key={o.occurrenceId}
                      occ={o}
                      left={pct(leftPct(o.start) / 100)}
                      width={pct(widthPct(o.start, o.end) / 100)}
                      timeZone={timeZone}
                      onPointerDown={(e, mode) => onBlockPointerDown(e, o, mode)}
                      onOpen={() => onOpenForm({ occurrence: o })}
                      onDelete={() => onDeleteOccurrence(o)}
                      isDragSource={drag?.occ?.occurrenceId === o.occurrenceId}
                    />
                  ))}
              </div>
            ))}

            {drag && (
              <div
                className={`cal-block cal-block-drag ${dragCheck.conflicts.length ? 'is-conflict' : ''} ${dragCheck.warnings.length ? 'is-warning' : ''}`}
                style={{
                  left: pct(leftPct(drag.start) / 100),
                  width: pct(widthPct(drag.start, drag.end) / 100),
                  top: resources.findIndex((r) => r.id === drag.resourceId) * ROW_H + 4,
                  height: ROW_H - 8,
                  background: getTaskConfig(drag.occ?.assignment.taskType)?.color || '#5b6f8a',
                }}
              >
                <span className="cal-block-time">{fmtTime(drag.start, timeZone)}–{fmtTime(drag.end, timeZone)}</span>
                <span className="cal-block-title">
                  {drag.mode === 'create' ? '松手打开表单' : (drag.occ.assignment.title || '未命名')}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {drag && tipPos && (
        <DragTip
          drag={drag} check={dragCheck} timeZone={timeZone}
          x={tipPos.x} y={tipPos.y} resources={resources}
        />
      )}

      <div className="cal-tz-foot">
        全部时间按 <b>{timeZone}</b>（{offsetLabel(range.start, timeZone)}）显示 · 网格 {GRID_MIN} 分钟 ·
        夜间格（22:00–06:00）深色底
      </div>
    </div>
  );
}

function GridLayer() {
  return (
    <div className="cal-grid">
      {Array.from({ length: 7 }).map((_, d) => (
        <div key={`day-${d}`} className="cal-grid-day" style={{ left: pct(d / 7), width: pct(1 / 7) }}>
          {Array.from({ length: 24 }).map((h) => (
            <div key={`hour-${d}-${h}`} className={`cal-grid-hour ${h >= 22 || h < 6 ? 'is-night' : ''}`} style={{ width: HOUR_W }}>
              <span className="cal-grid-label">{String(h).padStart(2, '0')}</span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function ScheduleBlock({ occ, left, width, timeZone, onPointerDown, onOpen, onDelete, isDragSource }) {
  const cfg = getTaskConfig(occ.assignment.taskType);
  return (
    <div
      className={`cal-block ${isDragSource ? 'is-dragging' : ''}`}
      style={{ left, width, background: cfg?.color || '#5b6f8a' }}
      onPointerDown={(e) => onPointerDown(e, 'move')}
      onDoubleClick={(e) => { e.stopPropagation(); onOpen(); }}
      title={`${occ.assignment.title}（双击编辑）`}
    >
      <span className="cal-handle cal-handle-l" onPointerDown={(e) => onPointerDown(e, 'resize-start')} />
      <span className="cal-block-time">{fmtTime(occ.start, timeZone)}–{fmtTime(occ.end, timeZone)}</span>
      <span className="cal-block-title">
        {occ.assignment.title || cfg?.label}
        {occ.recurring && <em className="cal-repeat-tag">重复</em>}
      </span>
      <button
        type="button"
        className="cal-block-del"
        title="删除该片段"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => { e.stopPropagation(); onDelete(); }}
      >×</button>
      <span className="cal-handle cal-handle-r" onPointerDown={(e) => onPointerDown(e, 'resize-end')} />
    </div>
  );
}

function DragTip({ drag, check, timeZone, x, y, resources }) {
  const res = resources.find((r) => r.id === drag.resourceId);
  const left = Math.min(x + 14, window.innerWidth - 340);
  const top = Math.min(y + 16, window.innerHeight - 160);
  return (
    <div className="drag-tip" style={{ left, top }}>
      <div className="drag-tip-row">
        <b>{res?.name}</b> · {fmtTime(drag.start, timeZone)}–{fmtTime(drag.end, timeZone)}
        <span className="drag-tip-day">{fmtDay(drag.start, timeZone)}</span>
      </div>
      {check.conflicts.length === 0 && check.warnings.length === 0 && (
        <div className="drag-tip-ok">✓ 无时间冲突，合规</div>
      )}
      {check.conflicts.map((c) => (
        <div key={c.occurrence.occurrenceId} className="drag-tip-conflict">
          撞「{c.occurrence.assignment.title}」（{fmtTime(c.occurrence.start, timeZone)}–
          {fmtTime(c.occurrence.end, timeZone)}），重叠 {Math.round(c.overlapMs / MINUTE_MS)} 分钟
        </div>
      ))}
      {check.warnings.map((w) => (
        <div key={w.code} className="drag-tip-warn">⚠ {w.message}</div>
      ))}
    </div>
  );
}
