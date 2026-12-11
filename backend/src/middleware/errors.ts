import type {
  ApiError,
  Envelope
} from '@evakuaksi/contracts';

import type {
  Request,
  Response,
  NextFunction
} from 'express';

export function unavailable(
  code: ApiError['code'],
  message: string
): Envelope<never> {
  return {
    status: 'unavailable',
    data: null,
    source: null,
    expiresAt: null,
    error: {
      code,
      message
    }
  };
}

export function notFound(
  _req: Request,
  res: Response
): void {
  res.status(404).json(
    unavailable(
      'NOT_FOUND',
      'Requested resource was not found'
    )
  );
}

export function errorHandler(
  _error: unknown,
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  if (res.headersSent) {
    next(_error);
    return;
  }

  res.status(500).json(
    unavailable(
      'INTERNAL_ERROR',
      'An unexpected error occurred'
    )
  );
}
