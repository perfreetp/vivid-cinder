// 种子讲解音频生成：
// 1) 优先调用 Windows PowerShell + System.Speech 中文语音（Huihui/Kangkang）把每段讲解脚本合成为 WAV；
// 2) 若系统无中文 TTS / 调用失败，则用 Node 直接合成轻柔的五声音阶提示音 WAV 作为占位。
// 生成的文件落在 server/data/media/seed/<caseId>-<segmentId>.wav，由 /media 静态服务。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const DATA_DIR = path.resolve(__dirname, '..', 'data')
export const MEDIA_DIR = path.join(DATA_DIR, 'media')
export const SEED_AUDIO_DIR = path.join(MEDIA_DIR, 'seed')
const PS_SCRIPT = path.resolve(__dirname, '..', 'scripts', 'gen-seed-audio.ps1')
const MANIFEST = path.join(DATA_DIR, 'seed-audio-manifest.json')

/** 读取 PCM WAV 时长（秒），失败返回 null */
export function wavDurationSeconds(file) {
  try {
    const buf = fs.readFileSync(file)
    if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return null
    const byteRate = buf.readUInt32LE(28)
    let dataSize = 0
    // 扫描 chunk 找 data（兼容带额外 chunk 的文件）
    let offset = 12
    while (offset + 8 <= buf.length) {
      const id = buf.toString('ascii', offset, offset + 4)
      const size = buf.readUInt32LE(offset + 4)
      if (id === 'data') { dataSize = size; break }
      offset += 8 + size + (size % 2)
    }
    if (!byteRate || !dataSize) return null
    return dataSize / byteRate
  } catch {
    return null
  }
}

function hashString(str) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** 无 TTS 时的回退：合成一段柔和的五声音阶拨弦音（时长约 durationSec） */
export function synthesizeToneWav(file, seedKey, durationSec) {
  const sampleRate = 16000
  const dur = Math.max(3, Math.round(durationSec || 8))
  const total = sampleRate * dur
  const samples = new Float32Array(total)
  // 宫商角徵羽：C D E G A 五声音阶（跨两个八度）
  const scale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99]
  let rnd = hashString(seedKey) || 1
  const rand = () => {
    rnd ^= rnd << 13; rnd ^= rnd >>> 17; rnd ^= rnd << 5
    return ((rnd >>> 0) % 1000) / 1000
  }
  const noteLen = 0.55
  const notes = Math.floor(dur / noteLen)
  for (let n = 0; n < notes; n++) {
    const freq = scale[Math.floor(rand() * scale.length)]
    const start = Math.floor(n * noteLen * sampleRate)
    const len = Math.floor(sampleRate * 0.9)
    for (let i = 0; i < len && start + i < total; i++) {
      const t = i / sampleRate
      const env = Math.exp(-t * 4.2) * 0.22
      // 基频 + 轻微二次谐波，模拟拨弦
      const v = Math.sin(2 * Math.PI * freq * t) * 0.8 + Math.sin(2 * Math.PI * freq * 2 * t) * 0.18
      samples[start + i] += v * env
    }
  }
  // 淡入淡出，避免爆音
  const fade = Math.floor(sampleRate * 0.05)
  for (let i = 0; i < fade; i++) { samples[i] *= i / fade; samples[total - 1 - i] *= i / fade }

  const buffer = Buffer.alloc(44 + total * 2)
  buffer.write('RIFF', 0, 'ascii')
  buffer.writeUInt32LE(36 + total * 2, 4)
  buffer.write('WAVE', 8, 'ascii')
  buffer.write('fmt ', 12, 'ascii')
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20) // PCM
  buffer.writeUInt16LE(1, 22) // mono
  buffer.writeUInt32LE(sampleRate, 24)
  buffer.writeUInt32LE(sampleRate * 2, 28)
  buffer.writeUInt16LE(2, 32)
  buffer.writeUInt16LE(16, 34)
  buffer.write('data', 36, 'ascii')
  buffer.writeUInt32LE(total * 2, 40)
  for (let i = 0; i < total; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    buffer.writeInt16LE(Math.round(s * 32767), 44 + i * 2)
  }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, buffer)
}

