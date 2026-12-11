import type {
  RequestHandler
} from 'express';

export interface AdmissionPolicy {
  requests: number;
  windowMs: number;
  maxConcurrent: number;
}

export const DEFAULT_ADMISSION_POLICY:
  Readonly<AdmissionPolicy> = Object.freeze({
    requests: 120,
    windowMs: 10000,
    maxConcurrent: 32
  });

export function createAdmissionControl(
  policy: Readonly<AdmissionPolicy> =
    DEFAULT_ADMISSION_POLICY,

  now: () => number = Date.now
): RequestHandler {

  const {
    requests,
    windowMs,
    maxConcurrent
  } = policy;

  if (
    ![requests, windowMs, maxConcurrent]
      .every(value =>
        Number.isSafeInteger(value) &&
        value > 0
      ) ||
    requests > 10000
  ) {
    throw new Error(
      'INVALID_ADMISSION_POLICY'
    );
  }

  const recent: number[] = [];

  let active = 0;
  let lastTime = 0;

  return (_req, res, next) => {

    const timestamp = Math.max(
      lastTime,
      now()
    );

    lastTime = timestamp;

    while (
      recent.length > 0 &&
      recent[0]! <= timestamp - windowMs
    ) {
      recent.shift();
    }

    function reject(
      retryAfterSeconds: number
    ) {

      res.setHeader(
        'Retry-After',
        String(retryAfterSeconds)
      );

      res.status(429).json({
        status: 'unavailable',
        data: null,
        source: null,
        expiresAt: null,

        error: {
          code: 'RATE_LIMITED',
          message: 'API temporarily busy',
          retryAfterSeconds
        }
      });
    }

    if (active >= maxConcurrent) {

      reject(1);
      return;
    }

    if (recent.length >= requests) {

      reject(
        Math.max(
          1,

          Math.ceil(
            (
              recent[0]! +
              windowMs -
              timestamp
            ) / 1000
          )
        )
      );

      return;
    }

    recent.push(timestamp);
    active++;

    let released = false;

    const release = () => {

      if (released) return;

      released = true;
      active--;
    };

    res.once('finish', release);
    res.once('close', release);

    next();
  };
}
