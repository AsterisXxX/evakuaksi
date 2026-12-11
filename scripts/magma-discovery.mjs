import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  statSync
} from 'node:fs';

import { homedir } from 'node:os';
import { join } from 'node:path';

process.umask(0o077);

const BASE = 'https://vsi.esdm.go.id/data';

const runtime = join(
  homedir(),
  'runtime/evakuaksi'
);

const tokenPath = join(
  runtime,
  'secrets/magma-token.json'
);

const evidenceDir = join(
  runtime,
  'data/discovery'
);

let publicRequests = 0;
let protectedRequests = 0;

function requireCondition(condition, code) {
  if (!condition) {
    throw new Error(code);
  }
}

function describeShape(value, depth = 0) {
  if (value === null) return 'null';

  if (depth >= 4) {
    return Array.isArray(value)
      ? 'array'
      : typeof value;
  }

  if (Array.isArray(value)) {
    return {
      type: 'array',
      count: value.length,
      itemShape: value.length
        ? describeShape(value[0], depth + 1)
        : null
    };
  }

  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        describeShape(item, depth + 1)
      ])
    );
  }

  return typeof value;
}

async function probe(name, path, token = null) {
  const headers = {
    Accept: 'application/json'
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
    protectedRequests++;
  } else {
    publicRequests++;
  }

  console.log(`--- ${name} ---`);

  const started = Date.now();

  const response = await fetch(BASE + path, {
    method: 'GET',
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(20000)
  });

  console.log('HTTP=' + response.status);
  console.log('LATENCY_MS=' + (Date.now() - started));

  console.log(
    'CONTENT_TYPE=' +
    (response.headers.get('content-type') ?? 'UNKNOWN')
  );

  for (const header of [
    'retry-after',
    'x-ratelimit-limit',
    'x-ratelimit-remaining',
    'x-ratelimit-reset'
  ]) {
    const value = response.headers.get(header);

    if (value !== null) {
      console.log(header.toUpperCase() + '=' + value);
    }
  }

  requireCondition(
    response.status === 200,
    'UPSTREAM_HTTP_REJECTED'
  );

  requireCondition(
    response.headers.get('content-type')
      ?.includes('application/json'),
    'UNEXPECTED_CONTENT_TYPE'
  );

  const payload = await response.json();

  const filename = join(
    evidenceDir,
    name.toLowerCase() + '.json'
  );

  writeFileSync(
    filename,
    JSON.stringify(payload, null, 2),
    { mode: 0o600 }
  );

  console.log('RESPONSE_SAVED=YES');

  console.log(
    'SCHEMA=' +
    JSON.stringify(
      describeShape(payload),
      null,
      2
    )
  );

  return payload;
}

async function main() {
  console.log('=== MAGMA LIVE DISCOVERY ===');

  requireCondition(
    process.env.WSL_DISTRO_NAME === 'EVAKUAKSI',
    'WRONG_DISTRO'
  );

  requireCondition(
    (statSync(tokenPath).mode & 0o777) === 0o600,
    'UNSAFE_TOKEN_PERMISSIONS'
  );

  const stored = JSON.parse(
    readFileSync(tokenPath, 'utf8')
  );

  requireCondition(
    typeof stored.token === 'string' &&
    stored.token.length > 0 &&
    stored.type === 'Bearer',
    'INVALID_STORED_TOKEN'
  );

  mkdirSync(evidenceDir, {
    recursive: true,
    mode: 0o700
  });

  console.log('TOKEN_LOADED=YES');
  console.log('TOKEN_VALUE_PRINTED=NO');
  console.log('LOGIN_REQUESTS=0');

  const location = await probe(
    'LOCATION',
    '/api/public/geohazard/my-location' +
    '?lat=-7.542&lng=110.446'
  );

  requireCondition(
    location?.success === true &&
    location?.data &&
    typeof location.data === 'object',
    'LOCATION_SHAPE_MISMATCH'
  );

  console.log('LOCATION_BASIC_SHAPE=PASS');

  const volcanoes = await probe(
    'VOLCANOES',
    '/api/v2/volcano/list',
    stored.token
  );

  requireCondition(
    Array.isArray(volcanoes) &&
    volcanoes.length > 0,
    'VOLCANO_LIST_SHAPE_MISMATCH'
  );

  console.log('VOLCANO_COUNT=' + volcanoes.length);
  console.log('TOKEN_REUSE=PASS');

  const selected = volcanoes.find(
    item => item.ga_code === 'MER'
  );

  requireCondition(
    selected !== undefined,
    'EXPECTED_VOLCANO_NOT_FOUND'
  );

  console.log('SELECTED_VOLCANO_CODE=MER');

  const report = await probe(
    'ACTIVITY',
    '/api/v2/volcano/var/MER?page=1',
    stored.token
  );

  requireCondition(
    Array.isArray(report?.data) &&
    report.data.length > 0,
    'ACTIVITY_SHAPE_MISMATCH'
  );

  requireCondition(
    report.data[0]?.gunung_api?.code === 'MER',
    'ACTIVITY_VOLCANO_MISMATCH'
  );

  console.log('ACTIVITY_BASIC_SHAPE=PASS');

  console.log('PUBLIC_REQUESTS=' + publicRequests);
  console.log('PROTECTED_REQUESTS=' + protectedRequests);
  console.log('LOGIN_REQUESTS=0');
  console.log('AUTOMATIC_RETRIES=0');

  console.log('MAGMA_LIVE_DISCOVERY=PASS');
}

main().catch(() => {
  console.error('MAGMA_LIVE_DISCOVERY=FAIL');
  console.log('PUBLIC_REQUESTS=' + publicRequests);
  console.log('PROTECTED_REQUESTS=' + protectedRequests);
  console.log('LOGIN_REQUESTS=0');
  console.log('AUTOMATIC_RETRIES=0');

  process.exitCode = 1;
});
