import { Router } from 'express';
import type { Response } from 'express';
import { z } from 'zod';

import type {
  ApiError,
  Envelope,
  MagmaClient
} from '@evakuaksi/contracts';

import { unavailable } from '../middleware/errors.js';

const coordinateString = z.string()
  .trim()
  .regex(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/)
  .transform(Number);

const locationSchema = z.object({
  lat: coordinateString.pipe(
    z.number().finite().min(-90).max(90)
  ),
  lng: coordinateString.pipe(
    z.number().finite().min(-180).max(180)
  )
}).strict();

const volcanoCodeSchema = z.string()
  .regex(/^[A-Za-z0-9_-]{1,64}$/);

const errorStatus: Record<ApiError['code'], number> = {
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  UPSTREAM_UNAVAILABLE: 503,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500
};

function sendEnvelope<T>(
  res: Response,
  result: Envelope<T>
): void {
  if (result.status === 'unavailable') {
    if (result.error.retryAfterSeconds !== undefined) {
      res.setHeader(
        'Retry-After',
        String(result.error.retryAfterSeconds)
      );
    }

    res.status(errorStatus[result.error.code])
      .json(result);

    return;
  }

  res.status(200).json(result);
}

export function createMagmaRouter(
  client: MagmaClient | null,
  fixtureMode = false
) {
  const router = Router();

  router.use((_req, res, next) => {
    if (fixtureMode) {
      res.setHeader('X-EvakuAksi-Mode', 'fixture');
    }

    next();
  });

  router.get('/hazards/location', async (req, res) => {
    if (!client) {
      return sendEnvelope(
        res,
        unavailable(
          'UPSTREAM_UNAVAILABLE',
          'MAGMA integration is not ready'
        )
      );
    }

    const parsed = locationSchema.safeParse(req.query);

    if (!parsed.success) {
      return sendEnvelope(
        res,
        unavailable(
          'INVALID_INPUT',
          'Valid lat and lng are required'
        )
      );
    }

    return sendEnvelope(
      res,
      await client.location(parsed.data)
    );
  });

  router.get('/volcanoes', async (_req, res) => {
    if (!client) {
      return sendEnvelope(
        res,
        unavailable(
          'UPSTREAM_UNAVAILABLE',
          'MAGMA integration is not ready'
        )
      );
    }

    return sendEnvelope(
      res,
      await client.volcanoes()
    );
  });

  router.get('/volcanoes/:code/activity',
    async (req, res) => {
      if (!client) {
        return sendEnvelope(
          res,
          unavailable(
            'UPSTREAM_UNAVAILABLE',
            'MAGMA integration is not ready'
          )
        );
      }

      const parsed =
        volcanoCodeSchema.safeParse(req.params.code);

      if (!parsed.success) {
        return sendEnvelope(
          res,
          unavailable(
            'INVALID_INPUT',
            'Invalid volcano code'
          )
        );
      }

      return sendEnvelope(
        res,
        await client.activity(parsed.data)
      );
    }
  );

  return router;
}
