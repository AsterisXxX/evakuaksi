import type {
  Envelope
} from '@evakuaksi/contracts';

export const CACHE_POLICY = {
  volcanoes: {
    ttlSeconds: 3600,
    maxAgeSeconds: 86400
  },

  activity: {
    ttlSeconds: 300,
    maxAgeSeconds: 86400
  },

  location: {
    ttlSeconds: 300,
    maxAgeSeconds: 300
  }
} as const;

export type AvailableEnvelope<T> = Extract<
  Envelope<T>,
  { status: 'fresh' | 'stale' }
>;

export interface CacheRecord<T> {
  envelope: AvailableEnvelope<T>;
  retrievedAtMs: number;
  expiresAtMs: number;
  staleUntilMs: number;
}

export function createCacheRecord<T>(
  envelope: Envelope<T>,
  maxAgeSeconds: number,
  now: number
): CacheRecord<T> {

  if (envelope.status !== 'fresh') {
    throw new Error('CACHE_REQUIRES_FRESH_DATA');
  }

  const retrievedAtMs =
    Date.parse(envelope.source.retrievedAt);

  const expiresAtMs =
    Date.parse(envelope.expiresAt);

  const staleUntilMs =
    retrievedAtMs + maxAgeSeconds * 1000;

  if (
    !Number.isSafeInteger(now) ||
    !Number.isSafeInteger(retrievedAtMs) ||
    !Number.isSafeInteger(expiresAtMs) ||
    !Number.isSafeInteger(staleUntilMs) ||
    retrievedAtMs > now ||
    expiresAtMs <= retrievedAtMs ||
    expiresAtMs <= now ||
    staleUntilMs < expiresAtMs
  ) {
    throw new Error('INVALID_CACHE_METADATA');
  }

  return {
    envelope: structuredClone(envelope),
    retrievedAtMs,
    expiresAtMs,
    staleUntilMs
  };
}

export function readCacheRecord<T>(
  record: CacheRecord<T>,
  now: number
): AvailableEnvelope<T> | null {

  if (
    !Number.isSafeInteger(now) ||
    now < record.retrievedAtMs ||
    now >= record.staleUntilMs
  ) {
    return null;
  }

  return {
    ...structuredClone(record.envelope),

    status:
      now < record.expiresAtMs
        ? 'fresh'
        : 'stale'
  };
}
