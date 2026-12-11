import test from 'node:test';
import assert from 'node:assert/strict';

import request from 'supertest';

import type {
  MagmaClient,
  Envelope,
  Coordinates,
  HazardContext,
  VolcanoSummary,
  OfficialDisasterReport
} from '@evakuaksi/contracts';

import {
  createApp
} from '../src/app.js';

import {
  loadConfig
} from '../src/config/env.js';

import {
  unavailable
} from '../src/middleware/errors.js';

import {
  createRevisionKey
} from '../src/magma/revision.js';

import {
  ManagedMagmaClient
} from '../src/bootstrap/client-lifecycle.js';

const retrievedAt =
  '2026-12-11T12:00:00.000Z';

function fresh<T>(
  data: T,
  endpoint: string,
  ttl = 300
): Envelope<T> {

  return {

    status: 'fresh',
    data,

    source: {

      provider: 'MAGMA Indonesia, PVMBG',
      endpoint,
      retrievedAt,
      publishedAt: null
    },

    expiresAt: new Date(
      Date.parse(retrievedAt) +
      ttl * 1000
    ).toISOString(),

    error: null
  };
}

function setup(
  admissionPolicy = {

    requests: 120,
    windowMs: 10000,
    maxConcurrent: 32
  }
) {

  const calls = {
    location: 0,
    volcanoes: 0,
    activity: 0
  };

  const delegate: MagmaClient = {

    async location(coords: Coordinates) {

      calls.location++;

      return fresh<HazardContext>({

        location: coords,
        province: 'SYNTHETIC',
        city: 'SYNTHETIC',

        hazards: [
          'volcano',
          'earthquake',
          'tsunami',
          'ground_movement'
        ].map(kind => ({

          kind: kind as
            HazardContext['hazards'][number]['kind'],

          coverage: 'unknown',
          officialClassification: null,
          officialObjectName: null,
          volcanoCode: null
        }))

      }, '/api/public/geohazard/my-location');
    },

    async volcanoes() {

      calls.volcanoes++;

      return fresh<VolcanoSummary[]>([
        {
          code: 'DEMO',
          name: 'SYNTHETIC',
          officialStatus: '1'
        }
      ], '/api/v2/volcano/list', 3600);
    },

    async activity(code: string) {

      calls.activity++;

      if (code !== 'DEMO') {

        return unavailable(
          'NOT_FOUND',
          'Unknown synthetic volcano'
        );
      }

      return fresh<OfficialDisasterReport>({

        volcanoCode: code,
        volcanoName: 'SYNTHETIC',
        officialStatus: '1',
        noticeNumber: 'DEMO-1',

        officialRecommendation:
          'Synthetic test only',

        publishedAt: null,

        revisionKey: createRevisionKey(
          code,
          '1',
          'Synthetic test only'
        )

      }, '/api/v2/volcano/var/' + code);
    }
  };

  const managed =
    new ManagedMagmaClient(delegate);

  const config = loadConfig({

    NODE_ENV: 'test',
    MAGMA_MODE: 'live'
  });

  const app = createApp(config, {

    liveClient: managed,
    admissionPolicy
  });

  return {
    app,
    calls,
    delegate,
    managed
  };
}

test('live mode requires injected client', () => {

  const config = loadConfig({

    NODE_ENV: 'test',
    MAGMA_MODE: 'live'
  });

  assert.throws(
    () => createApp(config)
  );
});

test('live HTTP health remains upstream independent', async () => {

  const ctx = setup();

  const response = await request(ctx.app)
    .get('/api/health');

  assert.equal(response.status, 200);

  assert.deepEqual(
    response.body,
    { ok: true }
  );

  assert.deepEqual(
    ctx.calls,
    {
      location: 0,
      volcanoes: 0,
      activity: 0
    }
  );
});

test('live HTTP volcanoes follows envelope contract', async () => {

  const ctx = setup();

  const response = await request(ctx.app)
    .get('/api/volcanoes');

  assert.equal(response.status, 200);

  assert.equal(
    response.body.status,
    'fresh'
  );

  assert.equal(
    response.body.data[0].code,
    'DEMO'
  );

  assert.equal(
    response.headers['x-evakuaksi-mode'],
    'live'
  );

  assert.equal(
    response.headers['cache-control'],
    'no-store'
  );
});

