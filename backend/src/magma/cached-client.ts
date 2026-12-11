import type {
  Coordinates,
  Envelope,
  MagmaClient,
  HazardContext,
  VolcanoSummary,
  OfficialDisasterReport
} from '@evakuaksi/contracts';

import {
  PersistentResponseCache
} from '../storage/response-cache.js';

import {
  MemoryLocationCache
} from '../storage/location-cache.js';

import {
  SingleFlight
} from '../storage/single-flight.js';

import {
  unavailable
} from '../middleware/errors.js';

type CachedEnvelope<T> = Extract<
  Envelope<T>,
  { status: 'fresh' | 'stale' }
>;

function eligibleForStale(
  result: Envelope<unknown>
): boolean {

  return (
    result.status === 'unavailable' &&
    (
      result.error.code === 'UPSTREAM_UNAVAILABLE' ||
      result.error.code === 'RATE_LIMITED'
    )
  );
}

export class CachedMagmaClient
  implements MagmaClient {

  private readonly flights = new SingleFlight();

  constructor(
    private readonly live: MagmaClient,
    private readonly persistent: PersistentResponseCache,
    private readonly locations: MemoryLocationCache
  ) {}

  private async execute<T>(
    key: string,
    operation: () => Promise<Envelope<T>>
  ): Promise<Envelope<T>> {

    try {
      return await this.flights.run(key, operation);

    } catch (error) {

      if (
        error instanceof Error &&
        error.message === 'SINGLE_FLIGHT_CAPACITY'
      ) {
        return {
          status: 'unavailable',
          data: null,
          source: null,
          expiresAt: null,
          error: {
            code: 'RATE_LIMITED',
            message: 'Too many pending requests',
            retryAfterSeconds: 1
          }
        };
      }

      return unavailable(
        'INTERNAL_ERROR',
        'Unable to process cached information'
      );
    }
  }

  private async refresh<T>(
    read: () => CachedEnvelope<T> | null,
    write: (result: Envelope<T>) => void,
    load: () => Promise<Envelope<T>>,
    allowStale: boolean
  ): Promise<Envelope<T>> {

    const cached = read();

    if (cached?.status === 'fresh') {
      return cached;
    }

    const result = await load();

    if (result.status === 'fresh') {
      write(result);

      // Never bypass cache validation with
      // an unverified upstream envelope.
      const verified = read();

      if (verified?.status === 'fresh') {
        return verified;
      }

      return unavailable(
        'INTERNAL_ERROR',
        'Unable to verify fresh information'
      );
    }

    // The live adapter must not supply stale
    // envelopes directly. Stale information
    // is accepted only through cache policy.
    if (result.status === 'stale') {
      return unavailable(
        'INTERNAL_ERROR',
        'Unexpected live information state'
      );
    }

    if (
      allowStale &&
      eligibleForStale(result)
    ) {

      // Re-read after refresh failure.
      // The old record may have expired
      // while the network request was running.
      const fallback = read();

      if (fallback) {
        return fallback;
      }
    }

    return result;
  }

  async volcanoes():
    Promise<Envelope<VolcanoSummary[]>> {

    return this.execute(
      'volcanoes',

      () => this.refresh(
        () => this.persistent.getVolcanoes(),

        result => {
          this.persistent.putVolcanoes(result);
        },

        () => this.live.volcanoes(),

        true
      )
    );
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

    return this.execute(
      'activity:' + code,

      () => this.refresh(
        () => this.persistent.getActivity(code),

        result => {
          this.persistent.putActivity(code, result);
        },

        () => this.live.activity(code),

        true
      )
    );
  }

  async location(
    coords: Coordinates
  ): Promise<Envelope<HazardContext>> {

    if (
      !Number.isFinite(coords.lat) ||
      !Number.isFinite(coords.lng) ||
      coords.lat < -11.5 ||
      coords.lat > 6.5 ||
      coords.lng < 94.5 ||
      coords.lng > 141.5
    ) {
      return unavailable(
        'INVALID_INPUT',
        'Coordinates outside supported Indonesia coverage'
      );
    }

    const exactCoords = {
      lat: coords.lat,
      lng: coords.lng
    };

    const key = 'location:' + JSON.stringify([
      exactCoords.lat,
      exactCoords.lng
    ]);

    return this.execute(
      key,

      () => this.refresh(
        () => this.locations.get(exactCoords),

        result => {
          this.locations.put(exactCoords, result);
        },

        () => this.live.location(exactCoords),

        false
      )
    );
  }
}
