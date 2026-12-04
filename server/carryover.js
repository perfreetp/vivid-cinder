import { db, addDays } from './db.js'

/**
 * 跨月结转: 把上个月(及更早)仍未完成的疗次,按疗程依次重排到本月 1 号起。
 * 保持原舱位与当天时刻不变;若同疗程当天已有疗次则顺延一天。
 * 幂等: 每次进入新月份的首次查询触发一次,已结转(carried=1)的不再处理。
 */
export function ensureCarryOver(month) {
  const first = `${month}-01`
  const stale = db.prepare(`
    SELECT s.id, s.course_id, s.date, s.seq
    FROM sessions s
    WHERE s.status = 'pending' AND s.carried = 0 AND s.date < ?
    ORDER BY s.course_id, s.seq, s.date
  `).all(first)
  if (stale.length === 0) return 0

  const byCourse = new Map()
  for (const s of stale) {
    if (!byCourse.has(s.course_id)) byCourse.set(s.course_id, [])
    byCourse.get(s.course_id).push(s)
  }

  const move = db.prepare('UPDATE sessions SET date = ?, carried = 1 WHERE id = ?')
  const existsOn = db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE course_id = ? AND date = ? AND id != ?')
  const log = db.prepare('INSERT INTO carry_log (course_id, from_month, count, ran_at) VALUES (?, ?, ?, ?)')

  let moved = 0
  db.exec('BEGIN')
  try {
    for (const [courseId, list] of byCourse) {
      let cursor = first
      for (const s of list) {
        while (existsOn.get(courseId, cursor, s.id).c > 0) cursor = addDays(cursor, 1)
        move.run(cursor, s.id)
        moved++
      }
      log.run(courseId, first.slice(0, 7), list.length, new Date().toISOString())
    }
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
  return moved
}
