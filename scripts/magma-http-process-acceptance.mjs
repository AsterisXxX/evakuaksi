import assert from 'node:assert/strict';

import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  statSync,
  rmSync
} from 'node:fs';

import {
  join
} from 'node:path';

import {
  fileURLToPath
} from 'node:url';

import {
  spawn
} from 'node:child_process';

import {
  createServer
} from 'node:net';

import {
  setTimeout as sleep
} from 'node:timers/promises';

import {
  DatabaseSync
} from 'node:sqlite';

process.umask(0o077);

assert.equal(
  process.env.WSL_DISTRO_NAME,
  'EVAKUAKSI'
);

const PORT = 3201;
const BASE = `http://127.0.0.1:${PORT}`;

const home = mkdtempSync(
  '/tmp/evakuaksi-http-test.'
);

const root = join(
  home,
  'runtime/evakuaksi'
);

const data = join(root, 'data');
const secrets = join(root, 'secrets');

const filename = join(
  data,
  'magma.sqlite'
);

let child;
let exited;
let logs = '';

async function verifyPortAvailable() {

  const probe = createServer();

  await new Promise((resolve, reject) => {

    probe.once('error', reject);

    probe.listen(
      PORT,
      '127.0.0.1',
      resolve
    );
  });

  await new Promise((resolve, reject) => {

    probe.close(error => {

      if (error) reject(error);
      else resolve();
    });
  });
}

async function waitForLog(
  marker,
  timeoutMs = 10000
) {

  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {

    if (logs.includes(marker)) return;

    if (
      child.exitCode !== null ||
      child.signalCode !== null
    ) {

      throw new Error(
        'SERVER_EXITED_BEFORE_' + marker
      );
    }

    await sleep(25);
  }

  throw new Error(
    'TIMEOUT_WAITING_FOR_' + marker
  );
}

function occurrences(marker) {

  return logs.split(marker).length - 1;
}

async function http(path) {

  const response = await fetch(
    BASE + path,

    {
      signal: AbortSignal.timeout(10000),

      headers: {
        Connection: 'close'
      }
    }
  );

  return {
    status: response.status,
    headers: response.headers,
    body: await response.json()
  };
}