/**
 * 确保所有种子分段音频存在。
 * @param {Array} cases 种子/数据库 cases（需含 id 与 segments[{id,script,duration}]）
 * @returns {Promise<Map<string, number>>} key `${caseId}:${segId}` -> 实际时长秒
 */
export async function ensureSeedAudio(cases, logger = console) {
  fs.mkdirSync(SEED_AUDIO_DIR, { recursive: true })
  const missing = []
  const durationMap = new Map()

  for (const c of cases) {
    for (const s of c.segments) {
      const file = path.join(SEED_AUDIO_DIR, `${c.id}-${s.id}.wav`)
      const exists = fs.existsSync(file) && fs.statSync(file).size > 2048
      if (exists) {
        const d = wavDurationSeconds(file)
        if (d) durationMap.set(`${c.id}:${s.id}`, Math.round(d * 10) / 10)
        continue
      }
      missing.push({ file: `${c.id}-${s.id}.wav`, path: file, text: s.script || s.title || '' })
    }
  }

  if (missing.length === 0) {
    logger.log(`[audio] 种子讲解音频已齐备（${cases.reduce((n, c) => n + c.segments.length, 0)} 段）`)
    return durationMap
  }

  logger.log(`[audio] 需要生成 ${missing.length} 段种子讲解音频，尝试 Windows 中文 TTS…`)
  let ttsOk = 0
  if (process.platform === 'win32' && fs.existsSync(PS_SCRIPT)) {
    try {
      fs.writeFileSync(MANIFEST, JSON.stringify(missing.map(({ file, text }) => ({ file, text })), null, 2), 'utf8')
      const r = spawnSync(
        'powershell.exe',
        ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', PS_SCRIPT, '-Manifest', MANIFEST, '-OutDir', SEED_AUDIO_DIR],
        { encoding: 'utf8', timeout: 15 * 60 * 1000, maxBuffer: 1024 * 1024 * 8 }
      )
      if (r.stdout) logger.log('[audio][ps] ' + r.stdout.trim().split(/\r?\n/).slice(-3).join(' | '))
      if (r.status !== 0) logger.warn('[audio] PowerShell TTS 退出码', r.status, r.stderr?.slice(0, 500))
      for (const m of missing) {
        if (fs.existsSync(m.path) && fs.statSync(m.path).size > 2048) ttsOk++
      }
    } catch (err) {
      logger.warn('[audio] TTS 调用失败，回退合成音频：', err?.message || err)
    }
  }

  // TTS 未覆盖的段 → 合成回退音
  let fallback = 0
  for (const m of missing) {
    if (!(fs.existsSync(m.path) && fs.statSync(m.path).size > 2048)) {
      const key = m.file
      const seg = cases.flatMap((c) => c.segments.map((s) => ({ cId: c.id, s }))).find(
        (x) => `${x.cId}-${x.s.id}.wav` === m.file
      )
      synthesizeToneWav(m.path, key, seg?.s?.duration || 8)
      fallback++
    }
    const d = wavDurationSeconds(m.path)
    if (d) durationMap.set(m.file.replace('.wav', '').split('-').slice(0, 2).join(':'), Math.round(d * 10) / 10)
  }

  // 已存在文件的时长也补进 map（key 用 caseId:segId）
  for (const c of cases) {
    for (const s of c.segments) {
      const key = `${c.id}:${s.id}`
      if (!durationMap.has(key)) {
        const d = wavDurationSeconds(path.join(SEED_AUDIO_DIR, `${c.id}-${s.id}.wav`))
        if (d) durationMap.set(key, Math.round(d * 10) / 10)
      }
    }
  }

  logger.log(`[audio] 生成完成：TTS ${ttsOk} 段，合成回退 ${fallback} 段`)
  return durationMap
}
