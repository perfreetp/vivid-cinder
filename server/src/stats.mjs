// 收听记录聚合：从 events.jsonl 计算某设备的打卡与分段收听进度
export function aggregateProgress(events, deviceId) {
  const result = {
    deviceId: deviceId || null,
    checkins: {}, // caseId -> { at, deviceModel }
    cases: {}     // caseId -> 进度
  }
  if (!deviceId) return result

  const mine = events.filter((e) => e.deviceId === deviceId)
  for (const e of mine) {
    if (e.type === 'checkin' || (e.type === 'recognize' && e.action === 'recognize_success')) {
      if (e.caseId && !result.checkins[e.caseId]) {
        result.checkins[e.caseId] = { at: e.serverTs || e.ts || Date.now(), deviceModel: e.device?.model || e.device?.ua || '' }
      }
      continue
    }
    if (e.type !== 'listen' || !e.caseId) continue
    const c = (result.cases[e.caseId] ||= { segments: {}, lastListenAt: 0 })
    if (e.serverTs || e.ts) c.lastListenAt = Math.max(c.lastListenAt || 0, e.serverTs || e.ts || 0)
    if (!e.segmentId) continue
    const seg = (c.segments[e.segmentId] ||= { maxPos: 0, duration: e.duration || 0, completed: false, plays: 0, lastAt: 0 })
    if (e.duration) seg.duration = e.duration
    const pos = Number(e.position) || 0
    if (e.action === 'play') seg.plays += 1
    if (e.action === 'ended' || e.action === 'complete') {
      seg.completed = true
      if (seg.duration) seg.maxPos = seg.duration
    } else if (e.action === 'progress' || e.action === 'pause' || e.action === 'seek') {
      seg.maxPos = Math.max(seg.maxPos, pos)
      if (seg.duration && pos >= seg.duration - 0.6) seg.completed = true
    }
    if (e.serverTs || e.ts) seg.lastAt = Math.max(seg.lastAt || 0, e.serverTs || e.ts || 0)
  }
  return result
}

/** 把聚合结果与展柜总段数合并成展馆列表用的摘要 */
export function summarizeCaseProgress(caseDef, agg) {
  const cp = agg.cases[caseDef.id]
  const total = caseDef.segments.length
  let completed = 0
  let weighted = 0
  let weightTotal = 0
  for (const s of caseDef.segments) {
    const st = cp?.segments[s.id]
    const dur = s.duration || st?.duration || 1
    weightTotal += dur
    if (st?.completed) { completed += 1; weighted += dur }
    else if (st?.maxPos) weighted += Math.min(st.maxPos, dur)
  }
  const percent = weightTotal > 0 ? Math.round((weighted / weightTotal) * 100) : 0
  return {
    checkedIn: !!agg.checkins[caseDef.id],
    completedSegments: completed,
    totalSegments: total,
    percent,
    allCompleted: completed >= total,
    lastListenAt: cp?.lastListenAt || agg.checkins[caseDef.id]?.at || 0
  }
}

/** 管理员记录列表：按时间倒序并附带展柜/分段名称 */
export function decorateRecords(events, cases) {
  const caseMap = new Map(cases.map((c) => [c.id, c]))
  return [...events]
    .sort((a, b) => (b.serverTs || b.ts || 0) - (a.serverTs || a.ts || 0))
    .slice(0, 1000)
    .map((e) => {
      const c = caseMap.get(e.caseId)
      const seg = c?.segments.find((s) => s.id === e.segmentId)
      return {
        ...e,
        caseName: c?.name || e.caseId || '',
        segmentTitle: seg?.title || e.segmentId || ''
      }
    })
}
