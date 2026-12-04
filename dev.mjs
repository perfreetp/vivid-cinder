// 同时启动后端模拟接口(3001)与前端 Vite 开发服务器(5173)
import { spawn } from 'node:child_process'

const procs = [
  spawn('npm', ['--prefix', 'server', 'start'], { stdio: 'inherit', shell: true }),
  spawn('npm', ['--prefix', 'client', 'run', 'dev'], { stdio: 'inherit', shell: true }),
]

function shutdown() {
  for (const p of procs) p.kill()
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
for (const p of procs) p.on('exit', (code) => {
  if (code && code !== 0) shutdown()
})
