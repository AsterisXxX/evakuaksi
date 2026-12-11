import type {
  TokenProvider
} from './token-store.js';

import type {
  QuotaGate,
  QuotaScope
} from '../storage/quota-gate.js';

import type {
  SecurityFailureReason
} from '../bootstrap/security-quarantine.js';

const BASE =
  'https://vsi.esdm.go.id/data';

const MAX_RESPONSE_BYTES =
  2 * 1024 * 1024;

export type UpstreamErrorCode =
  | 'AUTH_UNAVAILABLE'
  | 'UPSTREAM_REJECTED'
  | 'UPSTREAM_RATE_LIMITED'
  | 'UPSTREAM_UNAVAILABLE'
  | 'UPSTREAM_TIMEOUT'
  | 'INVALID_RESPONSE'
  | 'INTERNAL_SECURITY_FAILURE';

export class UpstreamError extends Error {
  constructor(
    public readonly code: UpstreamErrorCode,
    public readonly status: number | null = null,
    public readonly retryAfterSeconds?: number
  ) {
    super(code);
    this.name = 'UpstreamError';
  }
}

function parseRetryAfter(
  value: string | null
): number | undefined {

  if (!value) return undefined;

  if (/^\d+$/.test(value)) {
    const seconds = Number(value);

    return Number.isSafeInteger(seconds)
      ? seconds
      : undefined;
  }

  const time = Date.parse(value);

  if (!Number.isFinite(time)) {
    return undefined;
  }

  return Math.max(
    0,
    Math.ceil((time - Date.now()) / 1000)
  );
}

async function readJson(
  response: Response
): Promise<unknown> {

  if (
    !response.headers.get('content-type')
      ?.toLowerCase()
      .includes('application/json')
  ) {
    throw new UpstreamError(
      'INVALID_RESPONSE'
    );
  }

  if (!response.body) {
    throw new UpstreamError(
      'INVALID_RESPONSE'
    );
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];

  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      if (value) {
        total += value.byteLength;

        if (total > MAX_RESPONSE_BYTES) {
          throw new UpstreamError(
            'INVALID_RESPONSE'
          );
        }

        chunks.push(value);
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }

  try {
    return JSON.parse(
      Buffer.concat(chunks)
        .toString('utf8')
    );
  } catch {
    throw new UpstreamError(
      'INVALID_RESPONSE'
    );
  }
}

export interface UpstreamResult {
  payload: unknown;
  retrievedAt: string;
  endpoint: string;
}

export class MagmaUpstreamClient {

  private quarantined = false;

  constructor(
    private readonly tokens: TokenProvider,
    private readonly fetcher: typeof fetch = fetch,
    private readonly timeoutMs = 10000,
    private readonly quota?: QuotaGate,

    private readonly onSecurityFailure?:
      (reason: SecurityFailureReason) => void
  ) {}

  private securityFailure(
    reason: SecurityFailureReason
  ): never {

    this.quarantined = true;

    try {
      this.onSecurityFailure?.(reason);

    } catch {
      // Never include filesystem paths,
      // upstream URLs or credentials.
      console.error(
        'Security quarantine persistence failed'
      );
    }

    throw new UpstreamError(
      'INTERNAL_SECURITY_FAILURE'
    );
  }

  private async get(
    path: string,
    protectedRequest: boolean,
    query?: URLSearchParams
  ): Promise<UpstreamResult> {

    if (this.quarantined) {
      throw new UpstreamError(
        'INTERNAL_SECURITY_FAILURE'
      );
    }

    const url = new URL(BASE + path);

    if (query) {
      url.search = query.toString();
    }

    const headers: Record<string, string> = {
      Accept: 'application/json'
    };

    if (protectedRequest) {
      try {
        headers.Authorization =
          'Bearer ' + this.tokens.getToken();
      } catch {
        throw new UpstreamError(
          'AUTH_UNAVAILABLE'
        );
      }
    }

    const signal =
      AbortSignal.timeout(this.timeoutMs);

    const scope: QuotaScope =
      protectedRequest ? 'protected' : 'public';

    try {
      if (this.quota) {
        const reservation = (() => {
          try {
            return this.quota!.reserve(scope);

          } catch {
            return this.securityFailure(
              'QUOTA_RESERVATION_FAILED'
            );
          }
        })();

        if (!reservation.allowed) {
          throw new UpstreamError(
            'UPSTREAM_RATE_LIMITED',
            null,
            reservation.retryAfterSeconds
          );
        }
      }

      const response = await this.fetcher(
        url,
        {
          method: 'GET',
          headers,
          redirect: 'error',
          signal
        }
      );

      if (!response.ok) {
        await response.body?.cancel()
          .catch(() => {});

        if (
          response.status === 401 ||
          response.status === 403
        ) {
          if (protectedRequest) {
            try {
              this.tokens.invalidate();

            } catch {
              this.securityFailure(
                'TOKEN_REJECTION_PERSISTENCE_FAILED'
              );
            }
          }

          throw new UpstreamError(
            'AUTH_UNAVAILABLE',
            response.status
          );
        }

        if (response.status === 429) {
          const retryAfter = parseRetryAfter(
            response.headers.get('retry-after')
          );

          try {
            this.quota?.block(
              scope,
              retryAfter ?? 60
            );

          } catch {
            this.securityFailure(
              'COOLDOWN_PERSISTENCE_FAILED'
            );
          }

          throw new UpstreamError(
            'UPSTREAM_RATE_LIMITED',
            429,
            retryAfter ?? 60
          );
        }

        throw new UpstreamError(
          response.status >= 500
            ? 'UPSTREAM_UNAVAILABLE'
            : 'UPSTREAM_REJECTED',
          response.status
        );
      }

      const payload = await readJson(response);

      return {
        payload,
        retrievedAt: new Date().toISOString(),

        // Never expose query coordinates or credentials.
        endpoint: path
      };

    } catch (error) {
      if (error instanceof UpstreamError) {
        throw error;
      }

      throw new UpstreamError(
        signal.aborted
          ? 'UPSTREAM_TIMEOUT'
          : 'UPSTREAM_UNAVAILABLE'
      );
    }
  }

  location(lat: number, lng: number) {
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -11.5 ||
      lat > 6.5 ||
      lng < 94.5 ||
      lng > 141.5
    ) {
      throw new RangeError(
        'LOCATION_OUTSIDE_SUPPORTED_COVERAGE'
      );
    }

    return this.get(
      '/api/public/geohazard/my-location',
      false,
      new URLSearchParams({
        lat: String(lat),
        lng: String(lng)
      })
    );
  }

  volcanoes() {
    return this.get(
      '/api/v2/volcano/list',
      true
    );
  }

  activity(code: string) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(code)) {
      throw new RangeError(
        'INVALID_VOLCANO_CODE'
      );
    }

    return this.get(
      '/api/v2/volcano/var/' +
        encodeURIComponent(code),
      true,
      new URLSearchParams({
        page: '1'
      })
    );
  }
}
