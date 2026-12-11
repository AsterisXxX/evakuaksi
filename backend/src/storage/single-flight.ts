export class SingleFlight {

  private readonly pending =
    new Map<string, Promise<unknown>>();

  constructor(
    private readonly maxPending = 128
  ) {
    if (
      !Number.isSafeInteger(maxPending) ||
      maxPending < 1
    ) {
      throw new Error('INVALID_SINGLE_FLIGHT_CAPACITY');
    }
  }

  async run<T>(
    key: string,
    operation: () => Promise<T>
  ): Promise<T> {

    const existing = this.pending.get(key);

    if (existing) {
      return structuredClone(
        await existing
      ) as T;
    }

    if (this.pending.size >= this.maxPending) {
      throw new Error('SINGLE_FLIGHT_CAPACITY');
    }

    const promise = Promise.resolve()
      .then(operation);

    this.pending.set(key, promise);

    try {
      return structuredClone(await promise);

    } finally {
      if (this.pending.get(key) === promise) {
        this.pending.delete(key);
      }
    }
  }

  get size(): number {
    return this.pending.size;
  }
}
