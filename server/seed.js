import { db, todayStr, addDays, DAY_START, DAY_END } from './db.js'

// 确定性伪随机,保证每次全新初始化得到同一批数据
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = mulberry32(20261205)
const pick = (arr) => arr[Math.floor(rand() * arr.length)]
const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1))

const SURNAMES = '王李张刘陈杨赵黄周吴徐孙马朱胡郭何林罗郑梁谢宋唐许韩冯邓曹彭'.split('')
const GIVEN = ['伟','芳','娜','敏','静','丽','强','磊','军','洋','勇','艳','杰','娟','涛','明','超','秀兰','霞','平','刚','桂英','文轩','雨桐','子涵','欣怡','浩然','梓萱','思远','嘉琪','建国','淑芬','志强','海燕','春花','德柱','玉兰','天佑','晓梅','立群']
const BODY_PARTS = ['面部', '颈部', '躯干', '背部', '上肢', '下肢', '手部', '头皮']

export function seed({ force = false } = {}) {
  const count = db.prepare('SELECT COUNT(*) AS c FROM users').get().c
  if (count > 0 && !force) return false
  if (force) {
    db.exec(`DELETE FROM carry_log; DELETE FROM summaries; DELETE FROM photos;
             DELETE FROM sessions; DELETE FROM courses; DELETE FROM patients;
             DELETE FROM cabins; DELETE FROM users;`)
  }

  const today = todayStr()

  const insUser = db.prepare('INSERT INTO users (name, role) VALUES (?, ?)')
  const insCabin = db.prepare('INSERT INTO cabins (name) VALUES (?)')
  const insPatient = db.prepare('INSERT INTO patients (name, gender, age, doctor_id) VALUES (?, ?, ?, ?)')
  const insCourse = db.prepare('INSERT INTO courses (patient_id, body_part, total_sessions, start_date, default_dose) VALUES (?, ?, ?, ?, ?)')
  const insSession = db.prepare(`INSERT INTO sessions
    (course_id, seq, cabin_id, date, start_min, duration_min, status, dose, reaction_grade, reaction_flag, reviewed, note, done_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
  const insPhoto = db.prepare('INSERT INTO photos (patient_id, body_part, taken_at, hue) VALUES (?, ?, ?, ?)')

  db.exec('BEGIN')
  try {
    // 用户: 1 管理员 / 3 技师 / 4 医生
    insUser.run('系统管理员', 'admin')                       // id 1
    const techNames = ['王技师', '李技师', '周技师']
    techNames.forEach(n => insUser.run(n, 'tech'))
    const doctorNames = ['陈医生', '刘医生', '林医生', '赵医生']
    const doctors = doctorNames.map(n => insUser.run(n, 'doctor').lastInsertRowid)

    // 治疗舱
    const cabins = []
    for (let i = 1; i <= 8; i++) cabins.push(insCabin.run(`光疗舱 ${i}`).lastInsertRowid)

    // 患者 + 疗程 + 疗次
    const usedNames = new Set()
    const patientCount = 100
    // 每个舱每天的时间占用表,用于把疗次紧凑排进舱位
    // key: `${cabinId}|${date}` -> 已排到的时间(分钟)
    const cabinCursor = new Map()
    const placeInCabin = (cabinId, date, dur) => {
      const key = `${cabinId}|${date}`
      let cur = cabinCursor.get(key) ?? (DAY_START + int(0, 20))
      if (cur + dur > DAY_END) return null
      cabinCursor.set(key, cur + dur + 5)
      return cur
    }

    for (let p = 0; p < patientCount; p++) {
      let name
      do { name = pick(SURNAMES) + pick(GIVEN) } while (usedNames.has(name))
      usedNames.add(name)
      const doctorId = pick(doctors)
      const patientId = insPatient.run(name, pick(['男', '女']), int(5, 82), doctorId).lastInsertRowid

      // 40% 患者有两个部位疗程
      const courseCount = rand() < 0.4 ? 2 : 1
      for (let c = 0; c < courseCount; c++) {
        const bodyPart = pick(BODY_PARTS)
        const total = int(10, 20)
        // 疗程开始日: 2026-11-10 ~ 今天,保证跨月结转有样本
        const startOffset = int(-25, 0)
        const startDate = addDays(today, startOffset)
        const dose = Math.round((0.5 + rand() * 2.5) * 10) / 10
        const courseId = insCourse.run(patientId, bodyPart, total, startDate, dose).lastInsertRowid

        const cabinId = pick(cabins)
        const dur = pick([10, 10, 15, 15, 20])
        for (let seq = 1; seq <= total; seq++) {
          const date = addDays(startDate, seq - 1)
          let start = placeInCabin(cabinId, date, dur)
          let useCabin = cabinId
          if (start === null) {
            // 当天该舱排满,换个舱
            const alt = cabins.find(cb => placeInCabinPeek(cb, date, dur, cabinCursor))
            if (!alt) continue
            useCabin = alt
            start = placeInCabin(alt, date, dur)
          }
          if (date < today) {
            // 过去: 8% 爽约(保持 pending,留给跨月结转),其余完成
            if (rand() < 0.08) {
              insSession.run(courseId, seq, useCabin, date, start, dur, 'pending', null, null, 0, 0, '', null)
            } else {
              const r = rand()
              const grade = r < 0.60 ? 0 : r < 0.85 ? 1 : r < 0.95 ? 2 : r < 0.99 ? 3 : 4
              const flag = grade >= 3 ? 1 : 0
              // 超阈值的大部分已复核,留几个未复核做演示
              const reviewed = flag && rand() < 0.75 ? 1 : 0
              const actualDose = Math.round(dose * (0.9 + rand() * 0.2) * 100) / 100
              insSession.run(courseId, seq, useCabin, date, start, dur, 'done',
                actualDose, grade, flag, reviewed, flag ? '红斑明显,已冷敷' : '', `${date}T${String(Math.floor(start / 60)).padStart(2, '0')}:${String(start % 60).padStart(2, '0')}:00`)
            }
          } else {
            insSession.run(courseId, seq, useCabin, date, start, dur, 'pending', null, null, 0, 0, '', null)
          }
        }

        // 皮损照片: 每个疗程 4~9 张
        const photoCount = int(4, 9)
        for (let k = 0; k < photoCount; k++) {
          insPhoto.run(patientId, bodyPart, addDays(startDate, int(0, Math.max(0, -startOffset))), int(0, 359))
        }
      }
    }
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
  return true
}

function placeInCabinPeek(cabinId, date, dur, cursor) {
  const cur = cursor.get(`${cabinId}|${date}`) ?? DAY_START
  return cur + dur <= DAY_END
}

// 直接 `node seed.js --force` 时执行
if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  const force = process.argv.includes('--force')
  const done = seed({ force })
  console.log(done ? '种子数据已生成' : '已有数据,跳过 (使用 --force 重建)')
}
