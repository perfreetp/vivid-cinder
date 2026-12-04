import { runMigrations } from './db/sqlite.js';
import { config } from './config.js';
import { createApp } from './app.js';

runMigrations();

const app = createApp();
app.listen(config.port, () => {
  console.log(`[server] 巡更接口服务运行在 http://localhost:${config.port}`);
});
