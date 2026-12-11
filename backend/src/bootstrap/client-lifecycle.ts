import type {
  Coordinates,
  Envelope,
  HazardContext,
  MagmaClient,
  VolcanoSummary,
  OfficialDisasterReport
} from '@evakuaksi/contracts';

import {
  unavailable
} from '../middleware/errors.js';

export const DEFAULT_MAX_PENDING_OPERATIONS = 32;

export class ManagedMagmaClient
  implements MagmaClient {

  private accepting = true;

  private readonly pending =
    new Set<Promise<unknown>>();

  constructor(
    private readonly delegate: MagmaClient,
    private readonly maxPending: number =
      DEFAULT_MAX_PENDING_OPERATIONS
  ) {
    if (
      !Number.isSafeInteger(maxPending) ||
      maxPending < 1 ||
      maxPending > 128
    ) {
      throw new Error(
        'INVALID_OPERATION_CAPACITY'
      );
    }
  }

  private async execute<T>(
    operation: () => Promise<Envelope<T>>
  ): Promise<Envelope<T>> {

    if (!this.accepting) {

      return unavailable(
        'UPSTREAM_UNAVAILABLE',
        'Service is shutting down'
      );
    }

    if (this.pending.size >= this.maxPending) {
      return {
        status: 'unavailable',
        data: null,
        source: null,
        expiresAt: null,
        error: {
          code: 'RATE_LIMITED',
          message: 'API temporarily busy',
          retryAfterSeconds: 1
        }
      };
    }

    const work = Promise.resolve()
      .then(operation);

    this.pending.add(work);

    try {

      return await work;

    } finally {

      this.pending.delete(work);
    }
  }

  location(
    coords: Coordinates
  ): Promise<Envelope<HazardContext>> {

    return this.execute(
      () => this.delegate.location(coords)
    );
  }

  volcanoes():
    Promise<Envelope<VolcanoSummary[]>> {

    return this.execute(
      () => this.delegate.volcanoes()
    );
  }

  activity(
    code: string
  ): Promise<Envelope<OfficialDisasterReport>> {

    return this.execute(
      () => this.delegate.activity(code)
    );
  }

  stopAccepting(): void {
    this.accepting = false;
  }

  async drain(): Promise<void> {

    this.stopAccepting();

    await Promise.allSettled(
      [...this.pending]
    );
  }

  get activeOperations(): number {
    return this.pending.size;
  }
}
