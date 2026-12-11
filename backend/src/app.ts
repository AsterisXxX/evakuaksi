import express from 'express';
import helmet from 'helmet';

import type { AppConfig } from './config/env.js';

import {
  unavailable,
  notFound,
  errorHandler
} from './middleware/errors.js';

export function createApp(config: AppConfig) {
  const app = express();

  app.disable('x-powered-by');

  app.use(helmet());

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      ok: true
    });
  });

  // MAGMA routes are not ready yet.
  app.get([
    '/api/hazards/location',
    '/api/volcanoes',
    '/api/volcanoes/:code/activity'
  ], (_req, res) => {
    res.status(503).json(
      unavailable(
        'UPSTREAM_UNAVAILABLE',
        'MAGMA integration is not ready'
      )
    );
  });

  app.use(notFound);
  app.use(errorHandler);

  app.locals.config = config;

  return app;
}
