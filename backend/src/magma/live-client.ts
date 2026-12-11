import { z } from 'zod';

import type {
  Coordinates,
  Envelope,
  HazardContext,
  MagmaClient,
  OfficialDisasterReport,
  VolcanoSummary
} from '@evakuaksi/contracts';

import {
  UpstreamError,
  type MagmaUpstreamClient
} from './upstream-client.js';

import {
  normalizeLocation,
  normalizeVolcanoList,
  normalizeActivity
} from './normalizers.js';

import {
  freshEnvelope,
  TTL_SECONDS
} from './envelope.js';

import {
  unavailable
} from '../middleware/errors.js';

import type {
  PersistentResponseCache
} from '../storage/response-cache.js';

type UpstreamTransport = Pick<
  MagmaUpstreamClient,
  'location' | 'volcanoes' | 'activity'
>;

function mapFailure(
  error: unknown
): Envelope<never> {

  if (
    error instanceof UpstreamError &&
    error.code === 'INTERNAL_SECURITY_FAILURE'
  ) {
    return unavailable(
      'INTERNAL_ERROR',
      'Unable to safely retrieve official information'
    );
  }

  if (
    error instanceof UpstreamError &&
    error.code === 'UPSTREAM_RATE_LIMITED'
  ) {
    return {
      status: 'unavailable',
      data: null,
      source: null,
      expiresAt: null,

      error: {
        code: 'RATE_LIMITED',
        message: 'MAGMA request limit reached',

        ...(error.retryAfterSeconds !== undefined
          ? {
              retryAfterSeconds:
                error.retryAfterSeconds
            }
          : {})
      }
    };
  }

  if (
    error instanceof UpstreamError ||
    error instanceof z.ZodError ||
    (
      error instanceof Error &&
      error.message === 'ACTIVITY_CODE_MISMATCH'
    )
  ) {
    return unavailable(
      'UPSTREAM_UNAVAILABLE',
      'Official MAGMA data is currently unavailable'
    );
  }

  return unavailable(
    'INTERNAL_ERROR',
    'Unable to process MAGMA information'
  );
}

function validIndonesiaCoordinates(
  coords: Coordinates
): boolean {
  return (
    Number.isFinite(coords.lat) &&
    Number.isFinite(coords.lng) &&
    coords.lat >= -11.5 &&
    coords.lat <= 6.5 &&
    coords.lng >= 94.5 &&
    coords.lng <= 141.5
  );
}

export class LiveMagmaClient
  implements MagmaClient {

  private referenceCache: {
    data: VolcanoSummary[];
    expiresAt: number;
  } | null = null;

  private referenceInFlight:
    Promise<Envelope<VolcanoSummary[]>> | null = null;

  constructor(
    private readonly upstream: UpstreamTransport,
    private readonly now: () => number = Date.now,
    private readonly persistentCache?: PersistentResponseCache
  ) {}

  async volcanoes():
    Promise<Envelope<VolcanoSummary[]>> {

    if (this.persistentCache) {
      const cached = this.persistentCache.getVolcanoes();

      if (cached?.status === 'fresh') {
        this.referenceCache = {
          data: structuredClone(cached.data),
          expiresAt: Date.parse(cached.expiresAt)
        };

        return cached;
      }
    }

    if (this.referenceInFlight) {
      return this.referenceInFlight;
    }

    const pending = this.fetchVolcanoes();

    this.referenceInFlight = pending;

    try {
      return await pending;
    } finally {
      if (this.referenceInFlight === pending) {
        this.referenceInFlight = null;
      }
    }
  }

  private async fetchVolcanoes():
    Promise<Envelope<VolcanoSummary[]>> {

    try {
      const raw =
        await this.upstream.volcanoes();

      const data =
        normalizeVolcanoList(raw.payload);

      if (data.length === 0) {
        return unavailable(
          'UPSTREAM_UNAVAILABLE',
          'Official volcano reference list is empty'
        );
      }

      const result = freshEnvelope(
        data,
        raw,
        TTL_SECONDS.volcanoes
      );

      if (result.status === 'fresh') {
        this.referenceCache = {
          data,
          expiresAt: Date.parse(result.expiresAt)
        };
      }

      if (result.status === 'fresh') {
        this.persistentCache?.putVolcanoes(result);
      }

      return result;

    } catch (error) {
      return mapFailure(error);
    }
  }

  private async referenceList():
    Promise<Envelope<VolcanoSummary[]> | null> {

    if (
      this.referenceCache &&
      this.now() < this.referenceCache.expiresAt
    ) {
      // Internal reference already available.
      // No additional upstream request needed.
      return null;
    }

    return this.volcanoes();
  }

  async location(
    coords: Coordinates
  ): Promise<Envelope<HazardContext>> {

    if (!validIndonesiaCoordinates(coords)) {
      return unavailable(
        'INVALID_INPUT',
        'Coordinates outside supported Indonesia coverage'
      );
    }

    try {
      const raw = await this.upstream.location(
        coords.lat,
        coords.lng
      );

      // Validate public response independently.
      let data = normalizeLocation(
        raw.payload,
        coords
      );

      const volcanoHazard = data.hazards.find(
        item => item.kind === 'volcano'
      );

      if (
        volcanoHazard?.coverage === 'identified' &&
        volcanoHazard.officialObjectName
      ) {
        await this.referenceList();

        // A protected endpoint failure must not
        // erase successfully retrieved public data.
        const references =
          this.referenceCache &&
          this.now() < this.referenceCache.expiresAt

            ? this.referenceCache.data
            : [];

        data = normalizeLocation(
          raw.payload,
          coords,
          references
        );
      }

      return freshEnvelope(
        data,
        raw,
        TTL_SECONDS.location
      );

    } catch (error) {
      return mapFailure(error);
    }
  }

  async activity(
    code: string
  ): Promise<Envelope<OfficialDisasterReport>> {

    if (!/^[A-Za-z0-9_-]{1,64}$/.test(code)) {
      return unavailable(
        'INVALID_INPUT',
        'Invalid volcano code'
      );
    }

    try {
      const referenceResult =
        await this.referenceList();

      if (
        referenceResult?.status === 'unavailable'
      ) {
        return referenceResult;
      }

      const reference = this.referenceCache;

      if (
        !reference ||
        this.now() >= reference.expiresAt
      ) {
        return unavailable(
          'UPSTREAM_UNAVAILABLE',
          'Volcano reference list is unavailable'
        );
      }

      const known = reference.data.some(
        item => item.code === code
      );

      if (!known) {
        return unavailable(
          'NOT_FOUND',
          'Volcano code was not found'
        );
      }

      const raw =
        await this.upstream.activity(code);

      const data =
        normalizeActivity(raw.payload, code);

      if (!data) {
        return unavailable(
          'UPSTREAM_UNAVAILABLE',
          'No official activity report is available'
        );
      }

      return freshEnvelope(
        data,
        raw,
        TTL_SECONDS.activity,
        data.publishedAt
      );

    } catch (error) {
      return mapFailure(error);
    }
  }
}
