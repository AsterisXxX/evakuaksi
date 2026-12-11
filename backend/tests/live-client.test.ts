import test from 'node:test';
import assert from 'node:assert/strict';

import {
  LiveMagmaClient
} from '../src/magma/live-client.js';

import {
  UpstreamError,
  type UpstreamResult
} from '../src/magma/upstream-client.js';

import {
  freshEnvelope
} from '../src/magma/envelope.js';

const retrievedAt =
  '2026-12-11T12:00:00.000Z';

const now = Date.parse(retrievedAt);

const coords = {
  lat: -7.542,
  lng: 110.446
};

const rawLocation = {
  success: true,
  data: {
    provinsi: 'CONTOH',
    kab_kota: 'CONTOH',

    volcano: {
      namobj: 'MERAPI',
      indga: 2
    },

    earthquake: null,
    tsunami: null,
    ground_movement: null
  }
};

const rawVolcanoes = [
  {
    ga_code: 'MER',
    ga_nama_gapi: 'Merapi',
    ga_status: 3
  }
];

const rawActivity = {
  data: [
    {
      gunung_api: {
        code: 'MER',
        nama: 'Merapi',
        status: 3
      },

      laporan_terakhir: {
        noticenumber: 'SYNTHETIC-1',
        rekomendasi:
          'Synthetic test recommendation'
      }
    }
  ],

  meta: {
    current_page: 1
  }
};

function response(
  payload: unknown,
  endpoint: string
): UpstreamResult {
  return {
    payload,
    endpoint,
    retrievedAt
  };
}

function setup() {
  const calls = {
    location: 0,
    volcanoes: 0,
    activity: 0
  };

  let clock = now;

  const transport = {
    async location(
      _lat: number,
      _lng: number
    ) {
      calls.location++;

      return response(
        rawLocation,
        '/api/public/geohazard/my-location'
      );
    },

    async volcanoes() {
      calls.volcanoes++;

      return response(
        rawVolcanoes,
        '/api/v2/volcano/list'
      );
    },

    async activity(code: string) {
      calls.activity++;

      return response(
        rawActivity,
        '/api/v2/volcano/var/' + code
      );
    }
  };

  const client = new LiveMagmaClient(
    transport,
    () => clock
  );

  return {
    calls,
    transport,
    client,

    advance(ms: number) {
      clock += ms;
    }
  };
}

test('live volcano list returns fresh envelope', async () => {
  const ctx = setup();

  const result =
    await ctx.client.volcanoes();

  assert.equal(result.status, 'fresh');

  assert.equal(
    result.data?.[0]?.code,
    'MER'
  );

  assert.equal(
    result.source?.provider,
    'MAGMA Indonesia, PVMBG'
  );

  assert.equal(
    result.expiresAt,
    '2026-12-11T13:00:00.000Z'
  );
});

test('location returns correct TTL and resolved code', async () => {
  const ctx = setup();

  const result =
    await ctx.client.location(coords);

  assert.equal(result.status, 'fresh');

  assert.equal(
    result.expiresAt,
    '2026-12-11T12:05:00.000Z'
  );

  assert.equal(
    result.data?.hazards.find(
      item => item.kind === 'volcano'
    )?.volcanoCode,
    'MER'
  );

  assert.equal(ctx.calls.location, 1);
  assert.equal(ctx.calls.volcanoes, 1);
});

test('location rejects unsupported coordinates locally', async () => {
  const ctx = setup();

  const result =
    await ctx.client.location({
      lat: 0,
      lng: 0
    });

  assert.equal(result.status, 'unavailable');

  assert.equal(
    result.error?.code,
    'INVALID_INPUT'
  );

  assert.equal(ctx.calls.location, 0);
});

test('public location survives protected auth failure', async () => {
  const ctx = setup();

  ctx.transport.volcanoes = async () => {
    throw new UpstreamError(
      'AUTH_UNAVAILABLE',
      401
    );
  };

  const result =
    await ctx.client.location(coords);

  assert.equal(result.status, 'fresh');

  const hazard = result.data?.hazards.find(
    item => item.kind === 'volcano'
  );

  assert.equal(hazard?.coverage, 'identified');
  assert.equal(hazard?.volcanoCode, null);
});

test('location without volcano does not fetch reference', async () => {
  const ctx = setup();

  ctx.transport.location = async () =>
    response({
      success: true,
      data: {
        volcano: null
      }
    }, '/api/public/geohazard/my-location');

  const result =
    await ctx.client.location(coords);

  assert.equal(result.status, 'fresh');
  assert.equal(ctx.calls.volcanoes, 0);
});

