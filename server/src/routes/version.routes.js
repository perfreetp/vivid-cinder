import { Router } from 'express';
import { config } from '../config.js';

const router = Router();

router.get('/', (_req, res) => {
  res.json({
    version: config.appVersion,
    buildTime: new Date().toISOString(),
  });
});

export default router;
