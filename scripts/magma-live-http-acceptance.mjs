import assert from 'node:assert/strict';

import { homedir } from 'node:os';
import { join } from 'node:path';

import { DatabaseSync } from 'node:sqlite';

assert.equal(
  process.env.WSL_DISTRO_NAME,
  'EVAKUAKSI'
);

const BASE = 'http://127.0.0.1:3201';

const filename = join(
  homedir(),
  'runtime/evakuaksi/data/magma.sqlite'
);

function protectedReservations() {

  const db = new DatabaseSync(
    filename,
    { readOnly: true }
  );

  try {

    const dayStart =
      Math.floor(Date.now() / 86400000)
      * 86400000;

    return db.prepare(`
      SELECT COUNT(*) AS count
      FROM quota_events
      WHERE scope = 'protected'
        AND requested_at_ms >= ?
    `).get(dayStart).count;

  } finally {

    db.close();
  }
}

async function http(path) {

  const started = Date.now();

  const response = await fetch(
    BASE + path,

    {
      signal: AbortSignal.timeout(25000),

      redirect: 'error'
    }
  );

  const body = await response.json();

  // Do not print full URLs, coordinates,
  // upstream payloads or credentials.
  console.log(JSON.stringify({
    endpoint: path.split('?')[0],
    http: response.status,
    latencyMs: Date.now() - started,
    status: body.status ?? null,
    errorCode: body.error?.code ?? null
  }));

  return {
    status: response.status,
    headers: response.headers,
    body
  };
}

function requireFresh(response) {

  assert.equal(response.status, 200);

  assert.equal(
    response.headers.get('x-evakuaksi-mode'),
    'live'
  );

  assert.equal(
    response.headers.get('cache-control'),
    'no-store'
  );

  assert.equal(response.body.status, 'fresh');

  assert.equal(
    response.body.source.provider,
    'MAGMA Indonesia, PVMBG'
  );

  assert.ok(
    Date.parse(response.body.expiresAt)
      > Date.now()
  );

  return response.body;
}

try {

  console.log('=== CP-11H3 LIVE HTTP ACCEPTANCE ===');

  const before = protectedReservations();

  console.log(
    'PROTECTED_RESERVATIONS_BEFORE=' + before
  );

  const health = await http('/api/health');

  assert.equal(health.status, 200);
  assert.deepEqual(health.body, { ok: true });

  assert.equal(
    protectedReservations(),
    before
  );

  console.log('LIVE_HTTP_HEALTH=PASS');

  const invalid = await http(
    '/api/hazards/location?lat=91&lng=110'
  );

  assert.equal(invalid.status, 400);

  assert.equal(
    invalid.body.error.code,
    'INVALID_INPUT'
  );

  console.log('LIVE_HTTP_VALIDATION=PASS');

  const list = requireFresh(
    await http('/api/volcanoes')
  );

  assert.ok(
    list.data.some(item => item.code === 'MER')
  );

  console.log('VOLCANO_COUNT=' + list.data.length);
  console.log('LIVE_HTTP_VOLCANOES=PASS');

  const locationPath =
    '/api/hazards/location?lat=-7.542&lng=110.446';

  const location = requireFresh(
    await http(locationPath)
  );

  assert.deepEqual(
    location.data.location,
    {
      lat: -7.542,
      lng: 110.446
    }
  );

  assert.equal(
    location.data.hazards.length,
    4
  );

  assert.equal(
    location.data.hazards.find(
      item => item.kind === 'volcano'
    )?.volcanoCode,
    'MER'
  );

  console.log('HAZARD_DOMAINS=4');
  console.log('LIVE_HTTP_LOCATION=PASS');

  const activityPath =
    '/api/volcanoes/MER/activity';

  const activity = requireFresh(
    await http(activityPath)
  );

  assert.equal(
    activity.data.volcanoCode,
    'MER'
  );

  assert.ok(
    activity.data.officialRecommendation?.trim()
  );

  assert.match(
    activity.data.revisionKey,
    /^[a-f0-9]{64}$/
  );

  console.log('LIVE_HTTP_ACTIVITY=PASS');

  const after = protectedReservations();

  assert.equal(after - before, 2);

  console.log(
    'PROTECTED_RESERVATION_DELTA=2'
  );

  console.log('--- CACHE REPLAY ---');

  assert.deepEqual(
    requireFresh(
      await http('/api/volcanoes')
    ),
    list
  );

  assert.deepEqual(
    requireFresh(
      await http(locationPath)
    ),
    location
  );

  assert.deepEqual(
    requireFresh(
      await http(activityPath)
    ),
    activity
  );

  assert.equal(
    protectedReservations(),
    after
  );

  console.log('CACHE_REPLAY_PROTECTED_DELTA=0');
  console.log('LIVE_HTTP_CACHE_REPLAY=PASS');

  const db = new DatabaseSync(
    filename,
    { readOnly: true }
  );

  try {

    const keys = db.prepare(`
      SELECT cache_key
      FROM response_cache
      ORDER BY cache_key
    `).all().map(row => row.cache_key);

    assert.deepEqual(
      keys,
      ['activity:MER', 'volcanoes']
    );

    const integrity = db.prepare(
      'PRAGMA integrity_check'
    ).get();

    assert.equal(
      integrity.integrity_check,
      'ok'
    );

    console.log(
      'PERSISTENT_CACHE_KEYS=' +
      JSON.stringify(keys)
    );

    console.log('DATABASE_INTEGRITY=PASS');

  } finally {

    db.close();
  }

  console.log('CP11H3_LIVE_HTTP_ACCEPTANCE=PASS');

} catch (error) {

  console.error('CP11H3_LIVE_HTTP_ACCEPTANCE=FAIL');

  console.error(
    'FAILURE_TYPE=' +
    (error.code ?? error.name ?? 'UNKNOWN')
  );

  process.exitCode = 1;
}
