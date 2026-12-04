import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { DIST_DIR } from './config.js';
import { notFound, errorHandler } from './middleware/error.js';
import authRoutes from './routes/auth.routes.js';
import pointsRoutes from './routes/points.routes.js';
import shiftRoutes from './routes/shifts.routes.js';
import recordRoutes from './routes/records.routes.js';
import conflictRoutes from './routes/conflicts.routes.js';
import dutyRoutes from './routes/duty.routes.js';
import alarmRoutes from './routes/alarms.routes.js';
import handoverRoutes from './routes/handovers.routes.js';
import versionRoutes from './routes/version.routes.js';

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/ping', (_req, res) => res.json({ ok: true, ts: Date.now() }));
  app.use('/api/version', versionRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/points', pointsRoutes);
  app.use('/api/shifts', shiftRoutes);
  app.use('/api/records', recordRoutes);
  app.use('/api/conflicts', conflictRoutes);
  app.use('/api/duty', dutyRoutes);
  app.use('/api/alarms', alarmRoutes);
  app.use('/api/handovers', handoverRoutes);

  app.use('/api', notFound);

  // 生产环境静态托管前端构建产物（SPA fallback）
  if (fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR));
    app.get(/^\/(?!api|uploads).*/, (_req, res) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}
