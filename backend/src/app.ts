import express from 'express';
import helmet from 'helmet';

import type {
  AppConfig
} from './config/env.js';

import type {
  MagmaClient
} from '@evakuaksi/contracts';

import {
  notFound,
  errorHandler
} from './middleware/errors.js';

import {
  createAdmissionControl,
  type AdmissionPolicy
} from './middleware/admission.js';

import {
  FixtureMagmaClient
} from './magma/fixture-client.js';

import {
  createMagmaRouter
} from './routes/magma.js';

export interface AppOptions {

  liveClient?: MagmaClient;

  admissionPolicy?: Readonly<AdmissionPolicy>;
}

export function createApp(
  config: AppConfig,

  options: AppOptions = {}
) {

  // Production remains gated until
  // release readiness verification.
  if (
    (config.NODE_ENV === 'production' &&
      config.MAGMA_MODE !== 'live') ||

    (
      config.MAGMA_MODE === 'live' &&
      !options.liveClient
    )
  ) {

    throw new Error(
      'Invalid live runtime configuration'
    );
  }

  if (
    config.MAGMA_MODE !== 'live' &&
    options.liveClient
  ) {
    throw new Error(
      'Unexpected live client'
    );
  }

  const app = express();

  app.disable('x-powered-by');

  app.set('trust proxy', false);

  app.use(helmet());

  app.use('/api', (_req, res, next) => {

    res.setHeader(
      'Cache-Control',
      'no-store'
    );

    next();
  });

  // Liveness only; no upstream requests.
  app.get('/api/health', (_req, res) => {

    res.status(200).json({
      ok: true
    });
  });

  const fixtureMode =
    config.MAGMA_MODE === 'fixture';

  const liveMode =
    config.MAGMA_MODE === 'live';

  const client: MagmaClient | null =
    fixtureMode

      ? new FixtureMagmaClient(
          config.FIXTURE_REVISION
        )

      : liveMode
        ? options.liveClient!
        : null;

  if (liveMode) {

    app.use(
      '/api',

      createAdmissionControl(
        options.admissionPolicy
      )
    );

    app.use('/api', (_req, res, next) => {

      res.setHeader(
        'X-EvakuAksi-Mode',
        'live'
      );

      next();
    });
  }

  app.use(
    '/api',

    createMagmaRouter(
      client,
      fixtureMode
    )
  );

  app.use(notFound);
  app.use(errorHandler);

  app.locals.config = config;

  return app;
}
