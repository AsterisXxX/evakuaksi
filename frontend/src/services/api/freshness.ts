import type { Envelope } from './contracts'

export type EffectiveFreshness =
  | 'fresh'
  | 'stale'
  | 'unavailable'

export function getEffectiveFreshness<T>(
  envelope: Envelope<T>,
  now = Date.now(),
): EffectiveFreshness {
  if (envelope.status === 'unavailable') {
    return 'unavailable'
  }

  const expiry = Date.parse(envelope.expiresAt)

  if (
    envelope.status === 'stale' ||
    !Number.isFinite(expiry) ||
    !Number.isFinite(now) ||
    expiry <= now
  ) {
    return 'stale'
  }

  return 'fresh'
}

export function normalizeFreshness<T>(
  envelope: Envelope<T>,
  now = Date.now(),
): Envelope<T> {
  if (
    envelope.status === 'fresh' &&
    getEffectiveFreshness(envelope, now) === 'stale'
  ) {
    return {
      ...envelope,
      status: 'stale',
    }
  }

  return envelope
}
