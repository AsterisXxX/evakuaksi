import test from 'node:test';
import assert from 'node:assert/strict';

import {
  openMagmaDatabase
} from '../src/storage/magma-db.js';

import {
  QuotaGate
} from '../src/storage/quota-gate.js';

import {
  PersistentResponseCache
} from '../src/storage/response-cache.js';

import {
  MemoryLocationCache
} from '../src/storage/location-cache.js';

import {
  SingleFlight
} from '../src/storage/single-flight.js';

import {
  MagmaUpstreamClient
} from '../src/magma/upstream-client.js';

import {
  LiveMagmaClient
} from '../src/magma/live-client.js';

import {
  CachedMagmaClient
} from '../src/magma/cached-client.js';

const A = {
  lat: -7.542,
  lng: 110.446
};

const B = {
  lat: -7.542001,
  lng: 110.446
};

const rawVolcanoes = [
  {
    ga_code: 'MER',
    ga_nama_gapi: 'Merapi',
    ga_status: 3
  }
];

const rawLocation = {
  success: true,
  data: {
    provinsi: 'SYNTHETIC',
    kab_kota: 'SYNTHETIC',
    volcano: {
      namobj: 'MERAPI',
      indga: 2
    },
    earthquake: null,
    tsunami: null,
    ground_movement: null
  }
};

const rawActivity = {
  data: [{
    gunung_api: {
      code: 'MER',
      nama: 'Merapi',
      status: 3
    },
    laporan_terakhir: {
      noticenumber: 'SYNTHETIC',
      rekomendasi: 'Synthetic recommendation'
    }
  }],
  meta: {
    current_page: 1
  }
};

function setup() {

  const db = openMagmaDatabase(':memory:');

  const started = Date.now();

  let offset = 0;

  const now = () =>
    Math.max(started, Date.now()) + offset;

  const quota = new QuotaGate(
    db,
    {
      protectedMinute: 3,
      protectedDaily: 10,
      publicSecond: 2
    },
    now
  );

  const persistent =
    new PersistentResponseCache(db, now);

  const calls = {
    volcanoes: 0,
    activity: 0,
    location: 0
  };

  const failures = {
    volcanoes: 0,
    activity: 0,
    location: 0
  };

  const fetcher: typeof fetch =
    async input => {

      const url = new URL(String(input));

      let domain: keyof typeof calls;
      let payload: unknown;

      if (
        url.pathname.endsWith('/my-location')
      ) {
        domain = 'location';
        payload = rawLocation;

      } else if (
        url.pathname.endsWith('/volcano/list')
      ) {
        domain = 'volcanoes';
        payload = rawVolcanoes;

      } else {
        domain = 'activity';
        payload = rawActivity;
      }

      calls[domain]++;

      if (failures[domain]) {
        return new Response(null, {
          status: failures[domain],
          headers: {
            'Retry-After': '120'
          }
        });
      }

      return Response.json(payload);
    };

  const upstream = new MagmaUpstreamClient(
    {
      getToken: () => 'synthetic-token',
      invalidate() {}
    },
    fetcher,
    1000,
    quota
  );

  function makeClient() {

    const live = new LiveMagmaClient(
      upstream,
      now,
      persistent
    );

    return new CachedMagmaClient(
      live,
      persistent,
      new MemoryLocationCache(256, now)
    );
  }

  return {
    db,
    quota,
    upstream,
    persistent,
    calls,
    failures,
    makeClient,

    client: makeClient(),

    advance(ms: number) {
      offset += ms;
    },

    close() {
      db.close();
    }
  };
}

test('fresh volcano cache avoids outbound request', async () => {
  const ctx = setup();

  try {
    assert.equal(
      (await ctx.client.volcanoes()).status,
      'fresh'
    );

    assert.equal(
      (await ctx.client.volcanoes()).status,
      'fresh'
    );

    assert.equal(ctx.calls.volcanoes, 1);
  } finally {
    ctx.close();
  }
});

