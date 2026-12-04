import { useMemo, useRef } from 'react';

export const PX = 1.6; // 每分钟像素
export const DAY_START = 240; // 时间轴从 04:00 开始
export const DAY_END = 1440; // 到 24:00
export const SNAP = 5; // 拖动吸附 5 分钟
const LANE_H = 34;

export const fmtMin = (m) =>
  `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/**
 * 时间轴：
 * - 拖动条体改开始时间（选中的多条一起平移）
 * - 拖两端手柄改时长
 * - 点击（非拖动）选择/多选（Ctrl/⌘ 加选）
 * - 条上锁形按钮切换锁定（不参与自动重算）
 */
export default function Timeline({
  rows,
  items,
  rowKeyOf,
  labelOf,
  colorOf,
  dayOffset, // 当日 0 点的绝对分钟数
  conflictIds,
  selected,
  onToggleSelect,
  onToggleLock,
  onDraft, // 拖动过程中实时回传 {id: {start,end}}
  onCommitChanges, // 拖动结束回传 [{id,start?,end?}]
}) {
  const dragRef = useRef(null);
  const width = (DAY_END - DAY_START) * PX;

  // 行内分道（同一行时间重叠的条上下错开）
  const laneInfo = useMemo(() => {
    const map = new Map();
    for (const row of rows) {
      const its = items
        .filter((s) => rowKeyOf(s) === row.key)
        .slice()
        .sort((a, b) => a.start - b.start || (a.id < b.id ? -1 : 1));
      const laneEnds = [];
      const itemLane = new Map();
      for (const s of its) {
        let li = laneEnds.findIndex((e) => e <= s.start);
        if (li === -1) {
          laneEnds.push(0);
          li = laneEnds.length - 1;
        }
        laneEnds[li] = s.end;
        itemLane.set(s.id, li);
      }
      map.set(row.key, { count: Math.max(1, laneEnds.length), itemLane });
    }
    return map;
  }, [rows, items, rowKeyOf]);

  const hours = [];
  for (let h = DAY_START / 60; h <= DAY_END / 60; h++) hours.push(h);

  const beginDrag = (e, s) => {
    if (e.button !== 0) return;
    const mode = e.target.dataset.mode || 'move';
    const batch =
      mode === 'move' && selected.has(s.id)
        ? items.filter((it) => selected.has(it.id)).map((it) => ({ id: it.id, start: it.start, end: it.end }))
        : [{ id: s.id, start: s.start, end: s.end }];
    dragRef.current = {
      mode,
      x0: e.clientX,
      orig: { start: s.start, end: s.end },
      id: s.id,
      batch,
      moved: false,
      last: null,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onMove = (e) => {
    const d = dragRef.current;
    if (!d) return;
    const delta = Math.round((e.clientX - d.x0) / PX / SNAP) * SNAP;
    if (Math.abs(e.clientX - d.x0) > 2) d.moved = true;
    const changes = {};
    if (d.mode === 'move') {
      for (const b of d.batch) changes[b.id] = { start: b.start + delta, end: b.end + delta };
    } else if (d.mode === 'l') {
      const ns = Math.min(d.orig.start + delta, d.orig.end - 15);
      changes[d.id] = { start: ns, end: d.orig.end };
    } else {
      const ne = Math.max(d.orig.end + delta, d.orig.start + 15);
      changes[d.id] = { start: d.orig.start, end: ne };
    }
    d.last = changes;
    onDraft(changes);
  };

  const onUp = (e) => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    if (!d.moved) {
      onToggleSelect(e, d.id);
      return;
    }
    if (d.last) {
      onCommitChanges(Object.entries(d.last).map(([id, v]) => ({ id, ...v })));
    }
  };

  return (
    <div className="timeline">
      {/* 表头：小时刻度 */}
      <div className="tl-header">
        <div className="tl-rowlabel" />
        <div className="tl-scale" style={{ width }}>
          {hours.map((h) => (
            <div key={h} className="tl-hour" style={{ left: (h * 60 - DAY_START) * PX }}>
              {String(h).padStart(2, '0')}:00
            </div>
          ))}
        </div>
      </div>
      {rows.map((row) => {
        const info = laneInfo.get(row.key) || { count: 1, itemLane: new Map() };
        const rowH = info.count * LANE_H + 10;
        return (
          <div className="tl-row" key={row.key} style={{ height: rowH }}>
            <div className="tl-rowlabel" title={row.sub}>
              <div className="tl-rowname">{row.label}</div>
              <div className="tl-rowsub">{row.sub}</div>
            </div>
            <div className="tl-track" style={{ width }}>
              {items
                .filter((s) => rowKeyOf(s) === row.key)
                .map((s) => {
                  const lane = info.itemLane.get(s.id) || 0;
                  const left = (s.start - dayOffset - DAY_START) * PX;
                  const w = Math.max(8, (s.end - s.start) * PX);
                  const cls = [
                    'bar',
                    conflictIds.has(s.id) ? 'conflict' : '',
                    selected.has(s.id) ? 'selected' : '',
                    s.locked ? 'locked' : '',
                  ].join(' ');
                  return (
                    <div
                      key={s.id}
                      className={cls}
                      style={{
                        left,
                        width: w,
                        top: 5 + lane * LANE_H,
                        height: LANE_H - 6,
                        background: conflictIds.has(s.id) ? undefined : colorOf(s),
                      }}
                      title={`${labelOf(s)}  ${fmtMin(s.start)}–${fmtMin(s.end)}${s.locked ? '（已锁定）' : ''}`}
                      onPointerDown={(e) => beginDrag(e, s)}
                      onPointerMove={onMove}
                      onPointerUp={onUp}
                    >
                      <span className="handle" data-mode="l" />
                      <span className="bar-label">{labelOf(s)}</span>
                      <span className="bar-time">
                        {fmtMin(s.start)}–{fmtMin(s.end)}
                      </span>
                      <button
                        className="lock-btn"
                        title={s.locked ? '解锁（参与自动重算）' : '锁定（不参与自动重算）'}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleLock(s);
                        }}
                      >
                        {s.locked ? '🔒' : '🔓'}
                      </button>
                      <span className="handle" data-mode="r" />
                    </div>
                  );
                })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
