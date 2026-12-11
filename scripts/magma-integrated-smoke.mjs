import assert from 'node:assert/strict';

import {
  mkdtempSync,
  rmSync,
  statSync
} from 'node:fs';

import {
  homedir
} from 'node:os';

import {
  join
} from 'node:path';

import {
  openMagmaDatabase
} from '../backend/dist/storage/magma-db.js';

import {
  QuotaGate
} from '../backend/dist/storage/quota-gate.js';

import {
  PersistentResponseCache
} from '../backend/dist/storage/response-cache.js';

import {
  MemoryLocationCache
} from '../backend/dist/storage/location-cache.js';

import {
  PersistentTokenStore
} from '../backend/dist/magma/token-store.js';

import {
  MagmaUpstreamClient
} from '../backend/dist/magma/upstream-client.js';

import {
  LiveMagmaClient
} from '../backend/dist/magma/live-client.js';

import {
  CachedMagmaClient
} from '../backend/dist/magma/cached-client.js';

process.umask(0o077);

const runtime = join(
  homedir(),
  'runtime/evakuaksi'
);

const tokenPath = join(
  runtime,
  'secrets/magma-token.json'
);

const coords = {
  lat: -7.542,
  lng: 110.446
};

const calls = {
  public: 0,
  protected: 0
};

let auditDb;

const reservationEvidence = {
  public: 0,
  protected: 0
};

const guardedFetch = async (input, init) => {

  const url = new URL(String(input));

  assert.equal(
    url.origin,
    'https://vsi.esdm.go.id'
  );

  assert.equal(init?.method, 'GET');

  const paths = [
    '/data/api/public/geohazard/my-location',
    '/data/api/v2/volcano/list',
    '/data/api/v2/volcano/var/MER'
  ];

  assert.ok(paths.includes(url.pathname));

  const scope = url.pathname.includes(
    '/api/public/'
  ) ? 'public' : 'protected';

  const headers = new Headers(init?.headers);

  if (scope === 'public') {
    assert.equal(
      headers.has('authorization'),
      false
    );

    assert.ok(calls.public < 1);

  } else {
    assert.ok(
      headers.get('authorization')
        ?.startsWith('Bearer ')
    );

    assert.ok(calls.protected < 2);
  }

  assert.ok(auditDb);

  const reservation = auditDb.prepare(`
    SELECT COUNT(*) AS count
    FROM quota_events
    WHERE scope = ?
  `).get(scope);

  const expected =
    scope === 'public'
      ? 1
      : calls.protected + 1;

  assert.equal(
    Number(reservation?.count ?? 0),
    expected
  );

  reservationEvidence[scope]++;

  console.log(
    'QUOTA_RESERVED_BEFORE_FETCH=' + scope
  );

  calls[scope]++;

  const started = Date.now();

  const response = await fetch(input, init);

  console.log(JSON.stringify({
    endpoint: url.pathname,
    scope,
    http: response.status,
    latencyMs: Date.now() - started
  }));

  return response;
};

function requireFresh(result, name) {

  if (result.status !== 'fresh') {

    console.error(
      name + '_STATUS=' + result.status
    );

    console.error(
      name + '_ERROR=' +
      (result.error?.code ?? 'UNKNOWN')
    );

    throw new Error(
      name + '_NOT_FRESH'
    );
  }

  assert.equal(
    result.source.provider,
    'MAGMA Indonesia, PVMBG'
  );

  assert.ok(
    Date.parse(result.expiresAt) >
      Date.now()
  );

  return result;
}

