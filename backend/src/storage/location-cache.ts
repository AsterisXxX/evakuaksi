import type {
  Coordinates,
  Envelope,
  HazardContext
} from '@evakuaksi/contracts';

import {
  CACHE_POLICY,
  createCacheRecord,
  readCacheRecord,
  type CacheRecord,
  type AvailableEnvelope
} from './cache-policy.js';

export class MemoryLocationCache {

  private readonly records =
    new Map<string, CacheRecord<HazardContext>>();

  constructor(
    private readonly maxEntries = 256,

    private readonly now:
      () => number = Date.now
  ) {

    if (
      !Number.isSafeInteger(maxEntries) ||
      maxEntries < 1 ||
      maxEntries > 4096
    ) {
      throw new Error('INVALID_CACHE_CAPACITY');
    }
  }

  private key(coords: Coordinates): string {

    if (
      !Number.isFinite(coords.lat) ||
      !Number.isFinite(coords.lng) ||

      coords.lat < -11.5 ||
      coords.lat > 6.5 ||

      coords.lng < 94.5 ||
      coords.lng > 141.5
    ) {
      throw new Error('INVALID_CACHE_COORDINATES');
    }

    // Preserve exact coordinates.
    // Never round or bucket nearby locations.
    return JSON.stringify([
      coords.lat,
      coords.lng
    ]);
  }

  put(
    coords: Coordinates,
    envelope: Envelope<HazardContext>
  ): void {

    const key = this.key(coords);

    if (
      envelope.status !== 'fresh' ||

      envelope.data.location.lat !== coords.lat ||
      envelope.data.location.lng !== coords.lng ||

      envelope.source.provider !==
        'MAGMA Indonesia, PVMBG' ||

      envelope.source.endpoint !==
        '/api/public/geohazard/my-location' ||

      Date.parse(envelope.expiresAt) -
      Date.parse(envelope.source.retrievedAt) !==
        CACHE_POLICY.location.ttlSeconds * 1000
    ) {
      throw new Error('LOCATION_CACHE_MISMATCH');
    }

    const record = createCacheRecord(
      envelope,
      CACHE_POLICY.location.maxAgeSeconds,
      this.now()
    );

    this.prune();

    const previous = this.records.get(key);

    if (
      previous &&
      previous.retrievedAtMs >
        record.retrievedAtMs
    ) {
      return;
    }

    this.records.delete(key);
    this.records.set(key, record);

    while (
      this.records.size > this.maxEntries
    ) {
      const oldest =
        this.records.keys().next().value;

      if (oldest === undefined) break;

      this.records.delete(oldest);
    }
  }

  get(
    coords: Coordinates
  ): AvailableEnvelope<HazardContext> | null {

    const key = this.key(coords);

    const record = this.records.get(key);

    if (!record) return null;

    const result = readCacheRecord(
      record,
      this.now()
    );

    if (!result || result.status !== 'fresh') {
      this.records.delete(key);
      return null;
    }

    // LRU promotion.
    this.records.delete(key);
    this.records.set(key, record);

    return result;
  }

  prune(): number {

    const before = this.records.size;
    const now = this.now();

    for (const [key, record] of this.records) {
      if (
        now < record.retrievedAtMs ||
        now >= record.expiresAtMs
      ) {
        this.records.delete(key);
      }
    }

    return before - this.records.size;
  }

  clear(): void {
    this.records.clear();
  }

  get size(): number {
    return this.records.size;
  }
}
