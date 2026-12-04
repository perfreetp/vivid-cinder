// 同时拉起 mock API（:4001）与 Vite（:5173），任一退出则整体退出
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';

const children = [
  spawn('node', ['index.js'], { cwd: join(root, 'server'), stdio: 'inherit', shell: isWin }),
  spawn('npx', ['vite'], { cwd: join(root, 'client'), stdio: 'inherit', shell: isWin }),
];

const shutdown = (code) => {
  for (const c of children) c.kill();
  process.exit(code);
};
for (const c of children) c.on('exit', (code) => shutdown(code ?? 0));
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
