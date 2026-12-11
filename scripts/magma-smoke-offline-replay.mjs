import assert from 'node:assert/strict';

import {
  readFileSync
} from 'node:fs';

import {
  homedir
} from 'node:os';

import {
  join
} from 'node:path';

const directory = join(
  homedir(),
  'runtime/evakuaksi/data/discovery'
);

const fixtures = new Map([
  [
    '/data/api/v2/volcano/list',
    'volcanoes.json'
  ],
  [
    '/data/api/public/geohazard/my-location',
    'location.json'
  ],
  [
    '/data/api/v2/volcano/var/MER',
    'activity.json'
  ]
]);

let replayed = 0;

globalThis.fetch = async (input, init) => {
  const url = new URL(String(input));

  assert.equal(
    url.origin,
    'https://vsi.esdm.go.id'
  );

  assert.equal(init?.method, 'GET');

  const filename = fixtures.get(url.pathname);

  assert.ok(filename);

  replayed++;

  if (filename === 'location.json') {
    await new Promise(resolve => {
      setTimeout(resolve, 1100);
    });
  }

  return new Response(
    readFileSync(
      join(directory, filename),
      'utf8'
    ),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json'
      }
    }
  );
};

console.log('=== OFFLINE CAPTURED RESPONSE REPLAY ===');
console.log('TRANSPORT=OFFLINE_REPLAY');
console.log('UPSTREAM_NETWORK_DISABLED=YES');

await import('./magma-integrated-smoke.mjs');

assert.equal(replayed, 3);

if (process.exitCode) {
  throw new Error('OFFLINE_REPLAY_FAILED');
}

console.log('REPLAYED_HTTP_RESPONSES=' + replayed);
console.log('ACTUAL_MAGMA_REQUESTS=0');
console.log('CP10H_R3_OFFLINE_REPLAY=PASS');