test('fresh activity cache avoids outbound request', async () => {
  const ctx = setup();

  try {
    assert.equal(
      (await ctx.client.activity('MER')).status,
      'fresh'
    );

    assert.equal(
      (await ctx.client.activity('MER')).status,
      'fresh'
    );

    assert.equal(ctx.calls.volcanoes, 1);
    assert.equal(ctx.calls.activity, 1);
  } finally {
    ctx.close();
  }
});

test('identical location reuses memory cache', async () => {
  const ctx = setup();

  try {
    await ctx.client.location(A);
    await ctx.client.location(A);

    assert.equal(ctx.calls.location, 1);
    assert.equal(ctx.calls.volcanoes, 1);
  } finally {
    ctx.close();
  }
});

test('different coordinates remain separate', async () => {
  const ctx = setup();

  try {
    const first = await ctx.client.location(A);
    const second = await ctx.client.location(B);

    assert.deepEqual(first.data?.location, A);
    assert.deepEqual(second.data?.location, B);

    assert.equal(ctx.calls.location, 2);
  } finally {
    ctx.close();
  }
});

test('concurrent identical activity calls coalesce', async () => {
  const ctx = setup();

  try {
    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        ctx.client.activity('MER')
      )
    );

    assert.ok(
      results.every(r => r.status === 'fresh')
    );

    assert.equal(ctx.calls.volcanoes, 1);
    assert.equal(ctx.calls.activity, 1);
  } finally {
    ctx.close();
  }
});

test('concurrent identical locations coalesce', async () => {
  const ctx = setup();

  try {
    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        ctx.client.location(A)
      )
    );

    assert.ok(
      results.every(r => r.status === 'fresh')
    );

    assert.equal(ctx.calls.location, 1);
    assert.equal(ctx.calls.volcanoes, 1);
  } finally {
    ctx.close();
  }
});

test('new adapter reuses persistent reference', async () => {
  const ctx = setup();

  try {
    await ctx.client.volcanoes();

    const second = ctx.makeClient();

    const result = await second.location(A);

    assert.equal(
      result.data?.hazards.find(
        h => h.kind === 'volcano'
      )?.volcanoCode,
      'MER'
    );

    assert.equal(ctx.calls.volcanoes, 1);
  } finally {
    ctx.close();
  }
});

test('failed activity refresh serves stale original', async () => {
  const ctx = setup();

  try {
    const first =
      await ctx.client.activity('MER');

    assert.equal(first.status, 'fresh');

    ctx.advance(301000);

    ctx.failures.activity = 503;

    const result =
      await ctx.client.activity('MER');

    assert.equal(result.status, 'stale');

    assert.equal(
      result.source?.retrievedAt,
      first.source?.retrievedAt
    );

    assert.equal(
      result.expiresAt,
      first.expiresAt
    );
  } finally {
    ctx.close();
  }
});

test('expired location never falls back to stale', async () => {
  const ctx = setup();

  try {
    await ctx.client.location(A);

    ctx.advance(301000);

    ctx.failures.location = 503;

    const result =
      await ctx.client.location(A);

    assert.equal(result.status, 'unavailable');
    assert.equal(result.data, null);
  } finally {
    ctx.close();
  }
});

test('maximum age prevents stale report delivery', async () => {
  const ctx = setup();

  try {
    await ctx.client.activity('MER');

    ctx.advance(86401000);

    ctx.failures.volcanoes = 503;
    ctx.failures.activity = 503;

    const result =
      await ctx.client.activity('MER');

    assert.equal(result.status, 'unavailable');
  } finally {
    ctx.close();
  }
});

test('quota denial prevents outbound protected call', async () => {
  const ctx = setup();

  try {
    for (let i = 0; i < 3; i++) {
      await ctx.upstream.volcanoes();
    }

    await assert.rejects(
      ctx.upstream.volcanoes(),
      /UPSTREAM_RATE_LIMITED/
    );

    assert.equal(ctx.calls.volcanoes, 3);
  } finally {
    ctx.close();
  }
});