test('live HTTP location preserves exact coordinates', async () => {

  const ctx = setup();

  const response = await request(ctx.app)
    .get(
      '/api/hazards/location' +
      '?lat=-7.542001&lng=110.446'
    );

  assert.equal(response.status, 200);

  assert.deepEqual(
    response.body.data.location,

    {
      lat: -7.542001,
      lng: 110.446
    }
  );

  assert.equal(ctx.calls.location, 1);
});

test('invalid HTTP coordinates do not reach client', async () => {

  const ctx = setup();

  const response = await request(ctx.app)
    .get(
      '/api/hazards/location' +
      '?lat=91&lng=110'
    );

  assert.equal(response.status, 400);

  assert.equal(ctx.calls.location, 0);
});

test('duplicate HTTP coordinates are rejected', async () => {

  const ctx = setup();

  const response = await request(ctx.app)
    .get(
      '/api/hazards/location' +
      '?lat=0&lat=1&lng=110'
    );

  assert.equal(response.status, 400);
  assert.equal(ctx.calls.location, 0);
});

test('live HTTP activity preserves revision hash', async () => {

  const ctx = setup();

  const response = await request(ctx.app)
    .get('/api/volcanoes/DEMO/activity');

  assert.equal(response.status, 200);

  assert.match(
    response.body.data.revisionKey,
    /^[a-f0-9]{64}$/
  );
});

test('unknown volcano returns contract 404', async () => {

  const ctx = setup();

  const response = await request(ctx.app)
    .get('/api/volcanoes/UNKNOWN/activity');

  assert.equal(response.status, 404);

  assert.equal(
    response.body.error.code,
    'NOT_FOUND'
  );
});

test('upstream unavailability returns HTTP 503', async () => {

  const ctx = setup();

  ctx.delegate.volcanoes = async () =>
    unavailable(
      'UPSTREAM_UNAVAILABLE',
      'Synthetic failure'
    );

  const response = await request(ctx.app)
    .get('/api/volcanoes');

  assert.equal(response.status, 503);

  assert.equal(
    response.body.status,
    'unavailable'
  );

  assert.equal(response.body.data, null);
});

test('stale envelope returns HTTP 200 with stale marker', async () => {

  const ctx = setup();

  const original =
    await ctx.delegate.volcanoes();

  assert.equal(original.status, 'fresh');

  ctx.delegate.volcanoes = async () => ({

    ...original,
    status: 'stale'
  });

  const response = await request(ctx.app)
    .get('/api/volcanoes');

  assert.equal(response.status, 200);

  assert.equal(
    response.body.status,
    'stale'
  );

  assert.equal(
    response.body.source.retrievedAt,
    retrievedAt
  );
});

test('upstream rate limit preserves HTTP Retry-After', async () => {

  const ctx = setup();

  ctx.delegate.volcanoes = async () => ({

    status: 'unavailable',
    data: null,
    source: null,
    expiresAt: null,

    error: {

      code: 'RATE_LIMITED',
      message: 'Synthetic limit',
      retryAfterSeconds: 60
    }
  });

  const response = await request(ctx.app)
    .get('/api/volcanoes');

  assert.equal(response.status, 429);

  assert.equal(
    response.headers['retry-after'],
    '60'
  );
});

test('HTTP admission rate limit blocks excess work', async () => {

  const ctx = setup({

    requests: 2,
    windowMs: 60000,
    maxConcurrent: 32
  });

  for (let i = 0; i < 2; i++) {

    const response = await request(ctx.app)
      .get('/api/volcanoes');

    assert.equal(response.status, 200);
  }

  const response = await request(ctx.app)
    .get('/api/volcanoes');

  assert.equal(response.status, 429);

  assert.equal(
    response.body.error.code,
    'RATE_LIMITED'
  );

  assert.ok(
    Number(
      response.headers['retry-after']
    ) > 0
  );

  assert.equal(ctx.calls.volcanoes, 2);
});

