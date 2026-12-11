import express from 'express';
import helmet from 'helmet';

import type { AppConfig } from './config/env.js';
import type { MagmaClient } from '@evakuaksi/contracts';

import {
  notFound,
  errorHandler
} from './middleware/errors.js';

import {
  FixtureMagmaClient
} from './magma/fixture-client.js';

import {
  createMagmaRouter
} from './routes/magma.js';

export function createApp(config: AppConfig) {
  if (
    config.NODE_ENV === 'production' ||
    config.MAGMA_MODE === 'live'
  ) {
    throw new Error(
      'Live runtime is not implemented'
    );
  }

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

  const fixtureMode =
    config.MAGMA_MODE === 'fixture';

  const client: MagmaClient | null =
    fixtureMode
      ? new FixtureMagmaClient(config.FIXTURE_REVISION)
      : null;

  app.use(
    '/api',
    createMagmaRouter(client, fixtureMode)
  );

  app.use(notFound);
  app.use(errorHandler);

  app.locals.config = config;

  return app;
}