async function main() {

  console.log('=== CP-10H CONTROLLED LIVE SMOKE ===');

  assert.equal(
    process.env.WSL_DISTRO_NAME,
    'EVAKUAKSI'
  );

  const dataDir = join(runtime, 'data');

  assert.equal(
    statSync(dataDir).mode & 0o777,
    0o700
  );

  const tokens =
    new PersistentTokenStore(tokenPath);

  // Validate the real stored token without
  // printing or transmitting it.
  assert.ok(tokens.getToken().length > 0);

  console.log('REAL_TOKEN_LOADER=PASS');
  console.log('TOKEN_VALUE_PRINTED=NO');

  const directory = mkdtempSync(
    join(dataDir, '.live-smoke-')
  );

  const filename = join(
    directory,
    'smoke.sqlite'
  );

  let db;

  try {
    db = openMagmaDatabase(filename);
    auditDb = db;

    const quota = new QuotaGate(
      db,
      {
        protectedMinute: 2,
        protectedDaily: 2,
        publicSecond: 1
      }
    );

    const persistent =
      new PersistentResponseCache(db);

    const locations =
      new MemoryLocationCache();

    const upstream = new MagmaUpstreamClient(
      tokens,
      guardedFetch,
      10000,
      quota
    );

    const live = new LiveMagmaClient(
      upstream,
      Date.now,
      persistent
    );

    const client = new CachedMagmaClient(
      live,
      persistent,
      locations
    );

    console.log('--- VOLCANO REFERENCE ---');

    const volcanoes = requireFresh(
      await client.volcanoes(),
      'VOLCANOES'
    );

    assert.ok(
      volcanoes.data.some(
        item => item.code === 'MER'
      )
    );

    console.log('VOLCANO_COUNT=' +
      volcanoes.data.length);

    console.log('LIVE_VOLCANOES=PASS');

    console.log('--- LOCATION CONTEXT ---');

    const location = requireFresh(
      await client.location(coords),
      'LOCATION'
    );

    assert.deepEqual(
      location.data.location,
      coords
    );

    assert.equal(
      location.data.hazards.length,
      4
    );

    const volcanoHazard =
      location.data.hazards.find(
        item => item.kind === 'volcano'
      );

    assert.equal(
      volcanoHazard?.volcanoCode,
      'MER'
    );

    console.log(JSON.stringify({
      province: location.data.province,
      city: location.data.city,
      hazardCount:
        location.data.hazards.length,
      resolvedVolcano:
        volcanoHazard.volcanoCode
    }));

    console.log('LIVE_LOCATION=PASS');

    console.log('--- ACTIVITY REPORT ---');

    const activity = requireFresh(
      await client.activity('MER'),
      'ACTIVITY'
    );

    assert.equal(
      activity.data.volcanoCode,
      'MER'
    );

    assert.ok(
      activity.data.officialRecommendation
        ?.trim()
    );

    assert.match(
      activity.data.revisionKey,
      /^[a-f0-9]{64}$/
    );

    console.log(JSON.stringify({
      volcanoCode:
        activity.data.volcanoCode,

      officialStatus:
        activity.data.officialStatus,

      noticeNumber:
        activity.data.noticeNumber,

      revisionKey:
        activity.data.revisionKey,

      recommendationLength:
        activity.data.officialRecommendation.length
    }));

    console.log('LIVE_ACTIVITY=PASS');

    console.log('--- CACHE REPLAY ---');

    const before = calls.public +
      calls.protected;

    for (let i = 0; i < 3; i++) {

      assert.deepEqual(
        await client.volcanoes(),
        volcanoes
      );

      assert.deepEqual(
        await client.location(coords),
        location
      );

      assert.deepEqual(
        await client.activity('MER'),
        activity
      );
    }

    assert.equal(
      calls.public + calls.protected,
      before
    );

    console.log('CACHE_REPLAY_REQUESTS=9');
    console.log('CACHE_REPLAY_OUTBOUND=0');
    console.log('CACHE_REPLAY=PASS');

    console.log('--- DATABASE AUDIT ---');

    const reservations = db.prepare(`
      SELECT scope, COUNT(*) AS count
      FROM quota_events
      GROUP BY scope
      ORDER BY scope
    `).all();

    console.log(
      JSON.stringify(reservations)
    );

    assert.equal(
      reservations.find(
        row => row.scope === 'protected'
      )?.count,
      2
    );

    const retainedPublic = Number(
      reservations.find(
        row => row.scope === 'public'
      )?.count ?? 0
    );

    assert.ok(
      retainedPublic === 0 ||
      retainedPublic === 1
    );

    assert.equal(
      reservationEvidence.public,
      1
    );

    assert.equal(
      reservationEvidence.protected,
      2
    );

    console.log(
      'PUBLIC_ROLLING_EVENTS_RETAINED=' +
      retainedPublic
    );

    console.log(
      'PUBLIC_RESERVATION_VERIFIED_BEFORE_FETCH=PASS'
    );

    console.log(
      'PROTECTED_RESERVATIONS_VERIFIED_BEFORE_FETCH=PASS'
    );

    const cacheKeys = db.prepare(`
      SELECT cache_key
      FROM response_cache
      ORDER BY cache_key
    `).all().map(
      row => row.cache_key
    );

    assert.deepEqual(
      cacheKeys,
      [
        'activity:MER',
        'volcanoes'
      ]
    );

    console.log('PERSISTENT_CACHE_KEYS=' +
      JSON.stringify(cacheKeys));

    console.log('LOCATION_PERSISTED=NO');
    console.log('QUOTA_ACCOUNTING=PASS');

    locations.clear();

    auditDb = undefined;
    db.close();
    db = undefined;

    console.log('--- DATABASE RESTART ---');

    db = openMagmaDatabase(filename);

    const restored =
      new PersistentResponseCache(db);

    assert.deepEqual(
      restored.getVolcanoes(),
      volcanoes
    );

    assert.deepEqual(
      restored.getActivity('MER'),
      activity
    );

    assert.equal(
      new MemoryLocationCache().get(coords),
      null
    );

    console.log('PERSISTENT_CACHE_RESTART=PASS');
    console.log('LOCATION_CACHE_RESTART_EMPTY=PASS');

    assert.equal(calls.public, 1);
    assert.equal(calls.protected, 2);

    console.log('PUBLIC_REQUESTS=' +
      calls.public);

    console.log('PROTECTED_REQUESTS=' +
      calls.protected);

    console.log('LOGIN_REQUESTS=0');
    console.log('AUTOMATIC_RETRIES=0');
    console.log('EXPRESS_LISTENER_CREATED=NO');
    console.log('CP10H_LIVE_SMOKE=PASS');

  } finally {

    auditDb = undefined;

    if (db) db.close();

    rmSync(directory, {
      recursive: true,
      force: true
    });
  }
}

try {
  await main();

} catch {
  console.error('CP10H_LIVE_SMOKE=FAIL');

  console.log('PUBLIC_REQUESTS=' +
    calls.public);

  console.log('PROTECTED_REQUESTS=' +
    calls.protected);

  console.log('LOGIN_REQUESTS=0');

  process.exitCode = 1;
}
