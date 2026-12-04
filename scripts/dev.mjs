// 根目录 `npm run dev`：同时启动本地模拟接口服务(3001) 与 Vite 开发服务器(5173)
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const isWin = process.platform === 'win32'
const children = []

function pipeOutput(name, child) {
  const prefix = `[${name}]`
  const tag = (chunk) => chunk.toString().split(/\r?\n/).filter(Boolean).forEach((l) => console.log(`${prefix} ${l}`))
  child.stdout.on('data', tag)
  child.stderr.on('data', tag)
  child.on('exit', (code) => {
    console.log(`${prefix} 进程退出 code=${code}`)
    shutdown(code || 0)
  })
  children.push(child)
}

function runNode(name, scriptPath) {
  // 用当前 Node 可执行文件直接启动，避免 PATH / shell 转义问题
  const child = spawn(process.execPath, [scriptPath], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env: process.env })
  pipeOutput(name, child)
}

function runNpm(name, args) {
  if (isWin) {
    // cmd.exe /c 解析 npm.cmd；参数作为单条命令字符串，避免 shell:true 的转义警告
    const child = spawn('cmd.exe', ['/d', '/c', `npm ${args.join(' ')}`], {
      cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env: process.env
    })
    pipeOutput(name, child)
  } else {
    const child = spawn('npm', args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env: process.env })
    pipeOutput(name, child)
  }
}

function shutdown(code) {
  for (const c of children) {
    try { c.kill() } catch { /* ignore */ }
  }
  process.exit(code)
}
process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))

runNode('server', path.join(root, 'server', 'src', 'index.mjs'))
runNpm('web', ['run', 'dev', '--workspace', 'web'])

console.log('\n  本草镜开发环境：')
console.log('  - 模拟接口服务: http://localhost:3001')
console.log('  - 参观者/维护台: http://localhost:5173  (Hash 路由：#/  #/ar/<id>  #/admin)\n')