test('upstream 429 persists cooldown before next call', async () => {
  const ctx = setup();

  try {
    ctx.failures.volcanoes = 429;

    await assert.rejects(
      ctx.upstream.volcanoes(),
      /UPSTREAM_RATE_LIMITED/
    );

    ctx.failures.volcanoes = 0;

    await assert.rejects(
      ctx.upstream.volcanoes(),
      /UPSTREAM_RATE_LIMITED/
    );

    assert.equal(ctx.calls.volcanoes, 1);

    const decision =
      ctx.quota.reserve('protected');

    assert.equal(decision.allowed, false);

    if (!decision.allowed) {
      assert.equal(decision.reason, 'COOLDOWN');
    }
  } finally {
    ctx.close();
  }
});

test('failed outbound request keeps quota reservation', async () => {
  const ctx = setup();

  try {
    ctx.failures.volcanoes = 503;

    await assert.rejects(
      ctx.upstream.volcanoes()
    );

    const row = ctx.db.prepare(`
      SELECT COUNT(*) AS count
      FROM quota_events
      WHERE scope = 'protected'
    `).get();

    assert.equal(row?.count, 1);
  } finally {
    ctx.close();
  }
});

test('quota storage failure blocks outbound fetch', async () => {
  const ctx = setup();

  try {
    ctx.db.exec('DROP TABLE quota_events');

    await assert.rejects(
      ctx.upstream.volcanoes()
    );

    assert.equal(ctx.calls.volcanoes, 0);
  } finally {
    ctx.close();
  }
});

test('location lookup does not persist coordinates', async () => {
  const ctx = setup();

  try {
    await ctx.client.location(A);

    const rows = ctx.db.prepare(`
      SELECT cache_key, payload_json
      FROM response_cache
    `).all();

    assert.ok(rows.length > 0);

    assert.ok(
      rows.every(
        row => row.cache_key === 'volcanoes'
      )
    );

    assert.equal(
      JSON.stringify(rows).includes('-7.542'),
      false
    );
  } finally {
    ctx.close();
  }
});

test('invalid location consumes no quota', async () => {
  const ctx = setup();

  try {
    const result = await ctx.client.location({
      lat: 0,
      lng: 0
    });

    assert.equal(
      result.error?.code,
      'INVALID_INPUT'
    );

    const row = ctx.db.prepare(`
      SELECT COUNT(*) AS count
      FROM quota_events
    `).get();

    assert.equal(row?.count, 0);
  } finally {
    ctx.close();
  }
});

test('cache hit consumes no additional quota', async () => {
  const ctx = setup();

  try {
    await ctx.client.activity('MER');

    for (let i = 0; i < 10; i++) {
      await ctx.client.activity('MER');
    }

    const row = ctx.db.prepare(`
      SELECT COUNT(*) AS count
      FROM quota_events
    `).get();

    assert.equal(row?.count, 2);
  } finally {
    ctx.close();
  }
});

test('single-flight capacity rejects distinct excess work', async () => {
  const flight = new SingleFlight(1);

  let release!: (value: number) => void;

  const first = flight.run(
    'first',
    () => new Promise<number>(resolve => {
      release = resolve;
    })
  );

  try {
    await assert.rejects(
      flight.run('second', async () => 2),
      /SINGLE_FLIGHT_CAPACITY/
    );
  } finally {
    release(1);
    await first;
  }

  assert.equal(flight.size, 0);
});

test('failed single-flight operation releases key', async () => {
  const flight = new SingleFlight();

  await assert.rejects(
    flight.run('key', async () => {
      throw new Error('Synthetic failure');
    })
  );

  assert.equal(flight.size, 0);

  assert.equal(
    await flight.run('key', async () => 42),
    42
  );
});

test('stale data is available during upstream cooldown', async () => {
  const ctx = setup();

  try {
    await ctx.client.activity('MER');

    ctx.advance(301000);

    ctx.quota.block('protected', 120);

    const result =
      await ctx.client.activity('MER');

    assert.equal(result.status, 'stale');

    assert.equal(ctx.calls.activity, 1);
  } finally {
    ctx.close();
  }
});