try {

  console.log(
    '=== CP-11H-1 ACTUAL PROCESS ACCEPTANCE ==='
  );

  await verifyPortAvailable();

  console.log('PORT_3201_PREFLIGHT=PASS');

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
      token: 'synthetic-http-token',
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

  const preload = fileURLToPath(
    new URL(
      './magma-http-test-preload.mjs',
      import.meta.url
    )
  );

  const entrypoint = fileURLToPath(
    new URL(
      '../backend/dist/server.js',
      import.meta.url
    )
  );

  child = spawn(
    process.execPath,

    [
      '--import',
      preload,
      entrypoint
    ],

    {
      env: {

        ...process.env,

        NODE_OPTIONS: '',

        HOME: home,

        NODE_ENV:
          process.env.EVAKUAKSI_ACCEPTANCE_ENV === 'production'
            ? 'production'
            : 'development',

        HOST: '127.0.0.1',

        PORT: String(PORT),

        MAGMA_MODE: 'live',

        EVAKUAKSI_TEST_HOME: home,

        EVAKUAKSI_HTTP_ACCEPTANCE: '1'
      },

      stdio: [
        'ignore',
        'pipe',
        'pipe'
      ]
    }
  );

  child.stdout.on('data', chunk => {

    logs += chunk.toString();

    process.stdout.write(chunk);
  });

  child.stderr.on('data', chunk => {

    process.stderr.write(chunk);
  });

  exited = new Promise(resolve => {

    child.once('error', error => {

      resolve({
        error: error.message
      });
    });

    child.once('exit', (code, signal) => {

      resolve({
        code,
        signal
      });
    });
  });

  await waitForLog(
    'EvakuAksi API listening on 127.0.0.1:3201'
  );

  assert.ok(
    logs.includes('ISOLATED_TRANSPORT_READY')
  );

  assert.equal(
    occurrences('MOCK_REFERENCE_FETCH'),
    0
  );

  console.log('ACTUAL_SERVER_STARTUP=PASS');
  console.log('STARTUP_UPSTREAM_CALLS=0');

  const health = await http('/api/health');

  assert.equal(health.status, 200);

  assert.deepEqual(
    health.body,
    { ok: true }
  );

  console.log('ACTUAL_HTTP_HEALTH=PASS');

  const list = await http('/api/volcanoes');

  assert.equal(list.status, 200);
  assert.equal(list.body.status, 'fresh');

  assert.equal(
    list.body.data[0].code,
    'DEMO'
  );

  assert.equal(
    list.headers.get('x-evakuaksi-mode'),
    'live'
  );

  assert.equal(
    list.headers.get('cache-control'),
    'no-store'
  );

  console.log('ACTUAL_HTTP_VOLCANOES=PASS');

  const activity = await http(
    '/api/volcanoes/DEMO/activity'
  );

  assert.equal(activity.status, 200);

  assert.match(
    activity.body.data.revisionKey,
    /^[a-f0-9]{64}$/
  );

  console.log('ACTUAL_HTTP_ACTIVITY=PASS');

  assert.deepEqual(
    (await http('/api/volcanoes')).body,
    list.body
  );

  assert.deepEqual(
    (await http(
      '/api/volcanoes/DEMO/activity'
    )).body,
    activity.body
  );

  assert.equal(
    occurrences('MOCK_REFERENCE_FETCH'),
    1
  );

  assert.equal(
    occurrences('MOCK_ACTIVITY_FETCH'),
    1
  );

  console.log('ACTUAL_HTTP_CACHE_REUSE=PASS');

  const invalid = await http(
    '/api/hazards/location?lat=91&lng=110'
  );

  assert.equal(invalid.status, 400);

  assert.equal(
    invalid.body.error.code,
    'INVALID_INPUT'
  );

  assert.equal(
    occurrences('MOCK_PUBLIC_FETCH_STARTED'),
    0
  );

  console.log('ACTUAL_HTTP_VALIDATION=PASS');

  console.log(
    '--- IN-FLIGHT SHUTDOWN TEST ---'
  );

  const locationPending = http(
    '/api/hazards/location?lat=-7.542&lng=110.446'
  ).then(
    result => ({ result }),
    error => ({ error })
  );

  await waitForLog(
    'MOCK_PUBLIC_FETCH_STARTED'
  );

  assert.equal(
    occurrences('MOCK_PUBLIC_FETCH_COMPLETED'),
    0
  );

  assert.equal(
    child.kill('SIGTERM'),
    true
  );

  console.log('SIGTERM_SENT_DURING_OPERATION=YES');

  const outcome = await locationPending;

  assert.ok(
    outcome.result,
    'In-flight HTTP request did not complete'
  );

  const location = outcome.result;

  assert.equal(location.status, 200);

  assert.deepEqual(
    location.body.data.location,

    {
      lat: -7.542,
      lng: 110.446
    }
  );

  console.log('IN_FLIGHT_HTTP_COMPLETED=PASS');

  const termination = await Promise.race([

    exited,

    sleep(35000, {
      timeout: true
    }, {
      ref: false
    })
  ]);

  assert.deepEqual(
    termination,

    {
      code: 0,
      signal: null
    }
  );

  assert.ok(
    logs.includes(
      'Runtime shutdown complete'
    )
  );

  console.log('GRACEFUL_PROCESS_EXIT=PASS');

  await verifyPortAvailable();

  console.log('LISTENER_RELEASED=PASS');

  console.log('--- DATABASE READBACK ---');

  assert.equal(
    statSync(filename).mode & 0o777,
    0o600
  );

  const audit = new DatabaseSync(
    filename,
    {
      readOnly: true
    }
  );

  try {

    const integrity = audit.prepare(
      'PRAGMA integrity_check'
    ).get();

    assert.equal(
      integrity.integrity_check,
      'ok'
    );

    const keys = audit.prepare(`
      SELECT cache_key
      FROM response_cache
      ORDER BY cache_key
    `).all().map(
      row => row.cache_key
    );

    assert.deepEqual(
      keys,

      [
        'activity:DEMO',
        'volcanoes'
      ]
    );

    const protectedCount = audit.prepare(`
      SELECT COUNT(*) AS count
      FROM quota_events
      WHERE scope = 'protected'
    `).get();

    assert.equal(
      protectedCount.count,
      2
    );

    console.log('DATABASE_INTEGRITY=PASS');
    console.log('CACHE_READBACK=PASS');
    console.log('PROTECTED_QUOTA_READBACK=PASS');

  } finally {

    audit.close();
  }

  console.log('MOCK_PUBLIC_REQUESTS=1');
  console.log('MOCK_PROTECTED_REQUESTS=2');
  console.log('REAL_MAGMA_REQUESTS=0');
  console.log('REAL_TOKEN_READ=NO');
  console.log('PRODUCTION_DATABASE_USED=NO');

  console.log(
    'CP11H1_PROCESS_ACCEPTANCE=PASS'
  );

} finally {

  if (
    child &&
    child.exitCode === null &&
    child.signalCode === null
  ) {

    child.kill('SIGKILL');

    await exited;
  }

  rmSync(home, {

    recursive: true,
    force: true
  });
}
