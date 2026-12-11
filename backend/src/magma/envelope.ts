import type {
  Envelope,
  ISODateTime
} from '@evakuaksi/contracts';

import type {
  UpstreamResult
} from './upstream-client.js';

export const TTL_SECONDS = {
  location: 300,
  volcanoes: 3600,
  activity: 300,
  historical: 900
} as const;

export function freshEnvelope<T>(
  data: T,
  upstream: UpstreamResult,
  ttlSeconds: number,
  publishedAt: ISODateTime | null = null
): Envelope<T> {

  const retrievedAt =
    Date.parse(upstream.retrievedAt);

  if (
    !Number.isFinite(retrievedAt) ||
    !Number.isFinite(ttlSeconds) ||
    ttlSeconds <= 0
  ) {
    throw new Error('INVALID_FRESHNESS_METADATA');
  }

  return {
    status: 'fresh',

    data,

    source: {
      provider: 'MAGMA Indonesia, PVMBG',
      endpoint: upstream.endpoint,
      retrievedAt: upstream.retrievedAt,
      publishedAt
    },

    expiresAt: new Date(
      retrievedAt + ttlSeconds * 1000
    ).toISOString(),

    error: null
  };
}
