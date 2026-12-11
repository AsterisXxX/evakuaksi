import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';

const config = loadConfig({
  NODE_ENV: 'test',
  HOST: '127.0.0.1',
  PORT: '3201',
  MAGMA_MODE: 'disabled'
});

const app = createApp(config);

test('health endpoint returns HTTP 200', async () => {
  const response = await request(app)
    .get('/api/health');

  assert.equal(response.status, 200);

  assert.deepEqual(response.body, {
    ok: true
  });
});

test('health response is not cacheable', async () => {
  const response = await request(app)
    .get('/api/health');

  assert.equal(
    response.headers['cache-control'],
    'no-store'
  );
});

test('server implementation header is disabled', async () => {
  const response = await request(app)
    .get('/api/health');

  assert.equal(
    response.headers['x-powered-by'],
    undefined
  );
});

test('security headers are present', async () => {
  const response = await request(app)
    .get('/api/health');

  assert.equal(
    response.headers['x-content-type-options'],
    'nosniff'
  );
});

test('unknown route returns contract error', async () => {
  const response = await request(app)
    .get('/api/unknown');

  assert.equal(response.status, 404);
  assert.equal(response.body.status, 'unavailable');
  assert.equal(response.body.data, null);
  assert.equal(response.body.source, null);
  assert.equal(response.body.expiresAt, null);
  assert.equal(
    response.body.error.code,
    'NOT_FOUND'
  );
});

for (const route of [
  '/api/hazards/location',
  '/api/volcanoes',
  '/api/volcanoes/DEMO/activity'
]) {
  test(`${route} fails closed before integration`, async () => {
    const response = await request(app).get(route);

    assert.equal(response.status, 503);
    assert.equal(response.body.status, 'unavailable');
    assert.equal(response.body.data, null);

    assert.equal(
      response.body.error.code,
      'UPSTREAM_UNAVAILABLE'
    );
  });
}

test('invalid port is rejected', () => {
  assert.throws(() => loadConfig({
    PORT: '99999'
  }));
});

test('non-loopback binding is rejected', () => {
  assert.throws(() => loadConfig({
    HOST: '0.0.0.0'
  }));
});

test('production rejects fixture mode', () => {
  assert.throws(() => loadConfig({
    NODE_ENV: 'production',
    MAGMA_MODE: 'fixture'
  }));
});

test('production rejects disabled mode', () => {
  assert.throws(() => loadConfig({
    NODE_ENV: 'production',
    MAGMA_MODE: 'disabled'
  }));
});
