import { defineConfig } from '@playwright/test';

const SERVER_URL = process.env.SERVER_URL || 'http://localhost:4000';
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5273';

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false, // 共用同一个服务端数据库，串行避免互相干扰
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: CLIENT_URL,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: [
    {
      command: 'node ../server/src/index.js',
      url: `${SERVER_URL}/api/health`,
      reuseExistingServer: !process.env.CI,
      env: {
        PORT: '4000',
        HERB_DB_PATH: '../server/data/e2e.db',
        HERB_MEDIA_DIR: '../server/data/e2e-media',
        HERB_ALLOW_RESET: '1',
      },
      timeout: 30_000,
    },
    {
      command: 'npm run preview -w client -- --port 5273 --strictPort',
      url: `${CLIENT_URL}/`,
      reuseExistingServer: !process.env.CI,
      cwd: '..',
      timeout: 60_000,
    },
  ],
});
