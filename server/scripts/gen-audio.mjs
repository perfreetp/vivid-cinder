// 独立生成种子讲解音频：node server/scripts/gen-audio.mjs
// 会调用 Windows TTS（若可用），否则合成回退音。
import { buildSeedDb } from '../src/seed-data.mjs'
import { ensureSeedAudio } from '../src/audio-seed.mjs'

const db = buildSeedDb()
const durations = await ensureSeedAudio(db.cases)
let total = 0
for (const c of db.cases) for (const s of c.segments) {
  const d = durations.get(`${c.id}:${s.id}`)
  if (d) { s.duration = d; total += d }
}
console.log(`种子音频就绪：${db.cases.length} 个展柜，${db.cases.reduce((n, c) => n + c.segments.length, 0)} 段，总时长约 ${Math.round(total / 60)} 分 ${Math.round(total % 60)} 秒`)
