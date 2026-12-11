import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MagmaUpstreamClient,
  UpstreamError
} from '../src/magma/upstream-client.js';

function setup(
  responseFactory: () => Response = () =>
    Response.json({ synthetic: true })
) {
  const requests: {
    url: string;
    init?: RequestInit;
  }[] = [];

  let tokenReads = 0;
  let invalidations = 0;

  const tokens = {
    getToken() {
      tokenReads++;
      return 'synthetic-token';
    },

    invalidate() {
      invalidations++;
    }
  };

  const mockFetch: typeof fetch =
    async (input, init) => {

      requests.push({
        url: String(input),
        init
      });

      return responseFactory();
    };

  const client = new MagmaUpstreamClient(
    tokens,
    mockFetch
  );

  return {
    client,
    requests,
    tokenReads: () => tokenReads,
    invalidations: () => invalidations
  };
}

test('public location never reads token', async () => {
  const ctx = setup();

  await ctx.client.location(-7.542, 110.446);

  assert.equal(ctx.tokenReads(), 0);

  assert.equal(
    new Headers(ctx.requests[0]?.init?.headers)
      .has('authorization'),
    false
  );
});

test('location forwards exact coordinates', async () => {
  const ctx = setup();

  const result = await ctx.client.location(
    -7.542123,
    110.446123
  );

  const url = new URL(ctx.requests[0]!.url);

  assert.equal(
    url.searchParams.get('lat'),
    '-7.542123'
  );

  assert.equal(
    url.searchParams.get('lng'),
    '110.446123'
  );

  assert.equal(
    result.endpoint,
    '/api/public/geohazard/my-location'
  );
});

test('out-of-coverage coordinates are rejected locally', () => {
  const ctx = setup();

  assert.throws(
    () => ctx.client.location(0, 0),
    /LOCATION_OUTSIDE_SUPPORTED_COVERAGE/
  );

  assert.equal(ctx.requests.length, 0);
});

test('protected volcano list uses bearer token', async () => {
  const ctx = setup();

  await ctx.client.volcanoes();

  assert.equal(ctx.tokenReads(), 1);

  assert.equal(
    new Headers(ctx.requests[0]?.init?.headers)
      .get('authorization'),
    'Bearer synthetic-token'
  );
});

test('protected request blocks redirect following', async () => {
  const ctx = setup();

  await ctx.client.volcanoes();

  assert.equal(
    ctx.requests[0]?.init?.redirect,
    'error'
  );
});

test('activity requests only first page', async () => {
  const ctx = setup();

  await ctx.client.activity('MER');

  const url = new URL(ctx.requests[0]!.url);

  assert.equal(
    url.pathname,
    '/data/api/v2/volcano/var/MER'
  );

  assert.equal(
    url.searchParams.get('page'),
    '1'
  );
});

test('invalid volcano path is rejected locally', () => {
  const ctx = setup();

  assert.throws(
    () => ctx.client.activity('../login'),
    /INVALID_VOLCANO_CODE/
  );

  assert.equal(ctx.requests.length, 0);
});

test('401 invalidates token without retry', async () => {
  const ctx = setup(() =>
    new Response(null, { status: 401 })
  );

  await assert.rejects(
    ctx.client.volcanoes(),
    (error: unknown) =>
      error instanceof UpstreamError &&
      error.code === 'AUTH_UNAVAILABLE'
  );

  assert.equal(ctx.invalidations(), 1);
  assert.equal(ctx.requests.length, 1);
});

test('403 invalidates protected access', async () => {
  const ctx = setup(() =>
    new Response(null, { status: 403 })
  );

  await assert.rejects(
    ctx.client.volcanoes(),
    /AUTH_UNAVAILABLE/
  );

  assert.equal(ctx.invalidations(), 1);
  assert.equal(ctx.requests.length, 1);
});

test('429 preserves Retry-After without retry', async () => {
  const ctx = setup(() =>
    new Response(null, {
      status: 429,
      headers: {
        'Retry-After': '60'
      }
    })
  );

  await assert.rejects(
    ctx.client.volcanoes(),
    (error: unknown) =>
      error instanceof UpstreamError &&
      error.code === 'UPSTREAM_RATE_LIMITED' &&
      error.retryAfterSeconds === 60
  );

  assert.equal(ctx.requests.length, 1);
});

test('503 is classified as upstream unavailable', async () => {
  const ctx = setup(() =>
    new Response(null, { status: 503 })
  );

  await assert.rejects(
    ctx.client.volcanoes(),
    /UPSTREAM_UNAVAILABLE/
  );

  assert.equal(ctx.requests.length, 1);
});

test('non-JSON response is rejected', async () => {
  const ctx = setup(() =>
    new Response('<html>Error</html>', {
      headers: {
        'Content-Type': 'text/html'
      }
    })
  );

  await assert.rejects(
    ctx.client.volcanoes(),
    /INVALID_RESPONSE/
  );
});

test('malformed JSON response is rejected', async () => {
  const ctx = setup(() =>
    new Response('{broken', {
      headers: {
        'Content-Type': 'application/json'
      }
    })
  );

  await assert.rejects(
    ctx.client.volcanoes(),
    /INVALID_RESPONSE/
  );
});

test('oversized response is rejected', async () => {
  const ctx = setup(() =>
    Response.json({
      data: 'x'.repeat(3 * 1024 * 1024)
    })
  );

  await assert.rejects(
    ctx.client.volcanoes(),
    /INVALID_RESPONSE/
  );
});

test('token loading failure prevents network request', async () => {
  let calls = 0;

  const client = new MagmaUpstreamClient(
    {
      getToken() {
        throw new Error('MISSING');
      },

      invalidate() {}
    },

    async () => {
      calls++;
      return Response.json({});
    }
  );

  await assert.rejects(
    client.volcanoes(),
    /AUTH_UNAVAILABLE/
  );

  assert.equal(calls, 0);
});

test('timeout is sanitized and not retried', async () => {
  let calls = 0;

  const client = new MagmaUpstreamClient(
    {
      getToken: () => 'synthetic-token',
      invalidate() {}
    },

    async (_input, init) => {
      calls++;

      return new Promise<Response>(
        (_resolve, reject) => {

          const signal = init?.signal;

          if (signal?.aborted) {
            reject(signal.reason);
            return;
          }

          signal?.addEventListener(
            'abort',
            () => reject(signal.reason),
            { once: true }
          );

          // Keep the event loop alive for mock timeout.
          setTimeout(() => {
            reject(new Error('MOCK_TIMEOUT'));
          }, 100);
        }
      );
    },

    10
  );

  await assert.rejects(
    client.volcanoes(),
    /UPSTREAM_TIMEOUT/
  );

  assert.equal(calls, 1);
});
