// SSR 冒烟的打包+执行入口（CJS，避免顶层 await 与 ESM/CJS 内置模块冲突）
const path = require('node:path');
const { build } = require('esbuild');
const { pathToFileURL } = require('node:url');

const root = path.join(__dirname, '..');
const outfile = path.join(__dirname, '.ssr-smoke.cjs');

(async () => {
  await build({
    entryPoints: [path.join(__dirname, 'ssr-smoke.jsx')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile,
    jsx: 'automatic',
    loader: { '.css': 'empty' },
    logLevel: 'warning',
  });
  require(path.resolve(outfile));
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
