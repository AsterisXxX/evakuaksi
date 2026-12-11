import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';

function fixtureApp(revision: 'v1' | 'v2' = 'v1') {
  return createApp(loadConfig({
    NODE_ENV: 'test',
    MAGMA_MODE: 'fixture',
    FIXTURE_REVISION: revision
  }));
}

const app = fixtureApp();

test('fixture location follows contract', async () => {
  const res = await request(app)
    .get('/api/hazards/location')
    .query({ lat: -7.542, lng: 110.446 });

  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'fresh');
  assert.equal(res.body.data.hazards.length, 4);
  assert.equal(res.body.data.hazards[0].volcanoCode, 'DEMO');
  assert.equal(res.body.error, null);
  assert.match(res.body.source.endpoint, /SYNTHETIC/);
  assert.equal(res.headers['x-evakuaksi-mode'], 'fixture');
});

test('unmapped location remains unknown', async () => {
  const res = await request(app)
    .get('/api/hazards/location')
    .query({ lat: 0, lng: 0 });

  assert.equal(res.status, 200);
  assert.deepEqual(res.body.data.location, {
    lat: 0,
    lng: 0
  });

  assert.ok(
    res.body.data.hazards.every(
      (hazard: { coverage: string }) =>
        hazard.coverage === 'unknown'
    )
  );
});

for (const query of [
  '',
  '?lat=91&lng=110',
  '?lat=-91&lng=110',
  '?lat=0&lng=181',
  '?lat=0&lng=-181',
  '?lat=abc&lng=110',
  '?lat=&lng=110',
  '?lat=NaN&lng=110',
  '?lat=Infinity&lng=110',
  '?lat=0&lat=1&lng=110',
  '?lat=0'
]) {
  test(`invalid coordinates rejected: ${query}`, async () => {
    const res = await request(app)
      .get('/api/hazards/location' + query);

    assert.equal(res.status, 400);
    assert.equal(res.body.status, 'unavailable');
    assert.equal(res.body.error.code, 'INVALID_INPUT');
    assert.equal(res.body.data, null);
  });
}

test('volcano list returns synthetic record', async () => {
  const res = await request(app)
    .get('/api/volcanoes');

  assert.equal(res.status, 200);
  assert.equal(res.body.data[0].code, 'DEMO');
  assert.match(res.body.source.endpoint, /SYNTHETIC/);
});

test('activity report returns revision V1', async () => {
  const res = await request(app)
    .get('/api/volcanoes/DEMO/activity');

  assert.equal(res.status, 200);
  assert.equal(res.body.data.revisionKey, 'demo-1');
});

test('activity report returns revision V2', async () => {
  const res = await request(fixtureApp('v2'))
    .get('/api/volcanoes/DEMO/activity');

  assert.equal(res.status, 200);
  assert.equal(res.body.data.revisionKey, 'demo-2');
});

test('unknown volcano returns 404', async () => {
  const res = await request(app)
    .get('/api/volcanoes/UNKNOWN/activity');

  assert.equal(res.status, 404);
  assert.equal(res.body.error.code, 'NOT_FOUND');
});

test('invalid volcano code returns 400', async () => {
  const res = await request(app)
    .get('/api/volcanoes/%40invalid/activity');

  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'INVALID_INPUT');
});

test('invalid fixture revision is rejected', () => {
  assert.throws(() => loadConfig({
    FIXTURE_REVISION: 'v3'
  }));
});

test('production runtime fails closed', () => {
  assert.throws(() => createApp(loadConfig({
    NODE_ENV: 'production',
    MAGMA_MODE: 'live'
  })));
});

test('production rejects fixture application directly', () => {
  const config = loadConfig({
    NODE_ENV: 'test',
    MAGMA_MODE: 'fixture'
  });

  assert.throws(() => createApp({
    ...config,
    NODE_ENV: 'production'
  }));
});

test('fixture response is not cacheable', async () => {
  const res = await request(app)
    .get('/api/volcanoes');

  assert.equal(
    res.headers['cache-control'],
    'no-store'
  );
});