test('reference list is reused during valid TTL', async () => {
  const ctx = setup();

  await ctx.client.location(coords);
  await ctx.client.location(coords);

  assert.equal(ctx.calls.location, 2);
  assert.equal(ctx.calls.volcanoes, 1);
});

test('expired reference list is refreshed', async () => {
  const ctx = setup();

  await ctx.client.location(coords);

  ctx.advance(3600000);

  await ctx.client.location(coords);

  assert.equal(ctx.calls.volcanoes, 2);
});

test('concurrent reference requests are coalesced', async () => {
  const ctx = setup();

  const results = await Promise.all([
    ctx.client.volcanoes(),
    ctx.client.volcanoes(),
    ctx.client.volcanoes()
  ]);

  assert.equal(ctx.calls.volcanoes, 1);

  assert.ok(
    results.every(
      item => item.status === 'fresh'
    )
  );
});

test('activity returns official recommendation envelope', async () => {
  const ctx = setup();

  const result =
    await ctx.client.activity('MER');

  assert.equal(result.status, 'fresh');

  assert.equal(
    result.data?.officialRecommendation,
    'Synthetic test recommendation'
  );

  assert.equal(
    result.source?.publishedAt,
    null
  );

  assert.match(
    result.data?.revisionKey ?? '',
    /^[0-9a-f]{64}$/
  );

  assert.equal(ctx.calls.activity, 1);
});

test('unknown volcano never reaches activity endpoint', async () => {
  const ctx = setup();

  const result =
    await ctx.client.activity('UNKNOWN');

  assert.equal(result.status, 'unavailable');
  assert.equal(result.error?.code, 'NOT_FOUND');

  assert.equal(ctx.calls.activity, 0);
});

test('invalid volcano code is rejected locally', async () => {
  const ctx = setup();

  const result =
    await ctx.client.activity('../login');

  assert.equal(
    result.error?.code,
    'INVALID_INPUT'
  );

  assert.equal(ctx.calls.volcanoes, 0);
  assert.equal(ctx.calls.activity, 0);
});

test('reference failure prevents false not-found result', async () => {
  const ctx = setup();

  ctx.transport.volcanoes = async () => {
    throw new UpstreamError(
      'UPSTREAM_UNAVAILABLE'
    );
  };

  const result =
    await ctx.client.activity('MER');

  assert.equal(
    result.error?.code,
    'UPSTREAM_UNAVAILABLE'
  );

  assert.equal(ctx.calls.activity, 0);
});

test('upstream rate limit preserves Retry-After', async () => {
  const ctx = setup();

  ctx.transport.volcanoes = async () => {
    throw new UpstreamError(
      'UPSTREAM_RATE_LIMITED',
      429,
      60
    );
  };

  const result =
    await ctx.client.volcanoes();

  assert.equal(
    result.error?.code,
    'RATE_LIMITED'
  );

  assert.equal(
    result.error?.retryAfterSeconds,
    60
  );
});

test('malformed upstream payload is unavailable', async () => {
  const ctx = setup();

  ctx.transport.volcanoes = async () =>
    response(
      { unexpected: true },
      '/api/v2/volcano/list'
    );

  const result =
    await ctx.client.volcanoes();

  assert.equal(
    result.error?.code,
    'UPSTREAM_UNAVAILABLE'
  );

  assert.equal(result.data, null);
});

test('empty volcano list cannot prove unknown code', async () => {
  const ctx = setup();

  ctx.transport.volcanoes = async () =>
    response([], '/api/v2/volcano/list');

  const result =
    await ctx.client.activity('MER');

  assert.equal(
    result.error?.code,
    'UPSTREAM_UNAVAILABLE'
  );

  assert.equal(ctx.calls.activity, 0);
});

test('empty activity is not treated as unknown volcano', async () => {
  const ctx = setup();

  ctx.transport.activity = async () =>
    response({
      data: [],
      meta: {
        current_page: 1
      }
    }, '/api/v2/volcano/var/MER');

  const result =
    await ctx.client.activity('MER');

  assert.equal(
    result.error?.code,
    'UPSTREAM_UNAVAILABLE'
  );
});

test('freshness rejects invalid timestamp', () => {
  assert.throws(() =>
    freshEnvelope(
      {},
      {
        payload: {},
        endpoint: '/example',
        retrievedAt: 'invalid'
      },
      300
    )
  );
});

test('unexpected errors are sanitized', async () => {
  const ctx = setup();

  ctx.transport.volcanoes = async () => {
    throw new Error(
      'Synthetic sensitive internal detail'
    );
  };

  const result =
    await ctx.client.volcanoes();

  assert.equal(
    result.error?.code,
    'INTERNAL_ERROR'
  );

  assert.equal(
    JSON.stringify(result)
      .includes('sensitive internal detail'),
    false
  );
});
