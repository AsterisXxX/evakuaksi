import assert from 'node:assert/strict';

import {
  mkdirSync,
  writeFileSync,
  statSync,
  existsSync
} from 'node:fs';

import { homedir } from 'node:os';
import { join } from 'node:path';

import {
  DatabaseSync
} from 'node:sqlite';

import {
  createLiveRuntime
} from '../backend/dist/bootstrap/live-runtime.js';

process.umask(0o077);

const home = homedir();

assert.equal(
  home,
  process.env.EVAKUAKSI_TEST_HOME
);

assert.ok(
  home.startsWith('/tmp/evakuaksi-runtime-test.')
);

const root = join(
  home,
  'runtime/evakuaksi'
);

const data = join(root, 'data');
const secrets = join(root, 'secrets');

mkdirSync(data, {
  recursive: true,
  mode: 0o700
});

mkdirSync(secrets, {
  recursive: true,
  mode: 0o700
});

writeFileSync(
  join(secrets, 'magma-token.json'),
  JSON.stringify({
    token: 'synthetic-runtime-test-token',
    type: 'Bearer',
    days_remaining: 2,
    expired_at: '2099-12-31 00:00:00',
    acquiredAt: new Date().toISOString()
  }),
  {
    mode: 0o600,
    flag: 'wx'
  }
);

const calls = {
  public: 0,
  protected: 0
};

const mockFetch = async (input, init) => {

  const url = new URL(String(input));

  assert.equal(
    url.origin,
    'https://vsi.esdm.go.id'
  );

  const headers = new Headers(init?.headers);

  if (
    url.pathname.endsWith('/my-location')
  ) {

    assert.equal(
      headers.has('authorization'),
      false
    );

    calls.public++;

    return Response.json({
      success: true,
      data: {
        provinsi: 'SYNTHETIC',
        kab_kota: 'SYNTHETIC',
        volcano: null,
        earthquake: null,
        tsunami: null,
        ground_movement: null
      }
    });
  }

  assert.equal(
    headers.get('authorization'),
    'Bearer synthetic-runtime-test-token'
  );

  assert.ok(
    url.pathname.endsWith('/volcano/list')
  );

  calls.protected++;

  return Response.json([
    {
      ga_code: 'DEMO',
      ga_nama_gapi: 'SYNTHETIC',
      ga_status: 1
    }
  ]);
};

const filename = join(
  data,
  'magma.sqlite'
);

console.log('=== CP-11C RUNTIME FACTORY ACCEPTANCE ===');
console.log('TRANSPORT=MOCK_ONLY');

const first = createLiveRuntime(mockFetch);

let closed = false;

try {

  assert.equal(calls.public, 0);
  assert.equal(calls.protected, 0);

  console.log('STARTUP_NETWORK_CALLS=0');

  assert.ok(existsSync(filename));

  assert.equal(
    statSync(filename).mode & 0o777,
    0o600
  );

  console.log('DATABASE_PERMISSION=PASS');

  const list = await first.client.volcanoes();

  assert.equal(list.status, 'fresh');

  assert.equal(
    list.data?.[0]?.code,
    'DEMO'
  );

  assert.equal(calls.protected, 1);

  console.log('PROTECTED_PIPELINE=PASS');

  const coords = {
    lat: -7.542,
    lng: 110.446
  };

  const location =
    await first.client.location(coords);

  assert.equal(location.status, 'fresh');

  assert.deepEqual(
    location.data?.location,
    coords
  );

  assert.equal(calls.public, 1);

  console.log('PUBLIC_PIPELINE=PASS');

  await first.client.location(coords);
  await first.client.volcanoes();

  assert.equal(calls.public, 1);
  assert.equal(calls.protected, 1);

  console.log('RUNTIME_CACHE_REUSE=PASS');

  first.close();
  first.close();

  closed = true;

  console.log('IDEMPOTENT_CLOSE=PASS');

  const audit = new DatabaseSync(filename);

  try {

    const tables = audit.prepare(`
      SELECT name
      FROM sqlite_master
      WHERE type = 'table'
      ORDER BY name
    `).all().map(row => row.name);

    for (const table of [
      'quota_events',
      'quota_clock',
      'upstream_cooldown',
      'response_cache',
      'rejected_magma_tokens'
    ]) {
      assert.ok(tables.includes(table));
    }

    console.log(
      'DATABASE_SCHEMA=PASS'
    );

    const integrity = audit.prepare(
      'PRAGMA integrity_check'
    ).get();

    assert.equal(
      integrity.integrity_check,
      'ok'
    );

    console.log('DATABASE_INTEGRITY=PASS');

  } finally {
    audit.close();
  }

  const restarted = createLiveRuntime(mockFetch);

  try {

    assert.deepEqual(
      await restarted.client.volcanoes(),
      list
    );

    assert.equal(calls.protected, 1);

    console.log('PERSISTENT_CACHE_RESTART=PASS');

  } finally {
    restarted.close();
  }

} finally {

  if (!closed) {
    first.close();
  }
}

console.log('REAL_MAGMA_REQUESTS=0');
console.log('REAL_TOKEN_READ=NO');
console.log('PRODUCTION_DATABASE_USED=NO');
console.log('CP11C_FACTORY_ACCEPTANCE=PASS');