test('health remains available during admission limit', async () => {

  const ctx = setup({

    requests: 1,
    windowMs: 60000,
    maxConcurrent: 32
  });

  await request(ctx.app)
    .get('/api/volcanoes');

  const limited = await request(ctx.app)
    .get('/api/volcanoes');

  assert.equal(limited.status, 429);

  const health = await request(ctx.app)
    .get('/api/health');

  assert.equal(health.status, 200);
});

test('HTTP concurrency limiter blocks excess simultaneous work', async () => {

  const ctx = setup({

    requests: 120,
    windowMs: 10000,
    maxConcurrent: 1
  });

  const original =
    ctx.delegate.volcanoes.bind(ctx.delegate);

  let entered!: () => void;
  let release!: () => void;

  const started = new Promise<void>(
    resolve => {
      entered = resolve;
    }
  );

  const gate = new Promise<void>(
    resolve => {
      release = resolve;
    }
  );

  ctx.delegate.volcanoes = async () => {

    entered();

    await gate;

    return original();
  };

  const first = request(ctx.app)
    .get('/api/volcanoes')
    .timeout({ deadline: 5000 })
    .then(result => result);

  try {

    await started;

    const second = await request(ctx.app)
      .get('/api/volcanoes')
      .timeout({ deadline: 5000 });

    assert.equal(second.status, 429);

  } finally {

    release();

    assert.equal(
      (await first).status,
      200
    );
  }

  const third = await request(ctx.app)
    .get('/api/volcanoes');

  assert.equal(third.status, 200);
});

test('unexpected client error is sanitized over HTTP', async () => {

  const ctx = setup();

  ctx.delegate.volcanoes = async () => {

    throw new Error(
      'SYNTHETIC_SENSITIVE_VALUE'
    );
  };

  const response = await request(ctx.app)
    .get('/api/volcanoes');

  assert.equal(response.status, 500);

  assert.equal(
    JSON.stringify(response.body)
      .includes(
        'SYNTHETIC_SENSITIVE_VALUE'
      ),
    false
  );
});

test('managed client rejects new work during shutdown', async () => {

  const ctx = setup();

  ctx.managed.stopAccepting();

  const response = await request(ctx.app)
    .get('/api/volcanoes');

  assert.equal(response.status, 503);

  assert.equal(ctx.calls.volcanoes, 0);
});

test('managed client drains pending operations before closure', async () => {

  const ctx = setup();

  const original =
    ctx.delegate.volcanoes.bind(ctx.delegate);

  let release!: () => void;

  const gate = new Promise<void>(
    resolve => {
      release = resolve;
    }
  );

  ctx.delegate.volcanoes = async () => {

    await gate;

    return original();
  };

  const pending = ctx.managed.volcanoes();

  assert.equal(
    ctx.managed.activeOperations,
    1
  );

  let drained = false;

  const draining = ctx.managed.drain()
    .then(() => {
      drained = true;
    });

  try {

    await Promise.resolve();

    assert.equal(drained, false);

    const rejected =
      await ctx.managed.volcanoes();

    assert.equal(
      rejected.status,
      'unavailable'
    );

  } finally {

    release();

    await pending;
    await draining;
  }

  assert.equal(drained, true);

  assert.equal(
    ctx.managed.activeOperations,
    0
  );
});

test('production accepts explicitly injected live client', async () => {
  const ctx = setup();

  const config = loadConfig({
    NODE_ENV: 'production',
    MAGMA_MODE: 'live'
  });

  const app = createApp(config, {
    liveClient: ctx.managed
  });

  const health = await request(app)
    .get('/api/health');

  assert.equal(health.status, 200);

  const list = await request(app)
    .get('/api/volcanoes');

  assert.equal(list.status, 200);
  assert.equal(list.body.status, 'fresh');

  assert.equal(
    list.headers['x-evakuaksi-mode'],
    'live'
  );

  assert.equal(
    list.headers['cache-control'],
    'no-store'
  );

  assert.equal(ctx.calls.volcanoes, 1);
});

test('fixture cannot accidentally accept live dependency', () => {

  const ctx = setup();

  const config = loadConfig({

    NODE_ENV: 'test',
    MAGMA_MODE: 'fixture'
  });

  assert.throws(() =>

    createApp(config, {
      liveClient: ctx.managed
    })
  );
});
