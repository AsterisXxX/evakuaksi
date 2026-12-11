import test from 'node:test';
import assert from 'node:assert/strict';

import type {
  Envelope,
  MagmaClient,
  VolcanoSummary
} from '@evakuaksi/contracts';

import {
  ManagedMagmaClient
} from '../src/bootstrap/client-lifecycle.js';

import {
  CachedMagmaClient
} from '../src/magma/cached-client.js';

import type {
  PersistentResponseCache
} from '../src/storage/response-cache.js';

import type {
  MemoryLocationCache
} from '../src/storage/location-cache.js';

function freshList(): Envelope<VolcanoSummary[]> {
  const now = Date.now();

  return {
    status: 'fresh',
    data: [
      {
        code: 'DEMO',
        name: 'Synthetic Test Volcano',
        officialStatus: 'Level I'
      }
    ],
    source: {
      provider: 'MAGMA Indonesia, PVMBG',
      endpoint: '/api/v2/volcano/list',
      retrievedAt: new Date(now).toISOString(),
      publishedAt: null
    },
    expiresAt: new Date(
      now + 3600000
    ).toISOString(),
    error: null
  };
}

function delegate(
  volcanoes: MagmaClient['volcanoes']
): MagmaClient {
  return {
    volcanoes,

    async location() {
      throw new Error('UNEXPECTED_LOCATION_CALL');
    },

    async activity() {
      throw new Error('UNEXPECTED_ACTIVITY_CALL');
    }
  };
}

function deferred() {
  let release!: () => void;

  const promise = new Promise<void>(
    resolve => {
      release = resolve;
    }
  );

  return { promise, release };
}

test(
  'managed capacity rejects excess pending operations',
  async () => {
    const gate = deferred();

    let calls = 0;

    const managed = new ManagedMagmaClient(
      delegate(async () => {
        calls++;
        await gate.promise;
        return freshList();
      }),
      2
    );

    const first = managed.volcanoes();
    const second = managed.volcanoes();

    try {
      assert.equal(
        managed.activeOperations,
        2
      );

      const rejected = await managed.volcanoes();

      assert.equal(
        rejected.status,
        'unavailable'
      );

      if (rejected.status !== 'unavailable') {
        throw new Error('EXPECTED_REJECTION');
      }

      assert.equal(
        rejected.error.code,
        'RATE_LIMITED'
      );

      assert.equal(
        rejected.error.retryAfterSeconds,
        1
      );

      assert.equal(calls, 2);
      assert.equal(managed.activeOperations, 2);

    } finally {
      gate.release();
      await Promise.all([first, second]);
    }

    assert.equal(
      managed.activeOperations,
      0
    );
  }
);

test(
  'managed capacity recovers after completion',
  async () => {
    const managed = new ManagedMagmaClient(
      delegate(async () => freshList()),
      1
    );

    assert.equal(
      (await managed.volcanoes()).status,
      'fresh'
    );

    assert.equal(
      managed.activeOperations,
      0
    );

    assert.equal(
      (await managed.volcanoes()).status,
      'fresh'
    );
  }
);

test(
  'managed capacity releases failed operations',
  async () => {
    let calls = 0;

    const managed = new ManagedMagmaClient(
      delegate(async () => {
        calls++;

        if (calls === 1) {
          throw new Error('SYNTHETIC_FAILURE');
        }

        return freshList();
      }),
      1
    );

    await assert.rejects(
      managed.volcanoes(),
      /SYNTHETIC_FAILURE/
    );

    assert.equal(
      managed.activeOperations,
      0
    );

    assert.equal(
      (await managed.volcanoes()).status,
      'fresh'
    );
  }
);

test(
  'managed capacity rejects invalid configuration',
  () => {
    const client = delegate(
      async () => freshList()
    );

    for (const invalid of [
      0, -1, 1.5, 129, NaN, Infinity
    ]) {
      assert.throws(
        () => new ManagedMagmaClient(
          client,
          invalid
        ),
        /INVALID_OPERATION_CAPACITY/
      );
    }
  }
);

test(
  'shutdown takes precedence over capacity rejection',
  async () => {
    const gate = deferred();

    const managed = new ManagedMagmaClient(
      delegate(async () => {
        await gate.promise;
        return freshList();
      }),
      1
    );

    const pending = managed.volcanoes();

    managed.stopAccepting();

    try {
      const response = await managed.volcanoes();

      assert.equal(
        response.status,
        'unavailable'
      );

      if (response.status !== 'unavailable') {
        throw new Error('EXPECTED_REJECTION');
      }

      assert.equal(
        response.error.code,
        'UPSTREAM_UNAVAILABLE'
      );

    } finally {
      gate.release();
      await pending;
      await managed.drain();
    }

    assert.equal(managed.activeOperations, 0);
  }
);

function cacheClient(
  live: MagmaClient,
  read: () => Envelope<VolcanoSummary[]> | null,
  write: (
    result: Envelope<VolcanoSummary[]>
  ) => void
): CachedMagmaClient {

  // Isolated cache doubles intentionally
  // implement only the exercised methods.
  const persistent = {
    getVolcanoes: read,
    putVolcanoes: write
  } as unknown as PersistentResponseCache;

  const locations =
    {} as MemoryLocationCache;

  return new CachedMagmaClient(
    live,
    persistent,
    locations
  );
}

test(
  'cache rejection never leaks unverified fresh result',
  async () => {
    const client = cacheClient(
      delegate(async () => freshList()),
      () => null,
      () => {}
    );

    const result = await client.volcanoes();

    assert.equal(result.status, 'unavailable');

    if (result.status !== 'unavailable') {
      throw new Error('EXPECTED_REJECTION');
    }

    assert.equal(
      result.error.code,
      'INTERNAL_ERROR'
    );

    assert.equal(result.data, null);
  }
);

test(
  'fresh readback is required after refresh',
  async () => {
    let stored:
      Envelope<VolcanoSummary[]> | null = null;

    const client = cacheClient(
      delegate(async () => freshList()),
      () => stored,
      result => {
        stored = result;
      }
    );

    assert.equal(
      (await client.volcanoes()).status,
      'fresh'
    );
  }
);

test(
  'stale readback cannot satisfy fresh refresh',
  async () => {
    let stored:
      Envelope<VolcanoSummary[]> | null = null;

    const client = cacheClient(
      delegate(async () => freshList()),
      () => stored,
      result => {
        if (result.status === 'fresh') {
          stored = {
            ...result,
            status: 'stale'
          };
        }
      }
    );

    const response = await client.volcanoes();

    assert.equal(
      response.status,
      'unavailable'
    );
  }
);

test(
  'unexpected stale live response is rejected',
  async () => {
    const fresh = freshList();

    assert.equal(fresh.status, 'fresh');

    if (fresh.status !== 'fresh') {
      throw new Error('INVALID_TEST_FIXTURE');
    }

    const client = cacheClient(
      delegate(async () => ({
        ...fresh,
        status: 'stale'
      })),
      () => null,
      () => {
        throw new Error('UNEXPECTED_CACHE_WRITE');
      }
    );

    const result = await client.volcanoes();

    assert.equal(result.status, 'unavailable');

    if (result.status !== 'unavailable') {
      throw new Error('EXPECTED_REJECTION');
    }

    assert.equal(
      result.error.code,
      'INTERNAL_ERROR'
    );
  }
);
